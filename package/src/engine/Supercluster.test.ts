import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  mock,
  spyOn,
} from 'bun:test'

import type { ClusterFeature, PointFeature } from '../geojson'
import type { ClusterBounds } from '../specs/ClusterBounds'
import type { EngineClusterNode } from '../specs/EngineClusterNode'

const mockEngine = {
  setOptions: jest.fn(),
  setPoints: jest.fn(),
  build: jest.fn(() => {
    mockEngine.isBuilt = true
  }),
  buildAsync: jest.fn(() => {
    mockEngine.isBuilt = true
    return Promise.resolve()
  }),
  buildAsyncFrom: jest.fn((_previous: unknown) => {
    mockEngine.isBuilt = true
    return Promise.resolve()
  }),
  isBuilt: false,
  getClusters: jest.fn((): EngineClusterNode[] => []),
  getChildren: jest.fn(() => []),
  getLeaves: jest.fn(() => []),
  getClusterBounds: jest.fn((): ClusterBounds | undefined => undefined),
  getClusterExpansionZoom: jest.fn(() => 10),
  dispose: jest.fn(),
}

const updateMemorySize = jest.fn(<T>(engine: T) => engine)

// Registered before ./Supercluster is imported (below).
mock.module('react-native-nitro-modules', () => ({
  NitroModules: {
    createHybridObject: jest.fn(() => mockEngine),
    updateMemorySize,
  },
}))

const { Supercluster } = await import('./publicSupercluster')
const { DEFAULT_SUPERCLUSTER_OPTIONS } = await import('./defaults')

const SAMPLE_POINT: PointFeature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [-122.42, 37.78] },
  properties: { id: 'a' },
}

const WORLD_BBOX = [-180, -90, 180, 90] as const

describe('Supercluster default options', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  it('passes canonical zoom defaults to the native engine', () => {
    new Supercluster().load([SAMPLE_POINT])

    expect(mockEngine.setOptions).toHaveBeenCalledWith(
      expect.objectContaining({ minZoom: 1, maxZoom: 20 })
    )
  })

  it('reads an option set to undefined as one left out', () => {
    new Supercluster().load([SAMPLE_POINT])
    const defaults = mockEngine.setOptions.mock.calls as unknown[][]
    const expected = defaults[0]
    expect(expected).toBeDefined()

    for (const name of Object.keys(DEFAULT_SUPERCLUSTER_OPTIONS)) {
      jest.clearAllMocks()
      mockEngine.isBuilt = false
      new Supercluster({ [name]: undefined }).load([SAMPLE_POINT])
      expect(mockEngine.setOptions.mock.calls as unknown[][]).toEqual([
        expected!,
      ])
    }
  })
})

it('has its public name at runtime', () => {
  expect(Supercluster.name).toBe('Supercluster')
})

describe('Supercluster viewport tile size', () => {
  const dimensions = { width: 400, height: 800 }
  const region = {
    latitude: 52.25,
    longitude: 21.05,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  }

  function zoomQueriedFor(
    options?: ConstructorParameters<typeof Supercluster>[0]
  ) {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
    const clusterer = new Supercluster(options).load([SAMPLE_POINT])
    clusterer.getClustersFromRegion(region, dimensions)
    const calls = mockEngine.getClusters.mock.calls as unknown as Array<
      [{ zoom: number }]
    >
    const viewport = calls[0]?.[0]
    if (viewport == null) {
      throw new Error('expected getClusters to be called')
    }
    return viewport.zoom
  }

  it('defaults to extent, keeping react-native-clusterer parity', () => {
    expect(zoomQueriedFor()).toBe(zoomQueriedFor({ viewportTileSize: 512 }))
    expect(zoomQueriedFor({ extent: 256 })).toBe(
      zoomQueriedFor({ extent: 256, viewportTileSize: 256 })
    )
  })

  it('queries one zoom higher at the geo-viewport tile size', () => {
    expect(zoomQueriedFor({ viewportTileSize: 256 })).toBe(
      zoomQueriedFor({ viewportTileSize: 512 }) + 1
    )
  })

  it('is independent of extent', () => {
    expect(zoomQueriedFor({ extent: 1024, viewportTileSize: 256 })).toBe(
      zoomQueriedFor({ extent: 256, viewportTileSize: 256 })
    )
  })
})

describe('Supercluster region zoom ceiling (#26)', () => {
  const dimensions = { width: 400, height: 800 }
  // Zoomed in far past maxZoom.
  const street = {
    latitude: 52.25,
    longitude: 21.05,
    latitudeDelta: 0.00001,
    longitudeDelta: 0.00001,
  }

  function zoomQueriedBy(
    query: (clusterer: InstanceType<typeof Supercluster>) => void
  ) {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
    query(new Supercluster({ maxZoom: 10 }).load([SAMPLE_POINT]))
    const calls = mockEngine.getClusters.mock.calls as unknown as Array<
      [{ zoom: number }]
    >
    const viewport = calls[0]?.[0]
    if (viewport == null) {
      throw new Error('expected getClusters to be called')
    }
    return viewport.zoom
  }

  it('queries one zoom past maxZoom, where no point is clustered', () => {
    expect(
      zoomQueriedBy((clusterer) =>
        clusterer.getClustersFromRegion(street, dimensions)
      )
    ).toBe(11)
  })

  it('stops at maxZoom for the compat MapView', () => {
    expect(
      zoomQueriedBy((clusterer) =>
        clusterer.getClustersFromRegionUpToMaxZoom(street, dimensions)
      )
    ).toBe(10)
  })
})

describe('Supercluster.destroy', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  it('nullifies engine and loaded features', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    clusterer.destroy()

    expect(() => clusterer.getClusters([...WORLD_BBOX], 10)).toThrow(
      'react-native-better-clustering: this Supercluster instance was destroyed. Create a new instance instead.'
    )
  })

  it('throws a clear error when cluster methods are called after destroy', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])
    clusterer.destroy()

    expect(() =>
      clusterer.getClustersFromRegion(
        {
          latitude: 37.78,
          longitude: -122.42,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        },
        { width: 400, height: 800 }
      )
    ).toThrow(
      'react-native-better-clustering: this Supercluster instance was destroyed. Create a new instance instead.'
    )
    expect(() => clusterer.getChildren(1)).toThrow(
      'react-native-better-clustering: this Supercluster instance was destroyed. Create a new instance instead.'
    )
    expect(() => clusterer.getLeaves(1)).toThrow(
      'react-native-better-clustering: this Supercluster instance was destroyed. Create a new instance instead.'
    )
    expect(() => clusterer.getClusterExpansionZoom(1)).toThrow(
      'react-native-better-clustering: this Supercluster instance was destroyed. Create a new instance instead.'
    )
    expect(() => clusterer.getClusterExpansionRegion(1)).toThrow(
      'react-native-better-clustering: this Supercluster instance was destroyed. Create a new instance instead.'
    )
  })

  it('throws when load is called after destroy', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])
    clusterer.destroy()

    expect(() => clusterer.load([SAMPLE_POINT])).toThrow(
      'react-native-better-clustering: this Supercluster instance was destroyed. Create a new instance instead.'
    )
  })

  it('is idempotent', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    expect(() => {
      clusterer.destroy()
      clusterer.destroy()
    }).not.toThrow()
  })
})

describe('Supercluster native memory', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  /** Holds the next `buildAsync()` open until the test settles it. */
  function deferNextBuild() {
    const build = {
      resolve: () => {},
      reject: (_error: Error) => {},
    }
    mockEngine.buildAsync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          build.resolve = () => {
            mockEngine.isBuilt = true
            resolve()
          }
          build.reject = reject
        })
    )
    return build
  }

  it('disposes the native engine on destroy', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    clusterer.destroy()
    clusterer.destroy()

    expect(mockEngine.dispose).toHaveBeenCalledTimes(1)
  })

  it('disposes an engine that is still building once the build settles', async () => {
    const build = deferNextBuild()
    const clusterer = new Supercluster()
    const loading = clusterer.loadAsync([SAMPLE_POINT])

    clusterer.destroy()
    expect(mockEngine.dispose).not.toHaveBeenCalled()

    build.resolve()
    await expect(loading).rejects.toThrow('destroyed during load')
    expect(mockEngine.dispose).toHaveBeenCalledTimes(1)
    expect(updateMemorySize).not.toHaveBeenCalled()
  })

  it('disposes an engine destroyed during a build that fails', async () => {
    const build = deferNextBuild()
    const clusterer = new Supercluster()
    const loading = clusterer.loadAsync([SAMPLE_POINT])

    clusterer.destroy()
    build.reject(new Error('build failed'))

    await expect(loading).rejects.toThrow('build failed')
    expect(mockEngine.dispose).toHaveBeenCalledTimes(1)
  })

  it('disposes the engine when the async build fails', async () => {
    const build = deferNextBuild()
    const clusterer = new Supercluster()
    const loading = clusterer.loadAsync([SAMPLE_POINT])

    build.reject(new Error('build failed'))
    await expect(loading).rejects.toThrow('build failed')
    clusterer.destroy()

    expect(mockEngine.dispose).toHaveBeenCalledTimes(1)
  })

  it('reports the index size to the JS GC after a synchronous build', () => {
    new Supercluster().load([SAMPLE_POINT])

    expect(updateMemorySize).toHaveBeenCalledTimes(1)
    expect(updateMemorySize).toHaveBeenCalledWith(mockEngine)
  })

  it('reports the index size to the JS GC once the async build settles', async () => {
    const build = deferNextBuild()
    const loading = new Supercluster().loadAsync([SAMPLE_POINT])

    await Promise.resolve()
    expect(updateMemorySize).not.toHaveBeenCalled()

    build.resolve()
    await loading

    expect(updateMemorySize).toHaveBeenCalledTimes(1)
    expect(updateMemorySize).toHaveBeenCalledWith(mockEngine)
  })
})

describe('Supercluster pointIndex identity', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  it('maps native pointIndex back to the original loaded feature index', () => {
    const invalidPoint: PointFeature = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [0, 999] },
      properties: { id: 'invalid' },
    }
    const validPoint: PointFeature = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-122.42, 37.78] },
      properties: { id: 'valid' },
    }

    mockEngine.getClusters.mockReturnValueOnce([
      {
        id: 1,
        latitude: 37.78,
        longitude: -122.42,
        count: 1,
        isCluster: false,
        parentId: -1,
        pointIndex: 1,
        minLeafId: 1,
        values: [],
      },
    ])

    const clusterer = new Supercluster().load([invalidPoint, validPoint])
    const [feature] = clusterer.getClusters([...WORLD_BBOX], 10)

    expect(feature).toBe(validPoint)
    expect(feature?.properties.id).toBe('valid')
  })
})

describe('Supercluster cluster properties', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  it('keeps its own fields when an aggregate has the same name', () => {
    mockEngine.getClusters.mockReturnValueOnce([
      {
        id: 42,
        latitude: 37.78,
        longitude: -122.42,
        count: 1200,
        isCluster: true,
        parentId: -1,
        pointIndex: -1,
        minLeafId: 0,
        values: [1, 2, 3, 4, 5, 6],
      },
    ])

    const clusterer = new Supercluster({
      clusterProperties: [
        { source: 'cluster', reduce: 'sum' },
        { source: 'cluster_id', reduce: 'sum' },
        { source: 'stats.point_count', reduce: 'sum' },
        { source: 'a', key: 'point_count_abbreviated', reduce: 'sum' },
        { source: 'a', key: 'getExpansionRegion', reduce: 'sum' },
        { source: 'a', key: 'total', reduce: 'sum' },
      ],
    }).load([SAMPLE_POINT])
    const [cluster] = clusterer.getClusters([...WORLD_BBOX], 3)

    expect(cluster?.properties).toEqual({
      cluster: true,
      cluster_id: 42,
      point_count: 1200,
      point_count_abbreviated: '1.2k',
      getExpansionRegion: expect.any(Function),
      total: 6,
    })
  })
})

describe('Supercluster coordinate validation', () => {
  let warn: ReturnType<typeof spyOn>

  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
    warn = spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warn.mockRestore()
  })

  const nonFinitePoint: PointFeature = {
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [21, undefined as unknown as number],
    },
    properties: { id: 'broken' },
  }
  const firstValid: PointFeature = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-122.42, 37.78] },
    properties: { id: 'first' },
  }
  const secondValid: PointFeature = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-122.41, 37.79] },
    properties: { id: 'second' },
  }

  it('never packs a non-finite coordinate for the native engine', () => {
    new Supercluster().load([nonFinitePoint, firstValid, secondValid])

    const buffer = mockEngine.setPoints.mock.calls[0]![0] as ArrayBuffer
    expect(new DataView(buffer).getUint32(0, true)).toBe(2)
  })

  it('warns instead of letting the point vanish silently', () => {
    new Supercluster().load([nonFinitePoint, firstValid])

    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toContain('skipped 1 of 2 points')
  })

  it('does not warn when every coordinate is finite', () => {
    new Supercluster().load([firstValid, secondValid])

    expect(warn).not.toHaveBeenCalled()
  })

  it('keeps pointIndex aligned after a leading point is dropped', () => {
    mockEngine.getClusters.mockReturnValueOnce([
      {
        id: 0,
        latitude: 37.78,
        longitude: -122.42,
        count: 1,
        isCluster: false,
        parentId: -1,
        pointIndex: 0,
        minLeafId: 0,
        values: [],
      },
      {
        id: 1,
        latitude: 37.79,
        longitude: -122.41,
        count: 1,
        isCluster: false,
        parentId: -1,
        pointIndex: 1,
        minLeafId: 1,
        values: [],
      },
    ])

    const clusterer = new Supercluster().load([
      nonFinitePoint,
      firstValid,
      secondValid,
    ])
    const features = clusterer.getClusters([...WORLD_BBOX], 10)

    expect(features).toEqual([firstValid, secondValid])
  })

  it('skips the same points when swapping in newer features', () => {
    mockEngine.getClusters.mockReturnValueOnce([
      {
        id: 0,
        latitude: 37.78,
        longitude: -122.42,
        count: 1,
        isCluster: false,
        parentId: -1,
        pointIndex: 0,
        minLeafId: 0,
        values: [],
      },
    ])
    const clusterer = new Supercluster().load([nonFinitePoint, firstValid])
    const newerFirst: PointFeature = {
      ...firstValid,
      properties: { id: 'first', selected: true },
    }

    clusterer.replaceLoadedFeatures([{ ...nonFinitePoint }, newerFirst])
    const [feature] = clusterer.getClusters([...WORLD_BBOX], 10)

    expect(feature).toBe(newerFirst)
  })
})

describe('Supercluster.getClusterMinLeaf', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  const point = (id: string, longitude: number): PointFeature => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [longitude, 52] },
    properties: { id },
  })
  const clusterNode = (minLeafId: number): EngineClusterNode => ({
    id: 10,
    latitude: 52,
    longitude: 21,
    count: 2,
    isCluster: true,
    parentId: -1,
    pointIndex: -1,
    minLeafId,
    values: [],
  })

  it('resolves the min leaf index the engine reports to the loaded feature', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    mockEngine.getClusters.mockReturnValueOnce([clusterNode(0)])
    const unindexable = point('broken', Number.NaN)
    const first = point('first', 21)
    const clusterer = new Supercluster().load([
      unindexable,
      first,
      point('second', 21.0001),
    ])

    const [cluster] = clusterer.getClusters([...WORLD_BBOX], 10)

    // Index 0 is the first indexable point, after the skipped one.
    expect(clusterer.getClusterMinLeaf(cluster as ClusterFeature)).toBe(first)
    warn.mockRestore()
  })

  it('returns the newer feature after replaceLoadedFeatures', () => {
    mockEngine.getClusters.mockReturnValueOnce([clusterNode(1)])
    const clusterer = new Supercluster().load([
      point('a', 21),
      point('b', 21.0001),
    ])
    const [cluster] = clusterer.getClusters([...WORLD_BBOX], 10)
    const newerB = point('b', 21.0001)

    clusterer.replaceLoadedFeatures([point('a', 21), newerB])

    expect(clusterer.getClusterMinLeaf(cluster as ClusterFeature)).toBe(newerB)
  })

  it('swaps the loaded features back in after replaceLoadedFeatures', () => {
    mockEngine.getClusters.mockReturnValueOnce([clusterNode(1)])
    const loaded = [point('a', 21), point('b', 21.0001)]
    const clusterer = new Supercluster().load(loaded)
    const [cluster] = clusterer.getClusters([...WORLD_BBOX], 10)

    clusterer.replaceLoadedFeatures([point('a', 21), point('b', 21.0001)])
    clusterer.replaceLoadedFeatures(loaded)

    expect(clusterer.getClusterMinLeaf(cluster as ClusterFeature)).toBe(
      loaded[1]
    )
  })

  it('returns undefined for a cluster another instance returned', () => {
    mockEngine.getClusters.mockReturnValueOnce([clusterNode(0)])
    const [cluster] = new Supercluster()
      .load([point('a', 21)])
      .getClusters([...WORLD_BBOX], 10)

    expect(
      new Supercluster()
        .load([point('a', 21)])
        .getClusterMinLeaf(cluster as ClusterFeature)
    ).toBeUndefined()
  })
})

describe('Supercluster.replaceLoadedFeatures', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  it('makes no pass over the array it was loaded from', () => {
    const loaded = [SAMPLE_POINT, { ...SAMPLE_POINT }]
    let reads = 0
    const counted = new Proxy(loaded, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) {
          reads++
        }
        return Reflect.get(target, key, receiver)
      },
    })
    const clusterer = new Supercluster().load(counted)
    reads = 0

    clusterer.replaceLoadedFeatures(counted)

    expect(reads).toBe(0)
  })
})

describe('Supercluster.getFeatureId', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  const point = (longitude: number): PointFeature => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [longitude, 52] },
    properties: {},
  })
  const node = (id: number, isCluster: boolean): EngineClusterNode => ({
    id,
    latitude: 52,
    longitude: 21,
    count: isCluster ? 2 : 1,
    isCluster,
    parentId: -1,
    pointIndex: isCluster ? -1 : id,
    minLeafId: isCluster ? 0 : id,
    values: [],
  })

  it('returns the engine id of each point and cluster, also for co-located points', () => {
    mockEngine.getClusters.mockReturnValueOnce([
      node(0, false),
      node(1, false),
      node(10, true),
    ])
    const clusterer = new Supercluster().load([point(21), point(21)])

    const features = clusterer.getClusters([...WORLD_BBOX], 10)

    expect(features.map((feature) => clusterer.getFeatureId(feature))).toEqual([
      0, 1, 10,
    ])
  })

  it('throws for a feature another instance returned', () => {
    mockEngine.getClusters.mockReturnValueOnce([node(0, false)])
    const [feature] = new Supercluster()
      .load([point(21)])
      .getClusters([...WORLD_BBOX], 10)

    expect(() =>
      new Supercluster().load([point(21)]).getFeatureId(feature!)
    ).toThrow('did not return')
  })
})

describe('Supercluster.getAllLeaves', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  it('requests unlimited leaves from the native engine with limit 0', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    clusterer.getAllLeaves(42)

    expect(mockEngine.getLeaves).toHaveBeenCalledWith(42, 0, 0)
  })
})

describe('Supercluster.getClusterBounds', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  const BOUNDS: ClusterBounds = {
    north: 52.4,
    south: 50.0,
    east: 21.1,
    west: 16.9,
  }

  it('returns the native bounds as a [west, south, east, north] bbox', () => {
    mockEngine.getClusterBounds.mockReturnValueOnce(BOUNDS)
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    expect(clusterer.getClusterBounds(42)).toEqual([16.9, 50.0, 21.1, 52.4])
    expect(mockEngine.getClusterBounds).toHaveBeenCalledWith(42)
  })

  it('returns undefined for an id the engine has no bounds for', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    expect(clusterer.getClusterBounds(-1)).toBeUndefined()
  })

  it('fits the expansion region to the bounds without reading the leaves', () => {
    mockEngine.getClusterBounds.mockReturnValueOnce(BOUNDS)
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    const region = clusterer.getClusterExpansionRegion(42)

    expect(region.latitude).toBeCloseTo(51.2, 10)
    expect(region.longitude).toBeCloseTo(19, 10)
    expect(region.latitudeDelta).toBeCloseTo(2.4 * 1.5, 10)
    expect(region.longitudeDelta).toBeCloseTo(4.2 * 1.5, 10)
    expect(mockEngine.getLeaves).not.toHaveBeenCalled()
  })

  it('keeps the default expansion region for an id without bounds', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    expect(clusterer.getClusterExpansionRegion(-1)).toEqual({
      latitude: 0,
      longitude: 0,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    })
  })
})

describe('Supercluster numeric input validation', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
  })

  it('passes Infinity, supercluster-style, to the native engine as unlimited', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    clusterer.getLeaves(42, Infinity)
    clusterer.getLeaves(42, NaN, 3)

    expect(mockEngine.getLeaves.mock.calls as unknown[]).toEqual([
      [42, 0, 0],
      [42, 0, 3],
    ])
  })

  it('rejects a cluster id that is not a 32-bit integer before reaching native', () => {
    const clusterer = new Supercluster().load([SAMPLE_POINT])

    for (const query of [
      () => clusterer.getChildren(1.5),
      () => clusterer.getLeaves(Infinity),
      () => clusterer.getAllLeaves(NaN),
      () => clusterer.getClusterExpansionZoom(1e12),
      () => clusterer.getClusterBounds(-0.5),
      () => clusterer.getClusterExpansionRegion(0.5),
    ]) {
      expect(query).toThrow(
        'react-native-better-clustering: clusterId must be a 32-bit integer'
      )
    }
    expect(mockEngine.getChildren).not.toHaveBeenCalled()
    expect(mockEngine.getLeaves).not.toHaveBeenCalled()
    expect(mockEngine.getClusterBounds).not.toHaveBeenCalled()
    expect(mockEngine.getClusterExpansionZoom).not.toHaveBeenCalled()
  })

  it('rejects invalid options on load, naming the option, without creating an engine', () => {
    const clusterer = new Supercluster({ maxZoom: 100 })

    expect(() => clusterer.load([SAMPLE_POINT])).toThrow(
      'react-native-better-clustering: maxZoom must be an integer from 0 to 30, got 100.'
    )
    expect(mockEngine.setOptions).not.toHaveBeenCalled()
    expect(clusterer.isLoaded).toBe(false)
  })

  it('rejects invalid options from loadAsync as a rejection', async () => {
    const clusterer = new Supercluster({ minZoom: 12, maxZoom: 10 })

    await expect(clusterer.loadAsync([SAMPLE_POINT])).rejects.toThrow(
      'minZoom (12) must not be greater than maxZoom (10)'
    )
    expect(mockEngine.buildAsync).not.toHaveBeenCalled()
  })
})

describe('Supercluster.loadAsync', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEngine.isBuilt = false
    mockEngine.buildAsync.mockImplementation(() => {
      mockEngine.isBuilt = true
      return Promise.resolve()
    })
  })

  it('builds the native index asynchronously', async () => {
    const clusterer = new Supercluster()

    await expect(clusterer.loadAsync([SAMPLE_POINT])).resolves.toBe(clusterer)
    expect(mockEngine.buildAsync).toHaveBeenCalledTimes(1)
    expect(mockEngine.build).not.toHaveBeenCalled()
    expect(clusterer.isLoaded).toBe(true)
  })

  it('returns empty clusters from getClustersFromRegion until loaded', async () => {
    let resolveBuild: (() => void) | undefined
    mockEngine.buildAsync.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveBuild = resolve
        })
    )

    const clusterer = new Supercluster()
    const loadPromise = clusterer.loadAsync([SAMPLE_POINT])

    expect(clusterer.isLoaded).toBe(false)
    expect(
      clusterer.getClustersFromRegion(
        {
          latitude: 37.78,
          longitude: -122.42,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        },
        { width: 400, height: 800 }
      )
    ).toEqual([])

    resolveBuild?.()
    mockEngine.isBuilt = true
    await loadPromise

    expect(clusterer.isLoaded).toBe(true)
  })

  it('builds from the native index of a previous instance', async () => {
    const previous = new Supercluster()
    await previous.loadAsync([SAMPLE_POINT])
    jest.clearAllMocks()

    const next = new Supercluster()
    await expect(next.loadAsyncFrom([SAMPLE_POINT], previous)).resolves.toBe(
      next
    )
    expect(mockEngine.buildAsyncFrom).toHaveBeenCalledTimes(1)
    expect(mockEngine.buildAsyncFrom.mock.calls[0]![0]).toBe(mockEngine)
    expect(mockEngine.buildAsync).not.toHaveBeenCalled()
    expect(next.isLoaded).toBe(true)
  })

  it('builds from scratch without a previous instance, or a destroyed one', async () => {
    const destroyed = new Supercluster()
    await destroyed.loadAsync([SAMPLE_POINT])
    destroyed.destroy()
    jest.clearAllMocks()

    await new Supercluster().loadAsyncFrom([SAMPLE_POINT], null)
    await new Supercluster().loadAsyncFrom([SAMPLE_POINT], destroyed)

    expect(mockEngine.buildAsync).toHaveBeenCalledTimes(2)
    expect(mockEngine.buildAsyncFrom).not.toHaveBeenCalled()
  })
})
