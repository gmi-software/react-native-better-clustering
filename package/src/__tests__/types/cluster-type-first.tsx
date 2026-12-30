/**
 * A cluster type that TypeScript meets before the types of the points. The order
 * decides which candidate it infers from first, so this needs its own file, with
 * `onCluster` at the top.
 *
 * Nothing runs this file: `bun run typecheck` compiles it.
 */
/* eslint-disable @typescript-eslint/no-unused-vars --
   Some values are here only for their type. */
import type { Feature, Point } from 'geojson'

import { Supercluster, type MapDimensions } from '../../engine'
import { isClusterFeature, type ClusterFeature } from '../../geojson'
import { useClusterer, type MapRegion } from '../../hooks'
import { same, type Equal } from './equal'

interface Totals {
  total: number
}
export const onCluster = (cluster: ClusterFeature<Totals>) =>
  cluster.properties.total

interface Place {
  id: string
  price: number
}
interface Shop {
  name: string
}
declare const places: Feature<Point, Place>[]
declare const size: MapDimensions
declare const region: MapRegion

export function PlacesMap() {
  const [items] = useClusterer<Place, Totals>(places, size, region)
  const clusters = items.filter(isClusterFeature)
  same<Equal<typeof clusters, ClusterFeature<Totals>[]>>()
  return items.map((item) =>
    isClusterFeature(item) ? onCluster(item) : item.properties.price
  )
}

export function TwoIndexes() {
  const first = new Supercluster<Place, object, number[]>().getChildren(1)
  const second = new Supercluster<Shop, object, number[]>().getChildren(1)
  const clusters = [
    ...first.filter(isClusterFeature),
    ...second.filter(isClusterFeature),
  ]
  same<Equal<typeof clusters, ClusterFeature<object>[]>>()
  return second.map((item) =>
    isClusterFeature(item) ? item.properties.point_count : item.properties.name
  )
}
