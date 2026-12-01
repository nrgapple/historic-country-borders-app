import { describe, expect, it } from 'vitest';
import { dependsOnFeatureState } from '../../lib/featureStatePaint';
import { Fader, hiddenValue, type FadeMap } from './fader';

const SELECTED = ['boolean', ['feature-state', 'selected'], false];
const SELECTED_LINE = ['case', SELECTED, 1, 0];

/** A map that records what the fader sets, like MapLibre's paint store. */
function fakeMap(paint: Record<string, unknown>) {
  const sets: Array<[string, unknown]> = [];
  const map: FadeMap = {
    getLayer: (id) => (id === 'missing' ? undefined : {}),
    getPaintProperty: (id, k) => paint[`${id}|${k}`],
    setPaintProperty: (id, k, v) => {
      paint[`${id}|${k}`] = v;
      sets.push([`${id}|${k}`, v]);
    },
  };
  return { map, paint, sets };
}

describe('border animation fader', () => {
  it('hides a plain opacity with 0 and puts the style’s value back', () => {
    const { map, paint } = fakeMap({ 'border|line-opacity': 0.72 });
    const fader = new Fader(map, [{ id: 'border', prop: 'line-opacity' }]);
    fader.hide(160);
    expect(paint['border|line-opacity']).toBe(0);
    expect(paint['border|line-opacity-transition']).toEqual({
      duration: 160,
      delay: 0,
    });
    fader.restore(260);
    expect(paint['border|line-opacity']).toBe(0.72);
    fader.clearTransitions();
    expect(paint['border|line-opacity-transition']).toBeUndefined();
  });

  it('keeps a selection-dependent opacity dependent while hidden', () => {
    // A constant here made MapLibre throw "this.expression.evaluate is not a
    // function" when the year change cleared the selection's feature-state
    // before the tiles were rebuilt.
    const { map, paint } = fakeMap({
      'selected-line|line-opacity': SELECTED_LINE,
    });
    const fader = new Fader(map, [
      { id: 'selected-line', prop: 'line-opacity' },
    ]);
    fader.hide(160);
    const hidden = paint['selected-line|line-opacity'];
    expect(dependsOnFeatureState(hidden)).toBe(true);
    expect(hidden).toEqual(['case', SELECTED, 0, 0]);
    fader.restore(0);
    expect(paint['selected-line|line-opacity']).toEqual(SELECTED_LINE);
  });

  it('re-hides after the controller re-applied the theme, keeping the saved value', () => {
    const { map, paint } = fakeMap({
      'selected-line|line-opacity': SELECTED_LINE,
      'labels|text-opacity': undefined,
    });
    const fader = new Fader(map, [
      { id: 'selected-line', prop: 'line-opacity' },
      { id: 'labels', prop: 'text-opacity' },
      { id: 'missing', prop: 'line-opacity' },
    ]);
    fader.hide(160);
    // Hiding twice must not save the hidden value as the style's.
    fader.hide(0);
    // The theme's values are back (applyDynamic), in the other theme's form.
    const other = ['case', SELECTED, 1, 0.7];
    paint['selected-line|line-opacity'] = other;
    paint['labels|text-opacity'] = 0.9;
    fader.hide(0);
    expect(dependsOnFeatureState(paint['selected-line|line-opacity'])).toBe(
      true,
    );
    expect(paint['labels|text-opacity']).toBe(0);
    fader.restore(260);
    expect(paint['selected-line|line-opacity']).toEqual(other);
    expect(paint['labels|text-opacity']).toBe(0.9);
    expect(paint['missing|line-opacity']).toBeUndefined();
  });

  it('gives every kind of value a zero of the same kind', () => {
    expect(hiddenValue(undefined)).toBe(0);
    expect(hiddenValue(0.5)).toBe(0);
    expect(hiddenValue(['case', ['==', ['get', 'd'], 1], 0.35, 0.5])).toBe(0);
    expect(dependsOnFeatureState(hiddenValue(SELECTED_LINE))).toBe(true);
  });
});
