import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { Marker, type Region } from 'react-native-maps'
import { GEO_VIEWPORT_TILE_SIZE } from '../engine/defaults'
import { clusterZoomFromRegion } from '../engine/geometry'
import type { Supercluster } from '../engine/publicSupercluster'
import { isClusterFeature } from '../geojson'
import type {
  ClusterFeature,
  GeoJSONFeature,
  PointFeature,
} from '../geojson/types'
import {
  addDrawCostSample,
  drawCostOf,
  exceedsMotionBudget,
  type DrawCostSamples,
} from './drawCost'
import { markerElementOf } from './helpers'
import { featuresNearView } from './nearView'

/**
 * Whether the feature is drawn from React views, which is what makes a marker
 * slow to add: Google Maps on Android draws them into a bitmap. A plain pin has
 * none. What the app's own marker component renders is not known, so it counts.
 */
function hasOwnView(feature: GeoJSONFeature): boolean {
  if (isClusterFeature(feature)) {
    return true
  }
  const element = markerElementOf(feature as PointFeature)
  return element?.type !== Marker || element.props.children != null
}

/** The same for one point or cluster in every query of an index. */
function idOf(feature: GeoJSONFeature): unknown {
  return isClusterFeature(feature) ? feature.properties.cluster_id : feature
}

interface HoldOptions {
  /** `false` with a fixed interval, and while the map shows no clusters. */
  enabled: boolean
  /** The features on the map, the same array while they stay the same. */
  drawn: GeoJSONFeature[]
  /**
   * What `renderCluster` drew for each cluster, `null` when nothing. Set in a
   * layout effect, so it is up to date in the effect below.
   */
  drawnClustersRef: RefObject<ReadonlyMap<ClusterFeature, unknown>>
  /** The cluster zoom of `drawn`. */
  zoom: number
  supercluster: Supercluster
  mapDimensions: { width: number; height: number }
  minZoom: number
  maxZoom: number
  clusterRenderMargin: number
}

/**
 * For `clusterUpdateIntervalMs="auto"`: tells whether the clusters for a region
 * the map moves through should wait until it stops.
 *
 * Only a change of the cluster level can wait, as it replaces most bubbles at
 * once. It does when drawing the new ones would take too long on this device,
 * judged by how long the last ones took. A cluster that `renderCluster` may
 * hide counts as one to draw: only the render tells, and waiting is the safe
 * side.
 */
export function useHoldWhileMoving({
  enabled,
  drawn,
  drawnClustersRef,
  zoom,
  supercluster,
  mapDimensions,
  minZoom,
  maxZoom,
  clusterRenderMargin,
}: HoldOptions): (region: Region) => boolean {
  const samplesRef = useRef<DrawCostSamples>([])
  const committedRef = useRef<{ drawn: Set<GeoJSONFeature>; zoom: number }>({
    drawn: new Set(),
    zoom,
  })
  const frameRef = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frameRef.current), [enabled])

  // From the commit to the second frame after it: the first is drawn once the
  // UI thread has added the views, and the next one when it is free again.
  useEffect(() => {
    if (!enabled) {
      return
    }
    const previous = committedRef.current
    committedRef.current = { drawn: new Set(drawn), zoom }
    // A new index returns new objects for bubbles that look the same and are
    // not drawn again, so only a new level and the first draw tell the cost.
    // An update at the same level leaves a measurement that still runs alone.
    if (previous.drawn.size > 0 && previous.zoom === zoom) {
      return
    }
    const drawnClusters = drawnClustersRef.current
    const views = drawn.filter(
      (feature) =>
        !previous.drawn.has(feature) &&
        hasOwnView(feature) &&
        drawnClusters.get(feature as ClusterFeature) !== null
    ).length
    const start = performance.now()
    cancelAnimationFrame(frameRef.current)
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = requestAnimationFrame(() => {
        addDrawCostSample(samplesRef.current, views, performance.now() - start)
      })
    })
  }, [enabled, drawn, drawnClustersRef, zoom])

  return useCallback(
    (region: Region) => {
      if (
        !enabled ||
        !supercluster.isLoaded ||
        drawCostOf(samplesRef.current) === 0
      ) {
        return false
      }
      const { drawn: onMap, zoom: zoomOnMap } = committedRef.current
      const nextZoom = clusterZoomFromRegion(
        region,
        mapDimensions,
        minZoom,
        maxZoom,
        GEO_VIEWPORT_TILE_SIZE
      )
      if (nextZoom === zoomOnMap) {
        return false
      }
      const idsOnMap = new Set<unknown>()
      for (const feature of onMap) {
        idsOnMap.add(idOf(feature))
      }
      const next = featuresNearView(
        supercluster.getClustersFromRegionUpToMaxZoom(region, mapDimensions),
        region,
        mapDimensions,
        clusterRenderMargin
      )
      const views = next.filter(
        (feature) => hasOwnView(feature) && !idsOnMap.has(idOf(feature))
      ).length
      return exceedsMotionBudget(samplesRef.current, views)
    },
    [
      enabled,
      supercluster,
      mapDimensions,
      minZoom,
      maxZoom,
      clusterRenderMargin,
    ]
  )
}
