import type { ReactNode } from 'react';
import Dialog from './Dialog';
import Icon from './Icon';
import { useChrome } from '../atlas/hooks';
import { FONT_LICENSES } from '../adapters/glyphs';
import { track } from '../lib/analytics';
import { supportLink } from '../lib/support';

export const REPOSITORY_URL =
  'https://github.com/nrgapple/historic-country-borders-app';

/** Opening paragraph for the world history maps. */
export const HISTORICAL_INTRO = (
  <p className="dialog__lede">
    Historic Borders is a free, open-source atlas for exploring how political
    boundaries have changed. Select any territory to read a short Wikipedia
    summary.
  </p>
);

interface AboutDialogProps {
  /** Page-specific opening paragraph(s). */
  intro?: ReactNode;
  /** Page-specific description of the data on screen. */
  sources: ReactNode;
  /** Keyboard shortcuts relevant to the page. */
  shortcuts?: Array<{ keys: string[]; action: string }>;
  /** Reopens the welcome card on its tour or its release notes. */
  onWelcome?: (view: 'tour' | 'notes') => void;
}

export default function AboutDialog({
  intro = HISTORICAL_INTRO,
  sources,
  shortcuts = [],
  onWelcome,
}: AboutDialogProps) {
  const { overlay, closeOverlay } = useChrome();
  const support = supportLink();

  return (
    <Dialog
      open={overlay === 'about'}
      onClose={closeOverlay}
      title="About this map"
      className="about"
    >
      {intro}

      {onWelcome && (
        <p className="about__welcome">
          New here, or back after a while?{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => onWelcome('tour')}
          >
            Take the tour
          </button>{' '}
          or{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => onWelcome('notes')}
          >
            read what’s new
          </button>
          .
        </p>
      )}

      <section className="about__section">
        <h3>Sources and accuracy</h3>
        {sources}
      </section>

      <section className="about__section">
        <h3>Type</h3>
        {/* Text from docs/FONTS.md, "Licenses and attribution" (T3). */}
        <p>
          Map labels and text use Alegreya, Alegreya SC and Alegreya Sans by
          Huerta Tipográfica, Atkinson Hyperlegible Next by the Braille
          Institute (for projector text and the Modern textbook style), and
          Literata by TypeTogether (Modern textbook). Names in Cherokee,
          Canadian Aboriginal syllabics, Osage and some phonetic letters use
          Noto Sans fonts by the Noto Project Authors. All fonts are used under
          the SIL Open Font License 1.1.
        </p>
        <p className="about__licenses">
          Licenses:{' '}
          {FONT_LICENSES.map((license, i) => (
            <span key={license.href}>
              {i > 0 && ', '}
              <a href={license.href}>{license.font}</a>
            </span>
          ))}
          .
        </p>
      </section>

      {shortcuts.length > 0 && (
        <section className="about__section">
          <h3>Keyboard</h3>
          <dl className="shortcuts">
            {shortcuts.map((shortcut) => (
              <div key={shortcut.action} className="shortcuts__row">
                <dt>
                  {shortcut.keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </dt>
                <dd>{shortcut.action}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section className="about__section">
        <h3>Privacy</h3>
        <p>
          To improve the map, Historic Borders counts visits and which features
          are used with Google Analytics: no names or accounts, no advertising
          features, and nothing you type is sent.
        </p>
      </section>

      {support && (
        <section className="about__section support">
          <h3>Support</h3>
          <div className="support__body">
            <p>
              Historic Borders is free, with no ads and no accounts. If it has
              been useful to you or your class, a small tip helps keep it going.
            </p>
            <a
              className="button support__link"
              href={support.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track('support_click', {})}
            >
              <Icon name="heart" size={16} />
              <span>
                Leave a tip{' '}
                <span className="support__site">on {support.site}</span>
              </span>
            </a>
          </div>
        </section>
      )}

      <section className="about__section">
        <h3>More</h3>
        <ul className="link-list">
          <li>
            <a href="/year/1914">World history map</a>
          </li>
          <li>
            <a href="/">Random year</a>
          </li>
          <li>
            <a href="/pa/school-districts">Pennsylvania school districts map</a>
          </li>
          <li>
            <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
              Source code on GitHub
            </a>
          </li>
          <li>
            <a
              href={`${REPOSITORY_URL}/discussions`}
              target="_blank"
              rel="noreferrer"
            >
              Community discussions
            </a>
          </li>
        </ul>
      </section>
    </Dialog>
  );
}
