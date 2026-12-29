import React, { useMemo, type ReactElement } from 'react'

// Types come from the public entries: an app's compiler can then name them when
// it writes a declaration file.
import type {
  AnyProps,
  ClusterFeature,
  PointCoordinates,
  PointFeature,
  PointProps,
} from '../geojson'
import { useClusterer } from '../hooks/useClusterer'
import type { MapRegion } from '../types'
import type { MapDimensions, SuperclusterOptions } from '../engine'

/**
 * Props for {@linkcode Clusterer} with any GeoJSON points. The type parameters
 * are the ones of {@linkcode useClusterer}.
 *
 * @see {@linkcode useClusterer}
 */
export interface ClustererInputProps<
  P extends PointProps,
  C extends object = object,
  Coordinates extends PointCoordinates = number[],
> {
  /** Point features to cluster. */
  // The mutable array is a readonly one too. It is written out because
  // `memo(Clusterer) as typeof Clusterer` does not compile without it.
  data:
    PointFeature<P, Coordinates>[] | ReadonlyArray<PointFeature<P, Coordinates>>
  /** Current map region ({@linkcode MapRegion}). */
  region: MapRegion
  /** Map size in pixels ({@linkcode MapDimensions}). */
  mapDimensions: MapDimensions
  /** Optional {@linkcode SuperclusterOptions}. */
  options?: SuperclusterOptions
  /**
   * Render function invoked for each visible point or cluster. When you write
   * the type of its parameter and clusters have fields, name them on the
   * component: `<Clusterer<Place, { total: number }>>`.
   */
  // `[C][…]` is `C`, but TypeScript does not infer `C` from it. Otherwise a
  // parameter written as a point would give clusters the fields of a point.
  // `NoInfer` does the same, but needs TypeScript 5.4.
  renderItem: (
    feature:
      | PointFeature<P, Coordinates>
      | ClusterFeature<[C][C extends unknown ? 0 : never]>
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
 * Props for {@linkcode Clusterer} with the points that 1.2.0 accepted. For
 * other points use {@linkcode ClustererInputProps}.
 *
 * @see {@linkcode useClusterer}
 */
export interface ClustererProps<
  P extends AnyProps = AnyProps,
  C extends object = P,
> extends ClustererInputProps<P, C, [number, number]> {
  /** Point features to cluster. */
  data: PointFeature<P>[]
}

/**
 * Declarative renderer that maps clustered features to React elements.
 *
 * Thin adapter over {@linkcode useClusterer} for apps that prefer a component over a hook.
 */
export function Clusterer<P extends AnyProps = AnyProps, C extends object = P>(
  props: ClustererProps<P, C>
): ReactElement
/** {@linkcode Clusterer} for what 1.2.0 did not accept. */
export function Clusterer<
  P extends PointProps,
  C extends object = object,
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
