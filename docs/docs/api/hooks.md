---
id: hooks
title: Hooks
sidebar_position: 3
---

# Hooks (advanced)

Use these when you render your own `react-native-maps` `MapView` and only need
cluster computation, not the bundled clustered `MapView`.

Import from `/hooks`:

```tsx
import { useClusterer } from 'react-native-better-clustering/hooks'
```

## `useClusterer(data, mapDimensions, region, options?)`

Computes clusters for the current viewport using the C++ engine.

**Returns:** `[features, supercluster]` where `features` is an array of GeoJSON
point or cluster features to render as markers.

```tsx
const [clusters, supercluster] = useClusterer(
  geoJsonPoints,
  { width: mapWidth, height: mapHeight },
  region,
  { radius: 40, minPoints: 2, maxZoom: 20 }
)
```

| Argument | Type | Description |
|----------|------|-------------|
| `data` | `PointFeature[]` | GeoJSON points (memoize with `useMemo`). In 1.3.0+ also a readonly array, and [your own GeoJSON](./types.md#your-own-geojson), such as a `Feature<Point, P>[]` |
| `mapDimensions` | `{ width, height }` | Map view size in pixels |
| `region` | `MapRegion` | Current map region |
| `options` | `UseClustererOptions` | `radius`, `minZoom`, `maxZoom`, `minPoints`, `extent`, `nodeSize`, `clusterProperties`, `viewportTileSize`, `onError` |

Cluster features include `properties.getExpansionRegion()` for zoom-on-tap.

Zoomed in past `maxZoom`, the hook returns every point on its own, as
react-native-clusterer does (see [Above `maxZoom`](./engine.md#above-maxzoom)):
markers at the same coordinate then sit on top of each other. The bundled
`MapView` keeps them clustered and spreads them out instead.

The hook destroys the underlying `Supercluster` engine on unmount, which frees
its native index right away instead of at the next garbage collection. The
index builds on a background thread via `loadAsync()`; comparing the points
with the previous ones and packing them for the engine still run on the JS
thread (see [Performance model](../performance.md)). Clusters stay empty until
the first build has loaded; check `supercluster.isLoaded` before calling query
methods directly.

The index is rebuilt only when the points' coordinates, their order, or a
`clusterProperties` source value changes:

- A new `data` array with the same content keeps the index and the returned
  `features` array. Leaf queries (`getLeaves`, `getChildren`) return the newest
  feature objects from the next render on, and in handlers and effects that run
  later, so changed properties show up there without a rebuild. In the render
  that brings the new `data`, they still return the previous objects.
  Point features already in `features` keep their identity until the region
  changes or the index is rebuilt, for example for a new option, and then come
  back as the newest objects. A region change in the same render as the new
  `data` still returns the previous objects; the next one returns the newest.
  A newly built index, the first one included, returns the points its build
  started from. Properties that changed during that build reach `features` with
  the next region change or rebuild after it.
- When the content does change, the hook keeps returning the previous clusters
  while the new index builds, then swaps to the new engine and destroys the old
  one. A `supercluster` reference you hold goes stale after that swap; use the
  one the hook returns.
- When a few points changed, the new index is built from the previous one, and
  only the clustering around those points is done again. See
  [Live updates](./engine.md#live-updates) for when it builds from scratch
  instead, for example with `minPoints` above 2.
- One build runs at a time. When `data` changes again during a build, the hook
  swaps to that build once it loads and then builds the newest `data`, skipping
  the arrays in between. Data that changes faster than a build loads, such as a
  live feed of moving markers, therefore updates the clusters once per build.

If a build fails (most often because the native module is missing from the
app binary, or because an option is outside its
[valid values](./types.md#valid-values)), the hook throws the error during render, so the nearest error
boundary (and LogBox in development) shows it. Pass `onError` to handle it
yourself instead: the hook then keeps returning the clusters from the last
successful build (`[]` before the first). A build that fails after newer data
has arrived, or after unmount, is never reported. A build that fails after the
screen was hidden with `<Activity>` and shown again is started once more, and
reported only when that fails too.

```tsx
const [clusters] = useClusterer(geoJsonPoints, dimensions, region, {
  radius: 40,
  onError: (error) => reportToCrashlytics(error),
})
```

### Keep `data` stable

Build the GeoJSON features with `coordsToGeoJSONFeature` inside `useMemo`.
In 1.2.0, an array that you build inline, in every render, stops the app with
React's "Too many re-renders" error. Inline arrays work in 1.3.0+, but each
render still compares every point against the previous array. Three more rules:

- **Never change a feature after you passed it to the hook.** The hook compares
  new data with the features it already has. If you edit a coordinate in one of
  them, the hook compares the change with itself and can miss it. Make a new
  object for each point that changes.
- **Pass a new array when points are added, removed or replaced.** In 1.3.0+ you
  can also change your own array and pass a copy of it, as in `list.push(point)`
  and then `setList([...list])`. In 1.2.0 the hook can miss that change or throw,
  so build the new array from the old one instead: `setList([...list, point])`.
- **Don't compute positions from the clock while rendering.** If a coordinate
  depends on `Date.now()`, every render has new points. The index then builds
  again and again without an end, or React stops with "Too many re-renders".
  Compute such positions in a timer or an event handler and keep them in state.

### Marker keys

Don't use `cluster_id` as a React `key`. Every new index numbers its clusters
again, so one added point can give every cluster another id, and then React
mounts all markers again. See [Cluster ids](./engine.md#cluster-ids).

Use the id of the cluster's first point instead:

```tsx
import {
  isClusterFeature,
  type PointFeature,
} from 'react-native-better-clustering/geojson'
import {
  useClusterer,
  type MapDimensions,
} from 'react-native-better-clustering/hooks'
import { Marker, type Region } from 'react-native-maps'

type Place = { id: string; name: string }

type MarkersProps = {
  points: PointFeature<Place>[]
  dimensions: MapDimensions
  region: Region
}

export function Markers({ points, dimensions, region }: MarkersProps) {
  const [clusters, supercluster] = useClusterer(points, dimensions, region)

  return clusters.map((feature) => {
    let key: string

    if (!isClusterFeature(feature)) {
      key = `point-${feature.properties?.id}`
    } else {
      const { cluster_id } = feature.properties
      const [firstPoint] = supercluster.isLoaded
        ? supercluster.getLeaves(cluster_id, 1)
        : []
      key = firstPoint
        ? `cluster-${firstPoint.properties?.id}`
        : `cluster-id-${cluster_id}`
    }

    const [longitude, latitude] = feature.geometry.coordinates
    return <Marker key={key} coordinate={{ latitude, longitude }} />
  })
}
```

- Every point needs its own `properties.id`, which must stay the same when the
  data changes. If your ids are on the GeoJSON feature itself, use `feature.id`
  and `firstPoint.id`.
- The key stays the same while the first point stays in the cluster. With
  `minPoints` 2, the default, the first point is the one that comes first in
  `data`. With a higher `minPoints` it can be another one, so the key changes a
  little more often.
- Use the `supercluster` that the hook returned together with these clusters.
  The `isLoaded` check is for a screen that React hides and shows again
  (`<Activity>`): until its new index has loaded, the hook returns the old
  clusters, whatever the region. Their index is already destroyed, so a query
  throws, and so does the `getExpansionRegion()` of these clusters.

### Loading or no results

The hook returns `[]` while the first index builds, and also when no point is in
view. `supercluster.isLoaded` tells the two apart:

```tsx
const [clusters, supercluster] = useClusterer(points, dimensions, region)

const status =
  clusters.length > 0 ? 'ready' : supercluster.isLoaded ? 'empty' : 'loading'
```

This has two limits:

- **Points that arrive after the mount**, for example from a request. The hook
  first builds an index of the empty array, so `isLoaded` is already `true`
  while the index of the new points builds. `status` is then `'empty'` for a
  moment. To avoid this, mount the component that calls the hook when the points
  have arrived.
- **A failed first build.** With `onError`, `isLoaded` stays `false`, so
  `status` stays `'loading'`. Show the error from `onError`.

## `stabilizeClusterFeatures`

Helper to keep cluster identity stable across region updates, reducing flicker
when rendering markers yourself:

```tsx
import { stabilizeClusterFeatures } from 'react-native-better-clustering/hooks'

const stable = stabilizeClusterFeatures(previous, next)
```

It matches a point across snapshots by its `id` (on `properties` or the
feature) and its coordinates, so give an `id` to points that can share a
coordinate: without one, two such points match the same prior feature. To
match on a key of your own, pass it as the third argument. It must be unique
within each array, and a feature whose key matches gets the previous object
back, so include whatever must refresh it, such as its coordinates:

```tsx
import { isClusterFeature } from 'react-native-better-clustering/geojson'

stabilizeClusterFeatures(previous, next, (feature) => {
  const [longitude, latitude] = feature.geometry.coordinates
  return isClusterFeature(feature)
    ? `c:${feature.properties.cluster_id}:${feature.properties.point_count}:${latitude}:${longitude}`
    : `p:${feature.properties.uuid}:${latitude}:${longitude}`
})
```

This key uses `cluster_id`, so it matches clusters only while both arrays come
from the same index. After the points change, clusters can get new ids and then
no longer match. Don't use this key as a React `key`: see
[Marker keys](#marker-keys) and [Cluster ids](./engine.md#cluster-ids).

`useClusterer` and `MapView` already tell co-located points apart, with or
without an `id`.

For most apps, the main [`MapView`](./mapview.md) handles this automatically.

Prefer [`Clusterer`](./clusterer.md) when you want a declarative `renderItem` API
instead of calling the hook directly.
