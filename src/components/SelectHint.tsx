import './SelectHint.css';

/** True on a device whose main pointer is a finger. */
const isTouch = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(hover: none)').matches ?? false);

/**
 * "Tap a place on the map to read about it" (src/atlas/useSelectHint.ts
 * decides when). Taps pass through it to the map underneath.
 */
export default function SelectHint() {
  return (
    <p className="select-hint">
      {isTouch() ? 'Tap' : 'Click'} a place on the map to read about it
    </p>
  );
}
