/**
 * Google Analytics 4, optional and privacy-light (docs/ANALYTICS.md).
 *
 * - Nothing loads without a measurement ID (`PUBLIC_GA_FOUR`), and the GA
 *   script loads only once the page is idle, so it never competes with the
 *   map. Calls before then are queued (bounded) and flushed.
 * - The audience includes students: no user ids, no free text (search
 *   queries, feedback messages), Google signals and ad personalization off.
 *   Page locations are sent without their query string (camera, place).
 * - Page views are sent by the app itself, one per year page shown, because
 *   the camera is written to the URL with `replaceState` and GA's own
 *   history-based page views would count every pan.
 * - Debugging: script errors (`js_error`), Core Web Vitals (`web_vitals`),
 *   map failures, load times and gesture outcomes. Add `?ga_debug=1` to a
 *   page to see its events in GA's DebugView.
 * - Real visitors only: nothing is sent from automated browsers (crawlers
 *   that run scripts, headless browsers, test drivers), from a tab nobody has
 *   looked at yet, or from a browser that opted out with `?analytics=off`.
 *   Timings from a page that was in the background are left out.
 *
 * Event names and parameters are typed below; keep values low-cardinality.
 */

type Value = string | number | boolean | undefined;
export type EventParams = Record<string, Value>;

/** The event vocabulary (docs/ANALYTICS.md has the meaning of each). */
export interface Events {
  page_view: {
    page_location: string;
    page_title: string;
    page_type: PageType;
    year?: number;
  };
  /** The first map of a page load has drawn. */
  map_ready: {
    page_type: PageType;
    year?: number;
    /** Left out when the page was in the background while it loaded. */
    load_ms?: number;
    theme: string;
    low_power: boolean;
  };
  /** A later year has drawn after a year change. */
  year_loaded: { year: number; load_ms?: number; animated: boolean };
  map_unavailable: { page_type: PageType; reason: string };
  /** `reason` is `failureReason` of the error: `http_404`, `network`, … */
  data_error: {
    page_type: PageType;
    what: string;
    year?: number;
    reason: string;
  };
  year_change: {
    year: number;
    from_year: number;
    method: string;
    steps: number;
  };
  border_animation: {
    outcome: 'played' | 'skipped' | 'interrupted' | 'failed';
    reason?: string;
    from_year?: number;
    to_year?: number;
    prepare_ms?: number;
    frames?: number;
    slow_frames?: number;
  };
  // `via`, never `source`: GA reads an event's `source` as the traffic
  // source, which filed these sessions under "map" and "finder".
  country_select: { name: string; year: number; via: string };
  district_select: { name: string; via: string };
  overlay_open: { overlay: string; view?: string; auto?: boolean };
  setting_changed: { setting: string; value: string };
  settings_reset: Record<string, never>;
  focus_mode: { enabled: boolean };
  changes_open: { year: number };
  /** `name` (the territory or district) only when the summary is missing. */
  wiki_summary: { outcome: 'loaded' | 'missing' | 'error'; name?: string };
  /** The one-time "tap a place" hint appeared (src/atlas/useSelectHint.ts). */
  select_hint: Record<string, never>;
  link_copy: { outcome: 'copied' | 'manual' };
  /** The tip link was followed (it opens another site). */
  support_click: { via: 'about' | 'prompt' };
  /** The one-time tip card over the map appeared, or "Not now" closed it. */
  support_prompt: { outcome: 'shown' | 'dismissed' };
  /** Every send attempt: `sent`, or `failed` with why (never the text). */
  feedback_submit: {
    outcome: 'sent' | 'failed';
    reason?: 'rate_limited' | 'rejected' | 'server' | 'network';
    rating: string;
    has_message: boolean;
    has_email: boolean;
  };
  timeline_gesture: {
    outcome: 'committed' | 'tap' | 'cancelled' | 'lost_capture';
    pointer: string;
    years_moved: number;
  };
  /**
   * A new press on the timeline replaced one that never ended (which, before
   * the replacement, blocked the timeline until reload). Once per page.
   */
  timeline_press_replaced: { pointer: string; stale_ms: number };
  js_error: { message: string; file: string; line: number; kind: string };
  web_vitals: {
    page_type: PageType;
    lcp_ms?: number;
    inp_ms?: number;
    cls_x1000?: number;
  };
}
export type EventName = keyof Events;
export type PageType = 'year' | 'pa' | 'other';

interface Tracker {
  gtag: (...args: unknown[]) => void;
}

const measurementId = import.meta.env.PUBLIC_GA_FOUR as string | undefined;
const MAX_PENDING = 60;
const MAX_ERRORS = 5;

let tracker: Tracker | undefined;
let pending: Array<[string, EventParams]> = [];
let started = false;
let pageType: PageType = 'other';
let debug = false;
/** An automated browser or an opted-out one: nothing is queued or sent. */
let disabled = false;

/** `origin + pathname`: the camera and place in the query stay out of GA. */
export const cleanLocation = (href: string) => {
  try {
    const url = new URL(href);
    return `${url.origin}${url.pathname}`;
  } catch {
    return href.split(/[?#]/)[0];
  }
};

const send = (name: string, params: EventParams) => {
  if (!measurementId || disabled || typeof window === 'undefined') return;
  // gtag would attach the full URL (camera and place) to every event.
  const full: EventParams = {
    page_location: cleanLocation(window.location.href),
    ...params,
  };
  if (debug) full.debug_mode = true;
  if (tracker) tracker.gtag('event', name, full);
  else if (pending.length < MAX_PENDING) pending.push([name, full]);
};

/** Sends one event from the vocabulary. A no-op without a measurement ID. */
export function track<N extends EventName>(name: N, params: Events[N]) {
  send(name, params as EventParams);
}

/** One page view per page shown (the year pages send one per year). */
export const trackPageview = (year?: number) =>
  track('page_view', {
    page_location: cleanLocation(window.location.href),
    page_title: document.title,
    page_type: pageType,
    year,
  });

/* ---- Real visitors only -------------------------------------------------- */

const AUTOMATION_UA =
  /bot[/;)-]|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|prerender|phantomjs|bingpreview|facebookexternalhit|google-inspectiontool|ptst/i;

/**
 * Browsers no person is driving: crawlers and link previewers that run
 * scripts, headless browsers and test drivers (WebDriver sets
 * `navigator.webdriver`; old headless Chrome reports no languages). GA drops
 * the bots on its own list, but not these.
 */
export const isAutomated = (
  nav: Pick<Navigator, 'userAgent' | 'webdriver' | 'languages'> = navigator,
) =>
  nav.webdriver === true ||
  AUTOMATION_UA.test(nav.userAgent ?? '') ||
  (Array.isArray(nav.languages) && nav.languages.length === 0);

/** Persisted by `?analytics=off`, cleared by `?analytics=on`. */
export const OPT_OUT_KEY = 'historic-borders-analytics';

/**
 * The owner's own browsers (and anyone who prefers it) leave the numbers:
 * open any page once with `?analytics=off`; `?analytics=on` counts it again.
 */
const optedOut = () => {
  const choice = new URLSearchParams(window.location.search).get('analytics');
  try {
    if (choice === 'off') localStorage.setItem(OPT_OUT_KEY, 'off');
    else if (choice === 'on') localStorage.removeItem(OPT_OUT_KEY);
    return localStorage.getItem(OPT_OUT_KEY) === 'off';
  } catch {
    // Storage blocked: the choice holds for this page only.
    return choice === 'off';
  }
};

/* ---- Page visibility ------------------------------------------------------ */

// On the `performance.now()` clock. A background tab loads and draws late, or
// not at all, so its timings say nothing about the site's speed.
let firstHiddenAt = Infinity;
let lastHiddenAt = -Infinity;
let watchingVisibility = false;

const markHidden = (at: number) => {
  firstHiddenAt = Math.min(firstHiddenAt, at);
  lastHiddenAt = Math.max(lastHiddenAt, at);
};

const watchVisibility = () => {
  if (watchingVisibility) return;
  watchingVisibility = true;
  if (document.visibilityState === 'hidden') markHidden(0);
  try {
    // Chromium also reports what happened before this script ran.
    for (const entry of performance.getEntriesByType('visibility-state'))
      if (entry.name === 'hidden') markHidden(entry.startTime);
  } catch {
    // Not supported here.
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') markHidden(performance.now());
    },
    true,
  );
};

/**
 * Whether the page was in the background at any time since `since`
 * (`performance.now()`; 0 is the navigation). Timings that span such a
 * moment are not sent.
 */
export const wasHiddenSince = (since: number) =>
  typeof document !== 'undefined' &&
  (document.visibilityState === 'hidden' || lastHiddenAt >= since);

/** Runs `run` now, or the first time somebody looks at the page. */
const whenVisible = (run: () => void) => {
  if (document.visibilityState !== 'hidden') return run();
  const onChange = () => {
    if (document.visibilityState === 'hidden') return;
    document.removeEventListener('visibilitychange', onChange);
    run();
  };
  document.addEventListener('visibilitychange', onChange);
};

/* ---- Failed loads --------------------------------------------------------- */

/**
 * Why a data file failed to load, as a short fixed vocabulary: `http_404`
 * (any status from 400), `offline`, `network` (no response: connection lost,
 * blocked, DNS), `aborted`, `parse` (not the JSON expected), else the error's
 * name. Never the URL or the message.
 */
export function failureReason(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  const message = String(error instanceof Error ? error.message : error);
  // MapLibre's AJAXError carries the status; from its worker only the
  // message ("AJAXError: Not Found (404): <url>") survives. Our own
  // `fetchJson` says "failed with HTTP 404".
  const status = (error as { status?: unknown } | null)?.status;
  const found = /\((\d{1,3})\)|\bHTTP (\d{3})\b/.exec(message);
  const code =
    typeof status === 'number'
      ? status
      : Number(found?.[1] ?? found?.[2] ?? NaN);
  if (code >= 400) return `http_${code}`;
  if (name === 'AbortError' || /\babort/i.test(message)) return 'aborted';
  if (
    code === 0 ||
    /failed to fetch|load failed|networkerror|network (request|error)/i.test(
      message,
    )
  )
    return typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'offline'
      : 'network';
  if (
    name === 'SyntaxError' ||
    /\bjson\b|unexpected (token|end)/i.test(message)
  )
    return 'parse';
  return /^[A-Za-z]{1,40}$/.test(name) ? name : 'other';
}

/* ---- Script errors ------------------------------------------------------ */

const errorKeys = new Set<string>();

/**
 * Browser noise that says nothing about the app and would use up the five
 * reports a page gets: the benign ResizeObserver notice, and "Script error."
 * (an error in someone else's script, such as an extension, with no detail).
 */
const NOISE = /^(Uncaught )?(ResizeObserver loop|Script error\.?$)/;

/** A short, deduplicated, capped error report: never a stack or a URL query. */
export function reportError(
  kind: string,
  message: unknown,
  file?: string,
  line?: number,
) {
  if (errorKeys.size >= MAX_ERRORS) return;
  const text = String(
    message instanceof Error ? message.message : (message ?? 'unknown'),
  )
    .replace(/https?:\/\/\S+/g, '<url>')
    .slice(0, 100);
  if (NOISE.test(text)) return;
  const name = (file ?? '').split(/[?#]/)[0].split('/').pop() || 'unknown';
  const key = `${kind}|${text}|${name}`;
  if (errorKeys.has(key)) return;
  errorKeys.add(key);
  track('js_error', { message: text, file: name, line: line ?? 0, kind });
}

const watchErrors = () => {
  window.addEventListener('error', (event) =>
    reportError('error', event.message, event.filename, event.lineno),
  );
  window.addEventListener('unhandledrejection', (event) =>
    reportError('rejection', event.reason),
  );
};

/* ---- Core Web Vitals (no library) ---------------------------------------- */

type ShiftEntry = PerformanceEntry & { value: number; hadRecentInput: boolean };
type EventTimingEntry = PerformanceEntry & { interactionId?: number };

/**
 * LCP, CLS (largest 5 s session window) and INP (the slowest interaction,
 * a fair estimate below 50 interactions), sent once when the page is hidden.
 * LCP counts only while the page has never been in the background: a tab
 * opened behind another paints when it is first looked at, minutes later.
 */
const watchVitals = () => {
  if (typeof PerformanceObserver === 'undefined') return;
  let lcp: number | undefined;
  let inp: number | undefined;
  let cls = 0;
  let windowValue = 0;
  let windowStart = 0;
  let windowLast = 0;
  const observe = (type: string, onEntry: (e: PerformanceEntry) => void) => {
    try {
      const observer = new PerformanceObserver((list) =>
        list.getEntries().forEach(onEntry),
      );
      observer.observe({
        type,
        buffered: true,
        ...(type === 'event' ? { durationThreshold: 40 } : {}),
      } as PerformanceObserverInit);
    } catch {
      // Not supported here (Safari has no layout-shift or event timing).
    }
  };
  observe('largest-contentful-paint', (e) => {
    if (e.startTime < firstHiddenAt) lcp = e.startTime;
  });
  observe('layout-shift', (e) => {
    const shift = e as ShiftEntry;
    if (shift.hadRecentInput) return;
    if (
      windowValue &&
      (shift.startTime - windowLast > 1000 ||
        shift.startTime - windowStart > 5000)
    )
      windowValue = 0;
    if (!windowValue) windowStart = shift.startTime;
    windowValue += shift.value;
    windowLast = shift.startTime;
    cls = Math.max(cls, windowValue);
  });
  observe('event', (e) => {
    if (!(e as EventTimingEntry).interactionId) return;
    inp = Math.max(inp ?? 0, e.duration);
  });
  let sent = false;
  const flush = () => {
    if (sent || document.visibilityState !== 'hidden') return;
    sent = true;
    track('web_vitals', {
      page_type: pageType,
      lcp_ms: lcp === undefined ? undefined : Math.round(lcp),
      inp_ms: inp === undefined ? undefined : Math.round(inp),
      cls_x1000: Math.round(cls * 1000),
    });
  };
  document.addEventListener('visibilitychange', flush);
  window.addEventListener('pagehide', flush);
};

/* ---- Start -------------------------------------------------------------- */

/**
 * Starts analytics for this page (idempotent). Error and vitals listeners
 * start at once; the GA script loads when the page is idle and somebody is
 * looking at it. Automated and opted-out browsers get none of it.
 */
export const initAnalytics = (type: PageType) => {
  pageType = type;
  if (started || !measurementId || typeof window === 'undefined') return;
  started = true;
  if (isAutomated() || optedOut()) {
    disabled = true;
    pending = [];
    return;
  }
  debug = new URLSearchParams(window.location.search).has('ga_debug');
  watchVisibility();
  watchErrors();
  watchVitals();
  const load = () =>
    void import('react-ga4')
      .then(({ default: ReactGA }) => {
        ReactGA.initialize(measurementId, {
          testMode: !import.meta.env.PROD,
          gtagOptions: {
            // The app sends its own page views (see above).
            send_page_view: false,
            allow_google_signals: false,
            allow_ad_personalization_signals: false,
          },
        });
        tracker = ReactGA as unknown as Tracker;
        const queued = pending;
        pending = [];
        queued.forEach(([name, params]) =>
          tracker!.gtag('event', name, params),
        );
      })
      .catch(() => {
        pending = [];
      });
  const idle = () =>
    window.requestIdleCallback
      ? window.requestIdleCallback(load, { timeout: 5000 })
      : window.setTimeout(load, 2000);
  // A tab restored or opened in the background is not a visit until it is
  // looked at; its events wait in the queue.
  const start = () => whenVisible(idle);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
};

/** Test helper. */
export const __resetAnalytics = () => {
  tracker = undefined;
  pending = [];
  started = false;
  pageType = 'other';
  debug = false;
  disabled = false;
  firstHiddenAt = Infinity;
  lastHiddenAt = -Infinity;
  errorKeys.clear();
};

/** Test helper: the queue before GA loads. */
export const __pending = () => pending;
