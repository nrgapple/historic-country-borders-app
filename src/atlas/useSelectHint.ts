import { useEffect, useRef, useState } from 'react';
import { track } from '../lib/analytics';
import { getWelcomeStorage } from '../lib/welcome';
import { useAtlas } from './store';

/**
 * A short hint that a territory can be selected.
 *
 * In the first two weeks of analytics, half of the visitors who changed the
 * year never selected a territory, and almost everyone who selected one read
 * its summary. Nothing on the page said that the map can be tapped.
 *
 * - It appears once per page load, after the visitor's first year change has
 *   drawn, for `SELECT_HINT_MS`.
 * - Never over an overlay (the welcome included), a place panel or focus mode;
 *   it waits for the overlay to close, and goes when one opens.
 * - A visitor who selects a territory, from the map or the finder, has learned
 *   it: that is remembered under `SELECT_HINT_KEY` and the hint stays away. A
 *   place that came with a shared link does not count.
 *
 * Returns whether the hint is showing.
 */
export const SELECT_HINT_KEY = 'historic-borders-hint:select';
export const SELECT_HINT_MS = 10_000;

const hasLearned = () => {
  try {
    return getWelcomeStorage()?.getItem(SELECT_HINT_KEY) === '1';
  } catch {
    return false;
  }
};

const rememberLearned = () => {
  try {
    getWelcomeStorage()?.setItem(SELECT_HINT_KEY, '1');
  } catch {
    // Blocked storage: the hint may show again on a later visit.
  }
};

type Phase = 'waiting' | 'showing' | 'done';

export function useSelectHint() {
  const year = useAtlas((s) => s.year);
  const place = useAtlas((s) => s.place);
  const status = useAtlas((s) => s.status);
  const overlay = useAtlas((s) => s.overlay);
  const focusMode = useAtlas((s) => s.focusMode);
  const webgl = useAtlas((s) => s.webgl);
  const [phase, setPhase] = useState<Phase>('waiting');
  const firstYear = useRef(year);
  const moved = useRef(false);
  const lastPlace = useRef(place);

  // A selection made on this page teaches what the hint would.
  useEffect(() => {
    if (place === lastPlace.current) return;
    lastPlace.current = place;
    if (!place) return;
    rememberLearned();
    setPhase('done');
  }, [place]);

  useEffect(() => {
    if (year !== firstYear.current) moved.current = true;
    if (phase !== 'waiting' || !moved.current) return;
    if (status !== 'ready' || place || overlay !== null || focusMode || !webgl)
      return;
    if (hasLearned()) {
      setPhase('done');
      return;
    }
    setPhase('showing');
    track('select_hint', {});
  }, [phase, year, status, place, overlay, focusMode, webgl]);

  useEffect(() => {
    if (phase !== 'showing') return;
    if (overlay !== null || focusMode) {
      setPhase('done');
      return;
    }
    const timer = setTimeout(() => setPhase('done'), SELECT_HINT_MS);
    return () => clearTimeout(timer);
  }, [phase, overlay, focusMode]);

  return phase === 'showing';
}
