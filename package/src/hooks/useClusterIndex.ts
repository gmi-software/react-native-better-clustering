import { useEffect, useMemo, useRef, useState } from 'react'

import { isClusterFeature } from '../geojson'
import type {
  AnyProps,
  PointCoordinates,
  PointFeature,
  PointOrClusterFeature,
  PointProps,
} from '../geojson/types'
import type { MapRegion } from '../types'
import { DEFAULT_SUPERCLUSTER_OPTIONS } from '../engine/defaults'
import { Supercluster } from '../engine/publicSupercluster'
import type { MapDimensions } from '../engine/geometry'
import {
  createSameContentCache,
  hasSameIndexContentAs,
  type SameContentCache,
  type SameFeature,
} from './indexContent'
import { stabilizeClusterFeatures } from './stabilizeClusters'
import type { UseClustererOptions } from './types'

type Features<
  P extends PointProps,
  C extends object,
  Coordinates extends PointCoordinates,
> = Array<PointOrClusterFeature<P, C, Coordinates>>

/** The array the index content came from, and what it was compared under. */
interface IndexInput<
  P extends PointProps,
  Coordinates extends PointCoordinates,
> {
  /** The first array with the current index content; builds are keyed on it. */
  indexed: ReadonlyArray<PointFeature<P, Coordinates>>
  /** Bumped whenever the index content changes. */
  version: number
  /** The `clusterProperties` the content was compared under. */
  clusterPropertiesKey: string
}

/** The loaded engine that queries go to, and the content version it holds. */
interface ActiveIndex<
  P extends PointProps,
  C extends object,
  Coordinates extends PointCoordinates,
> {
  supercluster: Supercluster<P, C, Coordinates>
  version: number
}

/** The last stabilized query result, and what it was stabilized from. */
interface StableClusters<
  P extends PointProps,
  C extends object,
  Coordinates extends PointCoordinates,
> {
  raw: Features<P, C, Coordinates>
  supercluster: Supercluster<P, C, Coordinates> | null
  clusters: Features<P, C, Coordinates>
}

/** Result of {@linkcode useClusterIndex}. */
export interface ClusterIndex<
  P extends PointProps,
  C extends object,
  Coordinates extends PointCoordinates,
> {
  /** Visible points and clusters, stabilized across equivalent queries. */
  clusters: Features<P, C, Coordinates>
  /** The engine serving `clusters`, or an unloaded placeholder before the first load. */
  supercluster: Supercluster<P, C, Coordinates>
  /**
   * Whether `supercluster` holds the current `data` content. `false` while a
   * rebuild is pending, when `clusters` still come from the previous content.
   */
  isCurrent: boolean
}

/** {@linkcode useClusterIndex} options: `useClusterer`'s, and the compat `MapView`'s. */
export interface ClusterIndexOptions extends UseClustererOptions {
  /**
   * Query no zoom above `maxZoom`, past which `useClusterer` returns every
   * point on its own. The compat `MapView` spiderfies the clusters that
   * zooming can't split instead. Defaults to `false`.
   */
  stopAtMaxZoom?: boolean
  /**
   * Start no builds and run no queries, but keep the loaded index: `clusters`
   * stay those of the last query. The compat `MapView` sets it while clustering
   * is off. Defaults to `false`.
   */
  paused?: boolean
  /**
   * Whether nothing ever changes `data` or a feature of it in place, as the
   * compat `MapView` knows of the ones it makes from markers. An update then
   * needs no copy of the array, and skips the features it shares with the last
   * one without reading them. Defaults to `false`: an app may change its own.
   */
  dataNeverChanges?: boolean
}

const NO_FEATURES: never[] = []

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

/**
 * `stabilized`, position-aligned with `raw`, with every point taken from
 * `raw`. A query returns a point's newest object, where the reused one may
 * carry properties a props-only change has since replaced; clusters keep
 * their reused identity. Copies only when a point differs, so an equivalent
 * query still returns `stabilized` itself.
 *
 * @param isCluster - Whether the engine made `feature` a cluster: a point's
 *   own properties can say `cluster: true`.
 */
function withQueriedPoints<
  P extends PointProps,
  C extends object,
  Coordinates extends PointCoordinates,
>(
  stabilized: Features<P, C, Coordinates>,
  raw: Features<P, C, Coordinates>,
  isCluster: (feature: PointOrClusterFeature<P, C, Coordinates>) => boolean
): Features<P, C, Coordinates> {
  let result = stabilized
  for (let i = 0; i < raw.length; i++) {
    const feature = raw[i]!
    if (result[i] !== feature && !isCluster(feature)) {
      if (result === stabilized) {
        result = stabilized.slice()
      }
      result[i] = feature
    }
  }
  return result
}

/**
 * Internal engine behind `useClusterer` and the compat `MapView`.
 *
 * - Rebuilds the native index when the index content of `data` changes (see
 *   {@linkcode hasSameIndexContent}), not when only its identity does. When
 *   only other properties change, leaves are refreshed without a rebuild.
 * - Double-buffers: the previous engine keeps serving queries until its
 *   replacement has loaded, and is destroyed after the commit that retires it.
 * - Builds each new version from the newest index, so a live update of a few
 *   points among many redoes only the clustering around them.
 * - Runs one build at a time. A build that newer data overtakes still replaces
 *   the active engine once it loads, and then the newest array builds, so data
 *   that changes faster than a build loads still moves the index forward.
 * - Reuses cluster identities across equivalent queries of the same engine,
 *   never across engines, so a rendered cluster's `getExpansionRegion` always
 *   resolves on a live engine. Points come from each query, which returns the
 *   same object until a props-only change swaps in the newest ones.
 * - Reports a failed build to `options.onError`, or throws it during render
 *   when there is none. Builds that newer data overtook, or that settle after
 *   unmount, stay silent.
 * - Hidden by `<Activity>`, it destroys the engine. Shown again, it keeps the
 *   last clusters until a new one has loaded. A build that was hidden while it
 *   ran and then fails is started once more, and only then reported.
 * - While `options.paused`, keeps its engine but starts no build. A build that
 *   was already running still lands; if it fails, it is started again later.
 *
 * @param isSameFeature - Extra equality a caller needs to share an index, on
 *   top of coordinates and `clusterProperties` inputs.
 */
export function useClusterIndex<
  P extends PointProps = AnyProps,
  C extends object = NonNullable<P>,
  Coordinates extends PointCoordinates = [number, number],
>(
  data: ReadonlyArray<PointFeature<P, Coordinates>>,
  mapDimensions: MapDimensions,
  region: MapRegion,
  options?: ClusterIndexOptions,
  isSameFeature?: SameFeature<P, Coordinates>
): ClusterIndex<P, C, Coordinates> {
  const {
    radius = DEFAULT_SUPERCLUSTER_OPTIONS.radius,
    minZoom = DEFAULT_SUPERCLUSTER_OPTIONS.minZoom,
    maxZoom = DEFAULT_SUPERCLUSTER_OPTIONS.maxZoom,
    minPoints = DEFAULT_SUPERCLUSTER_OPTIONS.minPoints,
    extent = DEFAULT_SUPERCLUSTER_OPTIONS.extent,
    nodeSize = DEFAULT_SUPERCLUSTER_OPTIONS.nodeSize,
    clusterProperties = DEFAULT_SUPERCLUSTER_OPTIONS.clusterProperties,
    // Left undefined on purpose: `Supercluster` defaults it to `extent`.
    viewportTileSize,
    stopAtMaxZoom = false,
    paused = false,
    dataNeverChanges = false,
    onError,
  } = options ?? {}

  // Read through a ref, so a new callback identity never restarts a build.
  const onErrorRef = useRef(onError)
  useEffect(() => {
    onErrorRef.current = onError
  })
  const [buildError, setBuildError] = useState<Error | null>(null)

  // An app may change its array and pass a copy: `list.push(p)`, then
  // `setList([...list])`. Comparing that copy with the app's own earlier array,
  // which now has the change too, would find nothing new. Keep one of our own.
  // `concat` copies 50k points five times faster than `slice` on Hermes.
  const points = useMemo(
    () =>
      dataNeverChanges
        ? data
        : ([] as Array<PointFeature<P, Coordinates>>).concat(data),
    [data, dataNeverChanges]
  )

  const clusterPropertiesKey = clusterProperties
    .map((config) => `${config.source}:${config.key ?? ''}:${config.reduce}`)
    .join('|')

  // Compare content only when a new array arrives, so equal re-renders cost
  // one pass over the points and no native work. New `clusterProperties`
  // change what counts as content, so they start a new version from the
  // newest array.
  // A new array alone never sets state: a component that creates `data` inline
  // would hand over another one when that renders it again, and so on.
  const [input, setInput] = useState<IndexInput<P, Coordinates>>(() => ({
    indexed: points,
    version: 0,
    clusterPropertiesKey,
  }))
  const [sameContentCache] = useState<SameContentCache<P, Coordinates>>(
    createSameContentCache
  )
  const sameContent = useMemo(
    () =>
      clusterPropertiesKey === input.clusterPropertiesKey &&
      hasSameIndexContentAs(
        sameContentCache,
        input,
        points,
        clusterProperties,
        isSameFeature
      ),
    // `clusterPropertiesKey` stands in for `clusterProperties`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points, input, clusterPropertiesKey, isSameFeature, sameContentCache]
  )
  let current = input
  if (!sameContent) {
    current = {
      indexed: points,
      version: input.version + 1,
      clusterPropertiesKey,
    }
    setInput(current)
  }
  const { indexed, version } = current

  const [active, setActive] = useState<ActiveIndex<P, C, Coordinates> | null>(
    null
  )
  // The engine of the build that landed last, which the next build starts from.
  // Not `active`: a build can land after a commit and before its effects, which
  // start the next build while `active` is still the engine before it. That one
  // has handed over its packed points, so all of them would be packed again.
  const newestEngineRef = useRef<Supercluster<P, C, Coordinates> | null>(null)

  // Everything a build depends on. Only `clusterPropertiesKey` is not a
  // number, so keeping it last keeps different inputs apart.
  const buildKey = [
    version,
    radius,
    minZoom,
    maxZoom,
    minPoints,
    extent,
    nodeSize,
    viewportTileSize,
    clusterPropertiesKey,
  ].join('|')

  // Builds run one at a time. They settle after the render that started them,
  // so what they need to know about later renders lives in refs.
  const mountedRef = useRef(false)
  const buildingRef = useRef(false)
  /**
   * Engines whose build landed, oldest first, until one of them is committed
   * as `active`. That commit may never come: this can unmount or be hidden
   * first, or wait in a suspended tree (react-freeze) while another one lands.
   */
  const landedRef = useRef<Array<Supercluster<P, C, Coordinates>>>([])
  /** Whether this was hidden, and its engine destroyed, during that build. */
  const hiddenDuringBuildRef = useRef(false)
  /** The inputs of the build started last. */
  const startedKeyRef = useRef<string | null>(null)
  /** The newest inputs, which a settling build compares its own against. */
  const latestKeyRef = useRef(buildKey)
  const pausedRef = useRef(paused)
  // Bumped when a build settles, so the effect below can start the next one.
  const [settledBuilds, setSettledBuilds] = useState(0)
  /** The newest points, which a build that lands takes over from its own. */
  const newestRef = useRef({ points, version })
  useEffect(() => {
    newestRef.current = { points, version }
  }, [points, version])

  useEffect(() => {
    const landed = landedRef.current
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      // No commit made these active, so the `active` cleanup misses them.
      landed.splice(0).forEach((engine) => engine.destroy())
      // Unmounted or hidden: the `active` cleanup destroys the active engine,
      // so build again if this shows again, unless a running build lands then.
      if (buildingRef.current) {
        hiddenDuringBuildRef.current = true
      } else {
        startedKeyRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    latestKeyRef.current = buildKey
    pausedRef.current = paused
    if (paused) {
      return
    }
    // Inputs that change during a build wait for it, then build from the
    // newest array, skipping the ones in between.
    if (buildingRef.current || startedKeyRef.current === buildKey) {
      return
    }
    startedKeyRef.current = buildKey
    buildingRef.current = true
    hiddenDuringBuildRef.current = false
    const next = new Supercluster<P, C, Coordinates>({
      radius,
      minZoom,
      maxZoom,
      minPoints,
      extent,
      nodeSize,
      clusterProperties,
      viewportTileSize,
    })

    // From the newest index: when few points moved, only the clustering
    // around them is done again. From `points`, not `indexed`: the content is
    // the same, and the first query then returns the newest points.
    const load = next.loadAsyncFrom(
      points,
      newestEngineRef.current,
      dataNeverChanges
    )
    load.then(
      () => {
        buildingRef.current = false
        // Unmounted or hidden: build again if this shows again.
        if (!mountedRef.current) {
          startedKeyRef.current = null
          next.destroy()
          return
        }
        // Properties may have changed during the build. Swap them in before the
        // first query, which nothing repeats until the region changes.
        const newest = newestRef.current
        if (newest.version === version) {
          next.replaceLoadedFeatures(newest.points)
        }
        // Lands even when newer inputs have arrived: it is still newer than
        // the active engine, which the `active` cleanup then destroys.
        landedRef.current.push(next)
        newestEngineRef.current = next
        setActive({ supercluster: next, version })
        setSettledBuilds((count) => count + 1)
      },
      (error: unknown) => {
        buildingRef.current = false
        next.destroy()
        // Unmounted or overtaken: a newer build reports its own failure.
        if (!mountedRef.current) {
          startedKeyRef.current = null
          return
        }
        if (latestKeyRef.current !== buildKey) {
          setSettledBuilds((count) => count + 1)
          return
        }
        // Hidden and shown again meanwhile: no index is left to keep serving
        // queries, so build once more. That build reports its own failure.
        // Paused: nothing needs this index now, so build it when that ends.
        if (hiddenDuringBuildRef.current || pausedRef.current) {
          startedKeyRef.current = null
          setSettledBuilds((count) => count + 1)
          return
        }
        // Whatever index is active keeps serving queries.
        const failure = toError(error)
        const report = onErrorRef.current
        if (report != null) {
          report(failure)
        } else {
          setBuildError(failure)
        }
      }
    )
    // `buildKey` covers every option, so a new inline `options` object never
    // starts a build, and neither does `data` with the same content, which
    // keeps `indexed`. Running again for a settled build starts the next one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indexed, buildKey, settledBuilds, paused])

  // Destroy a retired engine only after the commit that stopped rendering it:
  // handlers from the previous commit may still query it until then.
  useEffect(() => {
    if (active == null) {
      return
    }
    const { supercluster } = active
    // React renders only the newest of the engines that landed since the last
    // commit, so nothing else would destroy the ones before it.
    const landed = landedRef.current
    for (const engine of landed.splice(0, landed.indexOf(supercluster) + 1)) {
      if (engine !== supercluster) {
        engine.destroy()
      }
    }
    return () => {
      supercluster.destroy()
    }
  }, [active])

  // Same index content, newer feature objects: serve them from leaf queries,
  // and from the next region query. Never re-query by setting state here: a
  // component that builds `data` inline would get a new array each render,
  // and so render forever.
  // The one exception stops after one build: another number of valid points, as
  // when a coordinate became `NaN` in a feature that both arrays share.
  useEffect(() => {
    if (
      active != null &&
      active.version === version &&
      active.supercluster.isLoaded &&
      !active.supercluster.replaceLoadedFeatures(points)
    ) {
      // Only the pass over the points that swaps them in can tell.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInput({ indexed: points, version: version + 1, clusterPropertiesKey })
    }
  }, [active, version, points, clusterPropertiesKey])

  const supercluster = active?.supercluster ?? null
  const { latitude, longitude, latitudeDelta, longitudeDelta } = region
  const { width, height } = mapDimensions

  // `null` without a loaded engine, and while paused.
  const queried = useMemo<Features<P, C, Coordinates> | null>(() => {
    if (paused || supercluster == null || !supercluster.isLoaded) {
      return null
    }

    const visibleRegion = { latitude, longitude, latitudeDelta, longitudeDelta }
    return stopAtMaxZoom
      ? supercluster.getClustersFromRegionUpToMaxZoom(visibleRegion, {
          width,
          height,
        })
      : supercluster.getClustersFromRegion(visibleRegion, { width, height })
  }, [
    supercluster,
    paused,
    stopAtMaxZoom,
    latitude,
    longitude,
    latitudeDelta,
    longitudeDelta,
    width,
    height,
  ])

  const [stable, setStable] = useState<StableClusters<P, C, Coordinates>>(
    () => ({
      raw: queried ?? NO_FEATURES,
      supercluster,
      clusters: queried ?? NO_FEATURES,
    })
  )
  // Hidden (`<Activity>`) and shown again: the engine is destroyed, and the
  // last clusters stay, whatever the region, until the next one has loaded.
  // Paused, they stay too.
  const raw = queried ?? stable.raw
  let clusters = stable.clusters
  if (raw !== stable.raw) {
    clusters =
      supercluster != null && stable.supercluster === supercluster
        ? withQueriedPoints(
            stabilizeClusterFeatures(stable.clusters, raw, (feature) =>
              supercluster.getFeatureId(feature)
            ),
            raw,
            // Every cluster the engine makes has a smallest leaf.
            (feature) =>
              isClusterFeature(feature) &&
              supercluster.getClusterMinLeaf(feature) != null
          )
        : raw
    setStable({ raw, supercluster, clusters })
  }

  const [placeholder] = useState(() => new Supercluster<P, C, Coordinates>())

  if (buildError != null) {
    throw buildError
  }

  return {
    clusters,
    supercluster: supercluster ?? placeholder,
    // Hidden before its first query, a new engine is destroyed: `clusters` are
    // then still those of the engine before it.
    isCurrent:
      active != null &&
      active.version === version &&
      (active.supercluster.isLoaded ||
        stable.supercluster === active.supercluster),
  }
}
