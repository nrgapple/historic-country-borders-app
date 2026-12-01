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

/**
 * One collapsed topic of About. The topics share a `name`, so opening one
 * closes the others and the dialog stays short.
 */
function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="about__section" name="about-topic">
      <summary>
        <h3>{title}</h3>
        <Icon name="chevronDown" size={16} />
      </summary>
      <div className="about__content">{children}</div>
    </details>
  );
}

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
      footer={
        support && (
          <div className="support">
            <p className="support__text">
              <span className="support__long">
                Historic Borders is free, with no ads. Tips help keep it going.
              </span>
              <span className="support__short">Free, with no ads.</span>
            </p>
            <a
              className="button support__link"
              href={support.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track('support_click', { via: 'about' })}
            >
              <Icon name="heart" size={16} />
              <span>
                Leave a tip
                <span className="support__site"> on {support.site}</span>
              </span>
            </a>
          </div>
        )
      }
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

      <div className="about__topics">
        <Topic title="Sources and accuracy">{sources}</Topic>

        {shortcuts.length > 0 && (
          <Topic title="Keyboard shortcuts">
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
          </Topic>
        )}

        <Topic title="Privacy">
          <p>
            To improve the map, Historic Borders counts visits and which
            features are used with Google Analytics: no names or accounts, no
            advertising features, and nothing you type is sent.
          </p>
        </Topic>

        <Topic title="Fonts">
          {/* Text from docs/FONTS.md, "Licenses and attribution" (T3). */}
          <p>
            Map labels and text use Alegreya, Alegreya SC and Alegreya Sans by
            Huerta Tipográfica, Atkinson Hyperlegible Next by the Braille
            Institute (for projector text and the Modern textbook style), and
            Literata by TypeTogether (Modern textbook). Names in Cherokee,
            Canadian Aboriginal syllabics, Osage and some phonetic letters use
            Noto Sans fonts by the Noto Project Authors. All fonts are used
            under the SIL Open Font License 1.1.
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
        </Topic>

        <Topic title="More maps and links">
          <ul className="link-list">
            <li>
              <a href="/year/1914">World history map</a>
            </li>
            <li>
              <a href="/">Random year</a>
            </li>
            <li>
              <a href="/pa/school-districts">
                Pennsylvania school districts map
              </a>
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
        </Topic>
      </div>
    </Dialog>
  );
}
