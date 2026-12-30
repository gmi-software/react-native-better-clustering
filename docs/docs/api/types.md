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
  RenderClusterProps,
} from 'react-native-better-clustering'
```

`ClusteredMapViewProps` extends `react-native-maps` `MapViewProps` with clustering
options (`radius`, `minPoints`, `onClusterPress`, `renderCluster`, etc.).

`RenderClusterProps` is passed to `renderCluster`: a `ClusterFeature` plus
`onPress`, `clusterColor`, `clusterTextColor`, `clusterFontFamily`,
`tracksViewChanges`, and [`getLeaves`](./mapview.md#use-the-markers-in-a-cluster)
(1.3.0+).

### The type of a `ref`

The `ref` of `MapView` is the `react-native-maps` map. This works in every
version:

```tsx
import { useRef } from 'react'
import type RNMapView from 'react-native-maps'

const mapRef = useRef<RNMapView>(null)
// <MapView ref={mapRef} />, then mapRef.current?.animateToRegion(region)
```

In 1.3.0+, `MapView` and the default export of this package are that type too, so
you can write `useRef<MapView>(null)`.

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
| `PointFeature<P>` | A point. `P` is the type of its `properties` |
| `ClusterFeature<C>` | A cluster. Its properties are `cluster`, `cluster_id`, `point_count`, `point_count_abbreviated`, `getExpansionRegion()` and the fields of `C` |
| `PointOrClusterFeature<P>` | Either of them, as queries return it. `isClusterFeature` tells them apart |

In 1.3.0+, two of them take more types: `PointFeature<P, Coordinates>` and
`PointOrClusterFeature<P, C, Coordinates>`. `Coordinates` is the type of a
point's coordinates, `[number, number]` unless you say otherwise.

`MapRegion` is exported from `/geojson`, `/hooks` and `/engine` in 1.3.0+. In
1.2.0, use the `Region` type of `react-native-maps`.

### Your own GeoJSON (1.3.0+) {#your-own-geojson}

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

In 1.2.0 this is a type error. There, declare the properties as a `type`, not an
`interface`, and cast the array:

```tsx
import type { Feature, Point } from 'geojson'
import type { PointFeature } from 'react-native-better-clustering/geojson'

type Place = { id: string; price: number }

function toPoints(places: Feature<Point, Place>[]) {
  return places as PointFeature<Place>[]
}
```

Points come back as the objects you passed in, never as copies, so in 1.3.0+ they
also come back with your types:

- **`properties: null`.** GeoJSON allows it, and `Feature<Point>` without a
  second type says that `properties` can be `null`. Such a point comes back with
  `null`, and TypeScript asks you to check for it. `clusterProperties` counts it
  as `0`.
- **Coordinates.** In `@types/geojson` they are a `number[]`, because a position
  can also have an altitude. They come back as that `number[]`, with the altitude
  if there is one. The position of a cluster is always
  `[longitude, latitude]`.

`Supercluster` cannot read these types from `load()`, so name them when you
create it. `new Supercluster()` without types takes only the `PointFeature` of
this package. For features of `@types/geojson`, name three types: the properties
of a point, the [fields of a cluster](#fields-of-a-cluster) (`object` for none),
and `number[]` for the coordinates:

```tsx
import { Supercluster } from 'react-native-better-clustering/engine'

const index = new Supercluster<Place, object, number[]>()
index.load(places) // Feature<Point, Place>[]
index.getLeaves(clusterId) // PointFeature<Place, number[]>[]
```

If the type error for a `Clusterer` is long, name all three types:
`<Clusterer<Place, object, number[]>>`. The error is then short and names the
prop that is missing or wrong.

If your `tsconfig.json` sets `exactOptionalPropertyTypes`, which is not part of
`strict`, a `Feature<Point, P>[]` is still a type error. The `id` of a `Feature`
can be `undefined`, and that of a `PointFeature` cannot.

### Fields of a cluster

A cluster has no field of your points. It has only the properties in the table
above, and what [`clusterProperties`](#superclusteroptions) adds. In 1.3.0+, name
those in the second type parameter of `useClusterer`, `Clusterer` or
`Supercluster`:

```tsx
const [features] = useClusterer<Place, { total: number }>(places, size, region, {
  clusterProperties: [{ source: 'price', key: 'total', reduce: 'sum' }],
})
// A cluster has properties.total, and reading properties.price is a type error.
```

TypeScript does not compare this type with your `clusterProperties`, so keep the
two in step. The values are always numbers.

If your coordinates are typed as pairs, naming two types can lose that. With an
`interface` or a readonly array they come back as `number[]`. To get pairs back,
name the third type too:
`useClusterer<Place, { total: number }, [number, number]>`. For pairs that are
`readonly`, the third type is required: `readonly [number, number]`.

Name these types also when you write the type of the result of `useClusterer`, or
of the `renderItem` parameter: `<Clusterer<Place, { total: number }>>`. TypeScript
does not read the fields of a cluster from there.

Let TypeScript infer the type of `isClusterFeature`. In 1.3.0+, a type that you
write, as in `isClusterFeature<Place>(feature)`, is not checked. Clusters of two indexes with
different fields need a call for each index.

Without the second type:

- **For the points above (1.3.0+)**, a cluster is typed without other fields.
- **For a `PointFeature<P>[]` that 1.2.0 accepts too**, so with `P` declared as a
  `type`, a cluster is typed as if it had the fields of a point. This is so in
  1.2.0 and in 1.3.0+. They are `undefined` at runtime, unless
  `clusterProperties` adds a field with the same name. Changing it would break
  existing code, so it waits for the next major version.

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
| `clusterProperties` | `[]` | Numeric point properties to aggregate into each cluster: `{ source, key?, reduce }`, where `reduce` is `'sum'`, `'min'` or `'max'`. supercluster's `map` and `reduce` functions are not supported. A value with the name of a built-in field, such as `point_count`, is left out (1.3.0+; in 1.2.0 it replaces that field) |
| `viewportTileSize` | `extent` | Tile size used to pick a zoom from a map region (see [note](#viewport-tile-size)) |

An option set to `undefined` takes its default. In 1.2.0,
`new Supercluster({ radius: undefined })` throws when it loads points.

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
