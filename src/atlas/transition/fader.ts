import {
  dependsOnFeatureState,
  keepStateBinder,
} from '../../lib/featureStatePaint';

/** A paint property the animation hides: an opacity of a line or a label. */
export type Fade = { id: string; prop: string };

/** The part of a MapLibre map the fader uses. */
export interface FadeMap {
  getLayer(id: string): unknown;
  getPaintProperty(id: string, k: string): unknown;
  setPaintProperty(id: string, k: string, v: unknown): void;
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The hidden value for a property whose style value is `value`: 0, as an
 * expression that still reads the selection's feature-state when the style's
 * own value does (featureStatePaint.ts has why a plain 0 there made MapLibre
 * throw when the year change cleared the selection).
 */
export const hiddenValue = (value: unknown): unknown =>
  dependsOnFeatureState(value) ? keepStateBinder(0) : 0;

/**
 * Hides paint properties with MapLibre's own paint transitions and puts the
 * style's values back afterwards. Only opacity properties that the style
 * either leaves unset or that `reassert` re-hides after the controller
 * re-applies the theme.
 */
export class Fader {
  /** The style's values, to put back. */
  private saved = new Map<string, unknown>();
  /** What each property was hidden with. */
  private hidden = new Map<string, unknown>();
  constructor(
    private map: FadeMap,
    private fades: Fade[],
  ) {}

  private set(fade: Fade, value: unknown, duration: number) {
    if (!this.map.getLayer(fade.id)) return;
    this.map.setPaintProperty(fade.id, `${fade.prop}-transition`, {
      duration,
      delay: 0,
    });
    this.map.setPaintProperty(fade.id, fade.prop, value);
  }

  hide(duration: number) {
    for (const fade of this.fades) {
      if (!this.map.getLayer(fade.id)) continue;
      const key = `${fade.id}|${fade.prop}`;
      const current = this.map.getPaintProperty(fade.id, fade.prop);
      // Still hidden from an earlier call: the saved value is the style's.
      const stillHidden =
        this.saved.has(key) && same(current, this.hidden.get(key));
      if (!stillHidden) this.saved.set(key, current);
      const zero = hiddenValue(this.saved.get(key));
      this.hidden.set(key, zero);
      this.set(fade, zero, duration);
    }
  }

  restore(duration: number) {
    for (const fade of this.fades) {
      const key = `${fade.id}|${fade.prop}`;
      if (this.saved.has(key)) this.set(fade, this.saved.get(key), duration);
    }
    this.saved.clear();
    this.hidden.clear();
  }

  /** Drops the transition overrides once the fade-in is over. */
  clearTransitions() {
    for (const fade of this.fades)
      if (this.map.getLayer(fade.id))
        this.map.setPaintProperty(
          fade.id,
          `${fade.prop}-transition`,
          undefined,
        );
  }
}
