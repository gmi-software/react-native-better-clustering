import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  spyOn,
} from 'bun:test'
import { act, render } from '@testing-library/react'
import React from 'react'

import { CENTER, CITY_ZOOM, type TestPoint } from './fixtures'
import {
  Marker,
  clusterLabels,
  fakeClusterEngineStats,
  flush,
  mapState,
  regionAt,
  renderedMarkerIds,
  resetHarness,
  settleRegion,
  type MapRegionLike,
} from './harness'

const { default: MapView } = await import('../../compat/MapView')

type MapViewProps = React.ComponentProps<typeof MapView>

const HOME = regionAt(CENTER, CITY_ZOOM)
/** The pairs of `POINTS` merge into bigger clusters here. */
const OUT = regionAt(CENTER, CITY_ZOOM - 2)

/** 48 pairs in a grid over the screen: 48 bubbles of 2 at `CITY_ZOOM`. */
const POINTS: TestPoint[] = Array.from({ length: 96 }, (_, i) => {
  const pair = i >> 1
  return {
    id: `p${i}`,
    latitude:
      CENTER.latitude +
      (Math.floor(pair / 6) - 3.5) * 0.0045 +
      (i % 2) * 0.0002,
    longitude: CENTER.longitude + ((pair % 6) - 2.5) * 0.005,
  }
})
/** Close to one pair, which splits into its two markers here. */
const IN = regionAt(POINTS[40]!, 19)
const PAIRS = Array.from({ length: 48 }, () => '2')

function Map({
  points = POINTS,
  markerChildren,
  ...props
}: Partial<MapViewProps> & {
  points?: TestPoint[]
  markerChildren?: React.ReactNode
}) {
  return (
    <MapView initialRegion={HOME} clusterFadeInDuration={0} {...props}>
      {points.map(({ id, latitude, longitude }) => (
        <Marker key={id} testID={id} coordinate={{ latitude, longitude }}>
          {markerChildren}
        </Marker>
      ))}
    </MapView>
  )
}

/** The frames the map waits for, run by `drawFor`. */
let frames: Record<number, Parameters<typeof requestAnimationFrame>[0]>
let lastFrame = 0
let clock: number

/** Draws what was committed, with the UI thread busy for `ms`. */
async function drawFor(ms: number) {
  await flush()
  clock += ms
  for (let count = 0; count < 2; count++) {
    const due = frames
    frames = {}
    Object.values(due).forEach((callback) => callback(clock))
  }
}

async function move(region: MapRegionLike) {
  act(() => {
    mapState.props?.onRegionChange?.(region, { isGesture: true })
  })
  await flush()
}

const wait = (ms: number) =>
  act(() => new Promise<void>((done) => setTimeout(done, ms)))

beforeEach(() => {
  resetHarness()
  frames = {}
  clock = 0
  spyOn(performance, 'now').mockImplementation(() => clock)
  spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
    frames[++lastFrame] = callback
    return lastFrame
  })
  spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => {
    delete frames[id as number]
  })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("MapView clusterUpdateIntervalMs 'auto'", () => {
  it('changes the cluster level of a moving map when drawing is fast', async () => {
    const { container } = render(<Map />)
    await drawFor(20)
    expect(clusterLabels(container)).toEqual(PAIRS)

    await move(OUT)
    expect(clusterLabels(container).length).toBeLessThan(PAIRS.length)
  })

  it('waits for the settle when drawing is slow', async () => {
    const onMarkersChange = jest.fn()
    const { container } = render(<Map onMarkersChange={onMarkersChange} />)
    await drawFor(5000)
    onMarkersChange.mockClear()

    await move(OUT)
    expect(clusterLabels(container)).toEqual(PAIRS)
    expect(onMarkersChange).not.toHaveBeenCalled()

    await settleRegion(OUT)
    expect(clusterLabels(container).length).toBeLessThan(PAIRS.length)
    expect(onMarkersChange).toHaveBeenCalledTimes(1)
  })

  it('updates a map that stops without a settle', async () => {
    const { container } = render(<Map />)
    await drawFor(5000)
    await move(OUT)
    await wait(150)
    expect(clusterLabels(container)).toEqual(PAIRS)
    await wait(250)
    expect(clusterLabels(container).length).toBeLessThan(PAIRS.length)
  })

  it('keeps a pan up to date however slow drawing is', async () => {
    // Half of the pairs are too far east to be on the map.
    const { container } = render(
      <Map initialRegion={{ ...HOME, longitude: HOME.longitude - 0.0253 }} />
    )
    await drawFor(5000)
    expect(clusterLabels(container)).toHaveLength(24)
    await move(HOME)
    expect(clusterLabels(container)).toEqual(PAIRS)
  })

  it('does not wait with a fixed interval', async () => {
    const { container } = render(<Map clusterUpdateIntervalMs={100} />)
    await drawFor(5000)
    await move(OUT)
    expect(clusterLabels(container).length).toBeLessThan(PAIRS.length)
  })

  it('does not wait for plain pins, which are fast to draw', async () => {
    const { container } = render(<Map />)
    await drawFor(5000)
    await move(IN)
    expect(clusterLabels(container)).toEqual([])
    expect(renderedMarkerIds(container).length).toBeGreaterThan(0)
  })

  it("waits for the app's own markers when they are slow", async () => {
    const { container } = render(<Map markerChildren={<b>pin</b>} />)
    await drawFor(5000)
    await move(IN)
    expect(clusterLabels(container)).toEqual(PAIRS)
  })

  it('keeps a measurement that an update at the same level interrupts', async () => {
    // Half of the pairs are too far east to be on the map.
    const { container } = render(
      <Map initialRegion={{ ...HOME, longitude: HOME.longitude - 0.0253 }} />
    )
    await flush()
    expect(clusterLabels(container)).toHaveLength(24)
    await move(HOME)
    expect(clusterLabels(container)).toEqual(PAIRS)
    await drawFor(5000)

    await wait(100)
    await move(OUT)
    expect(clusterLabels(container)).toEqual(PAIRS)
  })

  it('counts more views than fit on one screen', async () => {
    // A radius of 0 clusters nothing, so a level can bring thousands of views.
    const points = Array.from({ length: 1200 }, (_, i) => ({
      id: `p${i}`,
      latitude: CENTER.latitude + (Math.floor(i / 40) - 15) * 0.001,
      longitude: CENTER.longitude + ((i % 40) - 20) * 0.001,
    }))
    const { container } = render(
      <Map
        points={points}
        radius={0}
        initialRegion={regionAt(CENTER, 16)}
        markerChildren={<b>pin</b>}
      />
    )
    await flush()
    const first = renderedMarkerIds(container).length
    // 0.15 ms per view: 500 of them would fit in the budget, 1,200 do not.
    await drawFor(34 + first * 0.15)
    await move(HOME)
    expect(renderedMarkerIds(container)).toHaveLength(first)
    await settleRegion(HOME)
    expect(renderedMarkerIds(container)).toHaveLength(points.length)
  })

  it('does not take clusters that renderCluster hides for drawn', async () => {
    const onMarkersChange = jest.fn()
    render(
      <Map
        onMarkersChange={onMarkersChange}
        renderCluster={({ geometry: { coordinates } }) =>
          coordinates[0]! > CENTER.longitude ? (
            <Marker
              coordinate={{
                latitude: coordinates[1]!,
                longitude: coordinates[0]!,
              }}
            />
          ) : null
        }
      />
    )
    await flush()
    // Half of the 48 pairs are drawn, at 25 ms each. All 48
    // would give 12.5 ms, and the 6 clusters of the next level would fit.
    await drawFor(34 + 24 * 25)
    onMarkersChange.mockClear()

    await move(OUT)
    expect(onMarkersChange).not.toHaveBeenCalled()
    await settleRegion(OUT)
    expect(onMarkersChange.mock.calls[0]![0]).toHaveLength(6)
  })

  it('learns again: one slow start does not hold the map for good', async () => {
    const { container } = render(<Map />)
    await drawFor(5000)
    await settleRegion(OUT)
    await drawFor(20)
    await settleRegion(HOME)
    await drawFor(20)
    // Past the interval, so the move is not held back by it.
    await wait(100)
    await move(OUT)
    expect(clusterLabels(container).length).toBeLessThan(PAIRS.length)
  })

  it('does not take a rebuild that draws nothing new for fast drawing', async () => {
    const { container, rerender } = render(<Map />)
    await drawFor(5000)
    for (let step = 1; step <= 4; step++) {
      rerender(
        <Map
          points={[
            ...POINTS,
            { id: 'moving', latitude: 10 + step, longitude: 10 },
          ]}
        />
      )
      await drawFor(20)
    }
    expect(fakeClusterEngineStats.created).toBe(5)
    await move(OUT)
    expect(clusterLabels(container)).toEqual(PAIRS)
  })
})
