import { describe, expect, it, jest, mock } from 'bun:test'

import type { ClusterEngine } from '../specs/ClusterEngine.nitro'
import { coordsToGeoJSONFeature, isClusterFeature } from '../geojson'
import { packPoints } from '../utils/packPoints'
import { createNitroModulesMock } from './index'

mock.module('react-native-nitro-modules', () => createNitroModulesMock())
const { Supercluster } = await import('../engine')

const OPTIONS = {
  radius: 40,
  minPoints: 2,
  minZoom: 0,
  maxZoom: 16,
  extent: 512,
  nodeSize: 64,
  reducers: [],
}
const WORLD = { west: -180, south: -85, east: 180, north: 85 }
const NEAR = [
  { latitude: 52.2, longitude: 21 },
  { latitude: 52.2001, longitude: 21.0001 },
]
const FAR = { latitude: -33.9, longitude: 151.2 }

function createEngine(): ClusterEngine {
  const engine = createNitroModulesMock().NitroModules.createHybridObject(
    'ClusterEngine'
  ) as ClusterEngine
  engine.setOptions(OPTIONS)
  engine.setPoints(packPoints([...NEAR, FAR]).buffer)
  return engine
}

function builtEngine(): { engine: ClusterEngine; clusterId: number } {
  const engine = createEngine()
  engine.build()
  const nodes = engine.getClusters({ ...WORLD, zoom: 5 })
  return { engine, clusterId: nodes.find((node) => node.isCluster)!.id }
}

describe('createNitroModulesMock', () => {
  it('clusters close points and leaves the others', () => {
    const { engine } = builtEngine()

    const nodes = engine.getClusters({ ...WORLD, zoom: 5 })

    expect(nodes.map((node) => node.count).sort()).toEqual([1, 2])
  })

  it('runs the real Supercluster with aggregated properties', async () => {
    const data = [
      coordsToGeoJSONFeature([21, 52.2], { price: 10, stats: { rating: 4 } }),
      coordsToGeoJSONFeature([21.0001, 52.2001], {
        price: 30,
        stats: { rating: 2 },
      }),
      coordsToGeoJSONFeature([21.0002, 52.2002], {
        price: 20,
        stats: { rating: 5 },
      }),
    ]
    const index = new Supercluster({
      clusterProperties: [
        { source: 'price', reduce: 'sum', key: 'total' },
        { source: 'price', reduce: 'min', key: 'from' },
        { source: 'stats.rating', reduce: 'max', key: 'best' },
      ],
    })
    await index.loadAsync(data)

    const cluster = index
      .getClusters([20, 52, 22, 53], 5)
      .find(isClusterFeature)!

    expect(cluster.properties).toMatchObject({
      point_count: 3,
      total: 60,
      from: 10,
      best: 5,
    })
    expect(index.getLeaves(cluster.properties.cluster_id, Infinity)).toEqual(
      data
    )
  })

  it('creates the HybridObjects of other libraries', () => {
    const storage = { get: () => 'value' }
    const { NitroModules } = createNitroModulesMock({ Storage: () => storage })

    expect(NitroModules.createHybridObject('Storage')).toBe(storage)
    expect(NitroModules.hasHybridObject('Storage')).toBe(true)
    expect(NitroModules.hasHybridObject('ClusterEngine')).toBe(true)
  })

  it('names a HybridObject it has no mock of', () => {
    const { NitroModules } = createNitroModulesMock()

    expect(NitroModules.hasHybridObject('Camera')).toBe(false)
    expect(() => NitroModules.createHybridObject('Camera')).toThrow(
      'createNitroModulesMock({ "Camera"'
    )
  })

  it('builds under fake timers', async () => {
    const engine = createEngine()
    jest.useFakeTimers()
    try {
      const build = engine.buildAsync()
      expect(engine.isBuilt).toBe(false)
      await build
      expect(engine.isBuilt).toBe(true)
    } finally {
      jest.useRealTimers()
    }
  })

  it('discards a build whose points changed before it landed', async () => {
    const engine = createEngine()
    const build = engine.buildAsync()
    engine.setPoints(packPoints([FAR]).buffer)

    await build

    expect(engine.isBuilt).toBe(false)
    expect(() => engine.getClusters({ ...WORLD, zoom: 5 })).toThrow('build()')
  })

  // What ClusterEngineCore.hpp returns; supercluster throws for all of these.
  it('answers for a point id like the native engine', () => {
    const { engine } = builtEngine()

    expect(engine.getChildren(2)).toEqual([])
    expect(engine.getLeaves(2, 0, 0).map((leaf) => leaf.id)).toEqual([2])
    expect(engine.getLeaves(2, 0, 1)).toEqual([])
    expect(engine.getClusterBounds(2)).toEqual({
      north: FAR.latitude,
      south: FAR.latitude,
      east: FAR.longitude,
      west: FAR.longitude,
    })
    expect(engine.getClusterExpansionZoom(2)).toBe(OPTIONS.maxZoom + 1)
  })

  it.each([-1, 3, 999_999])(
    'answers for the unknown id %d like the native engine',
    (id) => {
      const { engine } = builtEngine()

      expect(engine.getChildren(id)).toEqual([])
      expect(engine.getLeaves(id, 0, 0)).toEqual([])
      expect(engine.getClusterBounds(id)).toBeUndefined()
      expect(engine.getClusterExpansionZoom(id)).toBe(OPTIONS.maxZoom)
    }
  )

  it('pages through the leaves of a cluster', () => {
    const { engine, clusterId } = builtEngine()

    expect(engine.getLeaves(clusterId, 0, -1)).toHaveLength(2)
    expect(engine.getLeaves(clusterId, 1, 0)).toHaveLength(1)
    expect(engine.getLeaves(clusterId, NaN, 1)).toHaveLength(1)
  })

  it('clamps coordinates that are out of range', () => {
    const engine = createEngine()
    engine.setPoints(packPoints([{ latitude: -120, longitude: 181 }]).buffer)
    engine.build()

    const box = { north: -85.05, south: -85.05, east: 180, west: 180 }
    expect(engine.getClusters({ ...WORLD, south: -90, zoom: 5 })).toMatchObject(
      [{ id: 0, latitude: -85.05, longitude: 180 }]
    )
    expect(engine.getClusterBounds(0)).toEqual(box)
  })

  it('keeps cluster ids apart from point ids when points are dropped', () => {
    const engine = createEngine()
    const invalid = { latitude: NaN, longitude: 0 }
    engine.setOptions({ ...OPTIONS, maxZoom: 0 })
    engine.setPoints(packPoints([...NEAR, invalid, invalid, FAR]).buffer)
    engine.build()

    const nodes = engine.getClusters({ ...WORLD, zoom: 0 })
    const { id } = nodes.find((node) => node.isCluster)!

    expect(nodes.find((node) => !node.isCluster)!.id).toBe(4)
    expect(id).toBeGreaterThan(4)
    expect(engine.getLeaves(id, 0, 0).map((leaf) => leaf.id)).toEqual([0, 1])
    expect(engine.getChildren(id)).toHaveLength(2)
    expect(engine.getClusterBounds(id)!.north).toBe(NEAR[1]!.latitude)
    expect(engine.getClusterExpansionZoom(id)).toBe(1)
    expect(engine.getLeaves(4, 0, 0).map((leaf) => leaf.id)).toEqual([4])
  })

  it('keeps its own copy of the options', () => {
    const engine = createEngine()
    const reducers: Array<'sum' | 'max'> = ['sum']
    engine.setOptions({ ...OPTIONS, reducers })
    engine.setPoints(packPoints(NEAR, { values: [[10], [30]] }).buffer)
    reducers[0] = 'max'
    engine.build()

    expect(engine.getClusters({ ...WORLD, zoom: 5 })[0]!.values).toEqual([40])
  })

  it('rejects bad options and keeps the index', () => {
    const { engine } = builtEngine()

    expect(() => engine.setOptions({ ...OPTIONS, radius: -1 })).toThrow(
      'radius'
    )
    expect(engine.getClusters({ ...WORLD, zoom: 5 })).toHaveLength(2)
  })

  it('drops the points and the index for a malformed buffer', () => {
    const { engine } = builtEngine()

    expect(() => engine.setPoints(new ArrayBuffer(0))).toThrow('buffer layout')
    expect(engine.isBuilt).toBe(false)
    expect(engine.pointCount).toBe(0)
  })

  it.each([NaN, 1.5, 2 ** 31])('rejects the cluster id %d', (id) => {
    const { engine } = builtEngine()

    expect(() => engine.getChildren(id)).toThrow('clusterId')
    expect(() => engine.getLeaves(id, 0, 0)).toThrow('clusterId')
    expect(() => engine.getClusterBounds(id)).toThrow('clusterId')
    expect(() => engine.getClusterExpansionZoom(id)).toThrow('clusterId')
  })
})
