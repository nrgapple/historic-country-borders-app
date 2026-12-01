import type { LayerSpecification } from 'maplibre-gl';

/**
 * Paint values and the selection's feature-state.
 *
 * MapLibre builds a tile's paint data in its worker. For a paint property
 * whose expression reads `feature-state`, it keeps the expression with the
 * tile and re-evaluates it on the main thread whenever a feature's state
 * changes, with the layer's *current* value. If that value has since been
 * set to one that does not read `feature-state` (a constant, say) and the
 * tile has not been rebuilt yet, MapLibre calls `evaluate` on a constant and
 * throws "this.expression.evaluate is not a function". Tiles of a full year
 * take a while to rebuild on a slow device, and the selection changes in
 * that window (a year change clears it), so this happened to visitors.
 *
 * The rule that avoids it: a paint property that reads `feature-state` in
 * any value a layer can take reads it in every one. `keepStateBinder` wraps
 * a value that does not need the state so that it still reads it.
 */

/** Any feature-state key will do: both branches give the same value. */
const ANY_STATE = ['boolean', ['feature-state', 'selected'], false];

export const dependsOnFeatureState = (value: unknown): boolean =>
  Array.isArray(value) &&
  (value[0] === 'feature-state' || value.some(dependsOnFeatureState));

/** `value`, as an expression MapLibre treats as feature-state dependent. */
export const keepStateBinder = (value: unknown): unknown =>
  dependsOnFeatureState(value) ? value : ['case', ANY_STATE, value, value];

/**
 * `target` with every paint value that one of the `alternatives` (the other
 * themes' lists, same layer ids) makes feature-state dependent made dependent
 * too, so switching between them never changes a property's kind.
 */
export function matchStateDependence<L extends LayerSpecification>(
  target: readonly L[],
  alternatives: ReadonlyArray<readonly LayerSpecification[]>,
): L[] {
  const dependent = new Map<string, Set<string>>();
  for (const list of alternatives)
    for (const layer of list)
      for (const [k, v] of Object.entries(layer.paint ?? {}))
        if (dependsOnFeatureState(v)) {
          const keys = dependent.get(layer.id) ?? new Set<string>();
          keys.add(k);
          dependent.set(layer.id, keys);
        }
  return target.map((layer) => {
    const keys = dependent.get(layer.id);
    const paint = layer.paint as Record<string, unknown> | undefined;
    if (!keys || !paint) return layer;
    const wrapped = Object.entries(paint).filter(
      ([k, v]) => keys.has(k) && !dependsOnFeatureState(v),
    );
    if (!wrapped.length) return layer;
    return {
      ...layer,
      paint: {
        ...paint,
        ...Object.fromEntries(wrapped.map(([k, v]) => [k, keepStateBinder(v)])),
      },
    } as L;
  });
}
