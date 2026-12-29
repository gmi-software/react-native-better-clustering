import type { AnyProps, PointFeature } from '../geojson/types'
import type { ClusterPropertyConfig } from '../engine/types'
import { getNumericProperty } from '../utils/clusterProperties'

/** Extra per-feature equality a caller can require on top of the index content. */
export type SameFeature<P extends AnyProps> = (
  previous: PointFeature<P>,
  next: PointFeature<P>
) => boolean

/**
 * Whether two point arrays would build the same native cluster index: the same
 * coordinates in the same order and, for each `clusterProperties` source, the
 * same aggregated input. Other properties do not reach the engine, so arrays
 * that differ only there can share one index.
 *
 * Compares with `Object.is`, so a `NaN` coordinate equals itself.
 */
export function hasSameIndexContent<P extends AnyProps>(
  previous: PointFeature<P>[],
  next: PointFeature<P>[],
  clusterProperties: ClusterPropertyConfig[],
  isSameFeature?: SameFeature<P>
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
      const aValue = getNumericProperty(
        (a.properties ?? {}) as Record<string, unknown>,
        config.source
      )
      const bValue = getNumericProperty(
        (b.properties ?? {}) as Record<string, unknown>,
        config.source
      )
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
export interface SameContentCache<P extends AnyProps> {
  /** The input `latest` was compared for. */
  input: object | null
  latest: PointFeature<P>[]
}

export function createSameContentCache<
  P extends AnyProps,
>(): SameContentCache<P> {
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
export function hasSameIndexContentAs<P extends AnyProps>(
  cache: SameContentCache<P>,
  input: { indexed: PointFeature<P>[] },
  next: PointFeature<P>[],
  clusterProperties: ClusterPropertyConfig[],
  isSameFeature?: SameFeature<P>
): boolean {
  const previous = cache.input === input ? cache.latest : input.indexed
  if (!hasSameIndexContent(previous, next, clusterProperties, isSameFeature)) {
    return false
  }
  cache.input = input
  cache.latest = next
  return true
}
