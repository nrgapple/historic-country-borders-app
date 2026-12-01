import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon';
import { track } from '../lib/analytics';
import { supportLink } from '../lib/support';
import {
  getSupportStorage,
  recordSupportVisit,
  rememberSupportAsked,
} from '../lib/supportPrompt';
import './SupportPrompt.css';

/** The visitor gets this long with the map before the card appears. */
export const SUPPORT_PROMPT_DELAY_MS = 20_000;

interface SupportPromptProps {
  /** Something else has the visitor's attention (a dialog, the welcome). */
  hold?: boolean;
}

/**
 * A small card over the map asking a returning visitor for a tip, once per
 * device (src/lib/supportPrompt.ts). It never takes focus or blocks the map,
 * and both answers close it for good.
 */
export default function SupportPrompt({ hold = false }: SupportPromptProps) {
  const support = useMemo(() => supportLink(), []);
  const [phase, setPhase] = useState<'idle' | 'due' | 'open' | 'done'>('idle');

  useEffect(() => {
    if (support && recordSupportVisit(getSupportStorage())) setPhase('due');
  }, [support]);

  useEffect(() => {
    if (phase !== 'due' || hold) return;
    const timer = window.setTimeout(() => {
      // Asked is recorded first: a card that cannot be remembered is not shown.
      if (!rememberSupportAsked(getSupportStorage())) {
        setPhase('done');
        return;
      }
      setPhase('open');
      track('support_prompt', { outcome: 'shown' });
    }, SUPPORT_PROMPT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [phase, hold]);

  if (!support || phase !== 'open' || hold) return null;

  return (
    <aside className="support-prompt" aria-label="Support Historic Borders">
      <h2 className="support-prompt__title">Glad you’re back</h2>
      <p className="support-prompt__text">
        Historic Borders is free, with no ads. If it’s been useful, a small tip
        helps keep it going.
      </p>
      <div className="support-prompt__actions">
        <a
          className="button support__link"
          href={support.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            track('support_click', { via: 'prompt' });
            setPhase('done');
          }}
        >
          <Icon name="heart" size={16} />
          <span>
            Leave a tip
            <span className="support__site"> on {support.site}</span>
          </span>
        </a>
        <button
          type="button"
          className="text-button support-prompt__dismiss"
          onClick={() => {
            track('support_prompt', { outcome: 'dismissed' });
            setPhase('done');
          }}
        >
          Not now
        </button>
      </div>
    </aside>
  );
}
