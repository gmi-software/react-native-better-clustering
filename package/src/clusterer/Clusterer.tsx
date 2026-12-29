import React, { useMemo, type ReactElement } from 'react'

// From the public entry, not '../geojson/types': an app's compiler can then name these
// types when it writes a declaration file.
import type {
  AnyProps,
  ClusterFeature,
  PointCoordinates,
  PointFeature,
  PointProps,
} from '../geojson'
import { useClusterer } from '../hooks/useClusterer'
import type { MapRegion } from '../types'
import type { SuperclusterOptions } from '../engine/types'
import type { MapDimensions } from '../engine/geometry'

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
