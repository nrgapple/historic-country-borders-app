import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const gtag = vi.fn();
const initialize = vi.fn();
vi.mock('react-ga4', () => ({ default: { initialize, gtag } }));

/** The module reads the measurement ID at import: load it per test. */
async function load(id: string | undefined) {
  vi.resetModules();
  vi.stubEnv('PUBLIC_GA_FOUR', id ?? '');
  const analytics = await import('../analytics');
  analytics.__resetAnalytics();
  return analytics;
}

/** Every event carries the page without its query (camera, place). */
const here = () => `${window.location.origin}/year/1914`;

/** Runs the idle callback that loads GA, then lets the import settle. */
async function loadGa() {
  window.dispatchEvent(new Event('load'));
  await vi.runAllTimersAsync();
  await Promise.resolve();
  await vi.runAllTimersAsync();
}

beforeEach(() => {
  gtag.mockClear();
  initialize.mockClear();
  vi.useFakeTimers();
  // jsdom has no requestIdleCallback: the module falls back to a timeout.
  delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
  window.history.replaceState(
    null,
    '',
    '/year/1914?lng=10&lat=45&zoom=4&place=France',
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setVisibility('visible');
  window.localStorage.clear();
});

/** jsdom never hides the page: stand in for a background tab. */
function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('analytics', () => {
  it('does nothing at all without a measurement ID', async () => {
    const a = await load(undefined);
    a.initAnalytics('year');
    a.track('year_change', {
      year: 1920,
      from_year: 1914,
      method: 'step',
      steps: 1,
    });
    await loadGa();
    expect(initialize).not.toHaveBeenCalled();
    expect(a.__pending()).toEqual([]);
  });

  it('loads GA only when idle, privacy options on, and flushes the queue', async () => {
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    a.track('year_change', {
      year: 1920,
      from_year: 1914,
      method: 'step',
      steps: 1,
    });
    expect(initialize).not.toHaveBeenCalled();
    expect(a.__pending()).toHaveLength(1);

    await loadGa();
    expect(initialize).toHaveBeenCalledWith(
      'G-TEST123',
      expect.objectContaining({
        gtagOptions: {
          send_page_view: false,
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
        },
      }),
    );
    expect(gtag).toHaveBeenCalledWith('event', 'year_change', {
      page_location: here(),
      year: 1920,
      from_year: 1914,
      method: 'step',
      steps: 1,
    });
    // After loading, events go straight to gtag.
    a.track('link_copy', { outcome: 'copied' });
    expect(gtag).toHaveBeenLastCalledWith('event', 'link_copy', {
      page_location: here(),
      outcome: 'copied',
    });
  });

  it('never sends the query string, on any event', async () => {
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    a.track('changes_open', { year: 1914 });
    expect(a.__pending()[0][1].page_location).toBe(here());
    expect(JSON.stringify(a.__pending())).not.toContain('France');
  });

  it('sends page views without the camera or place in the query', async () => {
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    document.title = 'World borders in 1914 AD · Historic Borders';
    a.trackPageview(1914);
    expect(a.__pending()[0]).toEqual([
      'page_view',
      {
        page_location: `${window.location.origin}/year/1914`,
        page_title: 'World borders in 1914 AD · Historic Borders',
        page_type: 'year',
        year: 1914,
      },
    ]);
    expect(
      a.cleanLocation('https://x.test/pa/school-districts?colour=piaa#k'),
    ).toBe('https://x.test/pa/school-districts');
  });

  it('marks events for DebugView with ?ga_debug=1', async () => {
    window.history.replaceState(null, '', '/year/1914?ga_debug=1');
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    a.track('changes_open', { year: 1914 });
    expect(a.__pending()[0][1]).toMatchObject({ debug_mode: true });
  });

  it('reports script errors briefly, deduplicated and capped', async () => {
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    a.reportError(
      'error',
      new Error('Failed to fetch https://example.test/secret?token=1'),
      'https://historicborders.app/_astro/Atlas.abc123.js?v=2',
      42,
    );
    a.reportError(
      'error',
      'Failed to fetch https://example.test/secret?token=1',
      'https://historicborders.app/_astro/Atlas.abc123.js',
      42,
    );
    expect(a.__pending()).toEqual([
      [
        'js_error',
        {
          page_location: here(),
          message: 'Failed to fetch <url>',
          file: 'Atlas.abc123.js',
          line: 42,
          kind: 'error',
        },
      ],
    ]);
    for (let i = 0; i < 10; i++) a.reportError('error', `boom ${i}`);
    expect(a.__pending().filter(([n]) => n === 'js_error')).toHaveLength(5);
    expect(a.__pending()[1][1].message).toBe('boom 0');
    expect(String(a.__pending()[0][1].message).length).toBeLessThanOrEqual(100);
  });

  it('catches uncaught errors and rejections once started', async () => {
    const a = await load('G-TEST123');
    a.initAnalytics('pa');
    window.dispatchEvent(
      new ErrorEvent('error', {
        message: 'x is not a function',
        filename: 'https://historicborders.app/_astro/paMap.1.js',
        lineno: 7,
      }),
    );
    expect(a.__pending()).toContainEqual([
      'js_error',
      {
        page_location: here(),
        message: 'x is not a function',
        file: 'paMap.1.js',
        line: 7,
        kind: 'error',
      },
    ]);
  });

  it('leaves out browser noise so it cannot use up the error reports', async () => {
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    a.reportError(
      'error',
      'ResizeObserver loop completed with undelivered notifications.',
    );
    a.reportError('error', 'ResizeObserver loop limit exceeded');
    a.reportError('error', 'Script error.');
    expect(a.__pending()).toEqual([]);
    a.reportError('error', 'Script error in our own code');
    expect(a.__pending()).toHaveLength(1);
  });

  it('names why a data file failed, never with the URL', async () => {
    const a = await load('G-TEST123');
    const ajax = (status: number, text: string) =>
      Object.assign(
        new Error(
          `AJAXError: ${text} (${status}): https://x.test/data/1914.json`,
        ),
        { status },
      );
    expect(a.failureReason(ajax(404, 'Not Found'))).toBe('http_404');
    expect(a.failureReason(ajax(503, 'Service Unavailable'))).toBe('http_503');
    // From MapLibre's worker only the message survives.
    expect(
      a.failureReason(
        new Error('AJAXError: Not Found (404): https://x.test/a.json'),
      ),
    ).toBe('http_404');
    expect(
      a.failureReason(
        new Error('Request for /data/a.json failed with HTTP 500.'),
      ),
    ).toBe('http_500');
    expect(a.failureReason(ajax(0, 'Failed to fetch'))).toBe('network');
    expect(a.failureReason(new TypeError('Failed to fetch'))).toBe('network');
    expect(a.failureReason(new TypeError('Load failed'))).toBe('network');
    vi.stubGlobal('navigator', { onLine: false });
    expect(a.failureReason(new TypeError('Failed to fetch'))).toBe('offline');
    vi.unstubAllGlobals();
    expect(
      a.failureReason(new DOMException('The user aborted', 'AbortError')),
    ).toBe('aborted');
    expect(a.failureReason(new SyntaxError('Unexpected token < in JSON'))).toBe(
      'parse',
    );
    expect(a.failureReason(new RangeError('too deep'))).toBe('RangeError');
    expect(a.failureReason('boom')).toBe('other');
    expect(a.failureReason(undefined)).toBe('other');
  });

  it('bounds the queue if GA never loads', async () => {
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    for (let i = 0; i < 200; i++) a.track('changes_open', { year: i });
    expect(a.__pending().length).toBeLessThanOrEqual(60);
  });
});

describe('analytics counts real visitors only', () => {
  const nav = (changes: Partial<Navigator>) =>
    ({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
      webdriver: false,
      languages: ['en-US', 'en'],
      ...changes,
    }) as Navigator;

  it('recognises automated browsers, and no ordinary one', async () => {
    const a = await load('G-TEST123');
    expect(a.isAutomated(nav({}))).toBe(false);
    for (const userAgent of [
      // Phones and tablets whose names contain "bot" or "spider"-like words.
      'Mozilla/5.0 (Linux; Android 13; CUBOT NOTE 21) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (X11; CrOS x86_64 16433.41.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
    ])
      expect(a.isAutomated(nav({ userAgent })), userAgent).toBe(false);
    // Test drivers: Playwright, Puppeteer, Selenium.
    expect(a.isAutomated(nav({ webdriver: true }))).toBe(true);
    // Old headless Chrome.
    expect(a.isAutomated(nav({ languages: [] }))).toBe(true);
    for (const userAgent of [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/142.0.0.0 Safari/537.36',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/142.0.0.0 Safari/537.36',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
      'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
      'Mozilla/5.0 (Linux; Android 11; moto g power) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
      'Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    ])
      expect(a.isAutomated(nav({ userAgent })), userAgent).toBe(true);
  });

  it('queues and sends nothing from an automated browser', async () => {
    vi.stubGlobal('navigator', nav({ webdriver: true }));
    const a = await load('G-TEST123');
    a.track('changes_open', { year: 1914 });
    a.initAnalytics('year');
    a.trackPageview(1914);
    a.reportError('error', 'boom');
    await loadGa();
    expect(initialize).not.toHaveBeenCalled();
    expect(gtag).not.toHaveBeenCalled();
    expect(a.__pending()).toEqual([]);
  });

  it('stops counting a browser that opened a page with ?analytics=off, until ?analytics=on', async () => {
    window.history.replaceState(null, '', '/year/1914?analytics=off');
    let a = await load('G-TEST123');
    a.initAnalytics('year');
    a.trackPageview(1914);
    await loadGa();
    expect(initialize).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(a.OPT_OUT_KEY)).toBe('off');

    // Remembered on later visits without the parameter.
    window.history.replaceState(null, '', '/year/1920');
    a = await load('G-TEST123');
    a.initAnalytics('year');
    a.trackPageview(1920);
    await loadGa();
    expect(initialize).not.toHaveBeenCalled();
    expect(a.__pending()).toEqual([]);

    window.history.replaceState(null, '', '/year/1920?analytics=on');
    a = await load('G-TEST123');
    a.initAnalytics('year');
    a.trackPageview(1920);
    await loadGa();
    expect(initialize).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(a.OPT_OUT_KEY)).toBeNull();
  });

  it('waits for somebody to look at a background tab before loading GA', async () => {
    setVisibility('hidden');
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    a.trackPageview(1914);
    await loadGa();
    // A tab restored or opened behind another, never looked at: no visit.
    expect(initialize).not.toHaveBeenCalled();
    expect(a.__pending()).toHaveLength(1);

    setVisibility('visible');
    await vi.runAllTimersAsync();
    await Promise.resolve();
    await vi.runAllTimersAsync();
    expect(initialize).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith(
      'event',
      'page_view',
      expect.objectContaining({ year: 1914 }),
    );
  });

  it('knows when the page was in the background, so those timings are left out', async () => {
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    expect(a.wasHiddenSince(0)).toBe(false);
    vi.spyOn(performance, 'now').mockReturnValue(5000);
    setVisibility('hidden');
    expect(a.wasHiddenSince(0)).toBe(true);
    setVisibility('visible');
    // Hidden at 5 s: a timing that began before then spans it.
    expect(a.wasHiddenSince(0)).toBe(true);
    expect(a.wasHiddenSince(4000)).toBe(true);
    expect(a.wasHiddenSince(6000)).toBe(false);
    vi.restoreAllMocks();
  });

  it('treats a page that started in the background as hidden from the navigation', async () => {
    setVisibility('hidden');
    const a = await load('G-TEST123');
    a.initAnalytics('year');
    setVisibility('visible');
    expect(a.wasHiddenSince(0)).toBe(true);
  });
});
