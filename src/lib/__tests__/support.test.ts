import { afterEach, describe, expect, it, vi } from 'vitest';
import { supportLink } from '../support';

afterEach(() => vi.unstubAllEnvs());

describe('supportLink', () => {
  it('is off without a URL', () => {
    expect(supportLink(undefined)).toBeNull();
    expect(supportLink('')).toBeNull();
    expect(supportLink('   ')).toBeNull();
  });

  it('names Ko-fi and keeps the page', () => {
    expect(supportLink(' https://ko-fi.com/example ')).toEqual({
      href: 'https://ko-fi.com/example',
      site: 'Ko-fi',
    });
    expect(supportLink('https://www.ko-fi.com/example')?.site).toBe('Ko-fi');
  });

  it('falls back to the host for another site', () => {
    expect(supportLink('https://www.example.org/tip')?.site).toBe(
      'example.org',
    );
  });

  it('accepts only https URLs', () => {
    expect(supportLink('http://ko-fi.com/example')).toBeNull();
    expect(supportLink('javascript:alert(1)')).toBeNull();
    expect(supportLink('ko-fi.com/example')).toBeNull();
  });

  it('reads the build variable by default', () => {
    expect(supportLink()).toBeNull();
    vi.stubEnv('PUBLIC_SUPPORT_URL', 'https://ko-fi.com/example');
    expect(supportLink()?.href).toBe('https://ko-fi.com/example');
  });
});
