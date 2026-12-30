/**
 * Plain GeoJSON in, and what the queries return for it. The types of the
 * package promise the caller's own objects back, so these tests check just
 * that: `properties: null`, an altitude and readonly data come back as they
 * were passed in.
 *
 * Runs the real `Supercluster` on the supercluster-backed fake engine.
 */
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, render, renderHook } from '@testing-library/react'
import type { Feature, GeoJsonProperties, Point } from 'geojson'
import React, { type ReactElement } from 'react'

import type { ClusterFeature, PointFeature } from '../geojson'
import type { MapRegion } from '../types'
import {
  createFakeClusterEngine,
  fakeClusterEngineStats,
  resetFakeClusterEngineStats,
} from '../__tests__/fakes/fakeClusterEngine'

mock.module('react-native-nitro-modules', () => ({
  NitroModules: {
    createHybridObject: () => createFakeClusterEngine(),
    updateMemorySize: <T,>(engine: T) => engine,
  },
}))

const { isClusterFeature } = await import('../geojson')
const { Supercluster } = await import('../engine/publicSupercluster')
const { useClusterer } = await import('./useClusterer')
const { Clusterer } = await import('../clusterer/Clusterer')

type Item =
  PointFeature<GeoJsonProperties, number[]> | ClusterFeature<{ total: number }>

const SIZE = { width: 400, height: 800 }
const REGION: MapRegion = {
  latitude: 50.05,
  longitude: 19.95,
  latitudeDelta: 0.1,
  longitudeDelta: 0.1,
}
const WORLD: [number, number, number, number] = [-180, -85, 180, 85]
const OPTIONS = {
  clusterProperties: [
    { source: 'price', key: 'total', reduce: 'sum' as const },
  ],
}

function feature(
  coordinates: number[],
  properties: GeoJsonProperties
): Feature<Point> {
  return Object.freeze({
    type: 'Feature',
    geometry: Object.freeze({
      type: 'Point',
      coordinates: Object.freeze(coordinates) as number[],
    }),
    properties: properties && Object.freeze(properties),
  } satisfies Feature<Point>)
}

/**
 * A cluster of three, one point on its own, and two points to skip. Frozen, so
 * a write to the caller's data throws.
 */
const NULL_IN_CLUSTER = feature([19.95, 50.05, 219], null)
const PRICED_A = feature([19.9501, 50.0501, 220], { price: 3 })
const PRICED_B = feature([19.9502, 50.0502], { price: 4 })
const NULL_ALONE = feature([19.98, 50.08, 300], null)
const DATA: readonly Feature<Point>[] = Object.freeze([
  feature([], { price: 100 }),
  NULL_IN_CLUSTER,
  PRICED_A,
  feature([19.95, NaN], null),
  PRICED_B,
  NULL_ALONE,
])
const LEAVES = [NULL_IN_CLUSTER, PRICED_A, PRICED_B]

function split(items: Item[]) {
  return {
    clusters: items.filter(isClusterFeature),
    points: items.filter((item) => !isClusterFeature(item)),
  }
}

/** The one cluster holds what its type says and no field of a point. */
function expectTotals(cluster: ClusterFeature<{ total: number }>) {
  expect(cluster.properties).toEqual({
    cluster: true,
    cluster_id: expect.any(Number),
    point_count: 3,
    point_count_abbreviated: '3',
    getExpansionRegion: expect.any(Function),
    total: 7,
  })
  expect(cluster.geometry.coordinates).toHaveLength(2)
}

const realWarn = console.warn

beforeEach(() => {
  resetFakeClusterEngineStats()
  // The two points with bad coordinates are reported.
  console.warn = mock(() => {})
})

afterEach(() => {
  console.warn = realWarn
})

describe('Supercluster with plain GeoJSON', () => {
  const load = () =>
    new Supercluster<GeoJsonProperties, { total: number }, number[]>(
      OPTIONS
    ).load(DATA)

  it('returns the points of getClusters and getClustersFromRegion as they were passed in', () => {
    const index = load()
    for (const items of [
      index.getClusters(WORLD, 12),
      index.getClustersFromRegion(REGION, SIZE),
    ]) {
      const { clusters, points } = split(items)
      expect(points).toHaveLength(1)
      expect(points[0]).toBe(NULL_ALONE)
      expect(points[0]!.properties).toBeNull()
      expect(points[0]!.geometry.coordinates).toEqual([19.98, 50.08, 300])
      expect(clusters).toHaveLength(1)
      expectTotals(clusters[0]!)
    }
  })

  it('returns the leaves and children of a cluster as they were passed in', () => {
    const index = load()
    const [cluster] = split(index.getClusters(WORLD, 12)).clusters
    const id = cluster!.properties.cluster_id

    const leaves = index.getLeaves(id, Infinity)
    expect(new Set(leaves)).toEqual(new Set(LEAVES))
    for (const leaf of leaves) {
      expect(LEAVES).toContain(leaf as Feature<Point>)
    }
    expect(new Set(index.getAllLeaves(id))).toEqual(new Set(leaves))

    // One level down at a time, until only points are left.
    const found: Item[] = []
    const visit = (clusterId: number) => {
      for (const child of index.getChildren(clusterId)) {
        if (isClusterFeature(child)) visit(child.properties.cluster_id)
        else found.push(child)
      }
    }
    visit(id)
    expect(found).toHaveLength(3)
    for (const child of found) {
      expect(LEAVES).toContain(child as Feature<Point>)
    }
  })

  it('counts null properties as 0 in clusterProperties', () => {
    const index = new Supercluster<null, { total: number }>(OPTIONS)
    const point: PointFeature<null> = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [1, 2] },
      properties: null,
    }
    index.load([point, { ...point }])
    const [cluster] = index.getClusters(WORLD, 3)
    expect(cluster!.properties).toMatchObject({ point_count: 2, total: 0 })
  })

  it('names the point when the engine returns an index it was not given', () => {
    const index = new Supercluster()
    index.load([])
    const engine = createFakeClusterEngine()
    const unknown = { ...engine, getLeaves: () => [{ pointIndex: 7 }] }
    Object.assign(index, { engine: unknown })
    expect(() => index.getLeaves(1)).toThrow('unknown point 7')
  })
})

describe('useClusterer with plain GeoJSON', () => {
  async function flush() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
  }

  it('returns points as they were passed in and typed clusters', async () => {
    const { result } = renderHook(() =>
      useClusterer<GeoJsonProperties, { total: number }>(
        DATA,
        SIZE,
        REGION,
        OPTIONS
      )
    )
    await flush()

    const [items, index] = result.current
    const { clusters, points } = split(items)
    expect(points).toHaveLength(1)
    expect(points[0]).toBe(NULL_ALONE)
    expect(clusters).toHaveLength(1)
    expectTotals(clusters[0]!)
    const leaves = index.getLeaves(clusters[0]!.properties.cluster_id)
    expect(leaves).toHaveLength(3)
    expect(leaves).toContain(NULL_IN_CLUSTER)
  })

  it('compares null properties without a rebuild', async () => {
    const { rerender, result } = renderHook(
      ({ data }) => useClusterer(data, SIZE, REGION, OPTIONS),
      { initialProps: { data: DATA } }
    )
    await flush()
    const copy = DATA.map((item) => ({ ...item }))
    rerender({ data: copy })
    rerender({ data: copy.slice() })
    await flush()

    expect(fakeClusterEngineStats.builds).toBe(1)
    const cluster = result.current[0].find(isClusterFeature)!
    const leaves = result.current[1].getLeaves(cluster.properties.cluster_id)
    // The newest objects, which are not the ones the index was built from.
    expect(leaves).toContain(copy[1]!)
  })

  it('hands them to renderItem of Clusterer', async () => {
    const seen = new Set<unknown>()
    const renderItem = (
      item:
        | PointFeature<GeoJsonProperties, number[]>
        | ClusterFeature<NonNullable<GeoJsonProperties>>
    ): ReactElement => {
      if (!isClusterFeature(item)) seen.add(item)
      return <React.Fragment key={item.id ?? 'point'} />
    }
    render(
      <Clusterer
        data={DATA}
        mapDimensions={SIZE}
        region={REGION}
        renderItem={renderItem}
      />
    )
    await flush()
    expect([...seen]).toEqual([NULL_ALONE])
  })
})
