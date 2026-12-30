/**
 * `useClusterer` rebuilds on content, not on array identity (#12).
 *
 * Runs the real `Supercluster` on the supercluster-backed fake engine, so the
 * engine count and leaf lookups reflect what the native module would do.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
  type Mock,
} from 'bun:test'
import { act, render, renderHook } from '@testing-library/react'
import React, {
  Activity,
  Component,
  startTransition,
  StrictMode,
  Suspense,
  use,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react'

import type { PointFeature } from '../geojson'
import type { SuperclusterOptions } from '../engine/types'
import type { MapRegion } from '../types'
import {
  createFakeClusterEngine,
  fakeClusterEngineBuilds,
  fakeClusterEngineStats,
  resetFakeClusterEngineStats,
} from '../__tests__/fakes/fakeClusterEngine'

mock.module('react-native-nitro-modules', () => ({
  NitroModules: {
    createHybridObject: () => createFakeClusterEngine(),
    updateMemorySize: <T,>(engine: T) => engine,
  },
}))

const { isClusterFeature } = await import('../geojson')
const { Supercluster } = await import('../engine/Supercluster')
const { useClusterer } = await import('./useClusterer')
const { useClusterIndex } = await import('./useClusterIndex')

const REGION: MapRegion = {
  latitude: 37.78,
  longitude: -122.42,
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
}

const MAP_DIMENSIONS = { width: 400, height: 800 }

type Props = {
  id: string
  title: string
  weight: number
}

function point(
  id: string,
  longitude: number,
  latitude: number,
  title = 'old',
  weight = 1
): PointFeature<Props> {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [longitude, latitude] },
    properties: { id, title, weight },
  }
}

/** Two points ~15 m apart (one cluster) and one ~2 km away (on its own). */
function points(title = 'old', weight = 1): PointFeature<Props>[] {
  return [
    point('a', -122.42, 37.78, title, weight),
    point('b', -122.4201, 37.7801, title, weight),
    point('c', -122.4, 37.79, title, weight),
  ]
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

function renderClusterer(
  data: PointFeature<Props>[],
  options?: SuperclusterOptions
) {
  return renderHook(
    ({ data }) => useClusterer(data, MAP_DIMENSIONS, REGION, options),
    { initialProps: { data } }
  )
}

let renderError: Error | null = null

/** Keeps a render error here, where React would unmount the tree and rethrow. */
class CatchRenderError extends Component<{ children: ReactNode }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override componentDidCatch(error: Error) {
    renderError = error
  }

  override render() {
    return this.state.failed ? null : this.props.children
  }
}

beforeEach(() => {
  resetFakeClusterEngineStats()
  renderError = null
})

describe('useClusterer content keying (#12)', () => {
  it('keeps the engine and the clusters when the data is re-created with the same content', async () => {
    const { result, rerender } = renderClusterer(points())
    await flush()
    const [clusters, supercluster] = result.current
    expect(clusters).toHaveLength(2)

    rerender({ data: points() })
    await flush()

    expect(fakeClusterEngineStats.created).toBe(1)
    expect(result.current[0]).toBe(clusters)
    expect(result.current[1]).toBe(supercluster)
  })

  it('serves the latest properties from leaves after a prop-only change', async () => {
    const { result, rerender } = renderClusterer(points('old'))
    await flush()
    const [clusters] = result.current

    rerender({ data: points('new') })
    await flush()

    expect(fakeClusterEngineStats.created).toBe(1)
    expect(result.current[0]).toBe(clusters)
    const cluster = result.current[0].find(isClusterFeature)!
    const leaves = result.current[1].getAllLeaves(cluster.properties.cluster_id)
    expect(leaves.map((leaf) => leaf.properties.title)).toEqual(['new', 'new'])
  })

  it('returns the latest point objects from the next region change after a prop-only change', async () => {
    const panned = { ...REGION, longitude: REGION.longitude + 0.001 }
    const { result, rerender } = renderHook(
      ({ data, region }) => useClusterer(data, MAP_DIMENSIONS, region),
      { initialProps: { data: points('old'), region: REGION } }
    )
    await flush()
    const lone = () =>
      result.current[0].find(
        (feature) => !isClusterFeature(feature) && feature.properties.id === 'c'
      )!

    const renamed = points('new')
    rerender({ data: renamed, region: REGION })
    await flush()
    rerender({ data: renamed, region: panned })
    await flush()

    expect(fakeClusterEngineStats.created).toBe(1)
    expect(lone()).toBe(renamed[2]!)
    expect(lone().properties.title).toBe('new')

    // Without a newer `data`, a region change keeps every identity again.
    const clusters = result.current[0]
    rerender({ data: renamed, region: REGION })
    await flush()

    expect(result.current[0]).toBe(clusters)
  })

  it('returns the latest object for a point whose own properties say cluster: true', async () => {
    const flagged = (title: string) =>
      points(title).map((feature) => ({
        ...feature,
        properties: { ...feature.properties, cluster: true },
      }))
    const panned = { ...REGION, longitude: REGION.longitude + 0.001 }
    const { result, rerender } = renderHook(
      ({ data, region }) => useClusterer(data, MAP_DIMENSIONS, region),
      { initialProps: { data: flagged('old'), region: REGION } }
    )
    await flush()

    const renamed = flagged('new')
    rerender({ data: renamed, region: REGION })
    await flush()
    rerender({ data: renamed, region: panned })
    await flush()

    expect(result.current[0]).toContain(renamed[2]!)
  })

  it('keeps serving the previous clusters until a changed dataset has loaded', async () => {
    const { result, rerender } = renderClusterer(points())
    await flush()
    const [clusters, supercluster] = result.current

    rerender({ data: [...points(), point('d', -122.44, 37.77)] })

    expect(result.current[0]).toBe(clusters)
    expect(result.current[1]).toBe(supercluster)

    await flush()

    expect(fakeClusterEngineStats.created).toBe(2)
    expect(result.current[0]).toHaveLength(3)
    expect(result.current[1]).not.toBe(supercluster)
    expect(supercluster.isLoaded).toBe(false)
  })

  it('rebuilds when a clusterProperties source value changes', async () => {
    const options: SuperclusterOptions = {
      clusterProperties: [{ source: 'weight', reduce: 'sum' }],
    }
    const { result, rerender } = renderClusterer(points('old', 1), options)
    await flush()

    rerender({ data: points('old', 2) })
    await flush()

    expect(fakeClusterEngineStats.created).toBe(2)
    const cluster = result.current[0].find(isClusterFeature)!
    expect(cluster.properties.weight).toBe(4)
  })

  it('builds from the newest data when a clusterProperties source is added', async () => {
    const sum: SuperclusterOptions = {
      clusterProperties: [{ source: 'weight', reduce: 'sum' }],
    }
    const { result, rerender } = renderHook(
      ({ data, options }) =>
        useClusterer(data, MAP_DIMENSIONS, REGION, options),
      {
        initialProps: {
          data: points('old', 1),
          options: undefined as SuperclusterOptions | undefined,
        },
      }
    )
    await flush()

    // Same coordinates, so no rebuild; the new weights are not aggregated yet.
    const heavier = points('old', 2)
    rerender({ data: heavier, options: undefined })
    await flush()
    expect(fakeClusterEngineStats.created).toBe(1)

    rerender({ data: heavier, options: sum })
    await flush()

    expect(fakeClusterEngineStats.created).toBe(2)
    const cluster = result.current[0].find(isClusterFeature)!
    expect(cluster.properties.weight).toBe(4)
  })

  it('does not rebuild on every render when a coordinate is NaN', async () => {
    const withNaN = () => [...points(), point('n', Number.NaN, 37.78)]
    const { rerender } = renderClusterer(withNaN())
    await flush()

    rerender({ data: withNaN() })
    await flush()

    expect(fakeClusterEngineStats.created).toBe(1)
  })
})

describe('useClusterer with data created inline', () => {
  const SUM_WEIGHTS: SuperclusterOptions['clusterProperties'] = [
    { source: 'weight', reduce: 'sum' },
  ]

  /** Renders `useHook`, which creates new arrays each time, and counts renders. */
  function renderInline<Input, Result>(
    useHook: (input: Input) => Result,
    initialProps: Input
  ) {
    let renders = 0
    const view = renderHook(
      (input: Input) => {
        renders++
        return useHook(input)
      },
      { initialProps, wrapper: CatchRenderError }
    )
    return {
      ...view,
      /** Renders since the last call. */
      takeRenders: () => {
        const count = renders
        renders = 0
        return count
      },
    }
  }

  // A loop renders until React gives up after 25 retries.
  const SETTLED_RENDERS = 8

  it.each([
    [0, 0],
    [1, 1],
    [3, 2],
  ])(
    'loads %i points once and settles',
    async (pointCount, expectedFeatures) => {
      const { result, takeRenders } = renderInline(
        () =>
          useClusterer(points().slice(0, pointCount), MAP_DIMENSIONS, REGION),
        undefined
      )
      await flush()

      expect(renderError).toBeNull()
      expect(result.current[0]).toHaveLength(expectedFeatures)
      expect(result.current[1].isLoaded).toBe(true)
      expect(fakeClusterEngineStats.created).toBe(1)
      expect(takeRenders()).toBeLessThanOrEqual(SETTLED_RENDERS)
    }
  )

  it('settles under StrictMode', async () => {
    const { result } = renderHook(
      () => useClusterer(points(), MAP_DIMENSIONS, REGION),
      {
        wrapper: ({ children }) => (
          <StrictMode>
            <CatchRenderError>{children}</CatchRenderError>
          </StrictMode>
        ),
      }
    )
    await flush()

    expect(renderError).toBeNull()
    expect(result.current[0]).toHaveLength(2)
  })

  it('serves the newest properties without a rebuild', async () => {
    const { result, rerender, takeRenders } = renderInline(
      ({ title }) => useClusterer(points(title), MAP_DIMENSIONS, REGION),
      { title: 'first' }
    )
    await flush()

    for (const title of ['first', 'second', 'third']) {
      takeRenders()
      rerender({ title })
      await flush()

      expect(renderError).toBeNull()
      expect(takeRenders()).toBeLessThanOrEqual(SETTLED_RENDERS)
      const [clusters, supercluster] = result.current
      const { cluster_id } = clusters.find(isClusterFeature)!.properties
      expect(
        supercluster.getLeaves(cluster_id).map((leaf) => leaf.properties.title)
      ).toEqual([title, title])
      expect(
        supercluster
          .getChildren(cluster_id)
          .map((child) => (child.properties as Props).title)
      ).toEqual([title, title])
    }
    expect(fakeClusterEngineStats.created).toBe(1)
  })

  it('rebuilds once when a coordinate changes', async () => {
    const { result, rerender, takeRenders } = renderInline(
      ({ longitude }) =>
        useClusterer(
          [...points(), point('d', longitude, 37.77)],
          MAP_DIMENSIONS,
          REGION
        ),
      { longitude: -122.44 }
    )
    await flush()
    takeRenders()

    rerender({ longitude: -122.43 })
    await flush()

    expect(renderError).toBeNull()
    expect(fakeClusterEngineStats.created).toBe(2)
    expect(takeRenders()).toBeLessThanOrEqual(SETTLED_RENDERS)
    expect(
      result.current[0].map((feature) => feature.geometry.coordinates[0])
    ).toContain(-122.43)
  })

  it('rebuilds once when a clusterProperties value or config changes', async () => {
    const { result, rerender, takeRenders } = renderInline(
      ({ weight, sum }) =>
        useClusterer(points('old', weight), MAP_DIMENSIONS, REGION, {
          clusterProperties: sum ? SUM_WEIGHTS!.map((c) => ({ ...c })) : [],
        }),
      { weight: 1, sum: true }
    )
    const weight = () =>
      result.current[0].find(isClusterFeature)!.properties.weight
    await flush()
    expect(renderError).toBeNull()
    expect(weight()).toBe(2)

    rerender({ weight: 2, sum: true })
    await flush()
    expect(weight()).toBe(4)
    expect(fakeClusterEngineStats.created).toBe(2)

    // Not aggregated: the new weights are no content.
    rerender({ weight: 2, sum: false })
    await flush()
    rerender({ weight: 3, sum: false })
    await flush()
    expect(fakeClusterEngineStats.created).toBe(3)

    takeRenders()
    rerender({ weight: 3, sum: true })
    await flush()
    expect(renderError).toBeNull()
    expect(weight()).toBe(6)
    expect(fakeClusterEngineStats.created).toBe(4)
    expect(takeRenders()).toBeLessThanOrEqual(SETTLED_RENDERS)
  })

  it('settles with an isSameFeature created inline', async () => {
    const { result, rerender, takeRenders } = renderInline(
      ({ title }) =>
        useClusterIndex(
          points(title),
          MAP_DIMENSIONS,
          REGION,
          undefined,
          (previous, next) =>
            previous.properties.title === next.properties.title
        ),
      { title: 'old' }
    )
    await flush()
    expect(renderError).toBeNull()
    expect(fakeClusterEngineStats.created).toBe(1)
    takeRenders()

    rerender({ title: 'new' })
    await flush()

    expect(renderError).toBeNull()
    expect(fakeClusterEngineStats.created).toBe(2)
    expect(result.current.isCurrent).toBe(true)
    expect(takeRenders()).toBeLessThanOrEqual(SETTLED_RENDERS)
  })
})

describe('useClusterer after repeated property changes', () => {
  /** Leaf titles of the one cluster in view. */
  function leafTitles([clusters, supercluster]: ReturnType<
    typeof useClusterer<Props>
  >) {
    const { cluster_id } = clusters.find(isClusterFeature)!.properties
    return supercluster
      .getLeaves(cluster_id)
      .map((leaf) => leaf.properties.title)
  }

  it('still rebuilds for the next coordinate change, then for the way back', async () => {
    const { result, rerender } = renderClusterer(points('0'))
    await flush()
    for (const title of ['1', '2', '3']) {
      rerender({ data: points(title) })
      await flush()
    }
    expect(fakeClusterEngineStats.created).toBe(1)

    const moved = points('4')
    moved[2] = point('c', -122.41, 37.79, '4')
    rerender({ data: moved })
    await flush()
    expect(fakeClusterEngineStats.created).toBe(2)
    expect(result.current[0]).toContain(moved[2]!)

    rerender({ data: points('5') })
    await flush()
    expect(fakeClusterEngineStats.created).toBe(3)
    expect(leafTitles(result.current)).toEqual(['5', '5'])
  })

  it('compares only the points replaced since the last array', async () => {
    let compared = 0
    const isSameFeature = () => {
      compared++
      return true
    }
    let data = points('old')
    const { rerender } = renderHook(
      ({ data }) =>
        useClusterIndex(data, MAP_DIMENSIONS, REGION, undefined, isSameFeature),
      { initialProps: { data } }
    )
    await flush()

    for (const replaced of [0, 1, 2]) {
      compared = 0
      const renamed = points('new')
      data = data.map((feature, i) => (i === replaced ? renamed[i]! : feature))
      rerender({ data })
      await flush()
      expect(compared).toBe(1)
    }
    expect(fakeClusterEngineStats.created).toBe(1)
  })

  it('compares under the current clusterProperties only', async () => {
    const sum: SuperclusterOptions = {
      clusterProperties: [{ source: 'weight', reduce: 'sum' }],
    }
    const light = points('old', 1)
    const { result, rerender } = renderHook(
      ({ data, options }) =>
        useClusterer(data, MAP_DIMENSIONS, REGION, options),
      {
        initialProps: {
          data: light,
          options: undefined as SuperclusterOptions | undefined,
        },
      }
    )
    await flush()

    // The same content while nothing aggregates the weights, and new content
    // once something does, though the index then starts from `light` again.
    rerender({ data: points('old', 2), options: undefined })
    await flush()
    rerender({ data: light, options: sum })
    await flush()
    rerender({ data: points('old', 2), options: sum })
    await flush()

    expect(fakeClusterEngineStats.created).toBe(3)
    expect(result.current[0].find(isClusterFeature)!.properties.weight).toBe(4)
  })

  it('ignores the data of a transition that never commits', async () => {
    type Input = { data: PointFeature<Props>[]; wait: boolean }
    const never = new Promise<void>(() => {})
    let committed: ReturnType<typeof useClusterer<Props>> | null = null
    let abandonedRenders = 0
    let setInput: (input: Input) => void = () => {}
    function Screen({ data, wait }: Input) {
      const result = useClusterer(data, MAP_DIMENSIONS, REGION)
      if (wait) {
        abandonedRenders++
        use(never)
      }
      useEffect(() => {
        committed = result
      })
      return null
    }
    function App() {
      const [input, set] = useState({ data: points('shown'), wait: false })
      setInput = set
      return (
        <Suspense>
          <Screen {...input} />
        </Suspense>
      )
    }
    render(<App />, { wrapper: CatchRenderError })
    await flush()

    // Once with the same content, once with other content.
    const moved = [...points('abandoned'), point('d', -122.44, 37.77)]
    for (const data of [points('abandoned'), moved]) {
      abandonedRenders = 0
      await act(async () => {
        startTransition(() => setInput({ data, wait: true }))
      })
      expect(abandonedRenders).toBeGreaterThan(0)
      expect(fakeClusterEngineStats.created).toBe(1)
      expect(leafTitles(committed!)).toEqual(['shown', 'shown'])
    }

    await act(async () => setInput({ data: points('next'), wait: false }))
    await flush()

    expect(renderError).toBeNull()
    expect(fakeClusterEngineStats.created).toBe(1)
    expect(leafTitles(committed!)).toEqual(['next', 'next'])
  })
})

describe('useClusterer rebuilding after a property change', () => {
  const loneTitle = (clusters: ReturnType<typeof useClusterer<Props>>[0]) =>
    clusters.find((feature) => !isClusterFeature(feature))!.properties.title

  afterEach(() => {
    fakeClusterEngineBuilds.hold = false
    fakeClusterEngineBuilds.held.length = 0
  })

  it.each(['memoized', 'inline'])(
    'returns the newest points after a radius change with %s data',
    async (kind) => {
      const memoized = { old: points('old'), new: points('new') }
      const { result, rerender } = renderHook(
        ({ title, radius }: { title: 'old' | 'new'; radius: number }) =>
          useClusterer(
            kind === 'inline' ? points(title) : memoized[title],
            MAP_DIMENSIONS,
            REGION,
            { radius }
          ),
        {
          initialProps: { title: 'old', radius: 40 },
          wrapper: CatchRenderError,
        }
      )
      await flush()
      rerender({ title: 'new', radius: 40 })
      await flush()
      const queries = fakeClusterEngineStats.getClusters
      rerender({ title: 'new', radius: 41 })
      await flush()

      expect(renderError).toBeNull()
      expect(loneTitle(result.current[0])).toBe('new')
      expect(fakeClusterEngineStats.created).toBe(2)
      expect(fakeClusterEngineStats.getClusters).toBe(queries + 1)
    }
  )

  it.each(['the first build', 'a rebuild'])(
    'returns the newest points when properties change during %s',
    async (kind) => {
      const moved = (title: string) => [
        ...points(title),
        point('d', -122.44, 37.77, title),
      ]
      if (kind === 'the first build') {
        fakeClusterEngineBuilds.hold = true
      }
      const { result, rerender } = renderClusterer(points('old'))
      await flush()
      let build: (title: string) => PointFeature<Props>[] = points
      if (kind === 'a rebuild') {
        build = moved
        fakeClusterEngineBuilds.hold = true
        rerender({ data: moved('old') })
      }
      rerender({ data: build('newer') })
      const newest = build('newest')
      rerender({ data: newest })
      const { created, getClusters } = fakeClusterEngineStats

      fakeClusterEngineBuilds.held.shift()!()
      await flush()

      expect(result.current[0]).toContain(newest[2]!)
      const { cluster_id } =
        result.current[0].find(isClusterFeature)!.properties
      expect(result.current[1].getAllLeaves(cluster_id)).toEqual(
        newest.slice(0, 2)
      )
      // Neither another build nor another query.
      expect(fakeClusterEngineStats.created).toBe(created)
      expect(fakeClusterEngineStats.getClusters).toBe(getClusters + 1)
    }
  )

  it('keeps the points of an overtaken build when newer ones moved', async () => {
    const at = (longitude: number, title: string) => [
      ...points(title).slice(0, 2),
      point('c', longitude, 37.79, title),
    ]
    fakeClusterEngineBuilds.hold = true
    const first = at(-122.4, 'first')
    const { result, rerender } = renderClusterer(first)
    const second = at(-122.41, 'second')
    rerender({ data: second })

    fakeClusterEngineBuilds.held.shift()!()
    await flush()
    expect(result.current[0]).toContain(first[2]!)

    fakeClusterEngineBuilds.held.shift()!()
    await flush()
    expect(result.current[0]).toContain(second[2]!)
  })

  it('starts a build that waited from the newest points of its content', async () => {
    const moved = (title: string) => [
      ...points(title),
      point('d', -122.44, 37.77, title),
    ]
    fakeClusterEngineBuilds.hold = true
    const { result, rerender } = renderClusterer(points('old'))
    rerender({ data: moved('old') })
    const newest = moved('new')
    rerender({ data: newest })
    expect(fakeClusterEngineBuilds.held).toHaveLength(1)

    for (let build = 0; build < 2; build++) {
      fakeClusterEngineBuilds.held.shift()!()
      await flush()
    }

    expect(fakeClusterEngineStats.created).toBe(2)
    expect(result.current[0]).toHaveLength(3)
    expect(result.current[0]).toContain(newest[2]!)
    expect(result.current[0]).toContain(newest[3]!)
  })
})

describe('useClusterer with an array changed in place and copied', () => {
  /** `useState` of a list, as an app would hold it. */
  function createList(initial: PointFeature<Props>[]) {
    let setList: (next: PointFeature<Props>[]) => void = () => {}
    let current: ReturnType<typeof useClusterer<Props>> | null = null
    function Screen() {
      const [list, set] = useState(initial)
      useEffect(() => {
        setList = set
      }, [])
      current = useClusterer(list, MAP_DIMENSIONS, REGION)
      return null
    }
    render(
      <CatchRenderError>
        <Screen />
      </CatchRenderError>
    )
    return {
      list: initial,
      latest: () => current!,
      set: async (next: PointFeature<Props>[]) => {
        act(() => setList(next))
        await flush()
      },
    }
  }

  /** The `id` of every point in view, clustered or not. */
  function idsInView([clusters, supercluster]: ReturnType<
    typeof useClusterer<Props>
  >): string[] {
    return clusters
      .flatMap((feature) =>
        isClusterFeature(feature)
          ? supercluster.getLeaves(feature.properties.cluster_id, Infinity)
          : [feature as PointFeature<Props>]
      )
      .map((feature) => feature.properties.id)
      .sort()
  }

  const added = point('d', -122.43, 37.77)

  it.each<[string, (list: PointFeature<Props>[]) => void, string[]]>([
    ['push', (list) => list.push(added), ['a', 'b', 'c', 'd']],
    ['pop', (list) => list.pop(), ['a', 'b']],
    ['splice', (list) => list.splice(0, 1), ['b', 'c']],
    ['a replaced item', (list) => (list[2] = added), ['a', 'b', 'd']],
    ['reverse', (list) => list.reverse(), ['a', 'b', 'c']],
  ])('shows the new points after %s', async (_, change, expected) => {
    const { list, latest, set } = createList(points())
    await flush()
    expect(idsInView(latest())).toEqual(['a', 'b', 'c'])

    change(list)
    const copy = [...list]
    await set(copy)

    expect(renderError).toBeNull()
    expect(fakeClusterEngineStats.created).toBe(2)
    expect(idsInView(latest())).toEqual(expected)

    // Again, now that an equal copy was the last array compared.
    await set([...copy])
    expect(fakeClusterEngineStats.created).toBe(2)
    copy.push(point('e', -122.41, 37.77))
    await set([...copy])
    expect(renderError).toBeNull()
    expect(idsInView(latest())).toEqual([...expected, 'e'])
  })

  // The same object in both arrays, so comparing them cannot tell.
  it.each([
    ['to NaN', -122.4, NaN, ['a', 'b']],
    ['from NaN', NaN, -122.4, ['a', 'b', 'c']],
  ])(
    'counts the points again after a coordinate changed %s in place',
    async (_, before, after, expected) => {
      const warn = spyOn(console, 'warn').mockImplementation(() => {})
      const moving = point('c', before, 37.79)
      const { list, latest, set } = createList([
        ...points().slice(0, 2),
        moving,
      ])
      await flush()
      moving.geometry.coordinates[0] = after
      await set([...list])

      expect(renderError).toBeNull()
      expect(fakeClusterEngineStats.created).toBe(2)
      expect(idsInView(latest())).toEqual(expected)
      warn.mockRestore()
    }
  )

  // From the second update on, a build reuses what the last one packed.
  it('sees points changed in place next to one that moved, on every update', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    const { list, latest, set } = createList(points())
    await flush()
    const longitudes = () =>
      latest()[1]
        .getClusters([-180, -90, 180, 90], 20)
        .map((feature) => feature.geometry.coordinates[0]!)
        .sort((a, b) => a - b)

    for (const longitude of [-122.41, -122.43, NaN, -122.44, -122.45]) {
      list[0]!.geometry.coordinates[0] = longitude
      const moved = longitude || -122.39
      list[2] = point('c', moved + 0.001, 37.79)
      await set([...list])

      const expected = list.map((item) => item.geometry.coordinates[0]!)
      expect(longitudes()).toEqual(
        expected.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b)
      )
    }
    expect(renderError).toBeNull()
    expect(fakeClusterEngineStats.created).toBe(6)
    warn.mockRestore()
  })

  it('settles in StrictMode with a new copy in every render', async () => {
    const list = points()
    let renders = 0
    let current: ReturnType<typeof useClusterer<Props>> | null = null
    function Screen() {
      renders++
      current = useClusterer([...list], MAP_DIMENSIONS, REGION)
      return null
    }
    const tree = () => (
      <StrictMode>
        <CatchRenderError>
          <Screen />
        </CatchRenderError>
      </StrictMode>
    )
    const { rerender } = render(tree())
    await flush()
    const { created } = fakeClusterEngineStats

    list.push(added)
    rerender(tree())
    await flush()
    expect(fakeClusterEngineStats.created).toBe(created + 1)
    list[0]!.geometry.coordinates[0] = NaN
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    rerender(tree())
    await flush()
    warn.mockRestore()

    expect(renderError).toBeNull()
    expect(fakeClusterEngineStats.created).toBe(created + 2)
    expect(idsInView(current!)).toEqual(['b', 'c', 'd'])
    const settled = renders
    await flush()
    expect(renders).toBe(settled)
  })
})

describe('useClusterer hidden by Activity', () => {
  const A = points('A')
  const B = [
    point('d', -122.42, 37.77, 'B'),
    point('e', -122.41, 37.76, 'B'),
    point('f', -122.4, 37.8, 'B'),
  ]

  function createScreen() {
    let current: ReturnType<typeof useClusterer<Props>> | null = null
    function Screen({ data }: { data: PointFeature<Props>[] }) {
      current = useClusterer(data, MAP_DIMENSIONS, REGION)
      return null
    }
    return {
      latest: () => current!,
      tree: (mode: 'visible' | 'hidden', data: PointFeature<Props>[]) => (
        <CatchRenderError>
          <Activity mode={mode}>
            <Screen data={data} />
          </Activity>
        </CatchRenderError>
      ),
    }
  }

  const MORE = [...B, point('g', -122.43, 37.79, 'B')]

  // Hidden renders run without effects, so nothing an effect wrote is current:
  // a ref written in one would still hold A when the same array comes back.
  it.each([
    ['as many points', 'the same A', B, A],
    ['fewer points', 'the same A', B.slice(0, 1), A],
    ['more points', 'the same A', MORE, A],
    ['as many points', 'a new A', B, points('A again')],
    ['fewer points', 'a new A', B.slice(0, 1), points('A again')],
    ['more points', 'a new A', MORE, points('A again')],
  ])('shows A after A, hidden, B with %s, %s', async (_b, _a, other, lastA) => {
    const { tree, latest } = createScreen()
    const { rerender } = render(tree('visible', A))
    await flush()
    for (const [mode, data] of [
      ['hidden', A],
      ['hidden', other],
      ['hidden', lastA],
      ['visible', lastA],
    ] as const) {
      rerender(tree(mode, data))
      await flush()
    }

    expect(renderError).toBeNull()
    const [clusters, supercluster] = latest()
    expect(clusters).toHaveLength(2)
    expect(clusters).toContain(lastA[2]!)
    const { cluster_id } = clusters.find(isClusterFeature)!.properties
    expect(supercluster.getLeaves(cluster_id)).toEqual(lastA.slice(0, 2))
  })

  it('serves the newest properties received while hidden', async () => {
    const { tree, latest } = createScreen()
    const { rerender } = render(tree('visible', A))
    await flush()
    const newest = points('newest')
    for (const [mode, data] of [
      ['hidden', points('newer')],
      ['hidden', newest],
      ['visible', newest],
    ] as const) {
      rerender(tree(mode, data))
      await flush()
    }

    expect(renderError).toBeNull()
    // The hide destroyed the first engine; its content never changed.
    expect(fakeClusterEngineStats.created).toBe(2)
    const [clusters, supercluster] = latest()
    expect(clusters).toContain(newest[2]!)
    const { cluster_id } = clusters.find(isClusterFeature)!.properties
    expect(supercluster.getLeaves(cluster_id)).toEqual(newest.slice(0, 2))
  })

  it('keeps the clusters when the region changes before the new index has loaded', async () => {
    let clusters: ReturnType<typeof useClusterer<Props>>[0] = []
    function Screen({ region }: { region: MapRegion }) {
      clusters = useClusterer(A, MAP_DIMENSIONS, region)[0]
      return null
    }
    const tree = (mode: 'visible' | 'hidden', region: MapRegion) => (
      <Activity mode={mode}>
        <Screen region={region} />
      </Activity>
    )
    const { rerender } = render(tree('visible', REGION))
    await flush()
    const before = clusters
    expect(before).toHaveLength(2)

    // Far enough for every point to leave the view.
    const panned = { ...REGION, longitude: REGION.longitude - 1 }
    try {
      fakeClusterEngineBuilds.hold = true
      rerender(tree('hidden', REGION))
      rerender(tree('visible', REGION))
      rerender(tree('visible', panned))
      expect(clusters).toBe(before)

      fakeClusterEngineBuilds.held.shift()!()
      await flush()
      expect(clusters).toEqual([])
    } finally {
      fakeClusterEngineBuilds.hold = false
    }
  })
})

describe('useClusterer above maxZoom (#26)', () => {
  // Around points a and b, zoomed in well past maxZoom 14.
  const STREET: MapRegion = {
    latitude: 37.78005,
    longitude: -122.42005,
    latitudeDelta: 0.0005,
    longitudeDelta: 0.0005,
  }

  it('returns every point on its own, as react-native-clusterer does', async () => {
    const data = points()
    const { result, rerender } = renderHook(
      ({ region }) =>
        useClusterer(data, MAP_DIMENSIONS, region, { maxZoom: 14 }),
      { initialProps: { region: REGION } }
    )
    await flush()
    expect(result.current[0].filter(isClusterFeature)).toHaveLength(1)

    rerender({ region: STREET })

    expect(result.current[0].filter(isClusterFeature)).toEqual([])
    expect(
      result.current[0].map((feature) => feature.properties.id).sort()
    ).toEqual(['a', 'b'])
  })
})

describe('useClusterer native memory (#24)', () => {
  /** The base points plus one more, so every call is a new dataset. */
  function dataset(n: number): PointFeature<Props>[] {
    return [...points(), point(`extra-${n}`, -122.44 + n * 0.001, 37.77)]
  }

  it('disposes every engine it replaces, and the last one on unmount', async () => {
    const { rerender, unmount } = renderClusterer(dataset(0))
    await flush()

    for (let n = 1; n <= 20; n++) {
      rerender({ data: dataset(n) })
      await flush()
    }

    expect(fakeClusterEngineStats.created).toBe(21)
    expect(fakeClusterEngineStats.disposed).toBe(20)

    unmount()
    expect(fakeClusterEngineStats.disposed).toBe(21)
  })

  it('disposes the engines of data that changes during a build', async () => {
    const { rerender, unmount } = renderClusterer(dataset(0))
    await flush()

    rerender({ data: dataset(1) })
    rerender({ data: dataset(2) })
    // The build of dataset(1) lands, then dataset(2) builds.
    await flush()
    await flush()
    unmount()

    expect(fakeClusterEngineStats.created).toBe(3)
    expect(fakeClusterEngineStats.disposed).toBe(3)
  })

  it('disposes an engine still building at unmount once its build settles', async () => {
    const { rerender, unmount } = renderClusterer(dataset(0))
    await flush()

    rerender({ data: dataset(1) })
    unmount()

    expect(fakeClusterEngineStats.disposed).toBe(1)

    await flush()

    expect(fakeClusterEngineStats.created).toBe(2)
    expect(fakeClusterEngineStats.disposed).toBe(2)
  })

  // The build has landed, and React has yet to commit its engine as active.
  describe('of a landed build that React never commits', () => {
    const DATA = [dataset(0), dataset(1), dataset(2)]
    const NEVER = new Promise<never>(() => {})
    let loads: Mock<typeof Supercluster.prototype.loadAsyncFrom>
    /** Runs in the layout effect of a commit with new data. */
    let onCommit: (() => void) | null = null

    beforeEach(() => {
      fakeClusterEngineBuilds.hold = true
      loads = spyOn(Supercluster.prototype, 'loadAsyncFrom')
    })

    afterEach(() => {
      loads.mockRestore()
      fakeClusterEngineBuilds.hold = false
      fakeClusterEngineBuilds.held.length = 0
    })

    /** Lands the only held build. The hook has its engine when this resolves. */
    async function land(): Promise<void> {
      expect(fakeClusterEngineBuilds.held).toHaveLength(1)
      fakeClusterEngineBuilds.held.shift()!()
      await loads.mock.results.at(-1)!.value
    }

    function Map({ data }: { data: PointFeature<Props>[] }) {
      useClusterer(data, MAP_DIMENSIONS, REGION)
      useLayoutEffect(() => {
        onCommit?.()
      }, [data])
      return null
    }

    function Suspended({ when }: { when: boolean }) {
      if (when) use(NEVER)
      return null
    }

    /** A map on a screen that react-freeze suspends while `frozen`. */
    function Screen({
      data = DATA[0]!,
      frozen = false,
    }: {
      data?: PointFeature<Props>[]
      frozen?: boolean
    }) {
      return (
        <Suspense fallback={null}>
          <Suspended when={frozen} />
          <Map data={data} />
        </Suspense>
      )
    }

    it('disposes it on unmount', async () => {
      const { unmount } = render(<Map data={DATA[0]!} />)

      await act(async () => {
        await land()
        unmount()
      })

      expect(fakeClusterEngineStats.created).toBe(1)
      expect(fakeClusterEngineStats.disposed).toBe(1)
    })

    it('disposes it when Activity hides the map', async () => {
      const ui = (mode: 'visible' | 'hidden') => (
        <Activity mode={mode}>
          <Map data={DATA[0]!} />
        </Activity>
      )
      const { rerender } = render(ui('visible'))

      await act(async () => {
        await land()
        rerender(ui('hidden'))
      })

      expect(fakeClusterEngineStats.created).toBe(1)
      expect(fakeClusterEngineStats.disposed).toBe(1)

      // Shown again, it builds a new one.
      rerender(ui('visible'))
      await act(land)

      expect(fakeClusterEngineStats.created).toBe(2)
      expect(fakeClusterEngineStats.disposed).toBe(1)
    })

    it('disposes it when a frozen screen unmounts', async () => {
      const { rerender, unmount } = render(<Screen />)
      await act(async () => rerender(<Screen frozen />))
      await act(land)
      expect(fakeClusterEngineStats.disposed).toBe(0)

      unmount()

      expect(fakeClusterEngineStats.created).toBe(1)
      expect(fakeClusterEngineStats.disposed).toBe(1)
    })

    it('disposes it when a newer build is committed instead', async () => {
      let show: (screen: { data: PointFeature<Props>[]; frozen?: true }) => void
      function App() {
        const [screen, setScreen] = useState({ data: DATA[0]! })
        show = setScreen
        return <Screen {...screen} />
      }
      render(<App />)
      await act(land)
      act(() => show({ data: DATA[1]! }))

      // The second build lands after the commit of newer data, and before the
      // effects of that commit, which then start the third build. The screen
      // freezes before React renders the second engine. `act` leaves no time
      // between a commit and its effects, so this part runs without it.
      const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
      env.IS_REACT_ACT_ENVIRONMENT = false
      try {
        await new Promise<void>((resolve, reject) => {
          onCommit = () => {
            onCommit = null
            land()
              .then(() => show({ data: DATA[2]!, frozen: true }))
              .then(resolve, reject)
          }
          show({ data: DATA[2]! })
        })
        // Until the effects of that commit have started the third build.
        while (fakeClusterEngineBuilds.held.length === 0) {
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
      } finally {
        env.IS_REACT_ACT_ENVIRONMENT = true
      }
      expect(fakeClusterEngineStats.created).toBe(3)
      expect(fakeClusterEngineStats.disposed).toBe(0)

      await act(land)
      act(() => show({ data: DATA[2]! }))

      // Only the third engine is left, and it serves the map.
      expect(fakeClusterEngineStats.disposed).toBe(2)
    })
  })
})

describe('useClusterer co-located points (#95)', () => {
  it('returns co-located points without an id as distinct objects above maxZoom', async () => {
    const unnamed = (
      longitude: number,
      title: string
    ): PointFeature<{ title: string }> => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, 37.78] },
      properties: { title },
    })
    const data = [
      unnamed(-122.42, 'a'),
      unnamed(-122.42, 'b'),
      unnamed(-122.418, 'c'),
      unnamed(-122.422, 'd'),
    ]
    const near = (longitude: number): MapRegion => ({
      latitude: 37.78,
      longitude,
      latitudeDelta: 0.002,
      longitudeDelta: 0.002,
    })
    const { result, rerender } = renderHook(
      ({ region }) =>
        useClusterer(data, MAP_DIMENSIONS, region, { maxZoom: 10 }),
      { initialProps: { region: near(-122.4185) } }
    )
    await flush()
    const titles = () =>
      result.current[0].map((feature) => feature.properties.title).sort()
    expect(titles()).toEqual(['a', 'b', 'c'])

    rerender({ region: near(-122.4215) })
    await flush()

    expect(titles()).toEqual(['a', 'b', 'd'])
    expect(new Set(result.current[0]).size).toBe(3)
  })
})
