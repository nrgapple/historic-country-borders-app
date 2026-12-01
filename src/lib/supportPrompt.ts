import { getWelcomeStorage } from './welcome';

/**
 * When to show the one-time "leave a tip" card over the map
 * (docs/product/DECISIONS.md, "No advertising; an optional tip link").
 *
 * A visit is a calendar day on this device, so reloads and a class's
 * periods on one day count once. The card is due on the third such day and
 * is shown once ever: it is recorded as asked the moment it appears, before
 * any answer. The count stays in localStorage and is never sent anywhere.
 * Every storage call is guarded: when the browser cannot remember (storage
 * blocked, private mode, full quota) the card is never shown, so it cannot
 * come back on every page load.
 */
export const SUPPORT_KEY = 'historic-borders-support';
/** Days with a visit before the card is due. */
export const SUPPORT_VISIT_DAYS = 3;

interface SupportState {
  /** Days with a visit so far. */
  days: number;
  /** The last counted day, local time, `YYYY-MM-DD`. */
  last: string;
  /** When the card was shown (ISO); it is never shown again. */
  asked?: string;
}

export const getSupportStorage = getWelcomeStorage;

const localDay = (now: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const read = (storage: Storage): SupportState => {
  const fresh: SupportState = { days: 0, last: '' };
  try {
    const raw = storage.getItem(SUPPORT_KEY);
    if (!raw) return fresh;
    const value = JSON.parse(raw) as Partial<SupportState> | null;
    if (
      !value ||
      typeof value.days !== 'number' ||
      !Number.isFinite(value.days) ||
      typeof value.last !== 'string'
    )
      return fresh;
    return {
      days: Math.max(0, Math.floor(value.days)),
      last: value.last,
      asked: typeof value.asked === 'string' ? value.asked : undefined,
    };
  } catch {
    return fresh;
  }
};

const write = (storage: Storage, state: SupportState): boolean => {
  try {
    storage.setItem(SUPPORT_KEY, JSON.stringify(state));
    return storage.getItem(SUPPORT_KEY) !== null;
  } catch {
    return false;
  }
};

/**
 * Counts today's visit (once per day) and reports whether the card is due:
 * the third day or later, and never asked before.
 */
export const recordSupportVisit = (
  storage: Storage | null,
  now: Date = new Date(),
): boolean => {
  if (!storage) return false;
  const state = read(storage);
  const today = localDay(now);
  if (state.last !== today) {
    state.days += 1;
    state.last = today;
    if (!write(storage, state)) return false;
  }
  return !state.asked && state.days >= SUPPORT_VISIT_DAYS;
};

/** Records that the card was shown. Returns false when storage refused it. */
export const rememberSupportAsked = (
  storage: Storage | null,
  now: Date = new Date(),
): boolean => {
  if (!storage) return false;
  return write(storage, { ...read(storage), asked: now.toISOString() });
};
