/**
 * Mount stability, data updates and the known MapView bugs.
 *
 * `it.failing` tests pin down open issues: each one passes while its bug is
 * present and turns red once the bug is fixed, telling the fix to drop the
 * `.failing` and keep the test as a regression guard.
 */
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
import React, { Activity, StrictMode, useState } from 'react'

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
  mountLog,
  opacityAnimations,
  press,
  regionAt,
  renderedMarkerIds,
  renderedMarkers,
  resetHarness,
  retargetsSince,
  settleRegion,
  unmountsSince,
} from './harness'

const { default: MapView } = await import('../../compat/MapView')
const { Supercluster } = await import('../../engine/Supercluster')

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
          cluster={point.cluster}
        />
      ))}
    </MapView>
  )
}

/** Far enough from GROUP and SINGLES to render on its own at CITY_ZOOM. */
const EXTRA: TestPoint = { id: 'x0', latitude: 52.21, longitude: 21.0 }

beforeEach(() => {
  resetHarness()
})

describe('MapView mount stability', () => {
  it('keeps every marker mounted when a pan settles on the same clusters', async () => {
    const { container } = render(<Map />)
    await flush()
    const before = renderedMarkers(container).length
    const start = mountLog.length

    await settleRegion(
      regionAt(
        { latitude: CENTER.latitude + 0.0005, longitude: CENTER.longitude },
        CITY_ZOOM
      )
    )

    expect(unmountsSince(start)).toEqual([])
    expect(renderedMarkers(container)).toHaveLength(before)
  })

  it('shows a newly added marker once the index has rebuilt', async () => {
    const { container, rerender } = render(<Map />)
    await flush()

    rerender(<Map points={[...GROUP, ...SINGLES, EXTRA]} />)
    await flush()

    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2', 'x0'])
    expect(fakeClusterEngineStats.created).toBe(2)
  })

  it('keeps a removed default bubble mounted while it fades out', async () => {
    // Default clusterFadeInDuration (250 ms): the old bubble lingers, marked as
    // exiting, while the new markers fade in.
    const { container } = render(
      <MapView initialRegion={regionAt(CENTER, CITY_ZOOM)}>
        {GROUP.map((point) => (
          <Marker key={point.id} testID={point.id} coordinate={point} />
        ))}
      </MapView>
    )
    await flush()
    expect(clusterLabels(container)).toEqual(['5'])

    jest.useFakeTimers()
    try {
      act(() => {
        mapState.props?.onRegionChangeComplete?.(regionAt(GROUP[2]!, 20), {
          isGesture: true,
        })
      })
      expect(clusterLabels(container)).toEqual(['5'])
      expect(renderedMarkerIds(container)).toEqual(GROUP.map((p) => p.id))

      act(() => {
        jest.advanceTimersByTime(250)
      })
      expect(clusterLabels(container)).toEqual([])
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('MapView index rebuilds (#12, #13)', () => {
  it('#12: an unrelated parent re-render keeps the index and every marker mounted, and onMarkersChange quiet', async () => {
    const onMarkersChange = jest.fn()
    function Parent({ tick }: { tick: number }) {
      return (
        <Map
          accessibilityLabel={`tick ${tick}`}
          onMarkersChange={(markers) => onMarkersChange(markers)}
        />
      )
    }
    const { rerender } = render(<Parent tick={0} />)
    await flush()
    const start = mountLog.length
    const calls = onMarkersChange.mock.calls.length

    rerender(<Parent tick={1} />)
    await flush()

    expect(fakeClusterEngineStats.created).toBe(1)
    expect(unmountsSince(start)).toEqual([])
    expect(onMarkersChange.mock.calls.length).toBe(calls)
  })

  it('#12: onMarkersChange={setState} with inline children settles', async () => {
    let renders = 0
    function Parent() {
      const [, setVisible] = useState<unknown[]>([])
      renders++
      // Stop feeding the loop after 30 renders so the test terminates.
      return <Map onMarkersChange={renders < 30 ? setVisible : undefined} />
    }
    render(<Parent />)
    for (let i = 0; i < 10; i++) await flush()

    // The first render, plus at most two once the index has loaded.
    expect(renders).toBeLessThanOrEqual(3)
    expect(fakeClusterEngineStats.created).toBe(1)
  })

  it('#12: onMarkersChange is not called with the empty set before the first load', async () => {
    const onMarkersChange = jest.fn()
    render(<Map onMarkersChange={onMarkersChange} />)
    await flush()

    expect(onMarkersChange).toHaveBeenCalledTimes(1)
    expect(onMarkersChange.mock.calls[0]![0]).toHaveLength(4)
  })

  it('#12: a data update keeps the previous markers until the rebuild lands', async () => {
    const { container, rerender } = render(<Map />)
    await flush()

    rerender(<Map points={[...GROUP, ...SINGLES, EXTRA]} />)
    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    expect(clusterLabels(container)).toEqual(['5'])

    await flush()
    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2', 'x0'])
  })

  it('moves a marker whose updates arrive faster than the index builds', async () => {
    const vehicleAt = (step: number): TestPoint => ({
      ...EXTRA,
      latitude: EXTRA.latitude + step * 0.001,
    })
    const { container, rerender } = render(
      <Map points={[...SINGLES, vehicleAt(0)]} />
    )
    await flush()
    fakeClusterEngineBuilds.hold = true

    // Each build lands only after the next update has arrived.
    for (let step = 1; step <= 4; step++) {
      rerender(<Map points={[...SINGLES, vehicleAt(step)]} />)
      if (step > 1) {
        await landHeldBuild()
      }
    }

    // Steps 1 to 3 have landed; the build of step 4 is still held.
    const vehicle = renderedMarkers(container).find(({ id }) => id === 'x0')
    expect(vehicle?.latitude).toBe(vehicleAt(3).latitude)
    expect(fakeClusterEngineBuilds.held).toHaveLength(1)
  })

  it('shows the previous markers again when <Activity> hid it as a rebuild landed', async () => {
    const screen = (mode: 'visible' | 'hidden', points: TestPoint[]) => (
      <Activity mode={mode}>
        <Map points={points} />
      </Activity>
    )
    // Without the first point, every index in the new data is another marker's.
    const next = [...GROUP, ...SINGLES].slice(1)
    const { container, rerender } = render(
      screen('visible', [...GROUP, ...SINGLES])
    )
    await flush()
    fakeClusterEngineBuilds.hold = true
    const loads = spyOn(Supercluster.prototype, 'loadAsyncFrom')
    rerender(screen('visible', next))

    // Hidden before React commits the new engine, which is then destroyed.
    await act(async () => {
      fakeClusterEngineBuilds.held.shift()!()
      await loads.mock.results.at(-1)!.value
      rerender(screen('hidden', next))
    })
    loads.mockRestore()
    expect(fakeClusterEngineStats.disposed).toBe(2)
    rerender(screen('visible', next))

    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    expect(clusterLabels(container)).toEqual(['5'])

    await landHeldBuild()

    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    expect(clusterLabels(container)).toEqual(['4'])
  })

  it('#12: a marker inserted at the start does not shift the markers shown while rebuilding', async () => {
    const { container, rerender } = render(<Map points={SINGLES} />)
    await flush()

    rerender(<Map points={[EXTRA, ...SINGLES]} />)
    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])

    await flush()
    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2', 'x0'])
  })

  it('#12: a non-clustered child inserted before the markers keeps every marker on its own element', async () => {
    function Pinned({ pinned }: { pinned: boolean }) {
      return (
        <MapView
          initialRegion={regionAt(CENTER, CITY_ZOOM)}
          clusterFadeInDuration={0}
        >
          {pinned ? (
            <Marker
              key="pinned"
              testID="pinned"
              cluster={false}
              coordinate={EXTRA}
            />
          ) : null}
          {[...GROUP, ...SINGLES].map((point) => (
            <Marker
              key={point.id}
              testID={point.id}
              coordinate={{
                latitude: point.latitude,
                longitude: point.longitude,
              }}
            />
          ))}
        </MapView>
      )
    }
    const { container, rerender } = render(<Pinned pinned={false} />)
    await flush()

    rerender(<Pinned pinned />)
    expect(renderedMarkerIds(container)).toEqual(['pinned', 's0', 's1', 's2'])

    await flush()
    expect(renderedMarkerIds(container)).toEqual(['pinned', 's0', 's1', 's2'])
    expect(clusterLabels(container)).toEqual(['5'])
  })

  it('#12: a prop-only change does not rebuild, and cluster leaves carry the new prop', async () => {
    const onClusterPress = jest.fn()
    function Titled({ suffix }: { suffix: string }) {
      return (
        <MapView
          initialRegion={regionAt(CENTER, CITY_ZOOM)}
          clusterFadeInDuration={0}
          preserveClusterPressBehavior
          onClusterPress={onClusterPress}
        >
          {GROUP.map((point) => (
            <Marker
              key={point.id}
              testID={point.id}
              title={`${point.id} ${suffix}`}
              coordinate={{
                latitude: point.latitude,
                longitude: point.longitude,
              }}
            />
          ))}
        </MapView>
      )
    }
    const { container, rerender } = render(<Titled suffix="old" />)
    await flush()

    rerender(<Titled suffix="new" />)
    await flush()
    expect(fakeClusterEngineStats.created).toBe(1)

    press(renderedMarkers(container).find((marker) => marker.isCluster)!)
    const leaves = onClusterPress.mock.calls[0]![1] as Array<{
      properties: { title: string }
    }>
    expect(leaves.map((leaf) => leaf.properties.title).sort()).toEqual(
      GROUP.map((point) => `${point.id} new`)
    )
  })

  it('keeps the points of unchanged markers when only an unclustered one moves', async () => {
    const onClusterPress = jest.fn()
    // Created once, as an app would with useMemo, so they keep their props.
    const group = GROUP.map((point) => (
      <Marker
        key={point.id}
        testID={point.id}
        coordinate={{ latitude: point.latitude, longitude: point.longitude }}
      />
    ))
    function Fleet({ step }: { step: number }) {
      return (
        <MapView
          initialRegion={regionAt(CENTER, CITY_ZOOM)}
          clusterFadeInDuration={0}
          preserveClusterPressBehavior
          onClusterPress={onClusterPress}
        >
          {group}
          <Marker
            key="vehicle"
            testID="vehicle"
            cluster={false}
            coordinate={{
              latitude: EXTRA.latitude + step * 0.001,
              longitude: EXTRA.longitude,
            }}
          />
        </MapView>
      )
    }
    function pressedLeaves(container: HTMLElement): unknown[] {
      press(renderedMarkers(container).find((marker) => marker.isCluster)!)
      return onClusterPress.mock.lastCall![1] as unknown[]
    }

    const { container, rerender } = render(<Fleet step={0} />)
    await flush()
    const before = pressedLeaves(container)
    const replace = spyOn(Supercluster.prototype, 'replaceLoadedFeatures')
    try {
      rerender(<Fleet step={1} />)
      await flush()
      const after = pressedLeaves(container)

      expect(after).toHaveLength(before.length)
      after.forEach((leaf, index) => expect(leaf).toBe(before[index]))
      // Checked before mockRestore, which clears the recorded calls.
      expect(replace).not.toHaveBeenCalled()
      expect(fakeClusterEngineStats.created).toBe(1)
    } finally {
      replace.mockRestore()
    }
  })

  it('#12: mounts once under StrictMode without querying a destroyed engine', async () => {
    const consoleError = spyOn(console, 'error').mockImplementation(() => {})
    try {
      const { container } = render(
        <StrictMode>
          <Map />
        </StrictMode>
      )
      await flush()

      expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
      expect(clusterLabels(container)).toEqual(['5'])
      expect(fakeClusterEngineStats.created).toBeLessThanOrEqual(2)
      expect(consoleError).not.toHaveBeenCalled()
    } finally {
      consoleError.mockRestore()
    }
  })

  it('#13: getExpansionRegion still works after an unrelated parent re-render', async () => {
    const seen: Array<{ properties: { getExpansionRegion: () => unknown } }> =
      []
    function Parent({ tick }: { tick: number }) {
      return (
        <Map
          accessibilityLabel={`tick ${tick}`}
          renderCluster={(cluster) => {
            seen.push(cluster)
            const [longitude, latitude] = cluster.geometry.coordinates
            return (
              <Marker testID="custom" coordinate={{ latitude, longitude }} />
            )
          }}
        />
      )
    }
    const { rerender } = render(<Parent tick={0} />)
    await flush()
    rerender(<Parent tick={1} />)
    await flush()

    expect(() => seen.at(-1)!.properties.getExpansionRegion()).not.toThrow()
  })

  it('#13: getExpansionRegion still works after the index is rebuilt', async () => {
    const seen: Array<{ properties: { getExpansionRegion: () => unknown } }> =
      []
    function Parent({ points }: { points: TestPoint[] }) {
      return (
        <Map
          points={points}
          renderCluster={(cluster) => {
            seen.push(cluster)
            const [longitude, latitude] = cluster.geometry.coordinates
            return (
              <Marker testID="custom" coordinate={{ latitude, longitude }} />
            )
          }}
        />
      )
    }
    const { rerender } = render(<Parent points={[...GROUP, ...SINGLES]} />)
    await flush()
    rerender(<Parent points={[...GROUP, ...SINGLES, EXTRA]} />)
    await flush()

    expect(fakeClusterEngineStats.created).toBe(2)
    expect(() => seen.at(-1)!.properties.getExpansionRegion()).not.toThrow()
  })
})

describe('MapView engine failures (#15)', () => {
  const missingEngine = new Error(
    'HybridObject ClusterEngine is not registered'
  )
  let consoleError: ReturnType<typeof spyOn>

  beforeEach(() => {
    harnessControls.createHybridObjectError = missingEngine
    consoleError = spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleError.mockRestore()
  })

  async function renderAndCatch(element: React.ReactElement) {
    let thrown: unknown = null
    try {
      render(element)
      await flush()
    } catch (error) {
      thrown = error
    }
    return thrown
  }

  it('throws an actionable error into render when the native engine is missing', async () => {
    const thrown = await renderAndCatch(<Map />)

    expect(thrown).toBeInstanceOf(Error)
    const { message, cause } = thrown as Error
    expect(message).toContain('Rebuild the app after installing the library')
    expect(message).toContain('Expo Go is not supported')
    expect(message).toContain(missingEngine.message)
    expect(cause).toBe(missingEngine)
  })

  it('passes the error to onError instead of throwing', async () => {
    const onError = jest.fn()

    const thrown = await renderAndCatch(<Map onError={onError} />)

    expect(thrown).toBeNull()
    expect(onError).toHaveBeenCalledTimes(1)
    const [error] = onError.mock.calls[0] as [Error]
    expect(error.message).toContain('Expo Go is not supported')
  })

  it('keeps showing the previous markers when a rebuild fails', async () => {
    harnessControls.createHybridObjectError = null
    const onError = jest.fn()
    const { container, rerender } = render(<Map onError={onError} />)
    await flush()
    const before = renderedMarkerIds(container)

    harnessControls.createHybridObjectError = missingEngine
    rerender(<Map onError={onError} points={[...GROUP, ...SINGLES, EXTRA]} />)
    await flush()

    expect(onError).toHaveBeenCalledTimes(1)
    expect(renderedMarkerIds(container)).toEqual(before)
  })

  it('stays silent when the map unmounts before the build settles', async () => {
    const onError = jest.fn()

    const thrown = await (async () => {
      try {
        const { unmount } = render(<Map onError={onError} />)
        unmount()
        await flush()
        return null
      } catch (error) {
        return error
      }
    })()

    expect(thrown).toBeNull()
    expect(onError).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
  })
})

describe('MapView marker keys (#28)', () => {
  it('does not remount other markers when one is inserted at the start', async () => {
    const { rerender } = render(<Map points={SINGLES} />)
    await flush()
    const start = mountLog.length

    rerender(<Map points={[EXTRA, ...SINGLES]} />)
    await flush()

    expect(unmountsSince(start)).toEqual([])
    // Index keys used to hand the shifted markers' instances to other points.
    expect(retargetsSince(start)).toEqual([])
  })

  const clusterUnmountsSince = (start: number) =>
    unmountsSince(start).filter((id) => id.startsWith('cluster@'))

  it('keeps a cluster bubble mounted while it splits on zoom', async () => {
    // GROUP is one cluster of 5 at camera zoom 16 and loses g4 at 17
    // (geo-viewport tile size 256; previously these were 17/18 when zoom
    // selection incorrectly used extent 512).
    const { container } = render(
      <Map points={GROUP} initialRegion={regionAt(GROUP[2]!, 16)} />
    )
    await flush()
    expect(clusterLabels(container)).toEqual(['5'])
    const start = mountLog.length

    await settleRegion(regionAt(GROUP[2]!, 17))

    expect(clusterLabels(container)).toEqual(['4'])
    expect(clusterUnmountsSince(start)).toEqual([])
  })

  it('keeps cluster bubbles mounted when a rebuild inserts a marker', async () => {
    const { container, rerender } = render(<Map />)
    await flush()
    const start = mountLog.length

    rerender(<Map points={[EXTRA, ...GROUP, ...SINGLES]} />)
    await flush()

    expect(fakeClusterEngineStats.created).toBe(2)
    expect(clusterLabels(container)).toEqual(['5'])
    expect(clusterUnmountsSince(start)).toEqual([])
  })

  it('unmounts only the marker removed from the start', async () => {
    const { rerender } = render(<Map points={[EXTRA, ...SINGLES]} />)
    await flush()
    const start = mountLog.length

    rerender(<Map points={SINGLES} />)
    await flush()

    expect(unmountsSince(start)).toEqual(['x0'])
    expect(retargetsSince(start)).toEqual([])
  })
})

describe('MapView co-located markers (#95)', () => {
  it('keeps both of two co-located markers after a pan changes the visible set', async () => {
    const consoleError = spyOn(console, 'error').mockImplementation(() => {})
    try {
      const region = regionAt(CENTER, CITY_ZOOM)
      const { container } = render(
        <Map
          points={[...SAME_SPOT.slice(0, 2), ...SINGLES]}
          minPoints={3}
          initialRegion={region}
        />
      )
      await flush()
      expect(renderedMarkerIds(container)).toEqual([
        's0',
        's1',
        's2',
        'same0',
        'same1',
      ])

      await settleRegion({ ...region, longitude: region.longitude + 0.03 })

      expect(renderedMarkerIds(container)).toEqual([
        's0',
        's1',
        'same0',
        'same1',
      ])
      expect(
        consoleError.mock.calls.some((call) =>
          String(call[0]).includes('same key')
        )
      ).toBe(false)
    } finally {
      consoleError.mockRestore()
    }
  })
})

describe('MapView child order', () => {
  // A marker that changes place among the map's children is removed and
  // re-added as a native annotation, which blinks it out.
  const order = (container: HTMLElement) =>
    renderedMarkers(container).map((marker) => marker.id)

  it('keeps markers in the same order when the engine returns them in another', async () => {
    const { container, rerender } = render(<Map points={SINGLES} />)
    await flush()
    expect(order(container)).toEqual(['s0', 's1', 's2'])

    // The rebuilt index lists the points in the new children order.
    rerender(<Map points={[...SINGLES].reverse()} />)
    await flush()

    expect(fakeClusterEngineStats.created).toBe(2)
    expect(order(container)).toEqual(['s0', 's1', 's2'])
  })

  it('keeps an exiting bubble in its place instead of moving it last', async () => {
    // Five points ~1 m apart, east of GROUP: still one bubble at zoom 19.
    const tight: TestPoint[] = Array.from({ length: 5 }, (_, i) => ({
      id: `t${i}`,
      latitude: CENTER.latitude,
      longitude: CENTER.longitude + 0.0008 + i * 0.000001,
    }))
    const center = {
      latitude: CENTER.latitude + 0.0002,
      longitude: CENTER.longitude + 0.0004,
    }
    const { container } = render(
      <MapView initialRegion={regionAt(center, 17)} spiralEnabled={false}>
        {[...GROUP, ...tight].map((point) => (
          <Marker key={point.id} testID={point.id} coordinate={point} />
        ))}
      </MapView>
    )
    await flush()
    const bubbleLabels = () =>
      renderedMarkers(container)
        .filter((marker) => marker.isCluster)
        .map((marker) => marker.label)
    // GROUP is a bubble of 4 (g4 is apart), the tight points one of 5.
    expect(bubbleLabels()).toEqual(['4', '5'])

    jest.useFakeTimers()
    try {
      // GROUP's bubble splits into its points and lingers, exiting.
      act(() => {
        mapState.props?.onRegionChangeComplete?.(regionAt(center, 19), {
          isGesture: true,
        })
      })
      expect(bubbleLabels()).toEqual(['4', '5'])
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('MapView fade while moving', () => {
  // SINGLES merge into one new bubble when zoomed out this far.
  const zoomedOut = regionAt(CENTER, 9)

  function FadingMap({
    initialRegion = regionAt(CENTER, CITY_ZOOM),
  }: Partial<MapViewProps>) {
    return (
      <MapView initialRegion={initialRegion}>
        {SINGLES.map((point) => (
          <Marker key={point.id} testID={point.id} coordinate={point} />
        ))}
      </MapView>
    )
  }

  const bubble = (container: HTMLElement) =>
    renderedMarkers(container).find((marker) => marker.isCluster)

  it('shows a bubble that appears while the map moves at once', async () => {
    const { container } = render(<FadingMap />)
    await flush()
    expect(bubble(container)).toBeUndefined()

    act(() => {
      mapState.props?.onRegionChange?.(zoomedOut, { isGesture: true })
    })

    expect(bubble(container)?.label).toBe('3')
    expect(bubble(container)?.opacity).toBe(1)
  })

  it('fades in a bubble that appears when the map settles', async () => {
    const { container } = render(<FadingMap />)
    await flush()

    await settleRegion(zoomedOut)

    expect(bubble(container)?.label).toBe('3')
    expect(bubble(container)?.opacity).toBe(0)
  })

  it('keeps a bubble removed while the map moves for a moment, then drops it', async () => {
    // Starts zoomed out, so the first move recomputes the clusters at once.
    const { container } = render(<FadingMap initialRegion={zoomedOut} />)
    await flush()
    expect(bubble(container)?.label).toBe('3')

    jest.useFakeTimers()
    try {
      // Zooming back in splits the bubble into the three markers.
      act(() => {
        mapState.props?.onRegionChange?.(regionAt(CENTER, CITY_ZOOM), {
          isGesture: true,
        })
      })
      expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
      expect(bubble(container)?.label).toBe('3')

      act(() => {
        jest.advanceTimersByTime(100)
      })
      expect(bubble(container)).toBeUndefined()
    } finally {
      jest.useRealTimers()
    }
  })

  it('keeps a bubble removed while the map moves opaque instead of fading it out', async () => {
    const { container } = render(<FadingMap initialRegion={zoomedOut} />)
    await flush()
    opacityAnimations.length = 0

    act(() => {
      mapState.props?.onRegionChange?.(regionAt(CENTER, CITY_ZOOM), {
        isGesture: true,
      })
    })

    expect(bubble(container)?.label).toBe('3')
    expect(opacityAnimations).toEqual([])
  })

  it('fades out a bubble removed when the map settles', async () => {
    const { container } = render(<FadingMap initialRegion={zoomedOut} />)
    await flush()
    opacityAnimations.length = 0

    await settleRegion(regionAt(CENTER, CITY_ZOOM))

    expect(bubble(container)?.label).toBe('3')
    expect(opacityAnimations).toEqual([{ to: 0, duration: 250 }])
  })

  it('lets a bubble held while the map moves fade out in full when it settles', async () => {
    const { container } = render(<FadingMap initialRegion={zoomedOut} />)
    await flush()
    opacityAnimations.length = 0

    jest.useFakeTimers()
    try {
      const zoomedIn = regionAt(CENTER, CITY_ZOOM)
      act(() => {
        mapState.props?.onRegionChange?.(zoomedIn, { isGesture: true })
      })
      act(() => {
        jest.advanceTimersByTime(40)
      })

      // Settles before the 100 ms hold ends: the bubble starts fading out…
      act(() => {
        mapState.props?.onRegionChangeComplete?.(zoomedIn, { isGesture: true })
      })
      expect(opacityAnimations).toEqual([{ to: 0, duration: 250 }])

      // …and stays mounted until the fade ends.
      act(() => {
        jest.advanceTimersByTime(249)
      })
      expect(bubble(container)?.label).toBe('3')

      act(() => {
        jest.advanceTimersByTime(1)
      })
      expect(bubble(container)).toBeUndefined()
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('Marker cluster prop (#14)', () => {
  const clusterable = (points: TestPoint[]) =>
    points.map((point) => ({ ...point, cluster: true }))
  let consoleError: ReturnType<typeof spyOn>

  beforeEach(() => {
    consoleError = spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleError.mockRestore()
  })

  it('renders a lone cluster={true} marker as itself', async () => {
    const { container } = render(<Map points={clusterable(SINGLES)} />)
    await flush()

    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    expect(clusterLabels(container)).toEqual([])
  })

  it('still clusters cluster={true} markers that are close together', async () => {
    const { container } = render(
      <Map points={clusterable([...GROUP, ...SINGLES])} />
    )
    await flush()

    expect(clusterLabels(container)).toEqual(['5'])
    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    expect(consoleError).not.toHaveBeenCalled()
  })
})

describe('MapView live updates', () => {
  it('shows after each update what a new map shows', async () => {
    const [moving, ...others] = SINGLES as [TestPoint, ...TestPoint[]]
    const at = (longitude: number): TestPoint => ({ ...moving, longitude })
    const statics = [...GROUP, ...others]
    const updates: TestPoint[][] = [
      [...statics, at(21.03)],
      // Into the group, then out again.
      [...statics, at(CENTER.longitude)],
      [...statics, at(21.005)],
      // Joined by another, both ahead of the ones that stay, then alone.
      [at(21.03), EXTRA, ...statics],
      [...statics.slice(1), at(21.03)],
      // The same place as another marker, and no place at all.
      [...statics, { ...others[0]!, id: moving.id }],
      [...statics, at(NaN)],
      [...statics, at(21.03)],
    ]
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    const live = render(<Map points={[...statics, moving]} />)
    await flush()

    for (const points of updates) {
      live.rerender(<Map points={points} />)
      await flush()
      const fresh = render(<Map points={points} />)
      await flush()

      expect(renderedMarkerIds(live.container).sort()).toEqual(
        renderedMarkerIds(fresh.container).sort()
      )
      expect(clusterLabels(live.container).sort()).toEqual(
        clusterLabels(fresh.container).sort()
      )
      fresh.unmount()
    }
    warn.mockRestore()
  })
})
