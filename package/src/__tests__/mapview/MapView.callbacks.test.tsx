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
import { createRequire } from 'node:module'
import React, {
  Activity,
  createRef,
  StrictMode,
  useLayoutEffect,
  type MutableRefObject,
  type ReactNode,
} from 'react'
import type NativeMapView from 'react-native-maps'
import type { Region } from 'react-native-maps'

import type { GeoJSONFeature } from '../../geojson/types'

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
  layoutAnimationCalls,
  mapState,
  regionAt,
  renderedMarkerIds,
  resetHarness,
  settleRegion,
} from './harness'

const { default: MapView } = await import('../../compat/MapView')
const { Supercluster } = await import('../../engine/publicSupercluster')

type MapViewProps = React.ComponentProps<typeof MapView>

const GROUP_CENTER = GROUP[2]!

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

beforeEach(() => {
  resetHarness()
})

describe('MapView callbacks', () => {
  it('reports the visible markers and clusters through onMarkersChange', async () => {
    const onMarkersChange = jest.fn()
    render(<Map onMarkersChange={onMarkersChange} />)
    await flush()

    const visible = onMarkersChange.mock.calls.at(-1)![0] as unknown[]
    expect(visible).toHaveLength(4)
  })

  it('reports the newest marker props through onMarkersChange after a rebuild', async () => {
    const onMarkersChange = jest.fn()
    const map = (title: string, radius: number) => (
      <MapView
        initialRegion={regionAt(GROUP_CENTER, 20)}
        radius={radius}
        onMarkersChange={onMarkersChange}
      >
        <Marker coordinate={GROUP_CENTER} title={title} />
      </MapView>
    )
    const { rerender } = render(map('old', 40))
    await flush()
    rerender(map('new', 40))
    await flush()
    onMarkersChange.mockClear()
    rerender(map('new', 41))
    await flush()

    expect(onMarkersChange).toHaveBeenCalledTimes(1)
    const [marker] = onMarkersChange.mock.calls[0]![0] as GeoJSONFeature[]
    expect(marker!.properties).toMatchObject({ title: 'new' })
  })

  it('calls onRegionChangeComplete with (region, details, markers) once the region settles', async () => {
    const onRegionChangeComplete = jest.fn()
    render(<Map onRegionChangeComplete={onRegionChangeComplete} />)
    await flush()

    const settled = regionAt(GROUP_CENTER, 20)
    await settleRegion(settled)

    expect(onRegionChangeComplete).toHaveBeenCalledTimes(1)
    const [region, details, features] = onRegionChangeComplete.mock
      .calls[0] as [unknown, unknown, unknown[]]
    expect(region).toEqual(settled)
    expect(details).toEqual({ isGesture: true })
    // Zoomed onto GROUP: its five points are visible individually.
    expect(features).toHaveLength(5)
  })

  it('forwards onRegionChange and onMapReady', async () => {
    const onRegionChange = jest.fn()
    const onMapReady = jest.fn()
    render(<Map onRegionChange={onRegionChange} onMapReady={onMapReady} />)
    await flush()

    const moving = regionAt(CENTER, CITY_ZOOM + 1)
    act(() => {
      mapState.props?.onRegionChange?.(moving, { isGesture: true })
    })

    expect(onMapReady).toHaveBeenCalledTimes(1)
    expect(onRegionChange).toHaveBeenCalledWith(moving, { isGesture: true })
  })
})

describe('MapView onRegionChangeComplete', () => {
  const HOME = regionAt(CENTER, CITY_ZOOM)
  // Zoomed onto GROUP: its five points are visible individually.
  const CLOSE = regionAt(GROUP_CENTER, 20)
  const HOME_COUNT = 4
  const CLOSE_COUNT = 5

  let calls: Array<{ region: Region; count: number }> = []
  const onRegionChangeComplete: MapViewProps['onRegionChangeComplete'] = (
    region,
    _details,
    markers
  ) => {
    calls.push({ region, count: markers?.length ?? -1 })
  }
  const settle = (region: Region) =>
    mapState.props?.onRegionChangeComplete?.(region, { isGesture: true })

  beforeEach(() => {
    calls = []
  })

  it('is called once per settle, also under StrictMode and on the same region', async () => {
    render(
      <StrictMode>
        <Map onRegionChangeComplete={onRegionChangeComplete} />
      </StrictMode>
    )
    await flush()
    await settleRegion(CLOSE)
    await settleRegion(CLOSE)

    expect(calls).toEqual([
      { region: CLOSE, count: CLOSE_COUNT },
      { region: CLOSE, count: CLOSE_COUNT },
    ])
  })

  it('reports two settles that React renders together, in order', async () => {
    render(<Map onRegionChangeComplete={onRegionChangeComplete} />)
    await flush()
    act(() => {
      settle(HOME)
      settle(CLOSE)
    })
    await flush()

    expect(calls).toEqual([
      { region: HOME, count: HOME_COUNT },
      { region: CLOSE, count: CLOSE_COUNT },
    ])
  })

  /**
   * Runs `schedule` once, while React renders or commits an in-motion update
   * to one cluster of all eight points. On the real scheduler: `act` runs
   * passive effects with their commit, which hides this ordering.
   */
  async function settleDuringMotionUpdate(
    phase: 'render' | 'commit',
    schedule: (settleClose: () => void) => void
  ) {
    let armed = false
    const fire = (current: typeof phase) => {
      if (armed && current === phase) {
        armed = false
        schedule(() => settle(CLOSE))
      }
    }
    function Probe({ children }: { children: ReactNode }) {
      fire('render')
      useLayoutEffect(() => fire('commit'))
      return children
    }
    const { container } = render(
      <Map
        onRegionChangeComplete={onRegionChangeComplete}
        clusterUpdateIntervalMs={1}
        renderCluster={(cluster) => (
          <Probe>
            <Marker coordinate={CENTER}>
              {cluster.properties.point_count}
            </Marker>
          </Probe>
        )}
      />
    )
    await flush()

    const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    environment.IS_REACT_ACT_ENVIRONMENT = false
    try {
      armed = true
      mapState.props?.onRegionChange?.(regionAt(CENTER, 9), {
        isGesture: true,
      })
      await new Promise((resolve) => setTimeout(resolve, 100))
    } finally {
      environment.IS_REACT_ACT_ENVIRONMENT = true
    }
    expect(armed).toBe(false)
    expect(renderedMarkerIds(container)).toEqual(['g0', 'g1', 'g2', 'g3', 'g4'])
  }

  it('passes the clusters of a region that settles as an in-motion update commits', async () => {
    await settleDuringMotionUpdate('commit', (settleClose) => settleClose())

    expect(calls).toEqual([{ region: CLOSE, count: CLOSE_COUNT }])
  })

  it('passes the clusters of a region that settles while an in-motion update renders', async () => {
    // How React Native delivers it: a task queued during the render runs before
    // the passive effects, which are queued at its commit. The scheduler of
    // react-dom itself, so both tasks share one queue.
    const scheduler = createRequire(require.resolve('react-dom/package.json'))(
      'scheduler'
    ) as {
      unstable_NormalPriority: number
      unstable_scheduleCallback: (priority: number, task: () => void) => void
    }
    await settleDuringMotionUpdate('render', (settleClose) =>
      scheduler.unstable_scheduleCallback(
        scheduler.unstable_NormalPriority,
        settleClose
      )
    )

    expect(calls).toEqual([{ region: CLOSE, count: CLOSE_COUNT }])
  })

  it('waits for the first index', async () => {
    fakeClusterEngineBuilds.hold = true
    render(<Map onRegionChangeComplete={onRegionChangeComplete} />)
    // react-native-maps reports the initial region once the map has loaded.
    await settleRegion(HOME)
    expect(calls).toEqual([])

    await landHeldBuild()
    await flush()
    expect(calls).toEqual([{ region: HOME, count: HOME_COUNT }])
  })

  it('passes the clusters of its own region when the map has moved on by then', async () => {
    fakeClusterEngineBuilds.hold = true
    render(
      <Map
        onRegionChangeComplete={onRegionChangeComplete}
        clusterUpdateIntervalMs={1}
      />
    )
    await settleRegion(HOME)
    act(() => {
      mapState.props?.onRegionChange?.(CLOSE, { isGesture: true })
    })
    await flush()

    await landHeldBuild()
    await flush()
    expect(calls).toEqual([{ region: HOME, count: HOME_COUNT }])
  })

  it('does not wait for a rebuild', async () => {
    const { rerender } = render(
      <Map onRegionChangeComplete={onRegionChangeComplete} />
    )
    await flush()
    fakeClusterEngineBuilds.hold = true
    rerender(
      <Map
        points={[...GROUP, ...SINGLES].map((point) => ({
          ...point,
          longitude: point.longitude + 0.0001,
        }))}
        onRegionChangeComplete={onRegionChangeComplete}
      />
    )
    await settleRegion(CLOSE)
    expect(calls).toEqual([{ region: CLOSE, count: CLOSE_COUNT }])

    await landHeldBuild()
    await flush()
    expect(calls).toHaveLength(1)
  })

  it('is not called again when a hidden map shows', async () => {
    const screen = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Map onRegionChangeComplete={onRegionChangeComplete} />
      </Activity>
    )
    const { rerender } = render(screen('visible'))
    await flush()
    await settleRegion(CLOSE)
    rerender(screen('hidden'))
    await flush()
    rerender(screen('visible'))
    await flush()

    expect(calls).toHaveLength(1)
  })

  it.each([
    ['there are no markers', { points: [] }],
    ['clustering is off', { clusteringEnabled: false }],
  ])('is called when %s', async (_case, props) => {
    render(<Map onRegionChangeComplete={onRegionChangeComplete} {...props} />)
    await settleRegion(CLOSE)

    expect(calls).toEqual([{ region: CLOSE, count: 0 }])
  })

  it('is called when the first index fails to build', async () => {
    harnessControls.createHybridObjectError = new Error('no native module')
    const onError = jest.fn()
    render(
      <Map onRegionChangeComplete={onRegionChangeComplete} onError={onError} />
    )
    // Before the failure, and after it.
    await settleRegion(HOME)
    await settleRegion(CLOSE)

    expect(onError).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([
      { region: HOME, count: 0 },
      { region: CLOSE, count: 0 },
    ])
  })
})

describe('MapView region updates', () => {
  it('splits a cluster when the settled region zooms in', async () => {
    const { container } = render(<Map />)
    await flush()
    expect(clusterLabels(container)).toEqual(['5'])

    await settleRegion(regionAt(GROUP_CENTER, 20))

    expect(clusterLabels(container)).toEqual([])
    expect(renderedMarkerIds(container)).toEqual(['g0', 'g1', 'g2', 'g3', 'g4'])
  })

  it('keeps clusters and markers when Android reports a region across the antimeridian', async () => {
    const { latitude } = CENTER
    const points: TestPoint[] = [
      ...GROUP.map((point, i) => ({ ...point, longitude: 179.999 + i * 1e-4 })),
      { id: 'west', latitude, longitude: 179.99 },
      { id: 'east', latitude, longitude: -179.99 },
    ]
    const region = regionAt({ ...CENTER, longitude: 180 }, CITY_ZOOM)
    const { container } = render(<Map points={points} initialRegion={region} />)
    await flush()
    expect(renderedMarkerIds(container)).toEqual(['east', 'west'])
    expect(clusterLabels(container)).toEqual(['5'])

    // react-native-maps subtracts the west edge from the east one there.
    await settleRegion({
      ...region,
      longitudeDelta: region.longitudeDelta - 360,
    })

    expect(renderedMarkerIds(container)).toEqual(['east', 'west'])
    expect(clusterLabels(container)).toEqual(['5'])
  })

  it('spreads co-located markers in a region across the antimeridian on Android', async () => {
    const center = { ...CENTER, longitude: 179.9999 }
    const points = SAME_SPOT.map((point) => ({ ...point, ...center }))
    const region = regionAt(center, 20)
    const { container } = render(<Map points={points} initialRegion={region} />)
    await flush()

    await settleRegion({
      ...region,
      longitudeDelta: region.longitudeDelta - 360,
    })

    expect(renderedMarkerIds(container)).toEqual(
      points.map((point) => point.id).sort()
    )
    expect(clusterLabels(container)).toEqual([])
  })

  it('shows nothing for a region that spans less than nothing', async () => {
    const { container } = render(<Map />)
    await flush()

    await settleRegion({
      ...regionAt(CENTER, CITY_ZOOM),
      longitudeDelta: -400,
    })

    expect(renderedMarkerIds(container)).toEqual([])
    expect(clusterLabels(container)).toEqual([])
  })

  it('re-clusters during a gesture, throttled to clusterUpdateIntervalMs', async () => {
    const { container } = render(<Map clusterUpdateIntervalMs={100} />)
    await flush()

    // The first region event of a gesture syncs immediately (leading edge).
    act(() => {
      mapState.props?.onRegionChange?.(regionAt(GROUP_CENTER, 20), {
        isGesture: true,
      })
    })
    await flush()

    expect(clusterLabels(container)).toEqual([])
  })

  it('waits for the gesture to settle when clusterUpdateIntervalMs is 0', async () => {
    const { container } = render(<Map clusterUpdateIntervalMs={0} />)
    await flush()

    act(() => {
      mapState.props?.onRegionChange?.(regionAt(GROUP_CENTER, 20), {
        isGesture: true,
      })
    })
    await flush()
    expect(clusterLabels(container)).toEqual(['5'])

    await settleRegion(regionAt(GROUP_CENTER, 20))
    expect(clusterLabels(container)).toEqual([])
  })

  it('queries the native engine only for region changes, not unrelated re-renders of MapView state', async () => {
    render(<Map />)
    await flush()
    const before = fakeClusterEngineStats.getClusters

    await settleRegion(regionAt(GROUP_CENTER, 20))

    expect(fakeClusterEngineStats.getClusters - before).toBe(1)
  })

  it('never configures a LayoutAnimation, which cannot animate map markers', async () => {
    render(<Map layoutAnimationConf={{ duration: 300 }} />)
    await flush()

    await settleRegion(regionAt(GROUP_CENTER, 20))

    expect(layoutAnimationCalls).toHaveLength(0)
    // Accepted for compatibility, never passed on to the native map.
    expect(mapState.props).not.toHaveProperty('layoutAnimationConf')
  })
})

describe('MapView refs', () => {
  function createSuperClusterRef() {
    return createRef() as MutableRefObject<InstanceType<
      typeof Supercluster
    > | null>
  }

  it('leaves superClusterRef null until the first index has loaded', async () => {
    const superClusterRef = createSuperClusterRef()
    render(<Map superClusterRef={superClusterRef} />)
    expect(superClusterRef.current).toBeNull()

    await flush()
    expect(superClusterRef.current).toBeInstanceOf(Supercluster)
    expect(superClusterRef.current!.isLoaded).toBe(true)
  })

  it('moves superClusterRef to the rebuilt Supercluster after a coordinate change', async () => {
    const superClusterRef = createSuperClusterRef()
    const { rerender } = render(<Map superClusterRef={superClusterRef} />)
    await flush()
    const instance = superClusterRef.current

    const moved = [
      ...GROUP,
      ...SINGLES.map((point, index) =>
        index === 0 ? { ...point, latitude: point.latitude + 0.01 } : point
      ),
    ]
    rerender(<Map superClusterRef={superClusterRef} points={moved} />)
    await flush()

    const rebuilt = superClusterRef.current
    expect(rebuilt).toBeInstanceOf(Supercluster)
    expect(rebuilt).not.toBe(instance)
    expect(() => rebuilt!.getClusters([-180, -85, 180, 85], 1)).not.toThrow()
  })

  it('sets superClusterRef to null while clustering is off', async () => {
    const superClusterRef = createSuperClusterRef()
    const { rerender } = render(<Map superClusterRef={superClusterRef} />)
    await flush()

    rerender(
      <Map superClusterRef={superClusterRef} clusteringEnabled={false} />
    )
    await flush()
    expect(superClusterRef.current).toBeNull()

    rerender(<Map superClusterRef={superClusterRef} />)
    await flush()
    expect(superClusterRef.current?.isLoaded).toBe(true)
  })

  it('publishes superClusterRef before calling onMarkersChange', async () => {
    const superClusterRef = createSuperClusterRef()
    const loadedAtCall: boolean[] = []
    const onMarkersChange = () => {
      loadedAtCall.push(superClusterRef.current?.isLoaded === true)
    }
    const { rerender } = render(
      <Map
        superClusterRef={superClusterRef}
        onMarkersChange={onMarkersChange}
      />
    )
    await flush()

    const moved = [
      ...GROUP,
      ...SINGLES.map((point, index) =>
        index === 0 ? { ...point, latitude: point.latitude + 0.01 } : point
      ),
    ]
    rerender(
      <Map
        superClusterRef={superClusterRef}
        onMarkersChange={onMarkersChange}
        points={moved}
      />
    )
    await flush()

    expect(loadedAtCall.length).toBeGreaterThanOrEqual(2)
    expect(loadedAtCall.every(Boolean)).toBe(true)
  })

  it('clears superClusterRef on unmount', async () => {
    const superClusterRef = createSuperClusterRef()
    const { unmount } = render(<Map superClusterRef={superClusterRef} />)
    await flush()

    unmount()
    expect(superClusterRef.current).toBeNull()
  })

  it('hands the native map to both the forwarded ref and mapRef', async () => {
    const forwarded = createRef<{ fitToCoordinates: unknown }>()
    const mapRef = jest.fn()
    render(
      <MapView
        ref={forwarded as never}
        mapRef={mapRef}
        initialRegion={regionAt(CENTER, CITY_ZOOM)}
      >
        {[]}
      </MapView>
    )
    await flush()

    expect(typeof forwarded.current?.fitToCoordinates).toBe('function')
    expect(mapRef).toHaveBeenCalledWith(forwarded.current)
  })
})

describe('MapView onRegionChangeComplete from react-native-map-clustering 3.x', () => {
  const NOTICE =
    /onRegionChangeComplete is called with \(region, details, markers\)/
  let warn: ReturnType<typeof spyOn>

  const notices = () =>
    warn.mock.calls.filter((call: unknown[]) => NOTICE.test(String(call[0])))

  beforeEach(() => {
    warn = spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warn.mockRestore()
  })

  // The notice is once per app, so the silent cases run before it fires.
  it('stays silent for handlers that do not declare exactly two parameters', async () => {
    const calls: unknown[][] = []
    render(<Map />)
    render(<Map onRegionChangeComplete={(region) => calls.push([region])} />)
    render(
      <Map
        onRegionChangeComplete={(region, details, markers) =>
          calls.push([region, details, markers])
        }
      />
    )
    await flush()

    expect(notices()).toHaveLength(0)
  })

  it('warns once about handlers that declare two parameters', async () => {
    const calls: unknown[][] = []
    const { rerender, unmount } = render(
      <Map
        onRegionChangeComplete={(region, details) =>
          calls.push([region, details])
        }
      />
    )
    await flush()
    rerender(
      <Map
        onRegionChangeComplete={(region, details) =>
          calls.push([details, region])
        }
      />
    )
    unmount()
    render(
      <Map
        onRegionChangeComplete={(region, details) =>
          calls.push([region, details])
        }
      />
    )
    await flush()

    expect(notices()).toHaveLength(1)
  })

  it('still calls a two-parameter handler with (region, details, markers)', async () => {
    const onRegionChangeComplete = jest.fn()
    render(
      <Map
        onRegionChangeComplete={(region, details) =>
          onRegionChangeComplete(region, details)
        }
      />
    )
    await flush()

    const settled = regionAt(GROUP_CENTER, 20)
    await settleRegion(settled)

    expect(onRegionChangeComplete).toHaveBeenCalledWith(settled, {
      isGesture: true,
    })
  })

  it('rejects a handler typed for 3.x at compile time', () => {
    const props: Partial<MapViewProps> = {
      // @ts-expect-error The second argument is `details`, not the markers.
      onRegionChangeComplete: (_region: Region, markers: GeoJSONFeature[]) =>
        markers.length,
    }
    expect(typeof props.onRegionChangeComplete).toBe('function')
  })

  it('types the map ref and what the cluster callbacks receive', () => {
    const ref = createRef<NativeMapView>()
    const props: MapViewProps = {
      ref,
      // @ts-expect-error The cluster is typed, so an unknown property is an error.
      renderCluster: (cluster) => cluster.unknown,
      // @ts-expect-error Here too.
      onClusterPress: (cluster) => cluster.unknown,
    }
    expect(props.ref).toBe(ref)
  })
})
