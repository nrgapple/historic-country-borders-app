/**
 * The optional tip link, shown at the foot of About and once to returning
 * visitors (docs/product/DECISIONS.md, "No advertising; an optional tip
 * link").
 *
 * `PUBLIC_SUPPORT_URL` is baked into the static bundle. Without it, or with
 * anything but an https URL, neither appears. It is a plain
 * link: no third-party script, embed or image is loaded.
 */
export interface SupportLink {
  href: string;
  /** Where the link leads, as visitors know it: "Ko-fi", else the host. */
  site: string;
}

const SITE_NAMES: Record<string, string> = {
  'ko-fi.com': 'Ko-fi',
};

export function supportLink(
  raw: string | undefined = import.meta.env.PUBLIC_SUPPORT_URL,
): SupportLink | null {
  if (!raw?.trim()) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^www\./, '');
  return { href: url.href, site: SITE_NAMES[host] ?? host };
}
