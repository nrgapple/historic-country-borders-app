import { beforeEach, describe, expect, it } from 'vitest';
import {
  SUPPORT_KEY,
  recordSupportVisit,
  rememberSupportAsked,
} from '../supportPrompt';

const day = (d: number, hour = 9) => new Date(2026, 10, d, hour);

beforeEach(() => window.localStorage.clear());

describe('recordSupportVisit', () => {
  it('is due on the third day, not the third page load', () => {
    const storage = window.localStorage;
    expect(recordSupportVisit(storage, day(1))).toBe(false);
    expect(recordSupportVisit(storage, day(1, 14))).toBe(false);
    expect(recordSupportVisit(storage, day(1, 23))).toBe(false);
    expect(recordSupportVisit(storage, day(2))).toBe(false);
    expect(recordSupportVisit(storage, day(9))).toBe(true);
    // Still due later that day and on later days, until it has been shown.
    expect(recordSupportVisit(storage, day(9, 15))).toBe(true);
    expect(recordSupportVisit(storage, day(20))).toBe(true);
  });

  it('is never due again once the card has been shown', () => {
    const storage = window.localStorage;
    [1, 2, 3].forEach((d) => recordSupportVisit(storage, day(d)));
    expect(rememberSupportAsked(storage, day(3))).toBe(true);
    expect(recordSupportVisit(storage, day(3, 12))).toBe(false);
    expect(recordSupportVisit(storage, day(30))).toBe(false);
  });

  it('starts over from a malformed value', () => {
    const storage = window.localStorage;
    for (const bad of ['{', 'null', '"x"', '{"days":"3","last":"x"}']) {
      storage.setItem(SUPPORT_KEY, bad);
      expect(recordSupportVisit(storage, day(1))).toBe(false);
      expect(JSON.parse(storage.getItem(SUPPORT_KEY)!)).toMatchObject({
        days: 1,
      });
    }
  });

  it('is never due when the browser cannot remember', () => {
    expect(recordSupportVisit(null, day(1))).toBe(false);
    const refusing = {
      getItem: () => JSON.stringify({ days: 5, last: '2026-01-01' }),
      setItem: () => {
        throw new Error('quota');
      },
    } as unknown as Storage;
    expect(recordSupportVisit(refusing, day(1))).toBe(false);
    expect(rememberSupportAsked(refusing, day(1))).toBe(false);
    expect(rememberSupportAsked(null)).toBe(false);
  });
});
