import { beforeEach, describe, expect, it, jest } from 'bun:test'
import { render } from '@testing-library/react'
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
  mountLog,
  polylineCount,
  press,
  regionAt,
  renderedMarkerIds,
  renderedMarkers,
  resetHarness,
  settleRegion,
} from './harness'

const { default: MapView } = await import('../../compat/MapView')

type MapViewProps = React.ComponentProps<typeof MapView>

const HOME = regionAt(CENTER, CITY_ZOOM)
const POINTS = [...GROUP, ...SINGLES]
const ALL_IDS = POINTS.map((point) => point.id).sort()
const EXTRA: TestPoint = { id: 'x', latitude: 52.2, longitude: 20.98 }

function Map({
  points = POINTS,
  ...props
}: Partial<MapViewProps> & { points?: TestPoint[] }) {
  return (
    <MapView initialRegion={HOME} clusterFadeInDuration={0} {...props}>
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

describe('MapView clusteringEnabled', () => {
  it('clusters at once when it is on again, from the index it kept', async () => {
    const { container, rerender } = render(<Map />)
    await flush()
    rerender(<Map clusteringEnabled={false} />)
    await flush()
    expect(renderedMarkerIds(container)).toEqual(ALL_IDS)
    expect(clusterLabels(container)).toEqual([])

    fakeClusterEngineBuilds.hold = true
    rerender(<Map />)
    expect(clusterLabels(container)).toEqual(['5'])
    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    await flush()
    expect(fakeClusterEngineStats.created).toBe(1)
  })

  it('clusters for the region the map moved to while it was off', async () => {
    const { container, rerender } = render(<Map />)
    await flush()
    rerender(<Map clusteringEnabled={false} />)
    await settleRegion(regionAt(GROUP[2]!, 20))
    rerender(<Map />)

    expect(clusterLabels(container)).toEqual([])
    expect(renderedMarkerIds(container)).toEqual(
      expect.arrayContaining(GROUP.map((point) => point.id))
    )
  })

  it('keeps the current markers until the index has those that changed while it was off', async () => {
    const { container, rerender } = render(<Map />)
    await flush()
    rerender(<Map clusteringEnabled={false} />)
    await flush()
    const changed = [...GROUP, ...SINGLES.slice(1), EXTRA]
    rerender(<Map points={changed} clusteringEnabled={false} />)
    await flush()
    // Off, nothing builds.
    expect(fakeClusterEngineStats.created).toBe(1)

    fakeClusterEngineBuilds.hold = true
    const mounted = mountLog.length
    rerender(<Map points={changed} />)
    await flush()
    expect(renderedMarkerIds(container)).toEqual(
      changed.map((point) => point.id).sort()
    )
    expect(clusterLabels(container)).toEqual([])
    expect(mountLog).toHaveLength(mounted)

    await landHeldBuild()
    expect(clusterLabels(container)).toEqual(['5'])
    expect(renderedMarkerIds(container)).toEqual(['s1', 's2', 'x'])
  })

  it('keeps the markers of a map that starts with clustering off', async () => {
    const { container, rerender } = render(<Map clusteringEnabled={false} />)
    await flush()
    expect(fakeClusterEngineStats.created).toBe(0)

    fakeClusterEngineBuilds.hold = true
    rerender(<Map />)
    await flush()
    expect(renderedMarkerIds(container)).toEqual(ALL_IDS)

    await landHeldBuild()
    expect(clusterLabels(container)).toEqual(['5'])
  })

  it('clusters markers that change faster than an index loads', async () => {
    const { container, rerender } = render(<Map clusteringEnabled={false} />)
    await flush()
    fakeClusterEngineBuilds.hold = true
    rerender(<Map />)
    await flush()
    rerender(<Map points={[...POINTS, EXTRA]} />)
    await landHeldBuild()

    expect(clusterLabels(container)).toEqual(['5'])
  })

  it('keeps the markers when it is on again in a screen that was hidden', async () => {
    const screen = (mode: 'visible' | 'hidden', clusteringEnabled: boolean) => (
      <Activity mode={mode}>
        <Map clusteringEnabled={clusteringEnabled} />
      </Activity>
    )
    const { container, rerender } = render(screen('visible', true))
    await flush()
    rerender(screen('visible', false))
    await flush()
    rerender(screen('hidden', false))
    await flush()
    rerender(screen('visible', false))
    await flush()
    expect(fakeClusterEngineStats.created).toBe(1)

    fakeClusterEngineBuilds.hold = true
    rerender(screen('visible', true))
    await flush()
    expect(renderedMarkerIds(container)).toEqual(ALL_IDS)

    await landHeldBuild()
    expect(clusterLabels(container)).toEqual(['5'])
  })

  it('needs no native engine while it is off', async () => {
    harnessControls.createHybridObjectError = new Error('no native module')
    const onError = jest.fn()
    const { container, rerender } = render(
      <Map clusteringEnabled={false} onError={onError} />
    )
    await flush()
    expect(onError).not.toHaveBeenCalled()

    // On, the build fails: that is reported, and the markers stay.
    rerender(<Map onError={onError} />)
    await flush()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(renderedMarkerIds(container)).toEqual(ALL_IDS)
  })

  it('reports an empty list while it is off, and the clusters once they show', async () => {
    const changes: number[] = []
    const settles: number[] = []
    const props = {
      onMarkersChange: (markers: unknown[]) => changes.push(markers.length),
      onRegionChangeComplete: (_r: unknown, _d: unknown, markers: unknown[]) =>
        settles.push(markers.length),
    }
    const { rerender } = render(<Map {...props} />)
    await flush()
    rerender(<Map {...props} clusteringEnabled={false} />)
    await settleRegion({ ...HOME })
    expect(changes).toEqual([4, 0])
    expect(settles).toEqual([0])

    fakeClusterEngineBuilds.hold = true
    const points = [...POINTS, EXTRA]
    rerender(<Map {...props} points={points} />)
    // Settled while the map still shows plain markers: waits for the index.
    await settleRegion({ ...HOME })
    expect(changes).toEqual([4, 0])
    expect(settles).toEqual([0])

    await landHeldBuild()
    expect(changes).toEqual([4, 0, 5])
    expect(settles).toEqual([0, 5])
  })

  it('sets superClusterRef only while the clusters show', async () => {
    const superClusterRef: NonNullable<MapViewProps['superClusterRef']> = {
      current: null,
    }
    const { rerender } = render(<Map superClusterRef={superClusterRef} />)
    await flush()
    const kept = superClusterRef.current
    expect(kept?.isLoaded).toBe(true)
    rerender(
      <Map superClusterRef={superClusterRef} clusteringEnabled={false} />
    )
    expect(superClusterRef.current).toBeNull()

    rerender(<Map superClusterRef={superClusterRef} />)
    expect(superClusterRef.current).toBe(kept)
    rerender(
      <Map superClusterRef={superClusterRef} clusteringEnabled={false} />
    )

    fakeClusterEngineBuilds.hold = true
    rerender(
      <Map superClusterRef={superClusterRef} points={[...POINTS, EXTRA]} />
    )
    await flush()
    expect(superClusterRef.current).toBeNull()
    await landHeldBuild()
    expect(superClusterRef.current?.isLoaded).toBe(true)
  })

  it('does not open a pressed spider again', async () => {
    const { container, rerender } = render(<Map points={SAME_SPOT} />)
    await flush()
    press(renderedMarkers(container).find((marker) => marker.isCluster)!)
    expect(polylineCount(container)).toBeGreaterThan(0)

    rerender(<Map points={SAME_SPOT} clusteringEnabled={false} />)
    rerender(<Map points={SAME_SPOT} />)
    expect(polylineCount(container)).toBe(0)
    expect(clusterLabels(container)).toEqual(['5'])
  })
})
