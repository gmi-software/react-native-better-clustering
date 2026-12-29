/**
 * GeoJSON that is not written with this package's own types, and what the
 * queries return for it. Points come back as the caller's own objects, so their
 * type has to be the caller's too.
 *
 * Nothing runs this file: `bun run typecheck` compiles it.
 */
/* eslint-disable @typescript-eslint/no-unused-vars, react-hooks/refs --
   Most values are here only for their type, and nothing renders. */
import type {
  Feature,
  FeatureCollection,
  GeoJsonProperties,
  Point,
} from 'geojson'
import React, { useRef } from 'react'
import type RNMapView from 'react-native-maps'

import DefaultMapView, { MapView, type MapRegion } from '../..'
import { Clusterer } from '../../clusterer'
import CompatDefault, { MapView as CompatMapView } from '../../compat'
import { Supercluster, type MapDimensions } from '../../engine'
import {
  coordsToGeoJSONFeature,
  isClusterFeature,
  type ClusterFeature,
  type ClusterProperties,
  type PointCoordinates,
  type PointFeature,
  type PointProps,
} from '../../geojson'
import { stabilizeClusterFeatures, useClusterer } from '../../hooks'
import { same, type Equal } from './equal'

// An `interface` has no index signature, unlike a `type`.
interface Place {
  id: string
  price: number
}
interface Totals {
  total: number
}

declare const size: MapDimensions
declare const region: MapRegion
/** This package's own type, with coordinates that are a pair. */
declare const points: PointFeature<Place>[]
declare const features: Feature<Point, Place>[]
declare const collection: FeatureCollection<Point, Place>
declare const readonlyFeatures: readonly Feature<Point, Place>[]
declare const plainFeatures: Feature<Point>[]
declare const nullFeatures: Feature<Point, null>[]
declare const sometimesNull: Feature<Point, Place | null>[]
declare const frozen: ReadonlyArray<{
  readonly type: 'Feature'
  readonly geometry: {
    readonly type: 'Point'
    readonly coordinates: readonly [number, number]
  }
  readonly properties: Readonly<Place>
}>

type PlaceFeature = PointFeature<Place, number[]>
type PlaceItems = Array<PlaceFeature | ClusterFeature<Place>>

export function Interfaces() {
  const [items, index] = useClusterer(points, size, region)
  same<
    Equal<typeof items, Array<PointFeature<Place> | ClusterFeature<Place>>>
  >()
  same<Equal<typeof index, Supercluster<Place>>>()
  const point = coordsToGeoJSONFeature([1, 2], points[0]!.properties)
  same<Equal<typeof point, PointFeature<Place>>>()
}

export function GeoJSONFeatures() {
  const [items, index] = useClusterer(features, size, region)
  same<Equal<typeof items, PlaceItems>>()
  same<Equal<typeof index, Supercluster<Place, Place, number[]>>>()

  const [explicit, explicitIndex] = useClusterer<Place>(features, size, region)
  same<Equal<typeof explicit, typeof items>>()
  same<Equal<typeof explicitIndex, typeof index>>()

  const [fromCollection] = useClusterer(collection.features, size, region)
  same<Equal<typeof fromCollection, typeof items>>()
  const [fromReadonly] = useClusterer(readonlyFeatures, size, region)
  same<Equal<typeof fromReadonly, typeof items>>()

  // What comes back is still a GeoJSON feature.
  const leaves: Feature<Point, Place>[] = index.getLeaves(1)

  for (const item of items) {
    if (isClusterFeature(item)) {
      same<Equal<typeof item, ClusterFeature<Place>>>()
    } else {
      same<Equal<typeof item, PlaceFeature>>()
      void isClusterFeature<Place>(item)
      // @ts-expect-error The array can hold an altitude, so it is not a pair.
      const pair: [number, number] = item.geometry.coordinates
      const altitude: number | undefined = item.geometry.coordinates[2]
      void [pair, altitude]
    }
  }
  return leaves
}

export function ReadonlyFeatures() {
  const [items] = useClusterer(frozen, size, region)
  const point = items.find((item) => !isClusterFeature(item))!
  same<
    Equal<
      typeof items,
      Array<
        | PointFeature<Readonly<Place>, readonly [number, number]>
        | ClusterFeature<Readonly<Place>>
      >
    >
  >()
  return point
}

export function Altitude() {
  const [items] = useClusterer(
    [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [19.9, 50.1, 219] },
        properties: { id: 'a' },
      },
    ],
    size,
    region
  )
  same<
    Equal<
      typeof items,
      Array<
        | PointFeature<{ id: string }, [number, number, number]>
        | ClusterFeature<{ id: string }>
      >
    >
  >()
}

export function NullProperties() {
  // `Feature<Point>` says `properties: { [name: string]: any } | null`.
  const [plain, plainIndex] = useClusterer(plainFeatures, size, region)
  same<
    Equal<
      typeof plain,
      Array<
        | PointFeature<GeoJsonProperties, number[]>
        | ClusterFeature<NonNullable<GeoJsonProperties>>
      >
    >
  >()
  same<
    Equal<
      ReturnType<typeof plainIndex.getLeaves>,
      PointFeature<GeoJsonProperties, number[]>[]
    >
  >()
  const [explicit] = useClusterer<GeoJsonProperties>(
    plainFeatures,
    size,
    region
  )
  same<Equal<typeof explicit, typeof plain>>()
  // @ts-expect-error `properties` may be null.
  void plain[0]!.properties.id

  const [some] = useClusterer(sometimesNull, size, region)
  for (const item of some) {
    if (isClusterFeature(item)) {
      same<Equal<typeof item.properties, ClusterProperties & Place>>()
    } else {
      same<Equal<typeof item.properties, Place | null>>()
    }
  }

  const [none] = useClusterer(nullFeatures, size, region)
  same<
    Equal<
      typeof none,
      Array<PointFeature<null, number[]> | ClusterFeature<object>>
    >
  >()
  for (const item of none) {
    if (isClusterFeature(item)) {
      same<Equal<typeof item.properties.cluster_id, number>>()
    } else {
      same<Equal<typeof item.properties, null>>()
    }
  }

  const [literal] = useClusterer(
    [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [1, 2] },
        properties: null,
      },
    ],
    size,
    region
  )
  same<
    Equal<typeof literal, Array<PointFeature<null> | ClusterFeature<object>>>
  >()

  const stable = stabilizeClusterFeatures(plain, plain)
  same<Equal<typeof stable, typeof plain>>()
}

export function ClusterProps() {
  const options = {
    clusterProperties: [
      { source: 'price', key: 'total', reduce: 'sum' as const },
    ],
  }
  const [items, index] = useClusterer<Place, Totals>(
    points,
    size,
    region,
    options
  )
  same<
    Equal<typeof items, Array<PointFeature<Place> | ClusterFeature<Totals>>>
  >()
  same<Equal<typeof index, Supercluster<Place, Totals>>>()
  const clusters = items.filter(isClusterFeature)
  same<Equal<typeof clusters, ClusterFeature<Totals>[]>>()
  const total: number = clusters[0]!.properties.total
  // @ts-expect-error A cluster has no field of a point.
  void clusters[0]!.properties.price

  const [geo] = useClusterer<Place, Totals>(features, size, region, options)
  same<Equal<typeof geo, Array<PlaceFeature | ClusterFeature<Totals>>>>()
  for (const item of geo) {
    if (isClusterFeature(item)) {
      same<Equal<typeof item.properties, ClusterProperties & Totals>>()
    } else {
      same<Equal<typeof item.properties, Place>>()
    }
  }
  return total
}

export function Index() {
  const index = new Supercluster<Place, Totals, number[]>().load(features)
  const items = index.getClusters([0, 0, 1, 1], 3)
  same<Equal<typeof items, Array<PlaceFeature | ClusterFeature<Totals>>>>()
  same<Equal<ReturnType<typeof index.getChildren>, typeof items>>()
  same<Equal<ReturnType<typeof index.getLeaves>, PlaceFeature[]>>()

  const nullable = new Supercluster<GeoJsonProperties, object, number[]>()
  nullable.load(plainFeatures)
  same<
    Equal<
      ReturnType<typeof nullable.getLeaves>,
      PointFeature<GeoJsonProperties, number[]>[]
    >
  >()

  // Without the second type a cluster would be `ClusterProperties & null`.
  const onlyNull = new Supercluster<null, object, number[]>()
  onlyNull.load(nullFeatures)
  const nullItem = onlyNull.getClusters([0, 0, 1, 1], 3)[0]!
  same<
    Equal<
      typeof nullItem,
      PointFeature<null, number[]> | ClusterFeature<object>
    >
  >()
  const unnamed = new Supercluster<null>().getClusters([0, 0, 1, 1], 3)
  same<
    Equal<typeof unnamed, Array<PointFeature<null> | ClusterFeature<never>>>
  >()

  const pairs = new Supercluster<Place>()
  // @ts-expect-error `getLeaves` of this index says that coordinates are a pair.
  pairs.load(features)
  // @ts-expect-error The same for `loadAsync`.
  pairs.loadAsync(features)
  // @ts-expect-error `null` is not a `Place`.
  new Supercluster<Place, Place, number[]>().load(sometimesNull)
  // @ts-expect-error Its queries return arrays of any length, not pairs.
  const wrong: Supercluster<Place> = new Supercluster<Place, Place, number[]>()
  return wrong
}

export function Wrapper<
  P extends PointProps,
  C extends object,
  Coordinates extends PointCoordinates,
>(data: ReadonlyArray<PointFeature<P, Coordinates>>) {
  const [items, index] = useClusterer<P, C, Coordinates>(data, size, region)
  const leaves: PointFeature<P, Coordinates>[] = index.getLeaves(1)
  const all: Array<PointFeature<P, Coordinates> | ClusterFeature<C>> = items
  return [leaves, all]
}

declare const line: {
  type: 'Feature'
  geometry: { type: 'LineString'; coordinates: number[][] }
  properties: Place
}[]
declare const numericIds: PointFeature<{ id: number; price: number }>[]
export function WrongData() {
  // @ts-expect-error Only points cluster.
  useClusterer(line, size, region)
  // @ts-expect-error `id` is a string in `Place`.
  useClusterer<Place>(numericIds, size, region)
}

export const Clusterers = () => (
  <>
    <Clusterer
      data={readonlyFeatures}
      region={region}
      mapDimensions={size}
      renderItem={(item) => {
        same<Equal<typeof item, PlaceItems[number]>>()
        return <MapView key={item.properties.id} />
      }}
    />
    <Clusterer<Place, Totals>
      data={features}
      region={region}
      mapDimensions={size}
      renderItem={(item) => {
        same<Equal<typeof item, PlaceFeature | ClusterFeature<Totals>>>()
        return <></>
      }}
    />
    <Clusterer
      data={nullFeatures}
      region={region}
      mapDimensions={size}
      renderItem={(item) => {
        same<
          Equal<
            typeof item,
            PointFeature<null, number[]> | ClusterFeature<object>
          >
        >()
        return <></>
      }}
    />
  </>
)

// The names of the component are also the type of its ref.
export function Refs() {
  same<Equal<MapView, RNMapView>>()
  const named = useRef<MapView>(null)
  const main = useRef<DefaultMapView>(null)
  const compat = useRef<CompatMapView>(null)
  const compatDefault = useRef<CompatDefault>(null)
  named.current?.animateToRegion(region)
  return (
    <>
      <MapView ref={named} />
      <DefaultMapView ref={main} />
      <CompatMapView ref={compat} />
      <CompatDefault ref={compatDefault} />
    </>
  )
}
