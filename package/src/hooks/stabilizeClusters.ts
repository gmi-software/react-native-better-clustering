import { isClusterFeature } from '../geojson'
import type {
  AnyProps,
  ClusterFeature,
  PointCoordinates,
  PointFeature,
  PointOrClusterFeature,
  PointProps,
} from '../geojson/types'

function featureKey(
  feature: PointOrClusterFeature<PointProps, object, PointCoordinates>
): string {
  const [longitude, latitude] = feature.geometry.coordinates

  if (isClusterFeature(feature)) {
    return `c:${feature.properties.cluster_id}:${latitude}:${longitude}:${feature.properties.point_count}`
  }

  // GeoJSON allows `properties: null`.
  const properties: { id?: unknown } | null = feature.properties
  const id = properties?.id ?? feature.id ?? ''
  return `p:${id}:${latitude}:${longitude}`
}

/**
 * Reuses prior {@linkcode PointOrClusterFeature} object identities when consecutive
 * cluster snapshots are equivalent.
 *
 * Reduces React re-renders when panning/zooming produces the same visible clusters.
 * Used internally by `useClusterer`.
 *
 * By default a point is matched by its `id` and coordinates, so co-located
 * points need an `id` (on `properties` or the feature) to stay distinct.
 * Pass `keyOf` to match features by a key of your own; it must be unique
 * within each array.
 */
export function stabilizeClusterFeatures<
  F extends PointOrClusterFeature<PointProps, object, PointCoordinates>,
>(previous: F[], next: F[], keyOf?: (feature: F) => string | number): F[]
export function stabilizeClusterFeatures<P extends AnyProps>(
  previous: Array<PointOrClusterFeature<P>>,
  next: Array<PointOrClusterFeature<P>>,
  keyOf?: (feature: PointOrClusterFeature<P>) => string | number
): Array<PointOrClusterFeature<P>>
export function stabilizeClusterFeatures<
  F extends PointOrClusterFeature<PointProps, object, PointCoordinates>,
>(
  previous: F[],
  next: F[],
  keyOf: (feature: F) => string | number = featureKey
): F[] {
  if (next.length === 0 || previous.length === 0) {
    return next
  }

  const prevByKey = new Map<string | number, F>()
  for (const feature of previous) {
    prevByKey.set(keyOf(feature), feature)
  }

  let reusedAll = true
  const result = next.map((feature) => {
    const prior = prevByKey.get(keyOf(feature))
    if (prior != null) {
      return prior
    }
    reusedAll = false
    return feature
  })

  if (
    reusedAll &&
    next.length === previous.length &&
    next.every((feature, index) => keyOf(feature) === keyOf(previous[index]!))
  ) {
    return previous
  }

  return result
}

export type { PointFeature, ClusterFeature, PointOrClusterFeature }
