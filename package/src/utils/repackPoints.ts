import type { ClusterPropertyConfig } from '../engine/types'
import type { PointCoordinates, PointFeature, PointProps } from '../geojson'
import { splitPropertyPath } from './clusterProperties'
import { PACK_POINTS_MAGIC_V2, POINT_SIZE, VALUE_SIZE } from './packPoints'

/** A buffer {@linkcode repackPoints} wrote, kept for the next call. */
export interface PackedPointsState {
  /** In a `packPoints` layout, with room for at least `count` points. */
  buffer: ArrayBuffer
  /** Points in the buffer. */
  count: number
  /** The `clusterProperties` sources its values were read from, in order. */
  sources: string[]
}

/** Result of {@linkcode repackPoints}. */
export interface RepackedPoints<
  P extends PointProps,
  Coordinates extends PointCoordinates,
> {
  packed: PackedPointsState
  /** As from `partitionValidPoints`, but `points` itself when all are valid. */
  valid: ReadonlyArray<PointFeature<P, Coordinates>>
  /** As from `partitionValidPoints`. */
  invalidIndices: number[]
}

function headerSize(numProps: number): number {
  return numProps > 0 ? 12 : 4
}

/** `previous` with room for `capacity` points, or an empty state. */
function reserve(
  previous: PackedPointsState | null,
  capacity: number,
  sources: string[]
): PackedPointsState {
  const header = headerSize(sources.length)
  const stride = POINT_SIZE + sources.length * VALUE_SIZE
  const size = header + capacity * stride
  const kept =
    previous != null &&
    previous.sources.length === sources.length &&
    previous.sources.every((source, k) => source === sources[k])
      ? previous
      : null

  // A buffer more than twice too large is not worth its memory.
  if (
    kept != null &&
    kept.buffer.byteLength >= size &&
    kept.buffer.byteLength <= 2 * size
  ) {
    return kept
  }

  const buffer = new ArrayBuffer(size)
  const count = kept == null ? 0 : Math.min(kept.count, capacity)
  if (kept != null) {
    new Uint8Array(buffer).set(
      new Uint8Array(kept.buffer, 0, header + count * stride)
    )
  }
  return { buffer, count, sources }
}

/**
 * Validates and packs `points` like `partitionValidPoints`,
 * `extractGeoJSONAggregationValues` and `packPointFeatures` together, writing
 * only the records of `previous` that differ. A live update moves a few points
 * among many, and on Hermes comparing a record costs about two thirds of
 * writing it again, and skipping it by identity about an eighth.
 *
 * Writes into `previous.buffer`, so the caller must be done with it, and must
 * drop `previous` even when this throws. `ClusterEngine.setPoints` copies the
 * points before it returns, so a build that is still running does not read it.
 *
 * @param unchanged - The features `previous` was packed from, by record, when
 *   nothing ever changes a feature in place: the same object at the same record
 *   is then skipped without reading it. Pass `null` for features an app made.
 *   It may change a coordinate in one that is in both arrays, so each value is
 *   compared.
 */
export function repackPoints<
  P extends PointProps,
  Coordinates extends PointCoordinates,
>(
  previous: PackedPointsState | null,
  points: ReadonlyArray<PointFeature<P, Coordinates>>,
  clusterProperties: ClusterPropertyConfig[],
  unchanged: ReadonlyArray<PointFeature<P, Coordinates>> | null
): RepackedPoints<P, Coordinates> {
  const sources = clusterProperties.map((config) => config.source)
  const paths = sources.map(splitPropertyPath)
  const numProps = paths.length
  const { buffer, count: known } = reserve(previous, points.length, sources)
  const view = new DataView(buffer)
  const total = points.length
  const stride = POINT_SIZE + numProps * VALUE_SIZE
  const invalidIndices: number[] = []
  // Copied only once a point is skipped.
  let valid: PointFeature<P, Coordinates>[] | null = null
  let record = 0
  let offset = headerSize(numProps)

  for (let i = 0; i < total; i++) {
    if (unchanged !== null) {
      const start = i
      // `record` trails `i` by the points skipped so far. One index instead of
      // two makes this loop a quarter faster on Hermes.
      const skipped = i - record
      const end = Math.min(total, known + skipped)
      while (i < end && unchanged[i - skipped] === points[i]) {
        i++
      }
      record = i - skipped
      offset += (i - start) * stride
      if (valid !== null) {
        for (let same = start; same < i; same++) {
          valid.push(points[same]!)
        }
      }
      if (i === total) {
        break
      }
    }

    const point = points[i]!
    const coordinates = point.geometry.coordinates
    const longitude = coordinates[0]!
    const latitude = coordinates[1]!
    // Only a finite number equals what the buffer holds. `0` equals `-0`, whose
    // bytes differ, so a zero is written again.
    if (
      unchanged !== null ||
      record >= known ||
      view.getFloat64(offset + 12, true) !== longitude ||
      view.getFloat64(offset + 4, true) !== latitude ||
      longitude === 0 ||
      latitude === 0
    ) {
      if (
        typeof latitude !== 'number' ||
        latitude - latitude !== 0 ||
        typeof longitude !== 'number' ||
        longitude - longitude !== 0
      ) {
        valid ??= points.slice(0, i)
        invalidIndices.push(i)
        continue
      }
      view.setInt32(offset, record, true)
      view.setFloat64(offset + 4, latitude, true)
      view.setFloat64(offset + 12, longitude, true)
    }
    offset += POINT_SIZE

    for (let k = 0; k < numProps; k++) {
      // getNumericProperty() inlined: calling it for each value costs more than
      // the rest of the point.
      const path = paths[k]!
      let value: unknown = point.properties
      for (let s = 0; s < path.length; s++) {
        if (value == null || typeof value !== 'object') {
          value = 0
          break
        }
        value = (value as Record<string, unknown>)[path[s]!]
      }
      const number =
        typeof value === 'number' && value - value === 0 ? value : 0
      if (
        record >= known ||
        number === 0 ||
        view.getFloat64(offset, true) !== number
      ) {
        view.setFloat64(offset, number, true)
      }
      offset += VALUE_SIZE
    }

    record++
    if (valid !== null) {
      valid.push(point)
    }
  }

  if (numProps > 0) {
    view.setUint32(0, PACK_POINTS_MAGIC_V2, true)
    view.setUint32(4, record, true)
    view.setUint32(8, numProps, true)
  } else {
    view.setUint32(0, record, true)
  }

  return {
    packed: { buffer, count: record, sources },
    valid: valid ?? points,
    invalidIndices,
  }
}
