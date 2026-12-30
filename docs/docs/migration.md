---
id: migration
title: Migrating from react-native-map-clustering
sidebar_position: 3
---

# Migrating from react-native-map-clustering

The main export **is** the clustered `MapView`, with the props and callbacks of
react-native-map-clustering 4.0. `react-native-better-clustering/compat` is a
backwards-compatible alias. Change one import:

```diff
- import MapView from 'react-native-map-clustering'
+ import MapView from 'react-native-better-clustering'
```

Your `<Marker>` children, clustering props and `react-native-maps` props carry
over. Children are picked for clustering by the same rule (see
[Which children are clustered](./api/mapview.md#which-children-are-clustered)).
Check the [differences](#differences) below, and if you come from 3.x, the
[`onRegionChangeComplete` arguments](#coming-from-react-native-map-clustering-3x).

Unlike react-native-map-clustering, this package has native code: it needs
React Native 0.78+ with the New Architecture, `react-native-nitro-modules`, and
a rebuild of the app (a development build with Expo, not Expo Go). See
[Platform Setup](./setup/installation.md).

## Differences

| | react-native-map-clustering 4.0 | This package |
|---|---|---|
| `onRegionChangeComplete` | `(region, details, markers)`; 3.x passed `(region, markers)` | `(region, details, markers)`, called once the clusters for the settled region are computed: for the first region, when the first index has loaded (1.3.0+). Development builds warn about a handler that declares two parameters ([from 3.x](#coming-from-react-native-map-clustering-3x)) |
| `onMarkersChange` | Called each time the region settles | Called once the first index has loaded, then whenever the visible markers and clusters change, also while the map moves (see [Updates while the map moves](./api/mapview.md#updates-while-the-map-moves)) |
| `clusterColor` default | `#00B386` (green) | `#0F52FF` (blue). Pass `clusterColor="#00B386"` to keep the old color |
| Default cluster bubble | Two circles in `clusterColor`, with the full count | A ring and a shadow, with counts from 1,000 abbreviated (`1.2k`; `1.3M` in 1.3.0+). The count grows with the system text size, up to a limit that keeps it inside the bubble (1.3.0+; no limit in 1.2.0). With Google Maps its middle is on the cluster's coordinate (1.3.0+), where react-native-map-clustering's bubble stands on it, half its height higher; with Apple Maps both are centred. Pass `renderCluster` to draw your own; its `point_count_abbreviated` writes millions as `1.3m` |
| `style` | Applied to the map | Applied to a `View` that wraps the map; the map fills that view. Sizing and positioning styles behave the same, but `padding` now insets the map |
| `animationEnabled` | Runs `layoutAnimationConf` when the region settles, on iOS | Fades and glides the default cluster bubbles on zoom, on iOS and Android, with the optional `react-native-reanimated` (see [`clusterFadeInDuration`](./api/mapview.md#clustering-props)) |
| `layoutAnimationConf` | `LayoutAnimation` config, `spring` by default | Accepted and ignored: `LayoutAnimation` cannot animate map markers on the New Architecture |
| Spiderfy | From camera zoom 19, once a cluster has been pressed | From camera zoom `spiderfyMinZoom` (19), or at any zoom when pressed; only clusters that zooming can't split, of at most `spiderfyMaxLeaves` markers. See [Markers at the same location](./api/mapview.md#markers-at-the-same-location) |
| Zoomed in past `maxZoom` | With a `maxZoom` below 20, every marker shows on its own, and markers at one location stack | Clusters stay as they are at `maxZoom`, and spiderfy as above |
| Cluster press | Fits the map to every marker in the cluster | Fits the map to the cluster's bounds: the same region, without reading every marker unless you pass `onClusterPress` |
| `superClusterRef` | A [supercluster](https://github.com/mapbox/supercluster) instance, rebuilt on the JS thread whenever the children change | A [`Supercluster`](./api/engine.md#supercluster) on the native engine, built in the background (see [below](#superclusterref)) |
| Build failures | No `onError` prop | A failed native build, or an invalid clustering prop, is thrown during render, unless you pass `onError` |
| `ref` in TypeScript | Typed as the clustering component, which has no map methods: `ref.current.animateToRegion` does not type-check | The `react-native-maps` `MapView` it renders. Type the ref as that, `useRef<RNMapView>(null)` with `import type RNMapView from 'react-native-maps'`. In 1.3.0+, this package's `MapView` is that type too, so `useRef<MapView>(null)` works. In 1.2.0 it is only a component, and `useRef<MapView>()` does not type-check |
| `<Marker cluster={false}>` in TypeScript | Does not type-check: no type declares `cluster` | Type-checks (see [Per-marker opt-out](./api/mapview.md#per-marker-opt-out)). A `@ts-expect-error` you added for it now fails as unused: remove it |

`MapView` also adds props react-native-map-clustering does not have, such as
`spiderfyMinZoom`, `spiderfyMaxLeaves`, `clusterFadeInDuration`,
`clusterUpdateIntervalMs`, `clusterRenderMargin` and `onError`. See the
[MapView API](./api/mapview.md).

## Coming from react-native-map-clustering 3.x

`onRegionChangeComplete` follows react-native-map-clustering 4.x: it receives
`(region, details, markers)`. 3.x passed `(region, markers)`, so a handler
written for 3.x now gets the `details` of `react-native-maps` where it expects
the markers. TypeScript only catches this when the handler's parameters have
types. Take the markers from the third argument:

```diff
  <MapView
-   onRegionChangeComplete={(region, markers) => setVisible(markers)}
+   onRegionChangeComplete={(region, details, markers) => setVisible(markers)}
  >
```

In development, `MapView` warns once when the handler declares exactly two
parameters (a parameter with a default value, and every one after it, does not
count). A handler that means `(region, details)` can declare the third
parameter, `(region, details, _markers) => …`, to silence the notice.

## `superClusterRef`

`superClusterRef.current` is a [`Supercluster`](./api/engine.md#supercluster),
not a supercluster instance. It has supercluster's query methods
(`getClusters`, `getChildren`, `getLeaves`, `getClusterExpansionZoom`), but
no `getTile`, and it changes at different times:

- The index builds on a background thread. Until the first build has loaded,
  `current` is `null`, so check it before you query.
- When markers are added, removed, moved or reordered, the previous engine
  keeps serving queries until the new index has loaded. Then `current` is
  replaced and the previous engine destroyed, so read `superClusterRef.current`
  when you query instead of keeping the instance: a destroyed one throws.
- With `clusteringEnabled={false}`, and after the map unmounts, `current` is
  `null`. Turned on again, it stays `null` while the map still shows every marker
  (see [Turn clustering off and on](./api/mapview.md#turn-clustering-off-and-on)).

Whenever `current` is not `null`, it is loaded and ready to query. Query it in
event handlers, not while rendering: `MapView` sets it after the render, so in
`renderCluster` it is still `null`, or belongs to the previous markers. To draw a
cluster from the markers in it, call `getLeaves` of the cluster instead (1.3.0+):

```diff
  const renderCluster = (cluster) => {
-   const markers = superClusterRef.current.getLeaves(cluster.id, Infinity)
+   const markers = cluster.getLeaves(Infinity)
```

See [Use the markers in a cluster](./api/mapview.md#use-the-markers-in-a-cluster).

## Known fixes over react-native-map-clustering

| Issue in 4.0.0 | Here |
|-------|--------|
| Crash on a `NaN` zoom ([#294](https://github.com/tomekvenits/react-native-map-clustering/issues/294), [#212](https://github.com/tomekvenits/react-native-map-clustering/issues/212), [#225](https://github.com/tomekvenits/react-native-map-clustering/issues/225)) | A region without finite numbers returns no clusters |
| App freezes on iOS with a `Modal` ([#257](https://github.com/tomekvenits/react-native-map-clustering/issues/257)) | No `LayoutAnimation` on region changes |
| Markers of every spiderfied cluster after the first go missing ([#301](https://github.com/tomekvenits/react-native-map-clustering/issues/301)) | Each cluster spreads its own markers |
| Wrong markers for one render after children change ([#300](https://github.com/tomekvenits/react-native-map-clustering/issues/300)) | Previous markers stay until the new index has loaded |
| Cluster bubbles remount at each zoom step that changes their markers | A bubble stays mounted while the first of its markers stays the same |
| Map ref without map methods, `any`-typed `renderCluster` and `onClusterPress` in TypeScript ([#217](https://github.com/tomekvenits/react-native-map-clustering/issues/217), [#218](https://github.com/tomekvenits/react-native-map-clustering/issues/218), [#203](https://github.com/tomekvenits/react-native-map-clustering/issues/203)) | Typed |
