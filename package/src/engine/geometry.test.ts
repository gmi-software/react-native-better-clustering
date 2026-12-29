import { describe, expect, it } from 'bun:test'

import type { BBox } from '../geojson/types'
import type { MapRegion } from '../types'

import { DEFAULT_VIEWPORT_TILE_SIZE, GEO_VIEWPORT_TILE_SIZE } from './defaults'
import {
  bboxToCameraZoom,
  bboxToRegion,
  bboxToZoom,
  cameraZoomFromRegion,
  clusterZoomFromRegion,
  coordinatesToRegion,
  isValidRegion,
  regionToBBox,
  type MapDimensions,
} from './geometry'

const VALID_REGION: MapRegion = {
  latitude: 37.78,
  longitude: -122.42,
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
}

const MAP_DIMENSIONS: MapDimensions = { width: 400, height: 800 }
const MIN_ZOOM = 2
const MAX_ZOOM = 16
const WORLD_BBOX = [-180, -90, 180, 90] as const

function assertFiniteBBox(bbox: ReturnType<typeof regionToBBox>): void {
  for (const value of bbox) {
    expect(Number.isFinite(value)).toBe(true)
  }
}

function assertFiniteZoom(zoom: number): void {
  expect(Number.isFinite(zoom)).toBe(true)
}

describe('cameraZoomFromRegion', () => {
  it('inverts the 256-pt tile region a map shows at a camera zoom', () => {
    for (const zoom of [3, 14, 18.5, 19, 21]) {
      const longitudeDelta = (360 * MAP_DIMENSIONS.width) / (256 * 2 ** zoom)
      const region = { ...VALID_REGION, longitudeDelta }

      expect(cameraZoomFromRegion(region, MAP_DIMENSIONS)).toBeCloseTo(zoom, 9)
    }
  })

  it('is -Infinity for an invalid region or a map without width', () => {
    expect(
      cameraZoomFromRegion(
        { ...VALID_REGION, longitudeDelta: Number.NaN },
        MAP_DIMENSIONS
      )
    ).toBe(-Infinity)
    expect(cameraZoomFromRegion(VALID_REGION, { width: 0, height: 800 })).toBe(
      -Infinity
    )
  })
})

describe('a region across the antimeridian, as Android reports it', () => {
  const unwrapped: MapRegion = {
    latitude: -17.5,
    longitude: 180,
    latitudeDelta: 4.5,
    longitudeDelta: 3,
  }
  // The east edge (-178.5) minus the west one (178.5).
  const reported: MapRegion = { ...unwrapped, longitudeDelta: -357 }

  it('is valid, unless it spans nothing or less than nothing', () => {
    expect(isValidRegion(reported)).toBe(true)
    expect(isValidRegion({ ...reported, longitudeDelta: -360 })).toBe(false)
    expect(isValidRegion({ ...reported, longitudeDelta: -400 })).toBe(false)
  })

  it('gives the bbox and both zooms of the span on screen', () => {
    expect(regionToBBox(reported)).toEqual(regionToBBox(unwrapped))
    expect(cameraZoomFromRegion(reported, MAP_DIMENSIONS)).toBe(
      cameraZoomFromRegion(unwrapped, MAP_DIMENSIONS)
    )
    const zoom = clusterZoomFromRegion(reported, MAP_DIMENSIONS)
    expect(zoom).toBe(clusterZoomFromRegion(unwrapped, MAP_DIMENSIONS))
    expect(zoom).toBeGreaterThan(MIN_ZOOM)
  })
})

describe('bboxToCameraZoom', () => {
  it('returns the fractional zoom the longitude span fits at', () => {
    const longitudeDelta = (360 * 400) / (256 * 2 ** 14.6)
    const bbox: BBox = [21, 52.2, 21 + longitudeDelta, 52.2001]

    expect(bboxToCameraZoom(bbox, { width: 400, height: 800 })).toBeCloseTo(
      14.6,
      9
    )
  })

  it('lets the latitude span set the zoom of a box with no width', () => {
    const flat: BBox = [21, 52.2, 21, 52.21]
    const sliver: BBox = [21, 52.2, 21 + 1e-12, 52.21]

    expect(bboxToCameraZoom(flat, MAP_DIMENSIONS)).toBeCloseTo(
      bboxToCameraZoom(sliver, MAP_DIMENSIONS),
      9
    )
  })

  it('fits a point at any zoom', () => {
    expect(bboxToCameraZoom([21, 52.2, 21, 52.2], MAP_DIMENSIONS)).toBe(
      Infinity
    )
  })

  it('is -Infinity for a map without size, a NaN or an inverted box', () => {
    const bbox: BBox = [21, 52.2, 21.01, 52.21]

    expect(bboxToCameraZoom(bbox, { width: 0, height: 800 })).toBe(-Infinity)
    expect(bboxToCameraZoom(bbox, { width: 400, height: -10 })).toBe(-Infinity)
    expect(
      bboxToCameraZoom([Number.NaN, 52.2, 21, 52.21], MAP_DIMENSIONS)
    ).toBe(-Infinity)
    expect(bboxToCameraZoom([21.01, 52.2, 21, 52.21], MAP_DIMENSIONS)).toBe(
      -Infinity
    )
  })
})

describe('isValidRegion', () => {
  it('accepts a well-formed region', () => {
    expect(isValidRegion(VALID_REGION)).toBe(true)
  })

  it('rejects the six invalid input classes', () => {
    const invalidRegions: MapRegion[] = [
      { ...VALID_REGION, latitude: Number.NaN },
      { ...VALID_REGION, longitude: Number.POSITIVE_INFINITY },
      { ...VALID_REGION, latitudeDelta: Number.NEGATIVE_INFINITY },
      {
        ...VALID_REGION,
        longitudeDelta: undefined as unknown as number,
      },
      { ...VALID_REGION, longitudeDelta: 0 },
      { ...VALID_REGION, latitudeDelta: -0.01 },
    ]

    for (const region of invalidRegions) {
      expect(isValidRegion(region)).toBe(false)
    }
  })
})

describe('regionToBBox', () => {
  it('returns a finite bbox for valid input', () => {
    const bbox = regionToBBox(VALID_REGION)

    assertFiniteBBox(bbox)
    expect(bbox).toEqual([
      VALID_REGION.longitude - VALID_REGION.longitudeDelta,
      VALID_REGION.latitude - VALID_REGION.latitudeDelta,
      VALID_REGION.longitude + VALID_REGION.longitudeDelta,
      VALID_REGION.latitude + VALID_REGION.latitudeDelta,
    ])
  })

  it('never returns NaN for the six invalid input classes', () => {
    const invalidRegions: MapRegion[] = [
      { ...VALID_REGION, latitude: Number.NaN },
      { ...VALID_REGION, longitude: Number.POSITIVE_INFINITY },
      { ...VALID_REGION, latitudeDelta: Number.NEGATIVE_INFINITY },
      {
        ...VALID_REGION,
        longitudeDelta: undefined as unknown as number,
      },
      { ...VALID_REGION, longitudeDelta: 0 },
      { ...VALID_REGION, latitudeDelta: -0.01 },
    ]

    for (const region of invalidRegions) {
      const bbox = regionToBBox(region)

      assertFiniteBBox(bbox)
      expect(bbox).toEqual([...WORLD_BBOX])
    }
  })
})

describe('clusterZoomFromRegion', () => {
  it('returns a finite zoom for valid input', () => {
    const zoom = clusterZoomFromRegion(
      VALID_REGION,
      MAP_DIMENSIONS,
      MIN_ZOOM,
      MAX_ZOOM
    )

    assertFiniteZoom(zoom)
    expect(zoom).toBeGreaterThanOrEqual(MIN_ZOOM)
    expect(zoom).toBeLessThanOrEqual(MAX_ZOOM)
  })

  it('never returns NaN for the six invalid input classes', () => {
    const invalidRegions: MapRegion[] = [
      { ...VALID_REGION, latitude: Number.NaN },
      { ...VALID_REGION, longitude: Number.POSITIVE_INFINITY },
      { ...VALID_REGION, latitudeDelta: Number.NEGATIVE_INFINITY },
      {
        ...VALID_REGION,
        longitudeDelta: undefined as unknown as number,
      },
      { ...VALID_REGION, longitudeDelta: 0 },
      { ...VALID_REGION, latitudeDelta: -0.01 },
    ]

    for (const region of invalidRegions) {
      const zoom = clusterZoomFromRegion(
        region,
        MAP_DIMENSIONS,
        MIN_ZOOM,
        MAX_ZOOM
      )

      assertFiniteZoom(zoom)
      expect(zoom).toBe(MIN_ZOOM)
    }
  })

  it('falls back to minZoom when zoom math is non-finite', () => {
    const zoom = clusterZoomFromRegion(
      VALID_REGION,
      { width: Number.NaN, height: 800 },
      MIN_ZOOM,
      MAX_ZOOM
    )

    assertFiniteZoom(zoom)
    expect(zoom).toBe(MIN_ZOOM)
  })

  it('returns a usable zoom for continent-scale regions', () => {
    const europeRegion: MapRegion = {
      latitude: 54,
      longitude: 15,
      latitudeDelta: 30,
      longitudeDelta: 60,
    }

    const zoom = clusterZoomFromRegion(
      europeRegion,
      MAP_DIMENSIONS,
      MIN_ZOOM,
      MAX_ZOOM
    )

    assertFiniteZoom(zoom)
    expect(zoom).toBeGreaterThanOrEqual(MIN_ZOOM)
    expect(zoom).toBeLessThanOrEqual(MAX_ZOOM)
  })
  it('uses minZoom when longitudeDelta >= 40 (react-native-clusterer parity)', () => {
    const zoom = clusterZoomFromRegion(
      {
        latitude: 54,
        longitude: 15,
        latitudeDelta: 30,
        longitudeDelta: 40,
      },
      MAP_DIMENSIONS,
      MIN_ZOOM,
      MAX_ZOOM
    )

    expect(zoom).toBe(MIN_ZOOM)
  })
})

// Pin the tile-size argument (not clustering `extent`): at 256 these match
// `@mapbox/geo-viewport`'s default; at 512 they must be exactly one level lower.
const GEO_VIEWPORT_CASES = [
  {
    name: 'warsaw',
    bbox: [20.9, 52.1, 21.2, 52.4] as BBox,
    geoViewportZoom: 10,
  },
  { name: 'region', bbox: [14.1, 49, 24.2, 54.9] as BBox, geoViewportZoom: 5 },
  {
    name: 'sf',
    bbox: [-122.5, 37.7, -122.3, 37.9] as BBox,
    geoViewportZoom: 11,
  },
  {
    name: 'equator',
    bbox: [-0.01, -0.01, 0.01, 0.01] as BBox,
    geoViewportZoom: 14,
  },
]

describe('bboxToZoom tile size', () => {
  const dimensions: MapDimensions = { width: 400, height: 800 }

  it.each(GEO_VIEWPORT_CASES)(
    'matches geo-viewport at tileSize 256 ($name)',
    ({ bbox, geoViewportZoom }) => {
      expect(bboxToZoom(bbox, dimensions, 1, 21, GEO_VIEWPORT_TILE_SIZE)).toBe(
        geoViewportZoom
      )
    }
  )

  it.each(GEO_VIEWPORT_CASES)(
    'is exactly one zoom lower at tileSize 512 ($name)',
    ({ bbox, geoViewportZoom }) => {
      expect(
        bboxToZoom(bbox, dimensions, 1, 21, DEFAULT_VIEWPORT_TILE_SIZE)
      ).toBe(geoViewportZoom - 1)
    }
  )

  it('defaults to 512 for react-native-clusterer parity', () => {
    const { bbox, geoViewportZoom } = GEO_VIEWPORT_CASES[0]!
    expect(bboxToZoom(bbox, dimensions, 1, 21)).toBe(geoViewportZoom - 1)
  })
})

describe('bboxToZoom', () => {
  it('accounts for map height (geo-viewport parity)', () => {
    const polandBBox = [14.1, 49.0, 24.2, 54.9] as const
    const wideMap: MapDimensions = { width: 400, height: 200 }
    const tallMap: MapDimensions = { width: 400, height: 800 }

    const wideZoom = bboxToZoom([...polandBBox], wideMap, MIN_ZOOM, MAX_ZOOM)
    const tallZoom = bboxToZoom([...polandBBox], tallMap, MIN_ZOOM, MAX_ZOOM)

    assertFiniteZoom(wideZoom)
    assertFiniteZoom(tallZoom)
    expect(tallZoom).toBeGreaterThan(wideZoom)
  })
})

describe('bboxToRegion', () => {
  const coordinates = [
    { latitude: 52.2297, longitude: 21.0122 },
    { latitude: 52.4064, longitude: 16.9252 },
    { latitude: 50.0647, longitude: 19.945 },
  ]

  it('returns the region coordinatesToRegion fits to the coordinates it spans', () => {
    expect(bboxToRegion([16.9252, 50.0647, 21.0122, 52.4064])).toEqual(
      coordinatesToRegion(coordinates)
    )
  })

  it('keeps the minimum delta for a single point', () => {
    expect(bboxToRegion([21.0122, 52.2297, 21.0122, 52.2297])).toEqual({
      latitude: 52.2297,
      longitude: 21.0122,
      latitudeDelta: 0.001,
      longitudeDelta: 0.001,
    })
  })
})
