import type { BBox } from '../geojson/types'
import type { MapRegion } from '../types'
import type { Viewport } from '../specs/Viewport'
import {
  DEFAULT_MAX_ZOOM,
  DEFAULT_MIN_ZOOM,
  DEFAULT_VIEWPORT_TILE_SIZE,
} from './defaults'

/**
 * Pixel dimensions of the map view used for zoom calculations.
 *
 * Passed to `useClusterer` and {@linkcode clusterZoomFromRegion}.
 */
export interface MapDimensions {
  /** Map view width in pixels. Must be positive for clustering queries. */
  width: number
  /** Map view height in pixels. Must be positive for clustering queries. */
  height: number
}

/** World bounding box: [westLng, southLat, eastLng, northLat] */
const WORLD_BBOX: BBox = [-180, -90, 180, 90]

/**
 * Degrees of longitude a region spans, from its `longitudeDelta`.
 *
 * On Android, react-native-maps subtracts the west edge of the map from the
 * east one, so a map across the antimeridian reports -357 for a span of 3.
 * Any other delta is returned as it is, also one of -360 or less, which no map
 * reports.
 */
export function longitudeSpan(longitudeDelta: number): number {
  return longitudeDelta < 0 && longitudeDelta > -360
    ? longitudeDelta + 360
    : longitudeDelta
}

/**
 * Returns whether a {@linkcode MapRegion} is finite and spans a positive area.
 *
 * A `longitudeDelta` between -360 and 0 is valid: react-native-maps reports it
 * on Android for a map across the antimeridian, and it counts as that value
 * plus 360.
 *
 * @see {@linkcode regionToBBox}
 * @see {@linkcode clusterZoomFromRegion}
 */
export function isValidRegion(region: MapRegion): boolean {
  const { longitude, latitude, longitudeDelta, latitudeDelta } = region

  return (
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitudeDelta) &&
    Number.isFinite(latitudeDelta) &&
    longitudeSpan(longitudeDelta) > 0 &&
    latitudeDelta > 0
  )
}

/**
 * Converts a {@linkcode MapRegion} to a geographic {@linkcode BBox}.
 *
 * Returns the world bbox when the region is invalid.
 *
 * @see {@linkcode isValidRegion}
 * @see {@linkcode clusterZoomFromRegion}
 */
export function regionToBBox(region: MapRegion): BBox {
  if (!isValidRegion(region)) {
    return WORLD_BBOX
  }

  const span = longitudeSpan(region.longitudeDelta)
  const bbox: BBox = [
    region.longitude - span,
    region.latitude - region.latitudeDelta,
    region.longitude + span,
    region.latitude + region.latitudeDelta,
  ]

  if (bbox.some((value) => !Number.isFinite(value))) {
    return WORLD_BBOX
  }

  return bbox
}

function lngLatToPixel(
  lng: number,
  lat: number,
  zoom: number,
  tileSize: number
): { x: number; y: number } {
  const scale = tileSize * 2 ** zoom
  const sinLat = Math.sin((lat * Math.PI) / 180)
  const x = ((lng + 180) / 360) * scale
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale
  return { x, y }
}

/**
 * Supercluster zoom from a bbox and map size — matches `geo-viewport` (uses
 * width and height, not longitudeDelta alone).
 *
 * `tileSize` is the slippy-map tile size the zoom is measured against, not the
 * clustering `extent`. The two upstreams disagree here, and the choice shifts
 * the result by a whole zoom level:
 *
 * - `256` — `geo-viewport`'s default, used by react-native-map-clustering.
 *   Correct for `mapDimensions` measured in logical points, which is what
 *   `onLayout` reports.
 * - `extent` (`512`) — what react-native-clusterer passes. One zoom level
 *   lower, and the default here so `/hooks` and `/engine` keep that parity.
 *
 * @see {@linkcode clusterZoomFromRegion}
 * @see {@linkcode MapDimensions}
 */
export function bboxToZoom(
  bbox: BBox,
  mapDimensions: MapDimensions,
  minZoom = DEFAULT_MIN_ZOOM,
  maxZoom = DEFAULT_MAX_ZOOM,
  tileSize = DEFAULT_VIEWPORT_TILE_SIZE
): number {
  const { width, height } = mapDimensions
  if (width <= 0 || height <= 0) {
    return minZoom
  }

  const [west, south, east, north] = bbox
  if (
    !Number.isFinite(west) ||
    !Number.isFinite(south) ||
    !Number.isFinite(east) ||
    !Number.isFinite(north)
  ) {
    return minZoom
  }

  const base = maxZoom + 1
  const bl = lngLatToPixel(west, south, base, tileSize)
  const tr = lngLatToPixel(east, north, base, tileSize)
  const widthPx = tr.x - bl.x
  const heightPx = bl.y - tr.y

  if (widthPx <= 0 || heightPx <= 0) {
    return minZoom
  }

  const ratioX = widthPx / width
  const ratioY = heightPx / height
  const adjusted = Math.floor(
    Math.min(base - Math.log2(ratioX), base - Math.log2(ratioY))
  )

  if (!Number.isFinite(adjusted)) {
    return minZoom
  }

  return Math.max(minZoom, Math.min(maxZoom, adjusted))
}

/**
 * Zoom level for `Supercluster.getClustersFromRegion` — matches
 * [react-native-clusterer v5](https://github.com/JiriHoffmann/react-native-clusterer)
 * (`GeoViewport.viewport` + `longitudeDelta >= 40` shortcut).
 *
 * The result is clamped to `minZoom` through `maxZoom`. Like
 * react-native-clusterer, `getClustersFromRegion` passes the index's
 * `maxZoom + 1`, the zoom at which no point is clustered.
 *
 * Pass `tileSize` `256` for react-native-map-clustering parity, which is what
 * the `MapView` compat layer does. See {@linkcode bboxToZoom}.
 *
 * @see {@linkcode bboxToZoom}
 * @see {@linkcode regionToBBox}
 */
export function clusterZoomFromRegion(
  region: MapRegion,
  mapDimensions: MapDimensions,
  minZoom = DEFAULT_MIN_ZOOM,
  maxZoom = DEFAULT_MAX_ZOOM,
  tileSize = DEFAULT_VIEWPORT_TILE_SIZE
): number {
  if (!isValidRegion(region)) {
    return minZoom
  }

  if (longitudeSpan(region.longitudeDelta) >= 40) {
    return minZoom
  }

  return bboxToZoom(
    regionToBBox(region),
    mapDimensions,
    minZoom,
    maxZoom,
    tileSize
  )
}

/**
 * Camera zoom a map of the given width shows `region` at, counted the way
 * Google Maps and react-native-maps count it (256-pt tiles). Fractional, and
 * `-Infinity` for an invalid region or a non-positive width.
 *
 * For UI thresholds such as `spiderfyMinZoom`. It is not the zoom the cluster
 * index is queried at, which is {@linkcode clusterZoomFromRegion}.
 */
export function cameraZoomFromRegion(
  region: MapRegion,
  mapDimensions: MapDimensions
): number {
  if (!isValidRegion(region) || !(mapDimensions.width > 0)) {
    return -Infinity
  }

  const span = longitudeSpan(region.longitudeDelta)
  return Math.log2((360 * mapDimensions.width) / (256 * span))
}

/**
 * Camera zoom at which `bbox` just fits a map of the given size, counted like
 * {@linkcode cameraZoomFromRegion}. Fractional, as `fitToCoordinates` lands,
 * unlike {@linkcode bboxToZoom}, which floors for the cluster index.
 *
 * An axis the box has no extent along does not limit the zoom, so a box with
 * no extent at all fits at `Infinity`. `-Infinity` for a map without size, a
 * non-finite coordinate, or an inverted box.
 */
export function bboxToCameraZoom(
  bbox: BBox,
  mapDimensions: MapDimensions
): number {
  const { width, height } = mapDimensions
  const [west, south, east, north] = bbox
  const southWest = lngLatToPixel(west, south, 0, 256)
  const northEast = lngLatToPixel(east, north, 0, 256)
  const widthPx = northEast.x - southWest.x
  const heightPx = southWest.y - northEast.y
  if (!(width > 0 && height > 0 && widthPx >= 0 && heightPx >= 0)) {
    return -Infinity
  }

  return Math.min(Math.log2(width / widthPx), Math.log2(height / heightPx))
}

/**
 * Builds a {@linkcode Viewport} from a {@linkcode BBox} and integer zoom.
 *
 * Consumed by `ClusterEngine.getClusters`.
 */
export function bboxToViewport(bbox: BBox, zoom: number): Viewport {
  const [west, south, east, north] = bbox

  return {
    west,
    south,
    east,
    north,
    zoom,
  }
}

const calculateDelta = (max: number, min: number): number =>
  max > min ? max - min : min - max

const calculateAverage = (...values: number[]): number => {
  if (values.length === 0) {
    return 0
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/**
 * Region that fits marker coordinates with a 1.5× margin (react-native-clusterer parity).
 *
 * Used by cluster `getExpansionRegion` helpers and `Supercluster.getClusterExpansionRegion`.
 */
export function coordinatesToRegion(
  coordinates: Array<{ latitude: number; longitude: number }>
): MapRegion {
  if (coordinates.length === 0) {
    return {
      latitude: 0,
      longitude: 0,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    }
  }

  let minLat = coordinates[0]!.latitude
  let maxLat = coordinates[0]!.latitude
  let minLng = coordinates[0]!.longitude
  let maxLng = coordinates[0]!.longitude

  for (let i = 1; i < coordinates.length; i++) {
    const point = coordinates[i]!
    minLat = Math.min(minLat, point.latitude)
    maxLat = Math.max(maxLat, point.latitude)
    minLng = Math.min(minLng, point.longitude)
    maxLng = Math.max(maxLng, point.longitude)
  }

  return bboxToRegion([minLng, minLat, maxLng, maxLat])
}

/**
 * Region that fits a {@linkcode BBox} with the margin of
 * {@linkcode coordinatesToRegion}, which returns the same region for the
 * coordinates the box spans.
 */
export function bboxToRegion([west, south, east, north]: BBox): MapRegion {
  const latitudeDelta = calculateDelta(north, south) * 1.5
  const longitudeDelta = calculateDelta(east, west) * 1.5

  return {
    latitude: calculateAverage(south, north),
    longitude: calculateAverage(west, east),
    latitudeDelta: Math.max(latitudeDelta, 0.001),
    longitudeDelta: Math.max(longitudeDelta, 0.001),
  }
}
