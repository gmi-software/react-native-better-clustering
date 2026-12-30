import { beforeEach, describe, expect, it, jest } from 'bun:test'
import { act, render } from '@testing-library/react'
import React, { Activity } from 'react'

import {
  CENTER,
  CITY_ZOOM,
  GROUP,
  SAME_SPOT,
  SINGLES,
  type TestPoint,
} from './fixtures'
import {
  Marker,
  clusterLabels,
  fakeClusterEngineBuilds,
  fakeClusterEngineStats,
  flush,
  harnessControls,
  landHeldBuild,
  mapState,
  polylineCount,
  press,
  regionAt,
  renderedMarkerIds,
  renderedMarkers,
  resetHarness,
  settleRegion,
} from './harness'
import { SPIRAL_SPACING_PT } from '../../compat/spiral'
import { cameraZoomFromRegion } from '../../engine/geometry'

const { default: MapView } = await import('../../compat/MapView')

type MapViewProps = React.ComponentProps<typeof MapView>

function Map({
  points = [...GROUP, ...SINGLES],
  ...props
}: Partial<MapViewProps> & { points?: TestPoint[] }) {
  return (
    <MapView
      initialRegion={regionAt(CENTER, CITY_ZOOM)}
      clusterFadeInDuration={0}
      {...props}
    >
      {points.map((point) => (
        <Marker
          key={point.id}
          testID={point.id}
          coordinate={{ latitude: point.latitude, longitude: point.longitude }}
        />
      ))}
    </MapView>
  )
}

function theCluster(container: HTMLElement) {
  const cluster = renderedMarkers(container).find((m) => m.isCluster)
  if (cluster == null) throw new Error('no cluster rendered')
  return cluster
}

beforeEach(() => {
  resetHarness()
})

describe('MapView cluster press', () => {
  it('fits the map to the bounds of the pressed cluster and reports its markers to onClusterPress', async () => {
    const onClusterPress = jest.fn()
    const { container } = render(<Map onClusterPress={onClusterPress} />)
    await flush()
    const leafQueries = fakeClusterEngineStats.getLeaves

    press(theCluster(container))

    expect(mapState.fitToCoordinates).toHaveLength(1)
    const [{ coordinates, options }] = mapState.fitToCoordinates as [
      (typeof mapState.fitToCoordinates)[number],
    ]
    const latitudes = GROUP.map((point) => point.latitude)
    const longitudes = GROUP.map((point) => point.longitude)
    expect(coordinates).toHaveLength(3)
    expect(coordinates[0]).toEqual({
      latitude: Math.min(...latitudes),
      longitude: Math.min(...longitudes),
    })
    expect(coordinates[2]).toEqual({
      latitude: Math.max(...latitudes),
      longitude: Math.max(...longitudes),
    })
    expect(options).toEqual({
      edgePadding: { top: 50, left: 50, right: 50, bottom: 50 },
    })

    expect(onClusterPress).toHaveBeenCalledTimes(1)
    const [cluster, leaves] = onClusterPress.mock.calls[0] as [
      { properties: { point_count: number } },
      unknown[],
    ]
    expect(cluster.properties.point_count).toBe(5)
    expect(leaves).toHaveLength(5)
    expect(fakeClusterEngineStats.getLeaves - leafQueries).toBe(1)
  })

  it('reads no markers on press without an onClusterPress', async () => {
    const { container } = render(<Map />)
    await flush()
    const leafQueries = fakeClusterEngineStats.getLeaves

    press(theCluster(container))

    expect(mapState.fitToCoordinates).toHaveLength(1)
    expect(fakeClusterEngineStats.getLeaves).toBe(leafQueries)
  })

  it('forwards a custom edgePadding to fitToCoordinates', async () => {
    const edgePadding = { top: 10, left: 20, right: 30, bottom: 40 }
    const { container } = render(<Map edgePadding={edgePadding} />)
    await flush()

    press(theCluster(container))

    expect(mapState.fitToCoordinates[0]!.options).toEqual({ edgePadding })
  })

  it('zooms in only until the cluster splits with clusterPressZoom split', async () => {
    const { container } = render(<Map clusterPressZoom="split" />)
    await flush()

    press(theCluster(container))

    expect(mapState.fitToCoordinates).toHaveLength(0)
    expect(mapState.animateToRegion).toHaveLength(1)
    const { region } = mapState.animateToRegion[0]!
    const latitudes = GROUP.map((point) => point.latitude)
    const center = {
      latitude: (Math.min(...latitudes) + Math.max(...latitudes)) / 2,
      longitude: region.longitude,
    }
    expect(region.latitude).toBeCloseTo(center.latitude)

    // The map settles on the full height it shows, not the half span asked for
    const zoom = cameraZoomFromRegion(region, harnessControls.layout)
    const landed = regionAt(center, zoom)
    expect(region.latitudeDelta).toBeLessThan(landed.latitudeDelta)

    await settleRegion(regionAt(center, zoom - 1))
    expect(clusterLabels(container)).toContain('5')

    await settleRegion(landed)
    expect(clusterLabels(container)).not.toContain('5')
  })

  it('fits a cluster that never splits with clusterPressZoom split', async () => {
    // About 20 cm apart: one cluster even at maxZoom, and too far apart to
    // count as one spot
    const tight = Array.from({ length: 3 }, (_, i) => ({
      id: `t${i}`,
      latitude: CENTER.latitude + i * 0.000002,
      longitude: CENTER.longitude + i * 0.000002,
    }))
    const { container } = render(
      <Map points={tight} clusterPressZoom="split" spiralEnabled={false} />
    )
    await flush()

    press(theCluster(container))

    expect(mapState.animateToRegion).toHaveLength(0)
    expect(mapState.fitToCoordinates).toHaveLength(1)
  })

  it('leaves the camera alone with preserveClusterPressBehavior', async () => {
    const onClusterPress = jest.fn()
    const { container } = render(
      <Map preserveClusterPressBehavior onClusterPress={onClusterPress} />
    )
    await flush()

    press(theCluster(container))

    expect(mapState.fitToCoordinates).toHaveLength(0)
    expect(mapState.animateToRegion).toHaveLength(0)
    expect(onClusterPress).toHaveBeenCalledTimes(1)
  })

  it('animates to the expansion region when the map is not ready yet', async () => {
    harnessControls.mapReady = false
    const { container } = render(<Map />)
    await flush()

    press(theCluster(container))

    expect(mapState.fitToCoordinates).toHaveLength(0)
    expect(mapState.animateToRegion).toHaveLength(1)
    const { region, duration } = mapState.animateToRegion[0]!
    expect(duration).toBe(300)
    expect(region.latitude).toBeCloseTo(GROUP[2]!.latitude, 6)
    expect(region.longitude).toBeCloseTo(GROUP[2]!.longitude, 6)
  })

  it('wires the same press handler into a custom renderCluster', async () => {
    const onClusterPress = jest.fn()
    const { container } = render(
      <Map
        onClusterPress={onClusterPress}
        renderCluster={(cluster) => {
          const [longitude, latitude] = cluster.geometry.coordinates
          return (
            <Marker
              testID="custom"
              coordinate={{ latitude, longitude }}
              onPress={cluster.onPress}
            />
          )
        }}
      />
    )
    await flush()

    press(renderedMarkers(container).find((m) => m.id === 'custom')!)

    expect(mapState.fitToCoordinates).toHaveLength(1)
    expect(onClusterPress).toHaveBeenCalledTimes(1)
  })
})

describe('MapView camera flight to a pressed cluster', () => {
  // Where the flight passes through and where it ends: GROUP splits at both.
  const PASSING = regionAt(GROUP[2]!, 19)
  const SETTLED = regionAt(GROUP[2]!, 20)

  function moveCamera(region: typeof PASSING, isGesture: boolean) {
    act(() => {
      mapState.props?.onRegionChange?.(region, { isGesture })
    })
  }

  it('keeps the clusters until the camera settles', async () => {
    const onRegionChange = jest.fn()
    const { container } = render(<Map onRegionChange={onRegionChange} />)
    await flush()

    press(theCluster(container))
    moveCamera(PASSING, false)
    await flush()

    expect(clusterLabels(container)).toEqual(['5'])
    expect(onRegionChange).toHaveBeenCalledWith(PASSING, { isGesture: false })

    await settleRegion(SETTLED)

    expect(clusterLabels(container)).toEqual([])
    expect(renderedMarkerIds(container)).toEqual(['g0', 'g1', 'g2', 'g3', 'g4'])
  })

  it('drops a sync still due from a move before the press', async () => {
    const { container } = render(<Map />)
    await flush()

    jest.useFakeTimers()
    try {
      // The first move syncs at once and keeps the cluster; the second comes
      // within clusterUpdateIntervalMs, so its sync is due later.
      moveCamera(regionAt(GROUP[2]!, CITY_ZOOM), true)
      moveCamera(PASSING, true)
      expect(clusterLabels(container)).toEqual(['5'])
      const clusterQueries = fakeClusterEngineStats.getClusters

      press(theCluster(container))
      act(() => {
        jest.advanceTimersByTime(200)
      })

      expect(clusterLabels(container)).toEqual(['5'])
      expect(fakeClusterEngineStats.getClusters).toBe(clusterQueries)
    } finally {
      jest.useRealTimers()
    }

    await settleRegion(SETTLED)
    expect(clusterLabels(container)).toEqual([])
  })

  it('updates the clusters again once the user takes over the camera', async () => {
    const { container } = render(<Map />)
    await flush()

    press(theCluster(container))
    moveCamera(PASSING, false)
    moveCamera(SETTLED, true)
    await flush()

    expect(clusterLabels(container)).toEqual([])
  })

  it('updates the clusters during the gesture after the flight', async () => {
    // So the throttle lets the move right after the settle through at once.
    const { container } = render(<Map clusterUpdateIntervalMs={1} />)
    await flush()

    press(theCluster(container))
    await settleRegion(regionAt(CENTER, CITY_ZOOM))
    expect(clusterLabels(container)).toEqual(['5'])

    moveCamera(SETTLED, false)
    await flush()

    expect(clusterLabels(container)).toEqual([])
  })

  it('updates the clusters after a settle without gesture details, as on Apple Maps', async () => {
    const { container } = render(<Map clusterUpdateIntervalMs={1} />)
    await flush()

    press(theCluster(container))
    act(() => {
      mapState.props?.onRegionChangeComplete?.(regionAt(CENTER, CITY_ZOOM), {})
    })
    await flush()
    expect(clusterLabels(container)).toEqual(['5'])

    moveCamera(SETTLED, false)
    await flush()

    expect(clusterLabels(container)).toEqual([])
  })

  it('keeps updating the clusters when the press moves no camera', async () => {
    const { container } = render(<Map preserveClusterPressBehavior />)
    await flush()

    press(theCluster(container))
    moveCamera(SETTLED, false)
    await flush()

    expect(clusterLabels(container)).toEqual([])
  })
})

describe('MapView spiderfy', () => {
  // Above the default spiderfyMinZoom (19) and at the index's maxZoom.
  const SPIDER_ZOOM = 23

  it('spreads co-located markers into a spiral with connector lines at maxZoom', async () => {
    const { container } = render(
      <Map points={SAME_SPOT} initialRegion={regionAt(CENTER, SPIDER_ZOOM)} />
    )
    await flush()

    expect(clusterLabels(container)).toEqual([])
    expect(renderedMarkerIds(container)).toEqual(
      SAME_SPOT.map((point) => point.id)
    )
    expect(polylineCount(container)).toBe(SAME_SPOT.length)
    const positions = new Set(
      renderedMarkers(container).map((m) => `${m.latitude},${m.longitude}`)
    )
    expect(positions.size).toBeGreaterThan(1)
  })

  it('spreads the markers of every cluster on screen, not only the first', async () => {
    const first = SAME_SPOT.slice(0, 3)
    const second = SAME_SPOT.slice(0, 4).map((point, i) => ({
      ...point,
      id: `other${i}`,
      // About 100 pt east at this zoom.
      longitude: point.longitude + 0.000017,
    }))
    const { container } = render(
      <Map
        points={[...first, ...second]}
        initialRegion={regionAt(CENTER, SPIDER_ZOOM)}
      />
    )
    await flush()

    expect(clusterLabels(container)).toEqual([])
    expect(renderedMarkerIds(container).sort()).toEqual(
      [...first, ...second].map((point) => point.id).sort()
    )
    expect(polylineCount(container)).toBe(7)
  })

  it('keeps the cluster when spiralEnabled is false', async () => {
    const { container } = render(
      <Map
        points={SAME_SPOT}
        spiralEnabled={false}
        initialRegion={regionAt(CENTER, SPIDER_ZOOM)}
      />
    )
    await flush()

    expect(clusterLabels(container)).toEqual(['5'])
  })

  it('keeps markers clustered past maxZoom, where useClusterer shows them apart (#26)', async () => {
    const { container } = render(
      <Map
        points={GROUP}
        maxZoom={14}
        initialRegion={regionAt(GROUP[2]!, 17)}
      />
    )
    await flush()

    expect(clusterLabels(container)).toEqual(['5'])
  })

  it('does not spiderfy clusters of points that can still split', async () => {
    const { container } = render(
      <Map points={GROUP} initialRegion={regionAt(GROUP[2]!, 20)} />
    )
    await flush()

    expect(polylineCount(container)).toBe(0)
  })
})

describe('MapView bounded spiderfy (#16)', () => {
  const SPIDER_ZOOM = 23
  const SPIDER_REGION = regionAt(CENTER, SPIDER_ZOOM)

  function crowd(count: number): TestPoint[] {
    return Array.from({ length: count }, (_, i) => ({
      id: `c${i}`,
      latitude: CENTER.latitude,
      longitude: CENTER.longitude,
    }))
  }

  it.each([200, 1000])(
    'keeps %i identical markers as one cluster bubble',
    async (count) => {
      const { container } = render(
        <Map points={crowd(count)} initialRegion={SPIDER_REGION} />
      )
      await flush()

      expect(clusterLabels(container)).toHaveLength(1)
      expect(renderedMarkerIds(container)).toEqual([])
      expect(polylineCount(container)).toBe(0)
    }
  )

  it('spiderfies a cluster of exactly spiderfyMaxLeaves markers', async () => {
    const { container } = render(
      <Map points={crowd(50)} initialRegion={SPIDER_REGION} />
    )
    await flush()

    expect(clusterLabels(container)).toEqual([])
    expect(renderedMarkerIds(container)).toHaveLength(50)
    expect(polylineCount(container)).toBe(50)
  })

  it.each([3, Number.NaN])(
    'keeps the cluster with spiderfyMaxLeaves=%p',
    async (spiderfyMaxLeaves) => {
      const { container } = render(
        <Map
          points={SAME_SPOT}
          spiderfyMaxLeaves={spiderfyMaxLeaves}
          initialRegion={SPIDER_REGION}
        />
      )
      await flush()

      expect(clusterLabels(container)).toEqual(['5'])
      expect(polylineCount(container)).toBe(0)
    }
  )

  it('reports every marker of an over-cap cluster to onClusterPress', async () => {
    const onClusterPress = jest.fn()
    const { container } = render(
      <Map
        points={crowd(200)}
        onClusterPress={onClusterPress}
        initialRegion={SPIDER_REGION}
      />
    )
    await flush()

    press(theCluster(container))

    expect(onClusterPress).toHaveBeenCalledTimes(1)
    expect(onClusterPress.mock.calls[0]![1]).toHaveLength(200)
  })

  it('keeps spider markers a marker width apart on screen', async () => {
    const { container } = render(
      <Map points={crowd(50)} initialRegion={SPIDER_REGION} />
    )
    await flush()

    // Back to screen points, as the 390 pt wide harness map shows them.
    const longitudePerPoint = SPIDER_REGION.longitudeDelta / 390
    const latitudePerPoint =
      longitudePerPoint * Math.cos((CENTER.latitude * Math.PI) / 180)
    const points = renderedMarkers(container).map((marker) => ({
      x: (marker.longitude - CENTER.longitude) / longitudePerPoint,
      y: (marker.latitude - CENTER.latitude) / latitudePerPoint,
    }))
    let minDistance = Infinity
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!
      expect(Math.hypot(a.x, a.y)).toBeGreaterThan(0.9 * SPIRAL_SPACING_PT)
      for (let j = i + 1; j < points.length; j++) {
        const b = points[j]!
        minDistance = Math.min(minDistance, Math.hypot(a.x - b.x, a.y - b.y))
      }
    }

    expect(points).toHaveLength(50)
    expect(minDistance).toBeGreaterThanOrEqual(0.9 * SPIRAL_SPACING_PT)
  })

  it('does not refetch leaves on re-renders and pans that keep the spider', async () => {
    const { container, rerender } = render(
      <Map points={SAME_SPOT} initialRegion={SPIDER_REGION} />
    )
    await flush()
    expect(polylineCount(container)).toBe(SAME_SPOT.length)
    const leafQueries = fakeClusterEngineStats.getLeaves
    const zoomQueries = fakeClusterEngineStats.getClusterExpansionZoom

    rerender(<Map points={[...SAME_SPOT]} initialRegion={SPIDER_REGION} />)
    await flush()
    await settleRegion(
      regionAt(
        { latitude: CENTER.latitude + 0.00001, longitude: CENTER.longitude },
        SPIDER_ZOOM
      )
    )

    expect(polylineCount(container)).toBe(SAME_SPOT.length)
    expect(fakeClusterEngineStats.getLeaves).toBe(leafQueries)
    expect(fakeClusterEngineStats.getClusterExpansionZoom).toBe(zoomQueries)
  })
})

describe('MapView reachable spiderfy (#22)', () => {
  function crowd(count: number): TestPoint[] {
    return Array.from({ length: count }, (_, i) => ({
      id: `c${i}`,
      latitude: CENTER.latitude,
      longitude: CENTER.longitude,
    }))
  }

  it.each([17, 18, 18.99])(
    'keeps co-located markers as a cluster at camera zoom %p',
    async (zoom) => {
      const { container } = render(
        <Map points={SAME_SPOT} initialRegion={regionAt(CENTER, zoom)} />
      )
      await flush()

      expect(clusterLabels(container)).toEqual(['5'])
      expect(polylineCount(container)).toBe(0)
    }
  )

  it.each([19, 20, 21])(
    'spiderfies co-located markers at camera zoom %p',
    async (zoom) => {
      const { container } = render(
        <Map points={SAME_SPOT} initialRegion={regionAt(CENTER, zoom)} />
      )
      await flush()

      expect(clusterLabels(container)).toEqual([])
      expect(renderedMarkerIds(container)).toHaveLength(SAME_SPOT.length)
      expect(polylineCount(container)).toBe(SAME_SPOT.length)
    }
  )

  it('lets distinct nearby markers expand by zooming instead', async () => {
    // GROUP's ~13 m spacing still clusters at camera zoom 18 and splits at 19,
    // so lower the threshold to have the cluster sit past it.
    const at18 = render(
      <Map
        points={GROUP}
        spiderfyMinZoom={18}
        initialRegion={regionAt(GROUP[2]!, 18)}
      />
    )
    await flush()
    expect(clusterLabels(at18.container).length).toBeGreaterThan(0)
    expect(polylineCount(at18.container)).toBe(0)

    press(theCluster(at18.container))
    await flush()
    expect(mapState.fitToCoordinates).toHaveLength(1)
    expect(polylineCount(at18.container)).toBe(0)
    at18.unmount()

    const at19 = render(
      <Map
        points={GROUP}
        spiderfyMinZoom={18}
        initialRegion={regionAt(GROUP[2]!, 19)}
      />
    )
    await flush()
    expect(renderedMarkerIds(at19.container)).toHaveLength(GROUP.length)
    expect(polylineCount(at19.container)).toBe(0)
  })

  it('honours spiderfyMinZoom', async () => {
    const at = (zoom: number) =>
      render(
        <Map
          points={SAME_SPOT}
          spiderfyMinZoom={21}
          initialRegion={regionAt(CENTER, zoom)}
        />
      )

    const below = at(19)
    await flush()
    expect(clusterLabels(below.container)).toEqual(['5'])
    below.unmount()

    const from = at(21)
    await flush()
    expect(polylineCount(from.container)).toBe(SAME_SPOT.length)
  })

  describe('on press, below spiderfyMinZoom', () => {
    const PRESS_ZOOM = 14

    it('spreads co-located markers in place instead of fitting the map', async () => {
      const onClusterPress = jest.fn()
      const { container } = render(
        <Map
          points={SAME_SPOT}
          onClusterPress={onClusterPress}
          initialRegion={regionAt(CENTER, PRESS_ZOOM)}
        />
      )
      await flush()

      press(theCluster(container))
      await flush()

      expect(clusterLabels(container)).toEqual([])
      expect(renderedMarkerIds(container)).toHaveLength(SAME_SPOT.length)
      expect(polylineCount(container)).toBe(SAME_SPOT.length)
      expect(mapState.fitToCoordinates).toEqual([])
      expect(onClusterPress).toHaveBeenCalledTimes(1)
      expect(onClusterPress.mock.calls[0]![1]).toHaveLength(SAME_SPOT.length)
    })

    it('spreads them when pressed after a zoom change', async () => {
      const { container } = render(
        <Map points={SAME_SPOT} initialRegion={regionAt(CENTER, PRESS_ZOOM)} />
      )
      await flush()
      await settleRegion(regionAt(CENTER, PRESS_ZOOM + 1))

      press(theCluster(container))
      await flush()

      expect(polylineCount(container)).toBe(SAME_SPOT.length)
    })

    it('stays spread on a pan and collapses when the zoom changes', async () => {
      const { container } = render(
        <Map points={SAME_SPOT} initialRegion={regionAt(CENTER, PRESS_ZOOM)} />
      )
      await flush()
      press(theCluster(container))
      await flush()

      await settleRegion(
        regionAt(
          { latitude: CENTER.latitude + 0.001, longitude: CENTER.longitude },
          PRESS_ZOOM
        )
      )
      expect(polylineCount(container)).toBe(SAME_SPOT.length)

      await settleRegion(regionAt(CENTER, PRESS_ZOOM - 2))
      expect(clusterLabels(container)).toEqual(['5'])
      expect(polylineCount(container)).toBe(0)
    })

    it.each([
      ['preserveClusterPressBehavior', { preserveClusterPressBehavior: true }],
      ['spiralEnabled={false}', { spiralEnabled: false }],
    ] as const)('does not spread them with %s', async (_, props) => {
      const onClusterPress = jest.fn()
      const { container } = render(
        <Map
          points={SAME_SPOT}
          onClusterPress={onClusterPress}
          initialRegion={regionAt(CENTER, PRESS_ZOOM)}
          {...props}
        />
      )
      await flush()

      press(theCluster(container))
      await flush()

      expect(clusterLabels(container)).toEqual(['5'])
      expect(polylineCount(container)).toBe(0)
      expect(onClusterPress).toHaveBeenCalledTimes(1)
    })

    it('fits the map for a cluster above spiderfyMaxLeaves', async () => {
      const { container } = render(
        <Map points={crowd(200)} initialRegion={regionAt(CENTER, PRESS_ZOOM)} />
      )
      await flush()

      press(theCluster(container))
      await flush()

      expect(polylineCount(container)).toBe(0)
      expect(mapState.fitToCoordinates).toHaveLength(1)
    })
  })
})

describe('MapView shown again after <Activity> hid it', () => {
  /** Shows the map, hides it, and shows it with its new index still building. */
  async function hideAndShow(
    before: React.ReactElement,
    after = before
  ): Promise<HTMLElement> {
    const tree = (mode: 'visible' | 'hidden', map: React.ReactElement) => (
      <Activity mode={mode}>{map}</Activity>
    )
    const { container, rerender } = render(tree('visible', before))
    await flush()
    rerender(tree('hidden', before))
    await flush()
    fakeClusterEngineBuilds.hold = true
    rerender(tree('visible', after))
    await flush()
    expect(fakeClusterEngineBuilds.held).toHaveLength(1)
    return container
  }

  const custom: MapViewProps['renderCluster'] = ({ geometry, onPress }) => (
    <Marker
      coordinate={{
        latitude: geometry.coordinates[1],
        longitude: geometry.coordinates[0],
      }}
      onPress={onPress}
    />
  )

  it.each<[string, Partial<MapViewProps>, fits: number]>([
    ['a default bubble', {}, 1],
    ['a renderCluster bubble', { renderCluster: custom }, 1],
    ['a bubble that never spiderfies', { spiralEnabled: false }, 1],
    ['preserveClusterPressBehavior', { preserveClusterPressBehavior: true }, 0],
  ])(
    'ignores a press until the new index has loaded: %s',
    async (_, props, fits) => {
      const onClusterPress = jest.fn()
      const container = await hideAndShow(
        <Map onClusterPress={onClusterPress} {...props} />
      )

      press(theCluster(container))
      expect(onClusterPress).not.toHaveBeenCalled()
      expect(mapState.fitToCoordinates).toHaveLength(0)

      await landHeldBuild()
      press(theCluster(container))
      expect(onClusterPress).toHaveBeenCalledTimes(1)
      expect(onClusterPress.mock.calls[0]![1]).toHaveLength(GROUP.length)
      expect(mapState.fitToCoordinates).toHaveLength(fits)
    }
  )

  it.each<[string, Partial<MapViewProps>]>([
    ['default bubbles', {}],
    ['renderCluster bubbles', { renderCluster: custom }],
  ])(
    'keeps its markers and %s mounted, also when it moves',
    async (_, props) => {
      const tree = (mode: 'visible' | 'hidden') => (
        <Activity mode={mode}>
          <Map {...props} />
        </Activity>
      )
      const { container, rerender } = render(tree('visible'))
      await flush()
      const elements = () =>
        renderedMarkers(container).map(({ element }) => element)
      const before = elements()
      const expectNoneReplaced = () => {
        const now = elements()
        expect(now).toHaveLength(before.length)
        expect(now.every((element) => before.includes(element))).toBe(true)
      }
      expect(before).toHaveLength(SINGLES.length + 1)

      rerender(tree('hidden'))
      await flush()
      fakeClusterEngineBuilds.hold = true
      rerender(tree('visible'))
      await flush()
      expectNoneReplaced()

      const { latitude, longitude } = CENTER
      await settleRegion(
        regionAt({ latitude: latitude + 0.0001, longitude }, CITY_ZOOM)
      )
      expectNoneReplaced()

      await landHeldBuild()
      await flush()
      expectNoneReplaced()
    }
  )

  it('renders when spiderfyMaxLeaves changed while it was hidden', async () => {
    const map = (spiderfyMaxLeaves: number) => (
      <Map
        points={SAME_SPOT}
        spiderfyMinZoom={0}
        spiderfyMaxLeaves={spiderfyMaxLeaves}
      />
    )
    const container = await hideAndShow(map(50), map(40))
    // Without an index the leaves cannot be read, so it is a bubble for now.
    expect(clusterLabels(container)).toEqual([String(SAME_SPOT.length)])

    await landHeldBuild()
    expect(polylineCount(container)).toBe(SAME_SPOT.length)
    expect(renderedMarkerIds(container)).toEqual(
      SAME_SPOT.map((point) => point.id).sort()
    )
  })
})
