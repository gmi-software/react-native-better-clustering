import React, { useMemo, type ReactElement } from 'react'

import type {
  AnyProps,
  ClusterFeature,
  ClusterPropsOf,
  PointCoordinates,
  PointFeature,
  PointProps,
} from '../geojson/types'
import { useClusterer } from '../hooks/useClusterer'
import type { MapRegion } from '../types'
import type { SuperclusterOptions } from '../engine/types'
import type { MapDimensions } from '../engine/geometry'

/**
 * Props for {@linkcode Clusterer}. The type parameters are the ones of
 * {@linkcode useClusterer}.
 *
 * @see {@linkcode useClusterer}
 */
export interface ClustererProps<
  P extends PointProps = AnyProps,
  C extends object = NonNullable<P>,
  Coordinates extends PointCoordinates = [number, number],
> {
  /** Point features to cluster. */
  data: PointFeature<P, Coordinates>[]
  /** Current map region ({@linkcode MapRegion}). */
  region: MapRegion
  /** Map size in pixels ({@linkcode MapDimensions}). */
  mapDimensions: MapDimensions
  /** Optional {@linkcode SuperclusterOptions}. */
  options?: SuperclusterOptions
  /** Render function invoked for each visible point or cluster. */
  renderItem: (
    feature: PointFeature<P, Coordinates> | ClusterFeature<C>
  ) => ReactElement
  /**
   * Called when the native index fails to build. Without it, the error is
   * thrown during render, so the nearest error boundary catches it.
   *
   * @see `UseClustererOptions.onError`
   */
  onError?: (error: Error) => void
}

/**
 * What {@linkcode Clusterer} accepts: {@linkcode ClustererProps}, where `data`
 * can also be a readonly array. `ClustererProps` keeps the mutable array, for
 * components that take `data` from it and pass it on.
 */
export interface ClustererInputProps<
  P extends PointProps = AnyProps,
  C extends object = NonNullable<P>,
  Coordinates extends PointCoordinates = [number, number],
> extends Omit<ClustererProps<P, C, Coordinates>, 'data'> {
  /** Point features to cluster. */
  data: ReadonlyArray<PointFeature<P, Coordinates>>
}

/**
 * Declarative renderer that maps clustered features to React elements.
 *
 * Thin adapter over {@linkcode useClusterer} for apps that prefer a component over a hook.
 */
export function Clusterer<
  P extends object = AnyProps,
  C extends object = P,
  Coordinates extends PointCoordinates = [number, number],
>(props: ClustererInputProps<P, C, Coordinates>): ReactElement
/**
 * {@linkcode Clusterer} for points whose `properties` can be `null`, and for
 * `<Clusterer<Place>>` with coordinates typed `number[]`.
 */
export function Clusterer<
  P extends PointProps,
  C extends object = ClusterPropsOf<P>,
  Coordinates extends PointCoordinates = number[],
>(props: ClustererInputProps<P, C, Coordinates>): ReactElement
/**
 * {@linkcode Clusterer} as 1.2.0 declared it. Keep it last: TypeScript reads
 * `ComponentProps<typeof Clusterer>` from the last signature.
 */
export function Clusterer<P extends AnyProps = AnyProps>(
  props: ClustererProps<P>
): ReactElement
export function Clusterer<
  P extends PointProps,
  C extends object,
  Coordinates extends PointCoordinates,
>({
  data,
  region,
  mapDimensions,
  options,
  renderItem,
  onError,
}: ClustererInputProps<P, C, Coordinates>): ReactElement {
  const [clusters] = useClusterer<P, C, Coordinates>(
    data,
    mapDimensions,
    region,
    { ...options, onError }
  )

  const rendered = useMemo(
    () => clusters.map(renderItem),
    [clusters, renderItem]
  )

  return <>{rendered}</>
}
