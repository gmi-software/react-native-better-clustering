import type { ClusterPropertyConfig } from '../engine/types'

/**
 * Every path read so far, split. An app names its paths in its code, so there
 * are only a few, while each is read once per point of every index build.
 */
const pathSegments = new Map<string, string[]>()

/** The segments of a dot path, split once per path. */
export function splitPropertyPath(path: string): string[] {
  let segments = pathSegments.get(path)
  if (segments === undefined) {
    segments = path.split('.')
    pathSegments.set(path, segments)
  }
  return segments
}

/**
 * Reads a finite numeric value from nested GeoJSON `properties` using a dot path.
 *
 * Returns `0` when the path is missing or not a finite number, and when
 * `properties` is `null`, as GeoJSON allows.
 *
 * @see {@linkcode extractGeoJSONAggregationValues}
 */
export function getNumericProperty(props: unknown, path: string): number {
  let current = props

  for (const part of splitPropertyPath(path)) {
    if (current == null || typeof current !== 'object') {
      return 0
    }
    current = (current as Record<string, unknown>)[part]
  }

  return typeof current === 'number' && Number.isFinite(current) ? current : 0
}

/**
 * Resolves the output property key for a {@linkcode ClusterPropertyConfig}.
 *
 * Uses `key` when provided; otherwise the last segment of `source`.
 */
export function clusterPropertyOutputKey(
  config: ClusterPropertyConfig
): string {
  if (config.key != null && config.key.length > 0) {
    return config.key
  }
  const segments = splitPropertyPath(config.source)
  return segments[segments.length - 1] ?? config.source
}

/**
 * Extracts per-point numeric columns for native cluster reducers.
 *
 * Row `i` column `k` matches `configs[k].source` on `points[i].properties`.
 *
 * @see {@linkcode SuperclusterOptions.clusterProperties}
 */
export function extractGeoJSONAggregationValues(
  points: ReadonlyArray<{ properties: unknown }>,
  configs: ClusterPropertyConfig[]
): number[][] {
  return points.map((feature) =>
    configs.map((config) =>
      getNumericProperty(feature.properties, config.source)
    )
  )
}

/**
 * Maps native reducer output values back to cluster property keys.
 *
 * @see {@linkcode ClusterPropertyConfig}
 */
export function aggregatedPropsFromValues(
  configs: ClusterPropertyConfig[],
  values: number[]
): Record<string, number> {
  const result: Record<string, number> = {}
  for (let i = 0; i < configs.length; i++) {
    result[clusterPropertyOutputKey(configs[i]!)] = values[i] ?? 0
  }
  return result
}
