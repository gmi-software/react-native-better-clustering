/** `getLeaves` in the argument of `renderCluster`, and what it costs. */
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
import React, {
  Activity,
  Profiler,
  StrictMode,
  Suspense,
  startTransition,
  use,
  useEffect,
  useState,
} from 'react'

import {
  Marker,
  clusterLabels,
  fakeClusterEngineBuilds,
  fakeClusterEngineStats,
  flush,
  landHeldBuild,
  mapState,
  mountLog,
  press,
  regionAt,
  renderedMarkerIds,
  renderedMarkers,
  resetHarness,
  settleRegion,
  unmountsSince,
} from './harness'
import { CENTER, CITY_ZOOM, GROUP, SINGLES, type TestPoint } from './fixtures'
import type { PointFeature } from '../../geojson'
import type { RenderClusterProps } from '../../compat/MapView'

const { default: MapView } = await import('../../compat/MapView')

type MapViewProps = React.ComponentProps<typeof MapView>

/** Joins GROUP's cluster. First, so it moves every other child one place on. */
const ADDED: TestPoint = {
  id: 'added',
  latitude: CENTER.latitude + 0.00005,
  longitude: CENTER.longitude,
}
const BEFORE = [...GROUP, ...SINGLES]
const AFTER = [ADDED, ...BEFORE]

function markersOf(points: TestPoint[], status: string) {
  return points.map((point) => (
    <Marker
      key={point.id}
      testID={point.id}
      coordinate={point}
      status={status}
    />
  ))
}

const idsOf = (leaves: PointFeature[]) =>
  leaves.map((leaf) => leaf.properties.testID as string)

const statusesOf = (leaves: PointFeature[]) => [
  ...new Set(leaves.map((leaf) => leaf.properties.status)),
]

/** What each `renderCluster` call read, oldest first: `leaves/count status`. */
let reads: string[] = []
/** The argument of each `renderCluster` call, oldest first. */
let handed: RenderClusterProps[] = []

/** A map whose clusters read all of their leaves while rendering. */
function Screen({
  points,
  status,
  before,
  ...props
}: Partial<MapViewProps> & {
  points: TestPoint[]
  status: string
  before?: React.ReactNode
}) {
  return (
    <MapView
      initialRegion={regionAt(CENTER, CITY_ZOOM)}
      renderCluster={(cluster) => {
        handed.push(cluster)
        const leaves = cluster.getLeaves(Infinity)
        reads.push(
          `${leaves.length}/${cluster.properties.point_count} ${statusesOf(leaves)}`
        )
        return (
          <Marker
            testID="custom"
            coordinate={CENTER}
            onPress={cluster.onPress}
          />
        )
      }}
      {...props}
    >
      {before}
      {markersOf(points, status)}
    </MapView>
  )
}

beforeEach(() => {
  resetHarness()
  reads = []
  handed = []
})

describe('renderCluster getLeaves', () => {
  it('has the markers from the first render with clusters on', async () => {
    render(<Screen points={BEFORE} status="open" />)
    await flush()

    expect(new Set(reads)).toEqual(new Set(['5/5 open']))
    expect(idsOf(handed.at(-1)!.getLeaves()).sort()).toEqual(
      GROUP.map((point) => point.id)
    )
  })

  it('has the marker that was added', async () => {
    const { rerender } = render(<Screen points={BEFORE} status="open" />)
    await flush()
    rerender(<Screen points={AFTER} status="open" />)
    await flush()

    expect(reads.at(-1)).toBe('6/6 open')
    // No render in between saw a cluster next to leaves of another index.
    expect(new Set(reads)).toEqual(new Set(['5/5 open', '6/6 open']))
  })

  it('has the current props in the very render that changes them', async () => {
    const { rerender } = render(<Screen points={BEFORE} status="open" />)
    await flush()
    reads = []
    rerender(<Screen points={BEFORE} status="sold" />)

    expect(new Set(reads)).toEqual(new Set(['5/5 sold']))
    await flush()
    expect(fakeClusterEngineStats.builds).toBe(1)
  })

  it('matches the map while a rebuild is pending', async () => {
    const { container, rerender } = render(
      <Screen points={BEFORE} status="open" />
    )
    await flush()
    fakeClusterEngineBuilds.hold = true
    rerender(<Screen points={AFTER} status="open" />)
    await flush()
    // The props change while the build runs. Every child moved one place on,
    // so a leaf taken by its child index would be another marker.
    rerender(<Screen points={AFTER} status="sold" />)
    await flush()

    expect(renderedMarkerIds(container)).toEqual(['custom', 's0', 's1', 's2'])
    expect(reads.at(-1)).toBe('5/5 open')
    expect(idsOf(handed.at(-1)!.getLeaves()).sort()).toEqual(
      GROUP.map((point) => point.id)
    )

    await landHeldBuild()
    expect(reads.at(-1)).toBe('6/6 sold')
  })

  it('finds the current marker next to children that do not cluster', async () => {
    const before = [
      <Marker key="alone" testID="alone" coordinate={CENTER} cluster={false} />,
      <Marker
        key="invalid"
        testID="invalid"
        coordinate={{ latitude: NaN, longitude: NaN }}
      />,
    ]
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    const { rerender } = render(
      <Screen points={BEFORE} status="open" before={before} />
    )
    await flush()
    reads = []
    rerender(<Screen points={BEFORE} status="sold" before={before} />)
    expect(new Set(reads)).toEqual(new Set(['5/5 sold']))
    expect(idsOf(handed.at(-1)!.getLeaves()).sort()).toEqual(
      GROUP.map((point) => point.id)
    )
    await flush()
    warn.mockRestore()
  })

  it('takes a limit, 10 by default as in supercluster, and an offset', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      id: `m${i}`,
      latitude: CENTER.latitude + i * 0.00001,
      longitude: CENTER.longitude,
    }))
    render(<Screen points={many} status="open" />)
    await flush()

    const { getLeaves } = handed.at(-1)!
    const all = idsOf(getLeaves(Infinity))
    expect(all).toHaveLength(25)
    expect(idsOf(getLeaves())).toEqual(all.slice(0, 10))
    expect(idsOf(getLeaves(4, 3))).toEqual(all.slice(3, 7))
    expect(idsOf(getLeaves(10, 20))).toEqual(all.slice(20))
    expect(getLeaves(10, 25)).toEqual([])
    // The same objects each time, so an app can compare or cache them.
    getLeaves(3).forEach((leaf, i) => expect(leaf).toBe(getLeaves(3)[i]!))
    // As with `Supercluster.getLeaves`.
    expect(idsOf(getLeaves(0))).toEqual(all)
  })

  it('never throws for a limit or an offset the engine rejects', async () => {
    render(<Screen points={BEFORE} status="open" />)
    await flush()

    const { getLeaves } = handed.at(-1)!
    const all = idsOf(getLeaves(Infinity))
    expect(idsOf(getLeaves(2.5))).toEqual(all.slice(0, 3))
    // Not rounded down to 0, which would return every leaf.
    expect(idsOf(getLeaves(0.4))).toEqual(all.slice(0, 1))
    expect(idsOf(getLeaves(2, 1.5))).toEqual(all.slice(1, 3))
    expect(idsOf(getLeaves(2, NaN))).toEqual(all.slice(0, 2))
    expect(idsOf(getLeaves(2, -1))).toEqual(all.slice(0, 2))
    expect(getLeaves(2, Infinity)).toEqual([])
    expect(idsOf(getLeaves(NaN))).toEqual(all)
    expect(idsOf(getLeaves(-1))).toEqual(all)
  })

  it('never returns the leaves of a cluster in a newer index', async () => {
    const { rerender } = render(<Screen points={BEFORE} status="open" />)
    await flush()
    const old = handed.at(-1)!
    // Same markers, one of them elsewhere: the new cluster gets the same id.
    const [first, ...others] = SINGLES
    const moved = [
      ...GROUP,
      { ...first!, longitude: first!.longitude + 0.001 },
      ...others,
    ]
    rerender(<Screen points={moved} status="open" />)
    await flush()

    const latest = handed.at(-1)!
    expect(fakeClusterEngineStats.builds).toBe(2)
    expect(latest.id).toBe(old.id!)
    expect(latest.getLeaves()).toHaveLength(5)
    expect(old.getLeaves()).toEqual([])
  })

  it('keeps the props of its own render when called later', async () => {
    const { rerender } = render(<Screen points={BEFORE} status="open" />)
    await flush()
    const old = handed.at(-1)!
    rerender(<Screen points={BEFORE} status="sold" />)
    await flush()

    expect(statusesOf(old.getLeaves())).toEqual(['open'])
    expect(statusesOf(handed.at(-1)!.getLeaves())).toEqual(['sold'])
  })

  it('works in a component that renderCluster returns', async () => {
    function Bubble({ getLeaves }: RenderClusterProps) {
      const [status] = statusesOf(getLeaves(Infinity))
      return <Marker testID={`bubble ${status}`} coordinate={CENTER} />
    }
    const tree = (status: string) => (
      <Screen
        points={GROUP}
        status={status}
        renderCluster={(cluster) => <Bubble {...cluster} />}
      />
    )
    const { container, rerender } = render(tree('open'))
    await flush()
    expect(renderedMarkerIds(container)).toEqual(['bubble open'])
    rerender(tree('sold'))
    expect(renderedMarkerIds(container)).toEqual(['bubble sold'])
    await flush()
  })

  it('returns nothing after the map unmounts', async () => {
    const { unmount } = render(<Screen points={BEFORE} status="open" />)
    await flush()
    const { getLeaves } = handed.at(-1)!
    unmount()

    expect(getLeaves()).toEqual([])
    expect(getLeaves(NaN, NaN)).toEqual([])
  })

  describe('while a hidden map that shows again builds its index', () => {
    const hideAndShow = async (
      screen: (step: string) => React.ReactNode
    ): Promise<ReturnType<typeof render>> => {
      const tree = (mode: 'visible' | 'hidden', step: string) => (
        <Activity mode={mode}>{screen(step)}</Activity>
      )
      const result = render(tree('visible', 'before'))
      await flush()
      result.rerender(tree('hidden', 'before'))
      await flush()
      fakeClusterEngineBuilds.hold = true
      result.rerender(tree('visible', 'after'))
      await flush()
      return result
    }

    it.each([
      ['props', (step: string) => <Screen points={BEFORE} status={step} />],
      [
        'color',
        (step: string) => (
          <Screen points={BEFORE} status="open" clusterColor={step} />
        ),
      ],
    ])('keeps the clusters it drew when the %s change', async (_, screen) => {
      const { container } = await hideAndShow(screen)
      const start = mountLog.length

      expect(renderedMarkerIds(container)).toEqual(['custom', 's0', 's1', 's2'])
      // No renderer saw a cluster without its markers.
      expect(reads.filter((read) => !read.startsWith('5/5 '))).toEqual([])
      expect(handed.at(-1)!.getLeaves()).toEqual([])

      await landHeldBuild()
      expect(reads.at(-1)).toMatch(/^5\/5 /)
      expect(renderedMarkerIds(container)).toEqual(['custom', 's0', 's1', 's2'])
      expect(unmountsSince(start)).toEqual([])
    })

    it('draws what a changed renderCluster returns once the index is there', async () => {
      const { container } = await hideAndShow((step) => (
        <Screen
          points={GROUP}
          status="open"
          renderCluster={({ getLeaves }) => (
            <Marker
              testID={`${step} ${getLeaves().length}`}
              coordinate={CENTER}
            />
          )}
        />
      ))
      expect(renderedMarkerIds(container)).toEqual(['before 5'])

      await landHeldBuild()
      expect(renderedMarkerIds(container)).toEqual(['after 5'])
    })

    it('keeps a cluster hidden that renderCluster left out', async () => {
      const { container } = await hideAndShow((step) => (
        <Screen
          points={BEFORE}
          status={step}
          renderCluster={({ getLeaves }) =>
            getLeaves().length > 0 ? null : (
              <Marker testID="empty" coordinate={CENTER} />
            )
          }
        />
      ))
      expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    })

    it('draws the default clusters when renderCluster is gone', async () => {
      const { container } = await hideAndShow((step) =>
        step === 'before' ? (
          <Screen points={BEFORE} status="open" />
        ) : (
          <Screen points={BEFORE} status="open" renderCluster={undefined} />
        )
      )
      expect(clusterLabels(container)).toEqual(['5'])
    })

    it.each([
      ['another marker', 'next'],
      ['nothing', null],
    ])('ignores %s from a render that React did not commit', async (_, id) => {
      const never = new Promise<never>(() => {})
      const Never = () => use(never)
      const drawn: Array<string | null> = []
      let startNext = () => {}
      function App({ mode }: { mode: 'visible' | 'hidden' }) {
        const [next, setNext] = useState(false)
        useEffect(() => {
          startNext = () => startTransition(() => setNext(true))
        }, [])
        const shown = next ? id : 'now'
        return (
          <>
            <Activity mode={mode}>
              <Screen
                points={GROUP}
                status="open"
                renderCluster={() => {
                  drawn.push(shown)
                  return shown == null ? null : (
                    <Marker testID={shown} coordinate={CENTER} />
                  )
                }}
              />
            </Activity>
            <Suspense>{next && <Never />}</Suspense>
          </>
        )
      }
      const { container, rerender } = render(<App mode="visible" />)
      await flush()
      await act(async () => startNext())
      // The transition drew its cluster, but it waits for `Never`.
      expect(drawn).toEqual(['now', id])
      expect(renderedMarkerIds(container)).toEqual(['now'])

      // Awaited, because React tries the transition again and it suspends.
      await act(async () => rerender(<App mode="hidden" />))
      await flush()
      fakeClusterEngineBuilds.hold = true
      await act(async () => rerender(<App mode="visible" />))
      await flush()
      expect(fakeClusterEngineBuilds.held).toHaveLength(1)
      expect(renderedMarkerIds(container)).toEqual(['now'])

      await landHeldBuild()
      expect(renderedMarkerIds(container)).toEqual(['now'])
    })

    it('does not go back to a renderCluster from before the last one', async () => {
      const named = (id: string) => () => (
        <Marker testID={id} coordinate={CENTER} />
      )
      const tree = (
        mode: 'visible' | 'hidden',
        renderCluster: MapViewProps['renderCluster']
      ) => (
        <Activity mode={mode}>
          <Screen points={GROUP} status="open" renderCluster={renderCluster} />
        </Activity>
      )
      const { container, rerender } = render(tree('visible', named('a')))
      await flush()
      rerender(tree('visible', undefined))
      await flush()
      rerender(tree('hidden', undefined))
      await flush()
      fakeClusterEngineBuilds.hold = true
      rerender(tree('visible', named('b')))
      await flush()
      expect(renderedMarkerIds(container)).toEqual(['b'])
      // Drawn without its markers, so there is nothing to keep.
      rerender(tree('visible', named('c')))
      await flush()
      expect(renderedMarkerIds(container)).toEqual(['c'])

      await landHeldBuild()
      expect(renderedMarkerIds(container)).toEqual(['c'])
    })

    it('keeps the clusters over more than one render', async () => {
      const screen = (step: string) => (
        <Screen points={GROUP} status="open" clusterColor={step} />
      )
      const { container, rerender } = await hideAndShow(screen)
      for (const step of ['again', 'and again']) {
        rerender(<Activity mode="visible">{screen(step)}</Activity>)
        await flush()
        expect(reads.at(-1)).toBe('5/5 open')
        expect(renderedMarkerIds(container)).toEqual(['custom'])
      }
    })
  })

  it('lets go of the clusters it drew before', async () => {
    const drawn: Array<WeakRef<object>> = []
    const tree = (points: TestPoint[]) => (
      <Screen
        points={points}
        status="open"
        renderCluster={() => {
          // Part of what is drawn: `MapView` clones the element itself.
          const coordinate = { ...CENTER }
          drawn.push(new WeakRef(coordinate))
          return <Marker testID="custom" coordinate={coordinate} />
        }}
      />
    )
    const alive = async () => {
      for (let i = 0; i < 5; i++) {
        await flush()
        Bun.gc(true)
      }
      return drawn.filter((ref) => ref.deref() != null).length
    }
    const { rerender, unmount } = render(tree(BEFORE))
    // Each step has other markers than the last, so it builds a new index.
    for (let i = 0; i < 20; i++) {
      rerender(tree(i % 2 === 0 ? AFTER : BEFORE))
      await flush()
    }
    // React and the engine double-buffer, so a few are still in use.
    expect(drawn.length).toBeGreaterThan(30)
    expect(await alive()).toBeLessThan(6)
    unmount()
    expect(await alive()).toBeLessThan(6)
  })

  it('has the markers of a map that starts hidden', async () => {
    const tree = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Screen points={BEFORE} status="open" />
      </Activity>
    )
    const { rerender } = render(tree('hidden'))
    await flush()
    rerender(tree('visible'))
    await flush()

    expect(new Set(reads)).toEqual(new Set(['5/5 open']))
  })

  it('is right again after clustering was off', async () => {
    const { container, rerender } = render(
      <Screen points={BEFORE} status="open" />
    )
    await flush()
    const { getLeaves } = handed.at(-1)!
    rerender(<Screen points={BEFORE} status="open" clusteringEnabled={false} />)
    await flush()
    expect(renderedMarkerIds(container)).toHaveLength(BEFORE.length)
    // The index is kept for when clustering is on again.
    expect(getLeaves()).toHaveLength(GROUP.length)
    reads = []
    rerender(<Screen points={BEFORE} status="sold" />)
    await flush()

    expect(new Set(reads)).toEqual(new Set(['5/5 sold']))
  })

  it('works under StrictMode', async () => {
    render(
      <StrictMode>
        <Screen points={BEFORE} status="open" />
      </StrictMode>
    )
    await flush()

    expect(new Set(reads)).toEqual(new Set(['5/5 open']))
  })

  it('adds nothing to the cluster the app gets elsewhere', async () => {
    const onClusterPress = jest.fn()
    const { container } = render(
      <Screen points={BEFORE} status="open" onClusterPress={onClusterPress} />
    )
    await flush()
    press(renderedMarkers(container).find((marker) => marker.id === 'custom')!)

    const [cluster] = onClusterPress.mock.calls[0]!
    expect(Object.keys(cluster)).toEqual([
      'type',
      'id',
      'geometry',
      'properties',
    ])
    expect(Object.keys(cluster.properties)).toEqual([
      'cluster',
      'cluster_id',
      'point_count',
      'point_count_abbreviated',
      'getExpansionRegion',
    ])
    expect(handed.at(-1)!.properties).toBe(cluster.properties)
  })
})

/**
 * The expected numbers are those of the release before `getLeaves`: this
 * describe block passes without it.
 */
describe('without a call to getLeaves', () => {
  // Stable, so only the markers and the region change between the steps.
  const drawn = jest.fn((_count: number) => 'A cluster')
  const drawCustom = jest.fn((_cluster: RenderClusterProps) => (
    <Marker testID="custom" coordinate={CENTER} />
  ))
  const commits = jest.fn()

  /** Clusters drawn and commits made in each step of one scenario. */
  async function runScenario(props: Partial<MapViewProps>) {
    drawn.mockClear()
    drawCustom.mockClear()
    commits.mockClear()
    const steps: Record<string, { clusters: number; commits: number }> = {}
    let clusters = 0
    let committed = 0
    const endStep = (name: string) => {
      const total = drawn.mock.calls.length + drawCustom.mock.calls.length
      steps[name] = {
        clusters: total - clusters,
        commits: commits.mock.calls.length - committed,
      }
      clusters = total
      committed = commits.mock.calls.length
    }
    const tree = (children: React.ReactNode, tick = 0) => (
      <Profiler id="map" onRender={commits}>
        <MapView
          initialRegion={regionAt(CENTER, CITY_ZOOM)}
          clusterFadeInDuration={0}
          accessibilityLabel={`tick ${tick}`}
          {...props}
        >
          {children}
        </MapView>
      </Profiler>
    )

    const kept = markersOf(BEFORE, 'open')
    const { rerender } = render(tree(kept))
    await flush()
    endStep('first load')
    rerender(tree(kept, 1))
    await flush()
    endStep('parent renders, same children')
    rerender(tree(markersOf(BEFORE, 'open')))
    await flush()
    endStep('parent renders, equal children')
    rerender(tree(markersOf(BEFORE, 'sold')))
    await flush()
    endStep('marker props change')
    rerender(tree(markersOf(AFTER, 'sold')))
    await flush()
    endStep('marker added')
    act(() => {
      mapState.props?.onRegionChange?.(regionAt(CENTER, CITY_ZOOM), {})
    })
    await settleRegion(
      regionAt(
        { latitude: CENTER.latitude + 0.0005, longitude: CENTER.longitude },
        CITY_ZOOM
      )
    )
    endStep('pan over the same clusters')
    await settleRegion(regionAt(CENTER, CITY_ZOOM - 4))
    endStep('zoom out to one cluster')
    return steps
  }

  const EXPECTED = {
    'first load': { clusters: 1, commits: 3 },
    'parent renders, same children': { clusters: 0, commits: 1 },
    'parent renders, equal children': { clusters: 1, commits: 1 },
    'marker props change': { clusters: 1, commits: 1 },
    // Once while the rebuild is pending, and once with the new index.
    'marker added': { clusters: 2, commits: 2 },
    'pan over the same clusters': { clusters: 0, commits: 2 },
    'zoom out to one cluster': { clusters: 1, commits: 1 },
  }

  it('draws the default clusters as often as before', async () => {
    const steps = await runScenario({ clusterAccessibilityLabel: drawn })

    expect(steps).toEqual(EXPECTED)
    expect(fakeClusterEngineStats.getLeaves).toBe(0)
  })

  it('calls renderCluster as often as before, and reads no leaves', async () => {
    const steps = await runScenario({ renderCluster: drawCustom })

    expect(steps).toEqual(EXPECTED)
    expect(fakeClusterEngineStats.getLeaves).toBe(0)
  })
})

describe('renderCluster results that are not drawn', () => {
  const NOTICE = /renderCluster returned (.+), so the cluster is not on the map/
  let warn: ReturnType<typeof spyOn>

  const notices = () =>
    warn.mock.calls.flatMap(
      ([message]: unknown[]) => NOTICE.exec(String(message))?.[1] ?? []
    )
  const rendersTo = (result: unknown) => (
    <Screen
      points={BEFORE}
      status="open"
      // The type allows an element or `null`; JavaScript apps return others.
      renderCluster={() => result as null}
    />
  )

  beforeEach(() => {
    warn = spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warn.mockRestore()
  })

  // The notice is once per app, so the silent cases run before it fires.
  it.each([null, undefined, false, <Marker key="a" coordinate={CENTER} />])(
    'stays silent for %p',
    async (result) => {
      render(rendersTo(result))
      await flush()

      expect(notices()).toEqual([])
    }
  )

  it('stays silent outside development', async () => {
    const scope = globalThis as { __DEV__?: boolean }
    scope.__DEV__ = false
    try {
      render(rendersTo(0))
      await flush()
    } finally {
      delete scope.__DEV__
    }

    expect(notices()).toEqual([])
  })

  it('warns once, and draws nothing for that cluster', async () => {
    // What `count && <Marker … />` returns for a count of 0.
    const { container, rerender } = render(rendersTo(0))
    await flush()
    expect(notices()).toEqual(['a value of type number'])
    expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    expect(clusterLabels(container)).toEqual([])

    for (const result of [
      [<Marker key="a" coordinate={CENTER} />],
      'a',
      true,
    ]) {
      rerender(rendersTo(result))
      await flush()
      expect(renderedMarkerIds(container)).toEqual(['s0', 's1', 's2'])
    }
    expect(notices()).toEqual(['a value of type number'])
  })
})
