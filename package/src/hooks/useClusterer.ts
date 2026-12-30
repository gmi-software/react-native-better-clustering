// From the public entry, not '../geojson/types': an app's compiler can then name these
// types when it writes a declaration file.
import type {
  AnyProps,
  ClusterFeature,
  PointCoordinates,
  PointFeature,
  PointProps,
} from '../geojson'
import type { MapRegion } from '../types'
import type { Supercluster } from '../engine'
import type { MapDimensions } from '../engine/geometry'
import { useClusterIndex } from './useClusterIndex'
import type { UseClustererOptions } from './types'

export type { MapDimensions, UseClustererOptions }

/**
 * React hook that clusters GeoJSON points for the current map region.
 *
 * Returns the visible points and clusters and the underlying
 * {@linkcode Supercluster} instance (useful for expansion queries).
 *
 * The hook builds the native index asynchronously and returns `[]` until the
 * first build has loaded. It rebuilds only when the coordinates (or the
 * `clusterProperties` inputs) of `data` change; a new array with the same
 * content keeps the index, and leaf queries return the newest feature
 * objects, as do the visible points from the next region change (not from
 * one in the same render as the new `data`). During a rebuild it keeps
 * returning the previous clusters, then swaps and destroys the previous
 * engine. One build runs at a time: data that changes during a build is built
 * once it has loaded, from the newest array.
 * The engine is destroyed on unmount.
 *
 * A failed build (for example, the native module is missing from the app
 * binary) is passed to `options.onError`, or thrown during render when it is
 * not set, so an error boundary catches it.
 *
 * Points come back as the objects you passed in, so their type is the type of
 * `data`: `properties` that can be `null` stay so, and coordinates typed
 * `number[]` do too. `C` is what a cluster's properties hold besides
 * `ClusterProperties`: name the fields that `clusterProperties` adds, as in
 * `useClusterer<Place, { total: number }>`. Without it a cluster has no other
 * fields. Only for data that 1.2.0 accepted, a cluster is then typed with the
 * fields of a point, which it does not have at runtime.
 *
 * @param data - Point features to cluster, for example a
 *   `Feature<Point, Place>[]` of `@types/geojson`.
 * @param mapDimensions - Map size in pixels ({@linkcode MapDimensions}).
 * @param region - Current map region ({@linkcode MapRegion}).
 * @param options - Optional {@linkcode UseClustererOptions}; defaults match `DEFAULT_SUPERCLUSTER_OPTIONS`.
 *
 * @see `Clusterer`
 */
export function useClusterer<
  P extends AnyProps = AnyProps,
  C extends object = P,
>(
  data: PointFeature<P>[],
  mapDimensions: MapDimensions,
  region: MapRegion,
  options?: UseClustererOptions
): [Array<PointFeature<P> | ClusterFeature<C>>, Supercluster<P, C>]
/**
 * {@linkcode useClusterer} for what 1.2.0 did not accept: a
 * `Feature<Point, P>[]` of `@types/geojson`, a readonly array, and `properties`
 * declared as an `interface` or that can be `null`.
 */
export function useClusterer<
  P extends PointProps,
  C extends object = object,
  Coordinates extends PointCoordinates = number[],
>(
  data: ReadonlyArray<PointFeature<P, Coordinates>>,
  mapDimensions: MapDimensions,
  region: MapRegion,
  options?: UseClustererOptions
): [
  // `[C][…]` is `C`, but TypeScript does not infer `C` from it. Otherwise a type
  // written for the result could say that every item is a point.
  Array<
    | PointFeature<P, Coordinates>
    | ClusterFeature<[C][C extends unknown ? 0 : never]>
  >,
  Supercluster<P, [C][C extends unknown ? 0 : never], Coordinates>,
]
/**
 * {@linkcode useClusterer} as 1.2.0 declared it. Keep it last: TypeScript reads
 * `ReturnType<typeof useClusterer>` and `Parameters` from the last signature.
 */
export function useClusterer<P extends AnyProps = AnyProps>(
  data: PointFeature<P>[],
  mapDimensions: MapDimensions,
  region: MapRegion,
  options?: UseClustererOptions
): [Array<PointFeature<P> | ClusterFeature<P>>, Supercluster<P>]
export function useClusterer<
  P extends PointProps,
  C extends object,
  Coordinates extends PointCoordinates,
>(
  data: ReadonlyArray<PointFeature<P, Coordinates>>,
  mapDimensions: MapDimensions,
  region: MapRegion,
  options?: UseClustererOptions
): [
  Array<PointFeature<P, Coordinates> | ClusterFeature<C>>,
  Supercluster<P, C, Coordinates>,
] {
  const { clusters, supercluster } = useClusterIndex<P, C, Coordinates>(
    data,
    mapDimensions,
    region,
    options
  )
  return [clusters, supercluster]
}
