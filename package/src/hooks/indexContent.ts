import type {
  PointCoordinates,
  PointFeature,
  PointProps,
} from '../geojson/types'
import type { ClusterPropertyConfig } from '../engine/types'
import { getNumericProperty } from '../utils/clusterProperties'

/** Extra per-feature equality a caller can require on top of the index content. */
export type SameFeature<
  P extends PointProps,
  Coordinates extends PointCoordinates,
> = (
  previous: PointFeature<P, Coordinates>,
  next: PointFeature<P, Coordinates>
) => boolean

/**
 * Whether two point arrays would build the same native cluster index: the same
 * coordinates in the same order and, for each `clusterProperties` source, the
 * same aggregated input. Other properties do not reach the engine, so arrays
 * that differ only there can share one index.
 *
 * Compares with `Object.is`, so a `NaN` coordinate equals itself.
 */
export function hasSameIndexContent<
  P extends PointProps,
  Coordinates extends PointCoordinates,
>(
  previous: ReadonlyArray<PointFeature<P, Coordinates>>,
  next: ReadonlyArray<PointFeature<P, Coordinates>>,
  clusterProperties: ClusterPropertyConfig[],
  isSameFeature?: SameFeature<P, Coordinates>
): boolean {
  if (previous === next) {
    return true
  }
  if (previous.length !== next.length) {
    return false
  }

  for (let i = 0; i < next.length; i++) {
    const a = previous[i]!
    const b = next[i]!
    if (a === b) {
      continue
    }

    const [aLongitude, aLatitude] = a.geometry.coordinates
    const [bLongitude, bLatitude] = b.geometry.coordinates
    if (
      !Object.is(aLongitude, bLongitude) ||
      !Object.is(aLatitude, bLatitude)
    ) {
      return false
    }

    for (const config of clusterProperties) {
      const aValue = getNumericProperty(a.properties, config.source)
      const bValue = getNumericProperty(b.properties, config.source)
      if (!Object.is(aValue, bValue)) {
        return false
      }
    }

    if (isSameFeature != null && !isSameFeature(a, b)) {
      return false
    }
  }

  return true
}

/**
 * The last array {@linkcode hasSameIndexContentAs} found equal to an index
 * input. Any render may write it, also one that React throws away: that the
 * two arrays have the same content stays true either way.
 */
export interface SameContentCache<
  P extends PointProps,
  Coordinates extends PointCoordinates,
> {
  /** The input `latest` was compared for. */
  input: object | null
  latest: ReadonlyArray<PointFeature<P, Coordinates>>
}

export function createSameContentCache<
  P extends PointProps,
  Coordinates extends PointCoordinates,
>(): SameContentCache<P, Coordinates> {
  return { input: null, latest: [] }
}

/**
 * {@linkcode hasSameIndexContent} of `input.indexed` and `next`, compared
 * through the last array found equal to it. Updates that replace a few points
 * share the rest with the array before them, not with the first one, from
 * which more and more points differ in identity.
 *
 * @param input - Pass a new object whenever `clusterProperties` change: they
 *   decide which arrays are equal.
 */
export function hasSameIndexContentAs<
  P extends PointProps,
  Coordinates extends PointCoordinates,
>(
  cache: SameContentCache<P, Coordinates>,
  input: { indexed: ReadonlyArray<PointFeature<P, Coordinates>> },
  next: ReadonlyArray<PointFeature<P, Coordinates>>,
  clusterProperties: ClusterPropertyConfig[],
  isSameFeature?: SameFeature<P, Coordinates>
): boolean {
  const previous = cache.input === input ? cache.latest : input.indexed
  if (!hasSameIndexContent(previous, next, clusterProperties, isSameFeature)) {
    return false
  }
  cache.input = input
  cache.latest = next
  return true
}
