---
id: clusterer
title: Clusterer component
sidebar_position: 2
---

# Clusterer component (advanced)

Use when you prefer a declarative component over
[`useClusterer`](./hooks.md) but still render your own map.

Import from `/clusterer`:

```tsx
import { Clusterer } from 'react-native-better-clustering/clusterer'
import { isClusterFeature } from 'react-native-better-clustering/geojson'
```

## `Clusterer`

Maps visible clustered features to React elements via `renderItem`.

```tsx
<Clusterer
  data={geoJsonPoints}
  region={region}
  mapDimensions={{ width: mapWidth, height: mapHeight }}
  options={{
    radius: 40,
    minPoints: 2,
    maxZoom: 20,
    // Gives each cluster the smallest `id` of its points, for the key below.
    clusterProperties: [{ source: 'id', reduce: 'min' }],
  }}
  renderItem={(feature) => (
    <MyMarker
      key={
        isClusterFeature(feature)
          ? `cluster-${feature.properties.id}`
          : `point-${feature.properties?.id}`
      }
      feature={feature}
    />
  )}
/>
```

Don't use `cluster_id` as the key: it changes when the data changes (see
[Cluster ids](./engine.md#cluster-ids)). The smallest `id` stays the same while
that point stays in the cluster. This works only when every point has its own
**number** as `properties.id`. An id that is not a number counts as `0`, so
several clusters would get the same key. For other ids, use the hook: its
[marker key](./hooks.md#marker-keys) works with strings too.

| Prop | Type | Description |
|------|------|-------------|
| `data` | `PointFeature[]` | Points to cluster (memoize with `useMemo`; the index rebuilds only when coordinates change). In 1.3.0+ also a readonly array, and [your own GeoJSON](./types.md#your-own-geojson), such as a `Feature<Point, P>[]` |
| `region` | `MapRegion` | Current map region |
| `mapDimensions` | `{ width, height }` | Map size in pixels |
| `options` | `SuperclusterOptions` | Optional clustering options |
| `renderItem` | `(feature) => ReactElement` | Render each visible point or cluster |
| `onError` | `(error) => void` | Called when the native index fails to build; without it the error is thrown during render (see [`useClusterer`](./hooks.md)) |

In 1.3.0+, when `data` is [your own GeoJSON](./types.md#your-own-geojson),
TypeScript knows only the
[fields that every cluster has](./types.md#fields-of-a-cluster). If
`clusterProperties` adds a field that you read in `renderItem`, name it on the
component. For `clusterProperties: [{ source: 'id', reduce: 'min' }]` write
`<Clusterer<Place, { id: number }> … />`, where `Place` is the type of your points'
properties.

Thin adapter over `useClusterer`, with the same lifecycle, defaults, and performance
notes apply. For full control, use the hook directly.
