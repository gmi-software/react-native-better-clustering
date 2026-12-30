import type {
  AnyProps,
  ClusterFeature,
  PointCoordinates,
  PointFeature,
} from './types'

/** Coordinates that {@linkcode coordsToGeoJSONFeature} accepts. */
export type CoordInput =
  | [number, number]
  | { latitude: number; longitude: number }
  | { lat: number; lng: number }

/**
 * Build a {@linkcode PointFeature} from coordinates and optional properties.
 *
 * Accepts GeoJSON `[lng, lat]`, `{ latitude, longitude }`, or `{ lat, lng }`.
 *
 * @see {@linkcode Supercluster.load}
 * @see {@linkcode useClusterer}
 */
export function coordsToGeoJSONFeature<P extends object>(
  coords: CoordInput,
  properties: P
): PointFeature<P>
/** {@linkcode coordsToGeoJSONFeature} where `properties` can be left out. */
export function coordsToGeoJSONFeature<P extends AnyProps = AnyProps>(
  coords: CoordInput,
  properties?: P
): PointFeature<P>
export function coordsToGeoJSONFeature<P extends object>(
  coords: CoordInput,
  properties?: P
): PointFeature<P> {
  let coordinates: [number, number]
  if (Array.isArray(coords)) {
    coordinates = coords
  } else if ('latitude' in coords) {
    coordinates = [coords.longitude, coords.latitude]
  } else {
    coordinates = [coords.lng, coords.lat]
  }

  return {
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates,
    },
    // `{}` is not a `P` when a call names `P` and leaves `properties` out. Code
    // for 1.2.0 can do that, so forbidding it needs a major version.
    properties: (properties ?? {}) as P,
  }
}

/**
 * Type guard for {@linkcode ClusterFeature}.
 *
 * Let TypeScript infer `C`. A type that you write is not checked against the
 * feature. Clusters of two indexes with different fields need a call for each
 * index, because one call gives all of them the same `C`.
 *
 * @see {@linkcode ClusterProperties.cluster}
 */
export function isClusterFeature<C = AnyProps>(
  // `unknown` and not a type parameter: TypeScript could infer that one from the
  // cluster, and then the points would not match.
  point: PointFeature<unknown, PointCoordinates> | ClusterFeature<C>
): point is ClusterFeature<C> {
  const properties = point.properties
  return (
    typeof properties === 'object' &&
    properties !== null &&
    'cluster' in properties &&
    (properties as ClusterFeature<C>['properties']).cluster === true
  )
}
