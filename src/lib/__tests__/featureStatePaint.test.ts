import { describe, expect, it } from 'vitest';
import {
  expression,
  type StylePropertySpecification,
} from '@maplibre/maplibre-gl-style-spec';
import type { LayerSpecification } from 'maplibre-gl';
import {
  dependsOnFeatureState,
  keepStateBinder,
  matchStateDependence,
} from '../featureStatePaint';

const SELECTED = ['boolean', ['feature-state', 'selected'], false];
const opacity = {
  type: 'number',
  'property-type': 'data-driven',
  expression: {
    interpolated: true,
    parameters: ['zoom', 'feature', 'feature-state'],
  },
  default: 1,
} as unknown as StylePropertySpecification;

describe('feature-state paint values', () => {
  it('finds feature-state anywhere in an expression', () => {
    expect(dependsOnFeatureState(0.5)).toBe(false);
    expect(dependsOnFeatureState('#fff')).toBe(false);
    expect(dependsOnFeatureState(['get', 'c'])).toBe(false);
    expect(dependsOnFeatureState(['case', SELECTED, 1, 0])).toBe(true);
    expect(
      dependsOnFeatureState(['*', 2, ['case', ['!', SELECTED], 1, 0]]),
    ).toBe(true);
  });

  it('wraps a value so MapLibre re-evaluates it per feature-state, unchanged', () => {
    const wrapped = keepStateBinder(0.92);
    const parsed = expression.createPropertyExpression(
      wrapped,
      'fill-opacity',
      opacity,
    );
    expect(parsed.result).toBe('success');
    if (parsed.result !== 'success') return;
    // "source": built per feature in the tile, not folded into a constant.
    expect(parsed.value.kind).toBe('source');
    expect(
      (parsed.value as { isStateDependent: boolean }).isStateDependent,
    ).toBe(true);
    for (const selected of [true, false])
      expect(
        (
          parsed.value as {
            evaluate(g: { zoom: number }, f: unknown, s: unknown): unknown;
          }
        ).evaluate({ zoom: 3 }, { properties: {} }, { selected }),
      ).toBe(0.92);
    // Already dependent: left as it is.
    const own = ['case', SELECTED, 1, 0];
    expect(keepStateBinder(own)).toBe(own);
  });

  it('aligns a layer list with the other theme’s, touching nothing else', () => {
    const a = [
      {
        id: 'fill',
        type: 'fill',
        source: 's',
        paint: { 'fill-opacity': 0.92, 'fill-color': '#fff' },
      },
      { id: 'line', type: 'line', source: 's', paint: { 'line-width': 2 } },
      { id: 'bg', type: 'background' },
    ] as LayerSpecification[];
    const b = [
      {
        id: 'fill',
        type: 'fill',
        source: 's',
        paint: { 'fill-opacity': ['case', SELECTED, 1, 0.6] },
      },
      { id: 'line', type: 'line', source: 's', paint: { 'line-width': 1 } },
      { id: 'bg', type: 'background' },
    ] as LayerSpecification[];
    const out = matchStateDependence(a, [b]);
    expect(out[0].paint).toEqual({
      'fill-opacity': ['case', SELECTED, 0.92, 0.92],
      'fill-color': '#fff',
    });
    // Untouched layers are the same objects; the input is not mutated.
    expect(out[1]).toBe(a[1]);
    expect(out[2]).toBe(a[2]);
    expect(a[0].paint).toEqual({ 'fill-opacity': 0.92, 'fill-color': '#fff' });
    expect(matchStateDependence(b, [a])).toEqual(b);
  });
});
