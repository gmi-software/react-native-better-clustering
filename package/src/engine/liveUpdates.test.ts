/**
 * A chain of `loadAsyncFrom`, as a live feed makes, against a load of the same
 * points from scratch: the same clusters, ids, counts, values, leaves, warnings
 * and errors. Runs on the supercluster-backed fake engine, which reads the
 * packed buffer as the native one does.
 */
import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test'

import type { PointFeature } from '../geojson'
import {
  createFakeClusterEngine,
  fakeClusterEngineBuilds,
} from '../__tests__/fakes/fakeClusterEngine'
import type { SuperclusterOptions } from './types'

let nextBuildFails = false

mock.module('react-native-nitro-modules', () => ({
  NitroModules: {
    createHybridObject: () => {
      const engine = createFakeClusterEngine()
      if (nextBuildFails) {
        nextBuildFails = false
        engine.buildAsyncFrom = () => Promise.reject(new Error('no memory'))
      }
      return engine
    },
    updateMemorySize: <T>(engine: T) => engine,
  },
}))

const { isClusterFeature } = await import('../geojson')
const { Supercluster } = await import('./Supercluster')

type Props = { id: string; weight: number }
type Point = PointFeature<Props>
type Index = InstanceType<typeof Supercluster<Props>>

const WORLD = [-180, -90, 180, 90] as const
const SUMS: SuperclusterOptions = {
  clusterProperties: [
    { source: 'weight', key: 'total', reduce: 'sum' },
    { source: 'weight', key: 'heaviest', reduce: 'max' },
  ],
}

function createRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let created = 0
function point(longitude: number, latitude: number, weight = 1): Point {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [longitude, latitude] },
    properties: { id: `p${created++}`, weight },
  }
}

/** Everything queries say about `index`, with every point as its object. */
function contents(index: Index) {
  return [0, 4, 9, 17].map((zoom) =>
    index.getClusters([...WORLD], zoom).map((feature) => {
      const id = index.getFeatureId(feature)
      if (!isClusterFeature(feature)) {
        return [id, feature]
      }
      const { getExpansionRegion, ...properties } = feature.properties
      return [
        id,
        feature.geometry.coordinates,
        properties,
        getExpansionRegion(),
        index.getClusterMinLeaf(feature),
        index.getLeaves(id, Infinity),
        index.getClusterBounds(id),
      ]
    })
  )
}

const warn = spyOn(console, 'warn').mockImplementation(() => {})

/** What `load` returns and warns about. */
async function warningsOf<T>(load: () => Promise<T>): Promise<[T, unknown[]]> {
  warn.mockClear()
  const result = await load()
  return [result, warn.mock.calls.slice()]
}

afterEach(() => {
  fakeClusterEngineBuilds.hold = false
  fakeClusterEngineBuilds.held.length = 0
})

describe('loadAsyncFrom over live updates', () => {
  it.each([
    ['features changed in place', undefined, false],
    ['clusterProperties and features changed in place', SUMS, false],
    ['features that never change', undefined, true],
  ])(
    'builds what a full load builds, with %s',
    async (_, options, featuresNeverChange) => {
      for (let seed = 1; seed <= 25; seed++) {
        const random = createRandom(seed)
        const int = (n: number) => Math.floor(random() * n)
        // Near each other, so most of them cluster.
        const place = () => (random() < 0.06 ? NaN : 20 + int(50) / 100)
        const make = () => point(place(), place(), int(9))
        let points = Array.from({ length: 5 + int(30) }, make)
        // As the hooks start a chain, and as an index that keeps no buffer does.
        const first = new Supercluster<Props>(options)
        let active = await (seed % 5 === 0
          ? first.loadAsync(points)
          : first.loadAsyncFrom(points, null))

        for (let update = 0; update < 12; update++) {
          const next = points.slice()
          for (let edits = int(4); edits > 0; edits--) {
            const at = int(next.length)
            const target = next[at]
            const edit = int(8)
            if (edit === 0) next.splice(at, 0, make())
            else if (target == null) continue
            else if (edit === 1) next.splice(at, 1)
            else if (edit === 2) next[at] = next[int(next.length)]!
            else if (edit === 3) next.reverse()
            else if (edit === 4) {
              next[at] = {
                ...target,
                properties: { ...target.properties, weight: int(9) },
              }
            } else if (edit <= 6 || featuresNeverChange) next[at] = make()
            else {
              target.geometry.coordinates[int(2)] = place()
              target.properties.weight = int(9)
            }
          }
          points = next

          // A build that fails has written other points into the kept buffer.
          if (random() < 0.15) {
            nextBuildFails = true
            const failing = new Supercluster<Props>(options)
            await expect(
              failing.loadAsyncFrom(
                points.toReversed(),
                active,
                featuresNeverChange
              )
            ).rejects.toThrow('no memory')
            failing.destroy()
          }
          const [updated, warnings] = await warningsOf(() =>
            new Supercluster<Props>(options).loadAsyncFrom(
              points,
              active,
              featuresNeverChange
            )
          )
          active.destroy()
          active = updated
          const [fresh, expected] = await warningsOf(() =>
            new Supercluster<Props>(options).loadAsync(points)
          )
          expect(contents(active)).toEqual(contents(fresh))
          expect(warnings).toEqual(expected)
          fresh.destroy()
        }
      }
    }
  )

  const near = () => [point(20, 20), point(20.001, 20), point(21, 21)]

  it('leaves a build that is still running the points it was given', async () => {
    const points = near()
    const first = await new Supercluster<Props>().loadAsync(points)
    const second = await new Supercluster<Props>().loadAsyncFrom(points, first)
    const moved = points.with(1, point(25, 25))
    const movedAgain = moved.with(1, point(30, 30))

    fakeClusterEngineBuilds.hold = true
    const third = new Supercluster<Props>()
    const thirdLoad = third.loadAsyncFrom(moved, second)
    // Writes into the buffer `third` was loaded from, before it builds.
    const fourth = new Supercluster<Props>()
    const fourthLoad = fourth.loadAsyncFrom(movedAgain, third)
    fakeClusterEngineBuilds.held.splice(0).forEach((build) => build())
    await Promise.all([thirdLoad, fourthLoad])

    for (const [index, data] of [
      [third, moved],
      [fourth, movedAgain],
    ] as const) {
      const fresh = new Supercluster<Props>().load(data)
      expect(contents(index)).toEqual(contents(fresh))
    }
    expect(second.isLoaded).toBe(true)
  })

  it.each([
    ['no points', []],
    ['no valid points', [point(NaN, 20), point(20, NaN)]],
  ])('takes over from an index with %s', async (_, none) => {
    for (const options of [undefined, SUMS]) {
      let active = await new Supercluster<Props>(options).loadAsyncFrom(
        none,
        null,
        true
      )
      expect(contents(active)).toEqual([[], [], [], []])
      for (const points of [near(), none, near()]) {
        active = await new Supercluster<Props>(options).loadAsyncFrom(
          points,
          active,
          true
        )
        expect(contents(active)).toEqual(
          contents(new Supercluster<Props>(options).load(points))
        )
      }
    }
  })

  it('packs only what changed from the first update on', async () => {
    const writes = spyOn(DataView.prototype, 'setFloat64')
    const points = near()
    const first = await new Supercluster<Props>().loadAsyncFrom(points, null)
    writes.mockClear()
    await new Supercluster<Props>().loadAsyncFrom(
      points.with(1, point(25, 25)),
      first,
      true
    )
    const written = writes.mock.calls.map(([, value]) => value)
    writes.mockRestore()
    expect(written).toEqual([25, 25])
  })

  it('loads the next points after one that throws halfway', async () => {
    const points = near()
    const first = await new Supercluster<Props>().loadAsync(points)
    const second = await new Supercluster<Props>().loadAsyncFrom(points, first)
    const broken = points
      .with(0, point(1, 1))
      .with(1, { ...points[1]!, geometry: null as never })

    const full = new Supercluster<Props>().loadAsync(broken)
    const update = new Supercluster<Props>().loadAsyncFrom(broken, second)
    const message = await full.catch((error: Error) => error.message)
    expect(message).toBeString()
    await expect(update).rejects.toThrow(message as string)

    const third = await new Supercluster<Props>().loadAsyncFrom(points, second)
    expect(contents(third)).toEqual(
      contents(new Supercluster<Props>().load(points))
    )
  })

  it('packs the values of new clusterProperties', async () => {
    const points = [point(20, 20, 3), point(20.001, 20, 4)]
    const other = { clusterProperties: [{ source: 'id', reduce: 'max' }] }
    let active = await new Supercluster<Props>().loadAsync(points)
    for (const options of [SUMS, other as SuperclusterOptions, {}, SUMS]) {
      active = await new Supercluster<Props>(options).loadAsyncFrom(
        points,
        active,
        true
      )
      expect(contents(active)).toEqual(
        contents(new Supercluster<Props>(options).load(points))
      )
    }
  })
})
