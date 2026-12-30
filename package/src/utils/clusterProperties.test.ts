import { describe, expect, it, spyOn } from 'bun:test'

import type { ClusterPropertyConfig } from '../engine/types'
import {
  clusterPropertyOutputKey,
  extractGeoJSONAggregationValues,
  getNumericProperty,
} from './clusterProperties'

describe('getNumericProperty', () => {
  it('reads a top-level and a nested value', () => {
    expect(getNumericProperty({ price: 7 }, 'price')).toBe(7)
    expect(
      getNumericProperty({ stats: { price: { net: 7 } } }, 'stats.price.net')
    ).toBe(7)
  })

  it('returns 0 for what is not a finite number', () => {
    expect(getNumericProperty(null, 'price')).toBe(0)
    expect(getNumericProperty(undefined, 'price')).toBe(0)
    expect(getNumericProperty({}, 'price')).toBe(0)
    expect(getNumericProperty({ stats: null }, 'stats.price')).toBe(0)
    expect(getNumericProperty({ stats: 1 }, 'stats.price')).toBe(0)
    expect(getNumericProperty({ price: '7' }, 'price')).toBe(0)
    expect(getNumericProperty({ price: NaN }, 'price')).toBe(0)
    expect(getNumericProperty({ price: Infinity }, 'price')).toBe(0)
  })

  it('keeps paths apart, also those named like members of Object', () => {
    const props = { a: { b: 1 }, b: 2, constructor: 3, __proto__: { c: 4 } }
    expect(getNumericProperty(props, 'a.b')).toBe(1)
    expect(getNumericProperty(props, 'b')).toBe(2)
    expect(getNumericProperty(props, 'constructor')).toBe(3)
    expect(getNumericProperty(props, 'a')).toBe(0)
  })
})

describe('extractGeoJSONAggregationValues', () => {
  it('splits a path once, not once per point', () => {
    const configs: ClusterPropertyConfig[] = [
      { source: 'splitOnce.price', reduce: 'sum' },
      { source: 'splitOnce.rating', reduce: 'max' },
    ]
    const points = Array.from({ length: 50 }, (_, index) => ({
      properties: { splitOnce: { price: index, rating: -index } },
    }))

    const split = spyOn(String.prototype, 'split')
    let splits: number
    let values: number[][]
    try {
      values = extractGeoJSONAggregationValues(points, configs)
      splits = split.mock.calls.length
    } finally {
      split.mockRestore()
    }

    expect(splits).toBe(2)
    expect(values[0]).toEqual([0, -0])
    expect(values[49]).toEqual([49, -49])
  })
})

describe('clusterPropertyOutputKey', () => {
  it('is the key, or else the last part of the path', () => {
    expect(
      clusterPropertyOutputKey({ source: 'a.b', key: 'total', reduce: 'sum' })
    ).toBe('total')
    expect(clusterPropertyOutputKey({ source: 'a.b', reduce: 'sum' })).toBe('b')
    expect(
      clusterPropertyOutputKey({ source: 'a', key: '', reduce: 'sum' })
    ).toBe('a')
  })
})
