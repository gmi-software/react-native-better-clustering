/**
 * `repackPoints` against a full load of the same points: `partitionValidPoints`,
 * `extractGeoJSONAggregationValues` and `packPointFeatures`.
 */
import { describe, expect, it, spyOn } from 'bun:test'

import type { ClusterPropertyConfig } from '../engine/types'
import { partitionValidPoints } from '../engine/validatePoints'
import type { PointFeature } from '../geojson'
import { extractGeoJSONAggregationValues } from './clusterProperties'
import { packPointFeatures } from './packPoints'
import { repackPoints, type PackedPointsState } from './repackPoints'

type Point = PointFeature<Record<string, unknown> | null>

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

const NONE: ClusterPropertyConfig[] = []
const TWO: ClusterPropertyConfig[] = [
  { source: 'n.b', reduce: 'max', key: 'x' },
  { source: 'a', reduce: 'sum' },
]
const CONFIGS = [
  NONE,
  TWO,
  [{ source: 'a', reduce: 'sum' }],
  // As many values as the one before, from another property.
  [{ source: 'missing.deep', reduce: 'min' }],
] satisfies ClusterPropertyConfig[][]

function point(
  longitude: unknown,
  latitude: unknown,
  properties: Record<string, unknown> | null = { a: 1, n: { b: 2 } }
): Point {
  return {
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [longitude as number, latitude as number],
    },
    properties,
  }
}

/** Fails unless `packed` holds what a full load of `points` packs. */
function expectFullPack(
  { packed, valid, invalidIndices }: ReturnType<typeof repackPoints>,
  points: Point[],
  configs: ClusterPropertyConfig[]
) {
  const full = partitionValidPoints(points)
  const { buffer } = packPointFeatures(full.valid, {
    values: extractGeoJSONAggregationValues(full.valid, configs),
  })
  expect(packed.count).toBe(full.valid.length)
  // Without points a full pack has no values to size the records by, so it
  // writes the header of a buffer without values.
  if (full.valid.length > 0) {
    // The kept buffer may have room for more points.
    const bytes = new Uint8Array(packed.buffer, 0, buffer.byteLength)
    expect(Buffer.compare(bytes, new Uint8Array(buffer))).toBe(0)
  }
  expect(invalidIndices).toEqual(full.invalidIndices)
  expect(valid.length).toBe(full.valid.length)
  expect(valid.every((feature, i) => feature === full.valid[i])).toBe(true)
}

describe('repackPoints', () => {
  it.each([
    ['by value, with features changed in place', false],
    ['by identity', true],
  ])('packs what a full load packs over random updates, %s', (_, identity) => {
    const odd = [NaN, Infinity, -Infinity, undefined, null, '5', -0, 0, {}]
    for (let seed = 1; seed <= 150; seed++) {
      const random = createRandom(seed)
      const int = (n: number) => Math.floor(random() * n)
      const oddly = (chance: number, value: unknown) =>
        random() < chance ? odd[int(odd.length)] : value
      const properties = () =>
        random() < 0.05
          ? null
          : { a: oddly(0.2, random()), n: oddly(0.2, { b: random() }) }
      const make = () =>
        point(
          oddly(0.04, random() * 360 - 180),
          oddly(0.04, random() * 180 - 90),
          properties()
        )

      let points = Array.from({ length: int(40) }, make)
      let configs = CONFIGS[int(CONFIGS.length)]!
      let packed: PackedPointsState | null = null
      let valid: ReadonlyArray<Point> = []
      for (let step = 0; step < 25; step++) {
        const next = points.slice()
        for (let edits = int(5); edits > 0; edits--) {
          const at = int(next.length + 1)
          const target = next[at]
          const edit = int(9)
          if (edit === 0) next.splice(at, 0, make())
          else if (edit === 1) next.push(make())
          else if (edit === 2) next.splice(at, 1 + int(3))
          else if (edit === 3) next.reverse()
          else if (target == null) continue
          else if (edit === 4) next[at] = make()
          else if (edit === 5) next[at] = next[int(next.length)]!
          else if (edit === 6) next[at] = { ...target }
          else if (!identity && edit === 7) {
            target.geometry.coordinates[int(2)] = oddly(0.4, 7) as number
          } else if (!identity && target.properties != null) {
            target.properties.a = oddly(0.4, random())
          }
        }
        if (random() < 0.05) {
          configs = CONFIGS[int(CONFIGS.length)]!
        }
        points = next

        const result: ReturnType<
          typeof repackPoints<Point['properties'], [number, number]>
        > = repackPoints(packed, points, configs, identity ? valid : null)
        expectFullPack(result, points, configs)
        packed = result.packed
        valid = result.valid
      }
    }
  })

  const base = () => [
    point(1, 1),
    point(2, 2),
    point(NaN, 3),
    point(4, 4),
    point(5, 5),
  ]
  type Change = (points: Point[]) => Point[]
  const changes: Array<[string, Change]> = [
    ['nothing', (points) => points],
    ['a move', (points) => points.with(1, point(2.5, 2))],
    ['new properties', (p) => p.with(3, point(4, 4, { a: 9, n: null }))],
    ['a point added at the end', (points) => [...points, point(6, 6)]],
    ['a point added in front', (points) => [point(0.5, 0), ...points]],
    ['a point removed from the middle', (points) => points.toSpliced(1, 1)],
    ['a point removed from the end', (points) => points.slice(0, -1)],
    ['points in another order', (points) => points.toReversed()],
    ['one object at two places', (points) => points.with(4, points[0]!)],
    ['an invalid point that became valid', (p) => p.with(2, point(3, 3))],
    ['a valid point that became invalid', (p) => p.with(0, point(1, NaN))],
    ['a coordinate as text', (points) => points.with(1, point('2', 2))],
    ['0 that became -0', (points) => points.with(0, point(-0, 1, { a: -0 }))],
    ['no points', () => []],
  ]
  describe.each([
    ['no values', NONE],
    ['two values', TWO],
  ])('with %s', (_, configs) => {
    it.each(changes)('handles %s, and back', (__, change) => {
      const before = base().with(0, point(0, 1, { a: 0 }))
      const after = change(before)
      for (const identity of [false, true]) {
        let last = repackPoints<Point['properties'], [number, number]>(
          null,
          before,
          configs,
          null
        )
        for (const points of [after, before, after]) {
          last = repackPoints(
            last.packed,
            points,
            configs,
            identity ? last.valid : null
          )
          expectFullPack(last, points, configs)
        }
      }
    })
  })

  it('writes only the points that changed', () => {
    const setFloat64 = spyOn(DataView.prototype, 'setFloat64')
    const points = Array.from({ length: 1000 }, (_, i) =>
      point((i + 1) / 10, 1)
    )
    const moved = points.with(500, point(170, 1))
    for (const identity of [false, true]) {
      const { packed, valid } = repackPoints(null, points, TWO, null)
      setFloat64.mockClear()

      repackPoints(packed, moved, TWO, identity ? valid : null)

      // Its two coordinates: the values are the same.
      expect(setFloat64).toHaveBeenCalledTimes(2)
    }
    setFloat64.mockRestore()
  })

  it('reads no feature it skips by identity', () => {
    const read = () => {
      throw new Error('read')
    }
    const points = [point(1, 1), point(2, 2)]
    const { packed, valid } = repackPoints(null, points, NONE, null)
    points.forEach((feature) =>
      Object.defineProperty(feature, 'geometry', { get: read })
    )

    expect(() => repackPoints(packed, points, NONE, valid)).not.toThrow()
  })

  it('keeps its buffer while the points fit and fill half of it', () => {
    const many = Array.from({ length: 100 }, (_, i) => point(i, 1))
    const { packed } = repackPoints(null, many, NONE, null)
    const same = (points: Point[]) =>
      repackPoints(packed, points, NONE, null).packed.buffer === packed.buffer

    expect(same(many.slice(0, 60))).toBe(true)
    expect(same(many)).toBe(true)
    expect(same([...many, point(1, 2)])).toBe(false)
    expect(same(many.slice(0, 10))).toBe(false)
  })

  it('keeps a buffer that has room for the points it skips', () => {
    const points = [...base(), point(6, 6)]
    const first = repackPoints(null, points, NONE, null)
    const second = repackPoints(first.packed, points, NONE, null)

    expect(second.invalidIndices).toEqual([2])
    expect(second.packed.buffer).toBe(first.packed.buffer)
  })
})
