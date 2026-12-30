/**
 * Code that apps wrote against the types of 1.2.0. All of it compiled there, so
 * all of it has to compile until the next major version.
 *
 * Nothing runs this file: `bun run typecheck` compiles it.
 */
/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any, react-hooks/refs, react-hooks/set-state-in-effect, react-hooks/set-state-in-render --
   Most values are here only for their type, and nothing renders. */
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import RNMapView, { Marker, type Region } from 'react-native-maps'

import DefaultMapView, {
  MapView,
  type ClusteredMapViewProps,
  type RenderClusterProps,
} from '../..'
import { Clusterer, type ClustererProps } from '../../clusterer'
import { Supercluster, type MapDimensions } from '../../engine'
import {
  coordsToGeoJSONFeature,
  isClusterFeature,
  type AnyProps,
  type ClusterFeature,
  type ClusterProperties,
  type GeoJSONFeature,
  type PointFeature,
  type PointGeometry,
  type PointOrClusterFeature,
} from '../../geojson'
import {
  stabilizeClusterFeatures,
  useClusterer,
  type UseClustererOptions,
} from '../../hooks'
import { same, type Equal } from './equal'

type Place = { id: string; name: string; price: number }
type PlaceItems = Array<PointFeature<Place> | ClusterFeature<Place>>

declare const size: MapDimensions
declare const region: Region
declare const places: PointFeature<Place>[]
declare const rows: Place[]
declare const untypedData: any

// Inferred generics

export function Inferred() {
  const [items, index] = useClusterer(places, size, region)
  same<Equal<typeof items, PlaceItems>>()
  same<Equal<typeof index, Supercluster<Place>>>()

  const first = items[0]!
  const id: string = first.properties.id
  const pair: [number, number] = first.geometry.coordinates
  const length: 2 = first.geometry.coordinates.length

  return (
    <>
      {[id, pair, length].length}
      {items.map((item) =>
        isClusterFeature(item) ? (
          <Marker
            key={`cluster-${item.properties.cluster_id}`}
            coordinate={{
              latitude: item.geometry.coordinates[1],
              longitude: item.geometry.coordinates[0],
            }}
            title={item.properties.name}
          />
        ) : (
          <Marker
            key={item.properties.id}
            coordinate={region}
            title={item.properties.name.toUpperCase()}
          />
        )
      )}
    </>
  )
}

export function InlineData(
  condition: boolean,
  maybe: PointFeature<Place>[] | undefined
) {
  const [literal] = useClusterer(
    [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [19, 50] },
        properties: { id: 'a' },
      },
    ],
    size,
    region
  )
  same<
    Equal<
      typeof literal,
      Array<PointFeature<{ id: string }> | ClusterFeature<{ id: string }>>
    >
  >()

  const [mapped] = useClusterer(
    rows.map((row) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [row.price, row.price] },
      properties: row,
    })),
    size,
    region
  )
  const memoized = useMemo(
    () =>
      rows.map((row) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'Point' as const,
          coordinates: [row.price, row.price] as [number, number],
        },
        properties: { ...row, extra: 1 },
      })),
    []
  )
  const extra: number = useClusterer(memoized, size, region)[0][0]!.properties
    .extra
  const results: PlaceItems[] = [
    mapped,
    useClusterer(maybe ?? [], size, region)[0],
    useClusterer(condition ? places : [], size, region)[0],
    useClusterer(
      rows.map((row) => coordsToGeoJSONFeature([1, 2], row)),
      size,
      region
    )[0],
  ]
  const empty: Array<PointFeature | ClusterFeature> = useClusterer(
    [],
    size,
    region
  )[0]
  const [fromAny] = useClusterer(untypedData, size, region)
  same<Equal<typeof fromAny, Array<PointFeature | ClusterFeature>>>()
  const [explicitAny] = useClusterer<any>(untypedData, size, region)
  return [results, extra, empty, explicitAny[0]!.properties.anything.at.all]
}

export function DefaultGenerics(data: PointFeature[]) {
  const [items, index] = useClusterer(data, size, region)
  same<Equal<typeof items, Array<PointFeature | ClusterFeature>>>()
  same<Equal<typeof index, Supercluster>>()
  const properties: AnyProps = items[0]!.properties
  const id = items[0]!.properties.id as string
  const base: PointFeature[] = places
  return [properties, id, base]
}

// Explicit generics, state and handlers

export function Explicit() {
  const [data, setData] = useState<PointFeature<Place>[]>([])
  const [visible, setVisible] = useState<PointOrClusterFeature<Place>[]>([])
  const [all, setAll] = useState<GeoJSONFeature<Place>[]>([])
  const indexRef = useRef<Supercluster<Place> | null>(null)
  const untypedRef = useRef<Supercluster | null>(null)
  const [items, index] = useClusterer<Place>(data, size, region, {
    clusterProperties: [{ source: 'price', reduce: 'sum' }],
  })
  same<Equal<typeof items, PlaceItems>>()
  same<Equal<typeof index, Supercluster<Place>>>()

  useEffect(() => {
    indexRef.current = index
    untypedRef.current = index
    setVisible(items)
    setAll(items)
  }, [items, index])

  const onCluster = useCallback((cluster: ClusterFeature<Place>) => {
    setData(indexRef.current!.getLeaves(cluster.properties.cluster_id))
    // Works at runtime too, because `clusterProperties` sums `price`.
    const sum: number = cluster.properties.price
    const own: Place = cluster.properties
    const shared: ClusterProperties = cluster.properties
    const next: Region = cluster.properties.getExpansionRegion()
    return [sum, own, shared, next]
  }, [])
  const onPoint = (point: PointFeature<Place>) => setData([point])

  for (const item of items) {
    if (isClusterFeature(item)) onCluster(item)
    else onPoint(item)
    if (isClusterFeature<Place>(item)) onCluster(item)
    else onPoint(item)
  }
  const clusters: ClusterFeature<Place>[] = items.filter(isClusterFeature)
  const found: ClusterFeature<Place> | undefined = items.find(isClusterFeature)
  const points = items.filter(
    (item): item is PointFeature<Place> => !isClusterFeature(item)
  )
  setData(points)
  setVisible(index.getChildren(1))
  setVisible(index.getClusters([1, 2, 3, 4], 3))
  setVisible(index.getClustersFromRegion(region, size))
  setData(index.getAllLeaves(1))
  const geometry: PointGeometry = points[0]!.geometry
  coordsToGeoJSONFeature(geometry.coordinates, points[0]!.properties)
  return [visible, all, clusters, found]
}

// Supercluster

export async function headless(options?: UseClustererOptions) {
  const index = new Supercluster<Place>(options)
  const chained: Supercluster<Place> = index.load(places)
  const loaded: Supercluster<Place> = await new Supercluster<Place>().loadAsync(
    places
  )
  const inferred = new Supercluster()
  inferred.load(places)
  const name = inferred.getLeaves(1)[0]!.properties.name
  const leaves: PointFeature<Place>[] = index.getLeaves(1)
  const children: PlaceItems = index.getChildren(1)
  const base: Supercluster = index
  return [chained, loaded, name, leaves, children, base]
}

export function spies() {
  const { getLeaves } = Supercluster.prototype
  same<Equal<Parameters<typeof getLeaves>[0], number>>()
}
export class PlaceIndex extends Supercluster<Place> {
  names(id: number): string[] {
    return this.getLeaves(id).map((leaf) => leaf.properties.name)
  }
  override load(points: PointFeature<Place>[]) {
    return super.load(points)
  }
}
export class GenericIndex<P extends AnyProps> extends Supercluster<P> {}

// Type utilities

export function utilities(
  result: ReturnType<typeof useClusterer>,
  data: Parameters<typeof useClusterer>[0],
  instance: InstanceType<typeof Supercluster>,
  keyed: Parameters<typeof stabilizeClusterFeatures>[0],
  point: Parameters<typeof isClusterFeature>[0],
  feature: ReturnType<typeof coordsToGeoJSONFeature>,
  props: React.ComponentProps<typeof Clusterer>
) {
  same<Equal<typeof data, PointFeature[]>>()
  same<Equal<(typeof result)[0], Array<PointFeature | ClusterFeature>>>()
  same<Equal<(typeof result)[1], Supercluster>>()
  same<Equal<typeof props, ClustererProps>>()
  data.push(...places)
  props.data.push(...places)
  const superClusterRef: React.MutableRefObject<Supercluster | null> = {
    current: instance,
  }
  type PropsOf<T> = T extends Supercluster<infer P> ? P : never
  same<Equal<PropsOf<Supercluster<Place>>, Place>>()
  type PointPropsOf<T> = T extends PointFeature<infer P> ? P : never
  same<Equal<PointPropsOf<PointFeature<Place>>, Place>>()
  return [
    superClusterRef,
    result[0][0]!.properties.name,
    instance.getLeaves(1)[0]!.properties.name,
    keyed[0]!.properties.id,
    feature.properties.name,
    point,
  ]
}

// Clusterer

const renderPlace = (item: PointOrClusterFeature<Place>) => (
  <Marker key={item.properties.id} coordinate={region} />
)
export const PlaceClusterer: React.ComponentType<ClustererProps<Place>> =
  Clusterer
export function Clusterers(props: ClustererProps<Place>) {
  return (
    <>
      <Clusterer
        data={places}
        region={region}
        mapDimensions={size}
        options={{ radius: 3 }}
        renderItem={(item) => {
          same<Equal<typeof item, PlaceItems[number]>>()
          return <Marker key={item.properties.id} coordinate={region} />
        }}
      />
      <Clusterer<Place> {...props} renderItem={renderPlace} />
      <Clusterer {...props} />
    </>
  )
}

export const MemoClusterer = memo(Clusterer) as typeof Clusterer

// Generic wrappers

export function useWrapped<P extends AnyProps>(
  data: PointFeature<P>[],
  options?: UseClustererOptions
): [Array<PointFeature<P> | ClusterFeature<P>>, Supercluster<P>] {
  const [items, index] = useClusterer(data, size, region, options)
  const onProps = (properties: P) => properties
  for (const item of items) {
    onProps(item.properties)
    if (isClusterFeature(item)) {
      const count: number = item.properties.point_count
      onProps(item.properties)
      void count
    } else {
      const point: PointFeature<P> = item
      void point
    }
  }
  return [items, index]
}
export function useStabilized<P extends AnyProps>(data: PointFeature<P>[]) {
  const indexRef = useRef<Supercluster<P> | null>(null)
  const [items, index] = useClusterer<P>(data, size, region)
  indexRef.current = index
  const children: PointOrClusterFeature<P>[] = index.getChildren(1)
  return [
    stabilizeClusterFeatures(children, items),
    stabilizeClusterFeatures<P>(children, items, (item) =>
      item.geometry.coordinates.join()
    ),
  ]
}
export function WrappedClusterer<P extends AnyProps>({
  item,
  ...props
}: Omit<ClustererProps<P>, 'renderItem'> & {
  item: (properties: P) => React.ReactElement
}) {
  return (
    <Clusterer {...props} renderItem={(feature) => item(feature.properties)} />
  )
}
export async function wrappedIndex<P extends AnyProps & { id: string }>(
  data: PointFeature<P>[]
): Promise<Supercluster<P>> {
  const index = new Supercluster<P>()
  await index.loadAsync(data)
  const ids: string[] = index.getLeaves(1).map((leaf) => leaf.properties.id)
  const items: Array<PointFeature<P> | ClusterFeature<P>> = index.getClusters(
    [0, 0, 1, 1],
    ids.length
  )
  void items
  return index
}
export function clusterOf<P extends AnyProps>(
  properties: P,
  base: ClusterProperties
): ClusterFeature<P> {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [1, 2] },
    properties: { ...base, ...properties },
  }
}

// stabilizeClusterFeatures

export function Stabilized() {
  const previous = useRef<PointOrClusterFeature<Place>[]>([])
  const [items] = useClusterer(places, size, region)
  const next = stabilizeClusterFeatures(previous.current, items)
  same<Equal<typeof next, PointOrClusterFeature<Place>[]>>()
  const keyed: PointOrClusterFeature<Place>[] = stabilizeClusterFeatures<Place>(
    places,
    items,
    (item) =>
      isClusterFeature(item) ? item.properties.cluster_id : item.properties.id
  )
  return [next, keyed]
}

// MapView

export function Maps(props: ClusteredMapViewProps) {
  const map = useRef<RNMapView>(null)
  const elementRef = useRef<React.ComponentRef<typeof DefaultMapView>>(null)
  const superClusterRef = useRef<Supercluster | null>(null)
  const onClusterPress = (cluster: ClusterFeature, markers: PointFeature[]) => {
    superClusterRef.current?.getLeaves(cluster.properties.cluster_id, Infinity)
    return markers.length
  }
  const renderCluster = ({
    geometry,
    onPress,
    properties,
  }: RenderClusterProps) => (
    <Marker
      key={properties.cluster_id}
      coordinate={{
        latitude: geometry.coordinates[1],
        longitude: geometry.coordinates[0],
      }}
      onPress={onPress}
    />
  )
  elementRef.current?.animateToRegion(region)
  return (
    <>
      <DefaultMapView
        ref={map}
        superClusterRef={superClusterRef}
        onClusterPress={onClusterPress}
        renderCluster={renderCluster}
      />
      <MapView {...props} ref={elementRef} />
    </>
  )
}
