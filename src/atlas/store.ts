import { createContext, useContext, useSyncExternalStore } from 'react';
import historicalManifest from '@repo/data/historical-manifest.json';
import { track } from '../lib/analytics';
import {
  parsePlace,
  writeMapView,
  writePlace,
  type MapView,
} from '../lib/mapView';
import { eraOf, yearPath } from '../lib/years';
import { THEME_TOKENS } from '../styles/tokens';
import {
  DEFAULT_SETTINGS,
  loadProjectorFonts,
  readStoredSettings,
  sanitizeSettings,
  storeSettings,
  type Settings,
} from './settings';
import {
  loadThemeFonts,
  readStoredTheme,
  storeTheme,
  THEME_DEFAULTS,
  type ThemeId,
  type ThemeScope,
} from './theme';

/**
 * The atlas's whole client state in one small external store.
 *
 * React reads it through `useAtlas` (useSyncExternalStore); the imperative
 * MapLibre controller subscribes directly, so camera moves never re-render
 * React. The URL is the source of truth for anything shareable:
 *
 *   /year/<year>?lng=<lng>&lat=<lat>&zoom=<zoom>&place=<name>
 *
 * - A year change pushes a history entry, so Back and Forward step through
 *   the years visited; `popstate` restores year and place.
 * - The camera is written with replaceState after the camera settles.
 * - `place` is written with replaceState whenever the selection changes. A
 *   shared place is kept in the URL until the year's index has loaded and
 *   proven it exists, so a slow load cannot erase a shared link.
 *
 * Settings persist in localStorage (same key as the current app); overlays
 * and focus mode are per-visit. The map style (theme) persists per page
 * family (`theme.ts`): the year pages and the Pennsylvania map each keep
 * their own choice and default.
 */

export const YEARS: readonly number[] = historicalManifest.years;

export type Overlay = 'settings' | 'about' | 'feedback' | 'welcome' | null;
/** Which page of the welcome card is showing: the release notes or the tour. */
export type WelcomeView = 'notes' | 'tour';
export type DataStatus = 'loading' | 'ready' | 'error';
export type YearChangeMethod =
  'step' | 'track' | 'keyboard' | 'select' | 'history';
/** [west, south, east, north] in degrees; east may exceed 180 across the antimeridian. */
export type Bbox = [number, number, number, number];

export interface FrameRequest {
  bounds: Bbox;
  /** Increments per request so the same bounds can be framed twice. */
  id: number;
}

export interface AtlasState {
  year: number;
  /** The selected territory name (`?place=`); survives year changes while it exists. */
  place: string | null;
  /** Status of the current year's map data. */
  status: DataStatus;
  settings: Settings;
  /** Map style: Classic atlas or Modern textbook (`<html data-theme>`). */
  theme: ThemeId;
  overlay: Overlay;
  /** The welcome card's page while `overlay` is 'welcome'. */
  welcomeView: WelcomeView;
  /** True when the welcome opened by itself (first visit); it then never takes focus. */
  welcomeAuto: boolean;
  /** Projector/focus mode: only the map, a caption and a restore button. */
  focusMode: boolean;
  /** The latest request to frame a place on the map (a camera command). */
  frame: FrameRequest | null;
  /** False once the island finds no WebGL 2; the map then shows the fallback. */
  webgl: boolean;
  /** Increments on "Try again" so the map and index reload the year. */
  reload: number;
}

const initialState = (year: number): AtlasState => ({
  year,
  place: null,
  status: 'loading',
  settings: DEFAULT_SETTINGS,
  theme: THEME_DEFAULTS.atlas,
  overlay: null,
  welcomeView: 'notes',
  welcomeAuto: false,
  focusMode: false,
  frame: null,
  webgl: true,
  reload: 0,
});

type Listener = () => void;
let state: AtlasState = initialState(YEARS[0]);
const listeners = new Set<Listener>();
let started = false;
let frameId = 0;
/** Which page family's map-style choice this page reads and writes. */
let themeScope: ThemeScope = 'atlas';

export const getState = () => state;

export const subscribe = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const set = (patch: Partial<AtlasState>) => {
  const keys = Object.keys(patch) as Array<keyof AtlasState>;
  if (keys.every((key) => Object.is(patch[key], state[key]))) return;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};

/** The year in a pathname such as "/year/-500", if it is a published year. */
export const parseYearPath = (pathname: string): number | undefined => {
  const match = /^\/year\/(-?\d+)\/?$/.exec(pathname);
  const year = match ? Number(match[1]) : NaN;
  return YEARS.includes(year) ? year : undefined;
};

const syncDocument = () => {
  const root = document.documentElement;
  const era = eraOf(state.year).id;
  if (root.dataset.era !== era) root.dataset.era = era;
  if (root.dataset.theme !== state.theme) {
    root.dataset.theme = state.theme;
    // Browser chrome follows the page ground (cream paper or white).
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_TOKENS[state.theme].color.paper);
  }
  loadThemeFonts(state.theme);
  if (state.settings.projectorText) {
    loadProjectorFonts();
    root.dataset.text = 'projector';
  } else delete root.dataset.text;
};

const onPopState = () => {
  const year = parseYearPath(window.location.pathname);
  if (year === undefined) return;
  set({
    year,
    place: parsePlace(window.location.search) ?? null,
    status: year === state.year ? state.status : 'loading',
    overlay: null,
  });
};

export const actions = {
  /**
   * Starts the store from the prerendered year and the current URL. Idempotent.
   * `themeScope` picks the page family whose map-style choice applies.
   */
  init(
    year: number,
    { themeScope: scope = 'atlas' }: { themeScope?: ThemeScope } = {},
  ) {
    if (started) return;
    started = true;
    themeScope = scope;
    state = {
      ...initialState(year),
      place: parsePlace(window.location.search) ?? null,
      settings: readStoredSettings(),
      theme: readStoredTheme(scope),
    };
    window.addEventListener('popstate', onPopState);
    subscribe(syncDocument);
    syncDocument();
  },

  /** A year change pushes a history entry so Back steps through visited years. */
  setYear(year: number, method: YearChangeMethod = 'select') {
    if (year === state.year || !YEARS.includes(year)) return;
    track('year_change', {
      year,
      from_year: state.year,
      method,
      steps: Math.abs(YEARS.indexOf(year) - YEARS.indexOf(state.year)),
    });
    const { search, hash } = window.location;
    window.history.pushState(null, '', `${yearPath(year)}${search}${hash}`);
    set({ year, status: 'loading' });
  },

  /** Selects a territory (or clears with null) and mirrors it to `?place=`. */
  select(
    place: string | null,
    {
      track: report = false,
      source = 'map',
    }: { track?: boolean; source?: 'map' | 'finder' } = {},
  ) {
    const name = place?.trim() || null;
    if (name && report)
      track('country_select', { name, year: state.year, via: source });
    writePlace(name ?? undefined);
    set({ place: name });
  },

  /** Asks the map to frame a place; the controller applies it when ready. */
  frame(bounds: Bbox) {
    frameId += 1;
    set({ frame: { bounds, id: frameId } });
  },

  setStatus(status: DataStatus) {
    set({ status });
  },

  /** Reloads the current year's data after an error. */
  retry() {
    set({ status: 'loading', reload: state.reload + 1 });
  },

  setWebgl(webgl: boolean) {
    set({ webgl });
  },

  /** Camera position is written only after the camera settles; no React render. */
  writeView(view: MapView) {
    writeMapView(view);
  },

  updateSettings(changes: Partial<Settings>) {
    const next = sanitizeSettings({ ...state.settings, ...changes });
    storeSettings(next);
    set({ settings: next });
    Object.entries(changes).forEach(([name, value]) =>
      track('setting_changed', { setting: name, value: String(value) }),
    );
  },

  /** Switches the map style for this page family and remembers it. */
  setTheme(theme: ThemeId) {
    if (theme === state.theme) return;
    storeTheme(themeScope, theme);
    set({ theme });
    track('setting_changed', { setting: 'theme', value: theme });
  },

  /** Restores the default settings and this page family's default map style. */
  resetSettings() {
    storeSettings(DEFAULT_SETTINGS);
    storeTheme(themeScope, THEME_DEFAULTS[themeScope]);
    set({ settings: DEFAULT_SETTINGS, theme: THEME_DEFAULTS[themeScope] });
    track('settings_reset', {});
  },

  openOverlay(overlay: Exclude<Overlay, null>) {
    set({ overlay: state.overlay === overlay ? null : overlay });
    track('overlay_open', { overlay });
  },

  /** Opens the welcome card (src/components/Welcome.tsx) on a given page. */
  openWelcome(view: WelcomeView = 'notes', { auto = false } = {}) {
    set({ overlay: 'welcome', welcomeView: view, welcomeAuto: auto });
    track('overlay_open', { overlay: 'welcome', view, auto });
  },

  setWelcomeView(view: WelcomeView) {
    set({ welcomeView: view });
  },

  closeOverlay() {
    set({ overlay: null });
  },

  toggleFocusMode() {
    track('focus_mode', { enabled: !state.focusMode });
    set({ focusMode: !state.focusMode, overlay: null });
  },
};

/** The prerendered year, so server and hydration renders agree. */
export const InitialYear = createContext<number>(YEARS[0]);
const serverStates = new Map<number, AtlasState>();
const serverState = (year: number) => {
  let value = serverStates.get(year);
  if (!value) {
    value = initialState(year);
    serverStates.set(year, value);
  }
  return value;
};

/**
 * Reads a slice of the store. Selectors must return primitives or objects
 * that already live in the state, so snapshots stay referentially stable.
 */
export function useAtlas<T>(selector: (state: AtlasState) => T): T {
  const initialYear = useContext(InitialYear);
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(serverState(initialYear)),
  );
}

/** Test helper: resets module state and listeners. */
export const __resetStore = (year: number = YEARS[0]) => {
  if (typeof window !== 'undefined')
    window.removeEventListener('popstate', onPopState);
  listeners.clear();
  started = false;
  frameId = 0;
  themeScope = 'atlas';
  state = initialState(year);
};
