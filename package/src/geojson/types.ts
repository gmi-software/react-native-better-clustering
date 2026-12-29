import type { MapRegion } from '../types'

/**
 * Geographic bounding box as `[westLng, southLat, eastLng, northLat]`.
 *
 * Used by `Supercluster.getClusters` and `regionToBBox`.
 */
export type BBox = [number, number, number, number]

/**
 * Open-ended GeoJSON feature properties bag.
 *
 * Generic parameter on {@linkcode PointFeature} and {@linkcode ClusterFeature}.
 */
export type AnyProps = Record<string, unknown>

/**
 * What the `properties` of a point can be: any object, also one declared as an
 * `interface`, or `null`, which GeoJSON allows.
 */
export type PointProps = object | null

/**
 * What the `coordinates` of a point can be: `[longitude, latitude]`, or an
 * array that may hold more, such as an altitude. The `Position` type of
 * `@types/geojson` is a `number[]`.
 */
export type PointCoordinates = readonly [number, number] | readonly number[]

/** GeoJSON Point geometry for map features in this library. */
export interface PointGeometry<
  Coordinates extends PointCoordinates = [number, number],
> {
  type: 'Point'
  /** Longitude, then latitude, in WGS-84 degrees. */
  coordinates: Coordinates
}

/**
 * GeoJSON Point feature consumed by `Supercluster.load` and `useClusterer`.
 *
 * Queries return the objects you passed in, so `P` and `Coordinates` describe
 * both. A `Feature<Point, P>` of `@types/geojson` is a
 * `PointFeature<P, number[]>`.
 *
 * @see `coordsToGeoJSONFeature`
 * @see {@linkcode ClusterFeature}
 */
export interface PointFeature<
  P = AnyProps,
  Coordinates extends PointCoordinates = [number, number],
> {
  type: 'Feature'
  geometry: PointGeometry<Coordinates>
  properties: P
  /** Optional stable feature id used for cluster stabilization. */
  id?: string | number
}

/**
 * Properties present on cluster features returned from clustering queries.
 */
export interface ClusterProperties {
  /** Discriminator — always `true` on cluster features. */
  cluster: true
  /** Native cluster id for `Supercluster.getChildren` and related queries. */
  cluster_id: number
  /** Number of leaf points represented by this cluster. */
  point_count: number
  /** Human-readable count label (e.g. `"1.2k"`). */
  point_count_abbreviated: string
  /**
   * Returns a {@linkcode MapRegion} that fits all leaves in this cluster.
   *
   * @see `Supercluster.getClusterExpansionRegion`
   */
  getExpansionRegion: () => MapRegion
}

/**
 * GeoJSON Point feature representing a native cluster.
 *
 * Narrow with `isClusterFeature`.
 *
 * `P` is what the properties hold besides {@linkcode ClusterProperties}. At
 * runtime that is only what `clusterProperties` adds, never a field of a point.
 *
 * @see {@linkcode PointFeature}
 * @see {@linkcode PointOrClusterFeature}
 */
export type ClusterFeature<P = AnyProps> = PointFeature<ClusterProperties & P>

/**
 * `P` without `null`, or `object` when every point has `properties: null`.
 * `useClusterer` and `Clusterer` use it for clusters when you give no type for
 * them: a cluster always has properties, also when its points have none.
 */
export type ClusterPropsOf<P> = [NonNullable<P>] extends [never]
  ? object
  : NonNullable<P>

/**
 * Either a single point or a cluster returned from clustering queries. `C` is
 * what a cluster has besides {@linkcode ClusterProperties}.
 *
 * @see `useClusterer`
 * @see `Supercluster.getClusters`
 */
export type PointOrClusterFeature<
  P = AnyProps,
  C = P,
  Coordinates extends PointCoordinates = [number, number],
> = PointFeature<P, Coordinates> | ClusterFeature<C>

/**
 * Alias for {@linkcode PointOrClusterFeature} used in compat callbacks.
 *
 * @see `ClusteredMapViewProps.onRegionChangeComplete`
 */
export type GeoJSONFeature<P = AnyProps> = PointOrClusterFeature<P>
