import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetStore, actions, InitialYear } from './store';
import {
  SELECT_HINT_KEY,
  SELECT_HINT_MS,
  useSelectHint,
} from './useSelectHint';
import { track } from '../lib/analytics';

vi.mock('../lib/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/analytics')>()),
  track: vi.fn(),
}));

function Probe() {
  return <p data-testid="probe">{useSelectHint() ? 'shown' : 'hidden'}</p>;
}

const mount = (url = '/year/1492') => {
  window.history.replaceState(null, '', url);
  actions.init(1492);
  act(() => actions.setStatus('ready'));
  return render(
    <InitialYear.Provider value={1492}>
      <Probe />
    </InitialYear.Provider>,
  ).getByTestId('probe');
};

/** A year change, drawn. */
const changeYear = (year = 1500) =>
  act(() => {
    actions.setYear(year, 'step');
    actions.setStatus('ready');
  });

const hintEvents = () =>
  vi.mocked(track).mock.calls.filter(([name]) => name === 'select_hint');

describe('useSelectHint', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(track).mockClear();
    window.localStorage.clear();
    __resetStore(1492);
  });
  afterEach(() => {
    vi.useRealTimers();
    __resetStore();
  });

  it('stays hidden until the visitor has changed the year', () => {
    const probe = mount();
    expect(probe).toHaveTextContent('hidden');
    changeYear();
    expect(probe).toHaveTextContent('shown');
    expect(hintEvents()).toHaveLength(1);
  });

  it('waits for the new year to draw', () => {
    const probe = mount();
    act(() => actions.setYear(1500, 'step'));
    expect(probe).toHaveTextContent('hidden');
    act(() => actions.setStatus('ready'));
    expect(probe).toHaveTextContent('shown');
  });

  it('goes after a while and does not come back on this page', () => {
    const probe = mount();
    changeYear();
    act(() => void vi.advanceTimersByTime(SELECT_HINT_MS));
    expect(probe).toHaveTextContent('hidden');
    changeYear(1530);
    expect(probe).toHaveTextContent('hidden');
    expect(hintEvents()).toHaveLength(1);
    // Not learned: a later visit may show it again.
    expect(window.localStorage.getItem(SELECT_HINT_KEY)).toBeNull();
  });

  it('waits behind the welcome and any other overlay', () => {
    const probe = mount();
    act(() => actions.openWelcome('tour'));
    changeYear();
    expect(probe).toHaveTextContent('hidden');
    act(() => actions.closeOverlay());
    expect(probe).toHaveTextContent('shown');
    act(() => actions.openOverlay('settings'));
    expect(probe).toHaveTextContent('hidden');
    act(() => actions.closeOverlay());
    expect(probe).toHaveTextContent('hidden');
  });

  it('goes for good once the visitor selects a territory', () => {
    const probe = mount();
    changeYear();
    act(() => actions.select('Venice', { track: true }));
    expect(probe).toHaveTextContent('hidden');
    expect(window.localStorage.getItem(SELECT_HINT_KEY)).toBe('1');
  });

  it('never shows to a visitor who has selected a territory before', () => {
    window.localStorage.setItem(SELECT_HINT_KEY, '1');
    const probe = mount();
    changeYear();
    expect(probe).toHaveTextContent('hidden');
    expect(hintEvents()).toHaveLength(0);
  });

  it('does not count the place of a shared link as a selection', () => {
    const probe = mount('/year/1492?place=Venice');
    expect(window.localStorage.getItem(SELECT_HINT_KEY)).toBeNull();
    changeYear();
    // The panel is open: no hint over it.
    expect(probe).toHaveTextContent('hidden');
    act(() => actions.select(null));
    expect(probe).toHaveTextContent('shown');
  });

  it('is not shown in focus mode', () => {
    const probe = mount();
    act(() => actions.toggleFocusMode());
    changeYear();
    expect(probe).toHaveTextContent('hidden');
    act(() => actions.toggleFocusMode());
    expect(probe).toHaveTextContent('shown');
  });

  it('is not shown where the map cannot be drawn', () => {
    const probe = mount();
    act(() => actions.setWebgl(false));
    changeYear();
    expect(probe).toHaveTextContent('hidden');
  });
});
