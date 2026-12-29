---
id: types
title: Types
sidebar_position: 4
---

# Types

## Main export

```tsx
import type {
  ClusteredMapViewProps,
  ClusterFeature,
  GeoJSONFeature,
  MapRegion,
  MapView,
  PointFeature,
  RenderClusterProps,
} from 'react-native-better-clustering'
```

`ClusteredMapViewProps` extends `react-native-maps` `MapViewProps` with clustering
options (`radius`, `minPoints`, `onClusterPress`, `renderCluster`, etc.).

`RenderClusterProps` is passed to `renderCluster`: a `ClusterFeature` plus
`onPress`, `clusterColor`, `clusterTextColor`, `clusterFontFamily`, and
`tracksViewChanges`.

`MapView`, and the default export, are also the type of the component's `ref`.
It is the `react-native-maps` map:

```tsx
import { useRef } from 'react'
import MapView from 'react-native-better-clustering'

const mapRef = useRef<MapView>(null)
// <MapView ref={mapRef} />, then mapRef.current?.animateToRegion(region)
```

`ClusterFeature`, `PointFeature` and `MapRegion` are also exported from
`/hooks`, `/clusterer`, `/engine`, `/compat` and `/geojson`.

## GeoJSON types (`/geojson`)

```tsx
import type {
  PointFeature,
  ClusterFeature,
  PointOrClusterFeature,
  BBox,
} from 'react-native-better-clustering/geojson'
```

| Type | Description |
|------|-------------|
| `PointFeature<P, Coordinates>` | A point. `P` is the type of its `properties`, and `Coordinates` the type of its coordinates: `[number, number]` unless you say otherwise |
| `ClusterFeature<C>` | A cluster. Its properties are `cluster`, `cluster_id`, `point_count`, `point_count_abbreviated`, `getExpansionRegion()` and the fields of `C` |
| `PointOrClusterFeature<P, C, Coordinates>` | Either of them, as queries return it. `isClusterFeature` tells them apart |

### Your own GeoJSON

`useClusterer`, `Clusterer` and `Supercluster` take any GeoJSON point features:
the `Feature<Point, P>` of `@types/geojson`, readonly arrays, and properties
declared as a `type` or an `interface`:

```tsx
import type { Feature, Point } from 'geojson'
import type { MapDimensions } from 'react-native-better-clustering/engine'
import { isClusterFeature } from 'react-native-better-clustering/geojson'
import { useClusterer, type MapRegion } from 'react-native-better-clustering/hooks'

interface Place {
  id: string
  price: number
}

function usePlaces(
  places: readonly Feature<Point, Place>[],
  size: MapDimensions,
  region: MapRegion
) {
  const [features] = useClusterer(places, size, region)
  return features.map((feature) =>
    isClusterFeature(feature)
      ? feature.properties.point_count
      : feature.properties.price
  )
}
```

Points come back as the objects you passed in, never as copies, so they also
come back with your types:

- **`properties: null`.** GeoJSON allows it, and `Feature<Point>` without a
  second type says that `properties` can be `null`. Such a point comes back with
  `null`, and TypeScript asks you to check for it. `clusterProperties` counts it
  as `0`.
- **Coordinates.** In `@types/geojson` they are a `number[]`, because a position
  can also have an altitude. They come back as that `number[]`, with the altitude
  if there is one. The position of a cluster is always
  `[longitude, latitude]`.

`Supercluster` cannot read these types from `load()`, so name them when you
create it. `new Supercluster<Place>()` takes coordinates typed
`[number, number]`. For features of `@types/geojson`, say `number[]` in the
third type. The second type is for clusters (see
[Fields of a cluster](#fields-of-a-cluster)); `object` adds no field to them:

```tsx
import { Supercluster } from 'react-native-better-clustering/engine'

const index = new Supercluster<Place, object, number[]>()
index.load(places) // Feature<Point, Place>[]
index.getLeaves(clusterId) // PointFeature<Place, number[]>[]
```

### Fields of a cluster

A cluster has no field of your points. It has only the properties in the table
above, and what [`clusterProperties`](#superclusteroptions) adds. Name those in
the second type parameter of `useClusterer`, `Clusterer` or `Supercluster`:

```tsx
const [features] = useClusterer<Place, { total: number }>(places, size, region, {
  clusterProperties: [{ source: 'price', key: 'total', reduce: 'sum' }],
})
// A cluster has properties.total, and reading properties.price is a type error.
```

TypeScript does not compare this type with your `clusterProperties`, so keep the
two in step. The values are always numbers.

Without the second type, a cluster is typed as if it had the fields of a point.
They are `undefined` at runtime, unless `clusterProperties` adds a field with the
same name. Changing that default would break existing code, so it waits for the
next major version.

When all your points have `properties: null`, always name the second type of
`Supercluster`: `new Supercluster<null, object>()`. The hook and `Clusterer` do
that for you.

## Engine types (`/engine`)

```tsx
import type {
  SuperclusterOptions,
  ClusterPropertyConfig,
  MapDimensions,
} from 'react-native-better-clustering/engine'
```

### `SuperclusterOptions`

| Option | Default | Description |
|--------|---------|-------------|
| `radius` | `40` | Cluster radius in pixels |
| `minZoom` | `1` | Min zoom for clustering |
| `maxZoom` | `20` | Max zoom for clustering. Queries above it return every point on its own (see [Above `maxZoom`](./engine.md#above-maxzoom)) |
| `minPoints` | `2` | Min points to form a cluster |
| `extent` | `512` | Tile extent used for projection math (see [note](#radius-and-extent)) |
| `nodeSize` | `64` | KD-tree leaf size |
| `clusterProperties` | `[]` | Numeric point properties to aggregate into each cluster: `{ source, key?, reduce }`, where `reduce` is `'sum'`, `'min'` or `'max'`. supercluster's `map` and `reduce` functions are not supported |
| `viewportTileSize` | `extent` | Tile size used to pick a zoom from a map region (see [note](#viewport-tile-size)) |

#### Valid values

Loading points throws a `RangeError` naming the first option outside these
ranges, instead of building an empty or unbounded index:

| Option | Must be |
|--------|---------|
| `radius` | A finite number `>= 0` |
| `minZoom`, `maxZoom` | Integers from `0` to `30` (supercluster's limit), with `minZoom <= maxZoom` |
| `extent` | An integer `>= 1` |
| `minPoints`, `nodeSize` | 32-bit integers. Below `2` and `1` they act as `2` and `1` |
| `viewportTileSize` | A finite number `> 0` |

`useClusterer`, `Clusterer` and `MapView` pass the error to `onError`, or throw
it during render when `onError` is not set.

#### Radius and extent

`radius` and `extent` mean exactly what they mean in
[supercluster](https://github.com/mapbox/supercluster): `radius` is the cluster
radius in pixels of a tile that is `extent` pixels wide, so the two are read
together as `radius / extent`. Raising `extent` therefore tightens clustering
and lowering it loosens clustering, at the same `radius`.

Given the same options and zoom, this package produces the same clusters as
supercluster, apart from two edge cases (points exactly on the radius boundary,
and tie-breaking with `minPoints` above 2) described under
[supercluster parity](../compatibility.md#supercluster-parity).

#### Viewport tile size

`viewportTileSize` is separate from `extent`. It only affects
`getClustersFromRegion` (how a map region plus a pixel size is turned into a
zoom level) and shifts the result by a whole zoom level:

| Value | Parity with |
|-------|-------------|
| `256` | react-native-map-clustering (`geo-viewport`'s default). Correct for map dimensions in logical points, which is what `onLayout` reports. |
| `512` (`= extent`, the default) | react-native-clusterer, which passes its `extent` to `geo-viewport`. One zoom level lower. |

The `MapView` compat layer sets `256` so a drop-in swap renders the same
clusters. `useClusterer` and `Supercluster` default to `extent`, keeping
react-native-clusterer parity; pass `viewportTileSize: 256` to opt in.

## Headless engine (`ClusterEngine`)

Low-level Nitro hybrid object; create it via [`createClusterEngine()`](./engine.md)
from `/engine`. See the [headless engine guide](./engine.md) for lifecycle,
`isBuilt` checks, and error behavior.

```tsx
import {
  createClusterEngine,
  type ClusterBounds,
  type ClusterEngine,
  type ClusterEngineOptions,
  type EngineClusterNode,
  type Viewport,
} from 'react-native-better-clustering/engine'
```

Each `EngineClusterNode` has `minLeafId`: the smallest point id among its leaves
(its own `id` for a point). A cluster keeps it across zoom levels while it only
gains or loses other leaves, so it can key the cluster's marker.

**Lifecycle:** `setOptions` → `setPoints` (`packPoints()` buffer) → `build()` → query.
Query methods throw when `isBuilt` is `false`; `setPoints` throws on invalid buffers.
