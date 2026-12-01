import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SupportPrompt, { SUPPORT_PROMPT_DELAY_MS } from '../SupportPrompt';
import { SUPPORT_KEY } from '../../lib/supportPrompt';
import { track } from '../../lib/analytics';
vi.mock('../../lib/analytics', () => ({ track: vi.fn() }));

const TIP = 'https://ko-fi.com/example';
/** Two earlier days are on record, so this page load is the third. */
const twoEarlierDays = () =>
  window.localStorage.setItem(
    SUPPORT_KEY,
    JSON.stringify({ days: 2, last: '2020-01-02' }),
  );
const stored = () =>
  JSON.parse(window.localStorage.getItem(SUPPORT_KEY) ?? 'null');
const wait = (ms = SUPPORT_PROMPT_DELAY_MS) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
const card = () => screen.queryByRole('complementary');

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  vi.mocked(track).mockClear();
  vi.stubEnv('PUBLIC_SUPPORT_URL', TIP);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('SupportPrompt', () => {
  it('stays away on a first and a second visit', () => {
    render(<SupportPrompt />);
    wait(SUPPORT_PROMPT_DELAY_MS * 3);
    expect(card()).toBeNull();
    expect(stored()).toMatchObject({ days: 1 });
    expect(track).not.toHaveBeenCalled();
  });

  it('appears on the third day, after a while, without taking focus', () => {
    twoEarlierDays();
    render(<SupportPrompt />);
    wait(SUPPORT_PROMPT_DELAY_MS - 1);
    expect(card()).toBeNull();
    wait(1);
    expect(card()).toHaveAccessibleName('Support Historic Borders');
    expect(screen.getByText(/free, with no ads/)).toBeInTheDocument();
    expect(card()).not.toContainElement(document.activeElement as HTMLElement);
    expect(track).toHaveBeenCalledWith('support_prompt', { outcome: 'shown' });
    // Asked is on record as soon as it shows, before any answer.
    expect(stored().asked).toEqual(expect.any(String));
  });

  it('is shown once per device', () => {
    twoEarlierDays();
    const first = render(<SupportPrompt />);
    wait();
    expect(card()).not.toBeNull();
    first.unmount();
    render(<SupportPrompt />);
    wait(SUPPORT_PROMPT_DELAY_MS * 3);
    expect(card()).toBeNull();
  });

  it('closes for good on "Not now"', () => {
    twoEarlierDays();
    render(<SupportPrompt />);
    wait();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(card()).toBeNull();
    expect(track).toHaveBeenLastCalledWith('support_prompt', {
      outcome: 'dismissed',
    });
  });

  it('opens the tip page in a new tab, counts the click and closes', () => {
    twoEarlierDays();
    render(<SupportPrompt />);
    wait();
    const link = screen.getByRole('link', { name: 'Leave a tip on Ko-fi' });
    expect(link).toHaveAttribute('href', TIP);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    expect(track).toHaveBeenLastCalledWith('support_click', { via: 'prompt' });
    expect(card()).toBeNull();
  });

  it('waits while something else is open, then takes its time again', () => {
    twoEarlierDays();
    const view = render(<SupportPrompt hold />);
    wait(SUPPORT_PROMPT_DELAY_MS * 3);
    expect(card()).toBeNull();
    expect(stored().asked).toBeUndefined();
    view.rerender(<SupportPrompt hold={false} />);
    wait(SUPPORT_PROMPT_DELAY_MS - 1);
    expect(card()).toBeNull();
    wait(1);
    expect(card()).not.toBeNull();
    // A dialog opened over it hides it; closing the dialog brings it back.
    view.rerender(<SupportPrompt hold />);
    expect(card()).toBeNull();
    view.rerender(<SupportPrompt hold={false} />);
    expect(card()).not.toBeNull();
  });

  it('does nothing without a support link', () => {
    vi.stubEnv('PUBLIC_SUPPORT_URL', '');
    twoEarlierDays();
    render(<SupportPrompt />);
    wait(SUPPORT_PROMPT_DELAY_MS * 3);
    expect(card()).toBeNull();
    // No link, no counting.
    expect(stored()).toEqual({ days: 2, last: '2020-01-02' });
  });

  it('is not shown when the browser cannot remember it was', () => {
    twoEarlierDays();
    render(<SupportPrompt />);
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('quota');
      });
    wait();
    setItem.mockRestore();
    expect(card()).toBeNull();
    expect(track).not.toHaveBeenCalled();
  });
});
