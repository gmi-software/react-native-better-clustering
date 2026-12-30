/**
 * The `ClusterEngine` HybridObject in JavaScript, for tests that run without
 * native code. It is backed by `supercluster`, which the C++ engine is a port
 * of, and speaks the API of `specs/ClusterEngine.nitro.ts`, including both
 * `packPoints` buffer layouts. The TypeScript layers above it (`Supercluster`,
 * `useClusterer`, `MapView`) run unmodified.
 *
 * Apps get it through `./index`, and the tests of this library through
 * `__tests__/fakes/fakeClusterEngine.ts`, so both run the same engine. It uses
 * no test runner, no React Native and no Nitro. `scripts/build-jest.mjs`
 * bundles it with supercluster, so apps install nothing more.
 */
import Supercluster from 'supercluster'

import type { ClusterBounds } from '../specs/ClusterBounds'
import type { ClusterEngine } from '../specs/ClusterEngine.nitro'
import type { ClusterEngineOptions } from '../specs/ClusterEngineOptions'
import type { EngineClusterNode } from '../specs/EngineClusterNode'
import type { ReducerKind } from '../specs/ReducerKind'

/** The part of the `ClusterEngine` HybridObject the library calls. */
export type ClusterEngineMock = Pick<
  ClusterEngine,
  | 'setOptions'
  | 'setPoints'
  | 'build'
  | 'buildAsync'
  | 'buildAsyncFrom'
  | 'getClusters'
  | 'getChildren'
  | 'getLeaves'
  | 'getClusterBounds'
  | 'getClusterExpansionZoom'
  | 'dispose'
  | 'isBuilt'
  | 'pointCount'
>

/** Runs the work of a `buildAsync()` later, never during the call. */
export type ScheduleBuild = (run: () => void) => void

// Must match PACK_POINTS_MAGIC_V2 in utils/packPoints.ts.
const MAGIC_V2 = 0x4e4d4332

const INT32_MAX = 2 ** 31 - 1

interface PointProps {
  index: number
  values: number[]
}

interface ClusterProps {
  values: number[]
  minLeafId: number
}

type Feature = Supercluster.PointFeature<PointProps>
type Result = Feature | Supercluster.ClusterFeature<ClusterProps>

function reduceValue(kind: ReducerKind, acc: number, value: number): number {
  switch (kind) {
    case 'sum':
      return acc + value
    case 'min':
      return Math.min(acc, value)
    case 'max':
      return Math.max(acc, value)
  }
}

function parseBuffer(buffer: ArrayBuffer): Feature[] {
  const view = new DataView(buffer)
  const isV2 = view.getUint32(0, true) === MAGIC_V2
  const count = view.getUint32(isV2 ? 4 : 0, true)
  const numProps = isV2 ? view.getUint32(8, true) : 0
  const stride = 20 + numProps * 8
  let offset = isV2 ? 12 : 4

  const features: Feature[] = []
  for (let i = 0; i < count; i++) {
    const index = view.getInt32(offset, true)
    const latitude = view.getFloat64(offset + 4, true)
    const longitude = view.getFloat64(offset + 12, true)
    const values: number[] = []
    for (let k = 0; k < numProps; k++) {
      values.push(view.getFloat64(offset + 20 + k * 8, true))
    }
    offset += stride
    // The native engine drops non-finite coordinates on ingest.
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue
    features.push({
      type: 'Feature',
      properties: { index, values },
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
    })
  }
  return features
}

function toNode(feature: Result): EngineClusterNode {
  const [longitude, latitude] = feature.geometry.coordinates
  const properties = feature.properties
  if ('cluster' in properties && properties.cluster) {
    return {
      id: properties.cluster_id,
      latitude: latitude!,
      longitude: longitude!,
      count: properties.point_count,
      isCluster: true,
      parentId: -1,
      pointIndex: -1,
      minLeafId: properties.minLeafId,
      values: properties.values ?? [],
    }
  }
  const point = properties as PointProps
  return {
    id: point.index,
    latitude: latitude!,
    longitude: longitude!,
    count: 1,
    isCluster: false,
    parentId: -1,
    pointIndex: point.index,
    minLeafId: point.index,
    values: point.values,
  }
}

function boundsOf(leaves: Feature[]): ClusterBounds {
  const bounds = {
    north: -Infinity,
    south: Infinity,
    east: -Infinity,
    west: Infinity,
  }
  for (const leaf of leaves) {
    const [longitude, latitude] = leaf.geometry.coordinates
    bounds.north = Math.max(bounds.north, latitude!)
    bounds.south = Math.min(bounds.south, latitude!)
    bounds.east = Math.max(bounds.east, longitude!)
    bounds.west = Math.min(bounds.west, longitude!)
  }
  return bounds
}

// A promise callback rather than a timer or `queueMicrotask`: Jest's fake
// timers replace both, and a build would then never land.
const inMicrotask: ScheduleBuild = (run) => {
  void Promise.resolve().then(run)
}

export function createClusterEngineMock(
  scheduleBuild: ScheduleBuild = inMicrotask
): ClusterEngineMock {
  let options: ClusterEngineOptions | null = null
  let points: Feature[] = []
  let index: Supercluster<PointProps, ClusterProps> | null = null
  // Changes with every setOptions() and setPoints(), so a build started before
  // one of them can tell that its index is out of date.
  let inputVersion = 0
  let disposed = false

  // Nitro detaches a disposed HybridObject from its native state, so every
  // later call throws, dispose() included.
  const requireAlive = (method: string): void => {
    if (disposed) {
      throw new Error(
        `ClusterEngine.${method}(): \`this\` does not have a NativeState (disposed).`
      )
    }
  }

  const requireIndex = (
    method: string
  ): Supercluster<PointProps, ClusterProps> => {
    requireAlive(method)
    if (index == null) {
      throw new Error(
        'ClusterEngine: call build() or buildAsync() before querying.'
      )
    }
    return index
  }

  const buildIndex = (): void => {
    if (options == null) {
      throw new Error('ClusterEngine: call setOptions() before build().')
    }
    const { reducers } = options
    index = new Supercluster<PointProps, ClusterProps>({
      radius: options.radius,
      extent: options.extent,
      minZoom: options.minZoom,
      maxZoom: options.maxZoom,
      minPoints: options.minPoints,
      nodeSize: options.nodeSize,
      map: (props) => ({ values: [...props.values], minLeafId: props.index }),
      reduce: (acc, props) => {
        acc.values = acc.values.map((value, k) =>
          reduceValue(reducers[k]!, value, props.values[k] ?? 0)
        )
        acc.minLeafId = Math.min(acc.minLeafId, props.minLeafId)
      },
    }).load(points)
  }

  const findPoint = (id: number): Feature | undefined =>
    points.find((point) => point.properties.index === id)

  // supercluster throws for every id that is not a cluster's. The native
  // engine does not: each query below says what it answers instead.
  const ofCluster = <T>(query: () => T, otherwise: T): T => {
    try {
      return query()
    } catch {
      return otherwise
    }
  }

  const engine: ClusterEngineMock = {
    setOptions(next) {
      requireAlive('setOptions')
      options = next
      index = null
      inputVersion++
    },
    setPoints(buffer) {
      requireAlive('setPoints')
      if (buffer == null) {
        throw new Error('ClusterEngine: setPoints() requires an ArrayBuffer.')
      }
      points = parseBuffer(buffer)
      index = null
      inputVersion++
    },
    build() {
      requireAlive('build')
      buildIndex()
    },
    buildAsync() {
      requireAlive('buildAsync')
      const version = inputVersion
      // The native build runs on a thread pool and resolves on a later tick,
      // finishing even if the engine is disposed meanwhile.
      return new Promise<void>((resolve, reject) => {
        scheduleBuild(() => {
          try {
            if (version === inputVersion) {
              buildIndex()
            }
            resolve()
          } catch (error) {
            reject(error)
          }
        })
      })
    },
    buildAsyncFrom() {
      requireAlive('buildAsyncFrom')
      // supercluster builds from scratch: the native engine's index is the
      // same either way.
      return engine.buildAsync()
    },
    getClusters({ west, south, east, north, zoom }) {
      return requireIndex('getClusters')
        .getClusters([west, south, east, north], zoom)
        .map(toNode)
    },
    getChildren(clusterId) {
      const current = requireIndex('getChildren')
      return ofCluster(() => current.getChildren(clusterId), []).map(toNode)
    },
    getLeaves(clusterId, limit, offset) {
      const current = requireIndex('getLeaves')
      // Rejects the same limits and offsets as the native engine, which takes
      // any that does not fit an int32 for "all of them".
      if (limit > 0 && limit < INT32_MAX && !Number.isInteger(limit)) {
        throw new Error('ClusterEngine: limit must be a whole number.')
      }
      if (
        !(offset <= 0) &&
        !(offset >= INT32_MAX) &&
        !Number.isInteger(offset)
      ) {
        throw new Error('ClusterEngine: offset must be a whole number.')
      }
      const point = findPoint(clusterId)
      if (point != null) {
        return offset <= 0 ? [toNode(point)] : []
      }
      const size = limit > 0 ? limit : Infinity
      const skipped = Math.max(offset, 0)
      return ofCluster(
        () => current.getLeaves(clusterId, size, skipped) as Result[],
        []
      ).map(toNode)
    },
    getClusterBounds(clusterId) {
      const current = requireIndex('getClusterBounds')
      const point = findPoint(clusterId)
      const leaves =
        point != null
          ? [point]
          : ofCluster(
              () => current.getLeaves(clusterId, Infinity) as Feature[],
              []
            )
      return leaves.length > 0 ? boundsOf(leaves) : undefined
    },
    getClusterExpansionZoom(clusterId) {
      const current = requireIndex('getClusterExpansionZoom')
      const { maxZoom } = options!
      if (findPoint(clusterId) != null) {
        return maxZoom + 1
      }
      return ofCluster(() => {
        // Throws for an unknown id. getClusterExpansionZoom() may not: it
        // reads a zoom out of any number.
        current.getChildren(clusterId)
        return current.getClusterExpansionZoom(clusterId)
      }, maxZoom)
    },
    dispose() {
      requireAlive('dispose')
      disposed = true
    },
    get isBuilt() {
      requireAlive('isBuilt')
      return index != null
    },
    get pointCount() {
      requireAlive('pointCount')
      return points.length
    },
  }
  return engine
}
