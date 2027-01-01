---
id: mapview
title: MapView
sidebar_position: 1
---

# MapView

The main export: a clustered `MapView` with the same API as
[react-native-map-clustering](https://github.com/tomekvenits/react-native-map-clustering).

```tsx
import MapView from 'react-native-better-clustering'
import { Marker } from 'react-native-maps'
```

`react-native-better-clustering/compat` is a backwards-compatible
alias of the same component.

## Basic usage

```tsx
<MapView
  style={{ flex: 1 }}
  initialRegion={{
    latitude: 52.23,
    longitude: 21.01,
    latitudeDelta: 0.35,
    longitudeDelta: 0.35,
  }}
  radius={56}
  minPoints={2}
  clusterColor="#FFCC00"
  clusterTextColor="#000000"
>
  {points.map((point) => (
    <Marker
      key={point.id}
      coordinate={{
        latitude: point.latitude,
        longitude: point.longitude,
      }}
    />
  ))}
</MapView>
```

`MapView` reads its marker children again whenever they change. It reuses what
it made from a marker element while its `key` and its position among the
children stay the same, and its props keep their values: each prop the same
value, or a plain object of the same values, such as a new
`coordinate={{ latitude, longitude }}` literal. So a `.map()` in render that
creates the same markers again costs a comparison of each one, not a read. It
compares arrays of 64 markers or more; a shorter one is read again, which costs
about as much. A plain object is compared one level deep. A nested object, an
array, a function or an element only matches itself, so a marker given a new
one, such as an inline `onPress` or a `<Callout>` child, is read again. When
only some markers change, create the elements of the others once (for example
with `useMemo`). Put such a group before any list that changes length, since a
list that grows or shrinks ahead of it moves its markers to new positions.

Never change a prop object in place and pass it again, such as a `coordinate`
whose `latitude` you set: `MapView` sees the same object, keeps the point it
made from it, and the marker stays where it was. Pass a new object instead.

## Clustering props

All standard [`react-native-maps` `MapView` props](https://github.com/react-native-maps/react-native-maps/blob/master/docs/mapview.md)
are supported, plus:

| Prop | Default | Description |
|------|---------|-------------|
| `radius` | `~6%` of screen width | Cluster radius in pixels. The default matches react-native-map-clustering and is smaller than the default bubble; for dense data pass about twice it (around `50` on a phone), see [Troubleshooting](../troubleshooting.md#zooming-stutters-with-many-markers) |
| `minPoints` | `2` | Minimum points to form a cluster |
| `minZoom` | `1` | Minimum zoom level |
| `maxZoom` | `20` | Maximum zoom level for clustering |
| `extent` | `512` | Tile extent, in supercluster's sense: `radius` is in pixels of an `extent`-wide tile, so a larger `extent` clusters more tightly at the same `radius` |
| `nodeSize` | `64` | KD-tree leaf size |
| `clusteringEnabled` | `true` | Toggle clustering. See [Turn clustering off and on](#turn-clustering-off-and-on) |
| `spiralEnabled` | `true` | Spread markers that share a location (a cluster that zooming can't split) into a spiral with connector lines. See [Markers at the same location](#markers-at-the-same-location) |
| `spiderfyMinZoom` | `19` | Camera zoom from which such clusters spread without being pressed (react-native-map-clustering parity) |
| `spiderfyMaxLeaves` | `50` | Most markers a cluster spiderfies into. A larger cluster of overlapping markers stays a bubble; pressing it still calls `onClusterPress` with every marker, so you can list them instead. Spider markers are spaced about 40 pt apart on screen |
| `spiderLineColor` | `#FF0000` | Color of spider connector lines |
| `clusterColor` | `#0F52FF` | Default cluster bubble color (GMI brand blue) |
| `clusterTextColor` | `#FFFFFF` | Default cluster label color |
| `clusterFontFamily` | None | Font family for the cluster count label; also passed to `renderCluster` |
| `clusterAccessibilityLabel` | ``(count) => `Cluster of ${count} markers` `` | Accessibility label for a default cluster bubble, passed to its `Marker` with the `button` role. Screen readers do not announce it yet: see [Accessibility](#accessibility) |
| `animationEnabled` | `true` | Fade and glide the default cluster bubbles on zoom (iOS + Android); see `clusterFadeInDuration` |
| `layoutAnimationConf` | None | Deprecated and ignored, accepted for react-native-map-clustering compatibility. `LayoutAnimation` cannot animate map markers on the New Architecture: they are native map annotations outside React Native's layout. Tune the fade with `clusterFadeInDuration` |
| `clusterFadeInDuration` | `250` | Cross-fade duration (ms) for default cluster bubbles on zoom: new bubbles fade in while removed ones linger and fade out, eliminating the blink from native annotations being added/removed (iOS + Android). Driven by Reanimated on the UI thread; without the optional `react-native-reanimated` peer, bubbles do not fade and removed ones disappear at once. Bubbles cross-fade when the map settles; during an active pinch/pan, new bubbles appear at once and removed ones stay for up to 100 ms (never longer than this duration) before they go, so a continuous zoom leaves no gaps; at the default `clusterUpdateIntervalMs` at most one extra generation of bubbles stays mounted. It also times the glide: on a zoom step, a splitting cluster's new bubbles start at its place and glide to theirs, a bubble whose cluster moves slides there, and merging bubbles glide into the one that takes them in (while the map moves, within the 100 ms they stay); pans and data changes only fade. On Android, an update in which more than 40 bubbles come and go in total does not animate: the new bubbles appear at once in their places and the old ones go within 100 ms, as a phone would draw only a few frames of it (1.4.0+). Gated by `animationEnabled`; ignored with a custom `renderCluster`. Set to `0` to disable |
| `tracksViewChanges` | `false` | Forwarded to default cluster markers |
| `edgePadding` | 50px each side | Padding for `fitToCoordinates` on cluster press, and the room `clusterPressZoom` `'split'` keeps around the markers |
| `preserveClusterPressBehavior` | `false` | Skip auto `fitToCoordinates` on cluster press |
| `clusterPressZoom` (1.3.0+) | `'fit'` | How far a cluster press zooms in: `'fit'` fits the markers, which zooms all the way in for markers close together; `'split'` zooms in only until the cluster splits, and fits when that would not zoom past the split or the cluster does not split by `maxZoom`. Ignored with `preserveClusterPressBehavior` and for clusters that spiderfy |
| `selectedClusterId` | None | Highlight a cluster by its `cluster_id`. The id is only valid until the markers change: after that it can highlight another cluster, or none. See [Keep a cluster selected](./engine.md#keep-a-cluster-selected) |
| `selectedClusterColor` | `#FF5722` | Color when cluster is selected |
| `width` / `height` | window size | Seed map dimensions before `onLayout` |
| `clusterUpdateIntervalMs` | `'auto'` (`100` in 1.2.0) | When the clusters update while the map moves: `'auto'` (1.3.0+), a minimum interval in ms, or `0` for only when it stops. See [Updates while the map moves](#updates-while-the-map-moves). While the camera flies to a pressed cluster, clusters are recomputed only once it settles. On Google Maps, a gesture that takes over the flight resumes the updates above, so the first one can wait up to this interval (until the settle with `0`); Apple Maps reports no gestures, so there the flight lasts until the camera settles |
| `clusterRenderMargin` | `100` | How far outside the map, in points, cluster bubbles still render. Clusters are found, and reported to `onMarkersChange`, for the region plus half its size on each side, as in react-native-map-clustering; only rendering stops at this margin, and markers are not affected. A smaller margin mounts fewer native annotations on each zoom step, which keeps the UI thread free for the bubble fade; a larger one leaves fewer bubbles to appear at the edges during a fast pan. `Infinity` renders every cluster found |
| `superClusterRef` | None | Receives the loaded [`Supercluster`](./engine.md#supercluster) behind the clusters on screen, or `null`. It is replaced after each rebuild and the previous engine destroyed, so read `current` when you query instead of keeping it. Read it in handlers and effects, not while rendering: it is set after the render, so a render can still see the previous one. See [`superClusterRef`](../migration.md#superclusterref) |
| `mapRef` | None | Callback ref to the inner `react-native-maps` instance |

`style` applies to a `View` that wraps the map, and the map fills that view.

`radius`, `minPoints`, `minZoom`, `maxZoom`, `extent` and `nodeSize` must be in
their [valid ranges](./types.md#valid-values). An invalid one fails like a
failed build (passed to `onError`, or thrown during render without it), with a
message that names the prop.

## Callbacks

| Prop | Signature | Description |
|------|-----------|-------------|
| `onClusterPress` | `(cluster, markers) => void` | Fired when a cluster is tapped, with every marker in it. The markers are read only when you pass this prop; for a cluster of tens of thousands that read is most of what a press costs. The map fits the cluster's bounds either way. A screen that was hidden with `<Activity>` builds its index again when it shows, and a press before that index has loaded does nothing |
| `onMarkersChange` | `(markers) => void` | Fired when visible markers/clusters change: once the first index has loaded, then only when the visible set changes. A re-render with the same marker coordinates does not fire it, so `onMarkersChange={setState}` is safe |
| `onRegionChangeComplete` | `(region, details, markers) => void` | Extends the maps callback with the markers and clusters of the settled region, in react-native-map-clustering 4.x's order. Called once for each time the map settles. A map that settles before the first index has loaded calls it when that index loads, or with `[]` when it fails to build (1.3.0+; 1.2.0 calls it at once with `[]`). 3.x passed `(region, markers)`: see [Coming from react-native-map-clustering 3.x](../migration.md#coming-from-react-native-map-clustering-3x) |
| `onError` | `(error) => void` | Fired when the native cluster index fails to build, for example because the app was not rebuilt after installing the library. Markers from an earlier successful build keep showing. Without it, the error is thrown during render so an error boundary (and LogBox in development) shows it. See [Troubleshooting](../troubleshooting.md#the-native-clusterengine-module-is-not-available) |

## Markers at the same location

Markers at the same coordinate (one building, or geocoding fallbacks) form a
cluster that zooming can never split. With `spiralEnabled`, `MapView` spreads
them into a spiral:

- automatically from camera zoom `spiderfyMinZoom` (19 by default), and
- at any zoom when the cluster is pressed. The map doesn't move; the spiral
  collapses when the zoom changes. This also covers maps whose maximum zoom
  (`maxZoomLevel`, or the provider's limit) sits below `spiderfyMinZoom`.

`onClusterPress` still receives the cluster and its markers. Clusters of
distinct nearby markers keep expanding by zooming, and clusters larger than
`spiderfyMaxLeaves` stay bubbles. With `preserveClusterPressBehavior`, a press
only calls `onClusterPress`.

`MapView` never clusters at a zoom above `maxZoom`, so a cluster still there at
`maxZoom` stays a cluster however far the map zooms in, and spreads out as
above. `useClusterer` instead returns its markers on their own there (see
[Above `maxZoom`](./engine.md#above-maxzoom)).

## Across the antimeridian

When the map spans ±180°, the markers on both sides show. As in supercluster,
markers on opposite sides never join one cluster.

## Which children are clustered

`MapView` clusters a child when it is an element with its own `coordinate`
prop and without `cluster={false}`, as react-native-map-clustering does. Arrays are flattened, so several
`{items.map(…)}` lists can sit side by side. Every other child renders as it
is, unclustered, and so does each marker inside it:

```tsx
<MapView>
  {/* Clustered: each child is an element with a `coordinate` prop. */}
  {shops.map((shop) => (
    <Marker key={shop.id} coordinate={shop.location} />
  ))}
  {cafes.map((cafe) => (
    <CafeMarker key={cafe.id} coordinate={cafe.location} cafe={cafe} />
  ))}

  {/* Not clustered: neither the Fragment nor `<ParkPin>` has a `coordinate` prop. */}
  <>
    {stations.map((station) => (
      <Marker key={station.id} coordinate={station.location} />
    ))}
  </>
  {parks.map((park) => (
    <ParkPin key={park.id} park={park} />
  ))}
</MapView>
```

A component such as `CafeMarker` is clustered by its `coordinate` prop and
renders as itself when it stands alone, so it must render a `Marker` at that
coordinate. Spiderfy passes it a new `coordinate`. Give every marker a stable
`key` (see [Markers flicker on zoom](../troubleshooting.md#markers-flicker-on-zoom)).

## Per-marker opt-out

Markers cluster by default (`cluster` omitted or `cluster={true}`). Exclude
individual markers from clustering:

```tsx
<Marker
  cluster={false}
  coordinate={{ latitude: 52.23, longitude: 21.01 }}
/>
```

`react-native-maps` does not declare `cluster`, so importing from
`react-native-better-clustering` (or `/compat`) adds it to the props
TypeScript checks on `Marker`. It cannot add it to `MapMarkerProps`, a type
alias, so `MapMarkerProps`, `React.ComponentProps<typeof Marker>` and
`MarkerAnimated` go without it. Type a component that takes `cluster` and
passes it on to a `Marker` with `MapMarkerProps & { cluster?: boolean }`.

## Live updates

Moving, adding or removing a clustered marker builds a new native index on a
background thread. When a few markers changed, it is built from the previous
index, and only the clustering around those markers is done again; see
[Live updates](./engine.md#live-updates) of the engine for when it is built from
scratch instead, for example with `minPoints` above 2. The map keeps
showing the previous markers until the new index has loaded. Builds run one at
a time: markers that change during a build are built once it has loaded, from
the newest children, so markers that move faster than a build loads update on
the map once per build.

Any change to the children, even to a marker that does not cluster, makes
`MapView` look for the markers that changed on the JS thread, to tell whether
the index needs rebuilding. An array of markers it has read before, at the same
place among the children, costs a comparison of its elements rather than a read
of each marker. A rebuild then also packs the markers that changed for the native
build. Adding or removing a marker moves the ones after it to new positions, so
those are packed again too. To keep live updates cheap:

- Create the elements of markers that do not move once (with `useMemo`), and
  pass them as a child of their own (`{staticMarkers}`) rather than spread into
  one array with the moving markers, so each update reads only the moving ones.
  Put that child first, so moving markers that come and go do not shift it.
- Give moving markers that do not need to cluster `cluster={false}`. They skip
  the index, so moving them never rebuilds it.

The example app's Live fleet scenario measures both, with up to 50,000 static
markers and vehicles that move up to 10 times a second.

## Updates while the map moves

The clusters always update when the map stops. `clusterUpdateIntervalMs` says
what happens before that:

| Value | While the map moves |
|-------|---------------------|
| `'auto'` (1.3.0+, the default) | At most every 100 ms. A new cluster level waits until the map stops when this device would draw it too slowly |
| A number of milliseconds | At most once in that time, however long drawing takes. `100` is the default of 1.2.0 |
| `0` | Never. react-native-map-clustering works like this too |

With `'auto'`, the map measures how long the device takes to draw new bubbles
and markers with their own view. Plain pins do not count. A zoom that brings a
new cluster level replaces most bubbles at once. When drawing them would hold a
moving map for more than about 100 ms, the bubbles on the map stay until it
stops, or until it reports no movement for 0.3 seconds, for example when the
fingers rest on it. A pan at the same level never waits. So a fast device, or a
view with few bubbles, updates all the time.

The clusters on a map that stopped are the same with every value.
`onMarkersChange` is not called for a level that waits. See
[Slower phones](../performance.md#slower-phones) for what we measured.

## Turn clustering off and on

With `clusteringEnabled={false}` the map shows every marker as it is, however
many there are. Meanwhile `MapView` builds no index, `onMarkersChange` and
`onRegionChangeComplete` get an empty list, and `superClusterRef.current` is
`null`.

Since 1.3.0 the map keeps the index it had, so turning clustering on again
shows the clusters at once. When markers changed in the meantime, or the map
started with clustering off, every marker stays on the map until the new index
has loaded. Up to 1.2.0 the map is empty until then.

## Custom cluster UI

Pass `renderCluster` for full control over the cluster bubble:

```tsx
import { useEffect, useRef } from 'react'
import { Platform, Text, View } from 'react-native'
import MapView, {
  type RenderClusterProps,
} from 'react-native-better-clustering'
import { Marker, type MapMarker } from 'react-native-maps'

function ClusterBubble(cluster: RenderClusterProps) {
  const [longitude, latitude] = cluster.geometry.coordinates
  const count = cluster.properties.point_count

  // Draw the bubble again once it has mounted, and when the count changes. On
  // iOS once more: Google Maps can miss the first redraw there.
  const marker = useRef<MapMarker>(null)
  useEffect(() => {
    marker.current?.redraw()
    if (Platform.OS !== 'ios') return
    const timer = setTimeout(() => marker.current?.redraw(), 300)
    return () => clearTimeout(timer)
  }, [count])

  return (
    <Marker
      ref={marker}
      anchor={{ x: 0.5, y: 0.5 }}
      coordinate={{ latitude, longitude }}
      onPress={cluster.onPress}
      tracksViewChanges={cluster.tracksViewChanges}
    >
      <View style={{ padding: 8, backgroundColor: 'black' }}>
        <Text style={{ color: 'white' }}>{count}</Text>
      </View>
    </Marker>
  )
}

const renderCluster = (cluster: RenderClusterProps) => (
  <ClusterBubble {...cluster} />
)

<MapView renderCluster={renderCluster} {...props}>
  {/* markers */}
</MapView>
```

Keep the call to `redraw()`. With `tracksViewChanges` off, the default, Google
Maps keeps the first image of a marker. On Android, react-native-maps takes that
image before the bubble has its layout, so without `redraw()` a new bubble can
miss its text or be cut off.

Keep the second `redraw()` if your app uses `provider="google"` on iOS with
react-native-maps 1.29.9 or newer. Google's iOS SDK can drop a redraw that
follows another one within a few frames, and draws the first one after the
bubble changed its size at the old size. With one `redraw()` a bubble can keep
the count it had before its cluster split, or be cut off. The default bubble
takes care of it from 1.3.1 on.

Keep the `anchor` too. Without it Google Maps stands a marker's view on its
coordinate, so the bubble is drawn half its height above its cluster, on Android
and on iOS with `provider="google"`. Apple Maps centres the view and ignores the
prop. The default bubble sets the same anchor (1.3.0+; up to 1.2.0 it stood on
the coordinate with Google Maps).

Return `null` to hide a cluster (1.3.0+; 1.2.0 throws). Its markers stay hidden
too, until the cluster splits or [spiderfies](#markers-at-the-same-location).
Return one React element for every other cluster. `MapView` does not draw an
array, a string or a number, such as the `0` from `count && <Marker … />`.
Development builds warn once when that happens (1.3.0+).

Cluster features include `properties.point_count`,
`properties.point_count_abbreviated`, and
`properties.getExpansionRegion()` for zoom-on-tap.

`MapView` calls `renderCluster` for each cluster on the map again when the visible
clusters, the children or a clustering prop change. A new function counts as a
change, so define `renderCluster` outside your component, or keep it with
`useCallback`. Markers that you create again in each render can count as a change
too: create them with `useMemo` when an unrelated render should not draw every
cluster again.

### Use the markers in a cluster

`getLeaves(limit = 10, offset = 0)` (1.3.0+) returns the markers of the cluster
you draw. The props of each marker are on its `properties` (see
[Names you cannot use](#names-you-cannot-use)). In this example, a cluster is
green when a shop in it is open, and gray when all of them are closed:

```tsx
import { useEffect, useRef } from 'react'
import { Platform, Text, View } from 'react-native'
import MapView, {
  type RenderClusterProps,
} from 'react-native-better-clustering'
import {
  Marker,
  type MapMarker,
  type MapMarkerProps,
} from 'react-native-maps'

interface Shop {
  id: string
  location: { latitude: number; longitude: number }
  open: boolean
}

type ShopMarkerProps = MapMarkerProps & { open: boolean }

function ShopMarker({ open, ...props }: ShopMarkerProps) {
  return <Marker {...props} pinColor={open ? 'green' : 'gray'} />
}

function ShopCluster(cluster: RenderClusterProps) {
  const [longitude, latitude] = cluster.geometry.coordinates
  const count = cluster.properties.point_count
  // `Infinity`: look at every shop, not only at the first 10.
  const shops = cluster.getLeaves(Infinity)
  const open = shops.some((shop) => shop.properties.open === true)
  // No shops: the index is not ready yet, so do not show them as closed.
  const color = shops.length === 0 ? 'black' : open ? 'green' : 'gray'

  // Draw the bubble again once it has mounted, and when it looks different.
  // On iOS once more: Google Maps can miss the first redraw there.
  const marker = useRef<MapMarker>(null)
  useEffect(() => {
    marker.current?.redraw()
    if (Platform.OS !== 'ios') return
    const timer = setTimeout(() => marker.current?.redraw(), 300)
    return () => clearTimeout(timer)
  }, [color, count])

  return (
    <Marker
      ref={marker}
      anchor={{ x: 0.5, y: 0.5 }}
      coordinate={{ latitude, longitude }}
      onPress={cluster.onPress}
      tracksViewChanges={cluster.tracksViewChanges}
    >
      <View style={{ padding: 8, backgroundColor: color }}>
        <Text style={{ color: 'white' }}>{count}</Text>
      </View>
    </Marker>
  )
}

const renderCluster = (cluster: RenderClusterProps) => (
  <ShopCluster {...cluster} />
)

export function ShopMap({ shops }: { shops: Shop[] }) {
  return (
    <MapView style={{ flex: 1 }} renderCluster={renderCluster}>
      {shops.map((shop) => (
        <ShopMarker key={shop.id} coordinate={shop.location} open={shop.open} />
      ))}
    </MapView>
  )
}
```

- **Limit.** You get at most 10 markers unless you pass a `limit`. `Infinity`
  or `0` returns all of them. With `minPoints` 2, the default, the first one is
  the marker that comes first among the children. The order of the others is not
  fixed.
- **Cost.** `MapView` reads no markers until you call `getLeaves`. A call runs on
  the JS thread, and its time grows with the number of markers it returns. With
  `Infinity`, every marker in every cluster on the map is read each time the
  clusters are drawn. Avoid that for clusters of thousands of markers, or pass a
  small `limit`.
- **Sums.** `MapView` has no option to add up a value for each cluster. To show
  the sum, minimum or maximum of a number in large clusters, use
  [`useClusterer`](./hooks.md) or [`Clusterer`](./clusterer.md) with
  [`clusterProperties`](./types.md#superclusteroptions). The engine then computes
  the value while it builds the index, and you read no markers.
- **Which markers.** They have their current props. While a new index builds
  after you add, move or remove markers, the map still shows the previous
  clusters, and `getLeaves` returns the previous markers.
- **Empty list.** `getLeaves` never throws. It returns `[]` when the index of the
  cluster no longer exists. A screen that was hidden with `<Activity>` builds its
  index again when it shows. Until the index has loaded, `MapView` keeps the
  clusters it drew before, also when the map moves, and does not call
  `renderCluster` for them again. But a bubble that renders again because of its
  own state, or that was too far outside the map to be drawn before, gets `[]`
  in that time, so draw a neutral bubble for an empty list, as in the example.
- **Later calls.** Call `getLeaves` while rendering, or from a handler of the
  bubble. Do not store it: after the index is replaced, the stored function
  returns `[]`. If you call it in an effect, put `getLeaves` in the dependencies.
  It is a new function each time the cluster is drawn, but the id of the cluster
  can stay the same when its markers change.

Do not read `superClusterRef` in `renderCluster`. It is set after the render, so
it is `null` or belongs to the previous markers.

#### Names you cannot use

`properties` has every prop of the marker except `coordinate`, `children` and
`cluster`. It also has `index`, the place of the marker among the children, and
`point_count`, which is `0`. If your marker has a prop with one of these names,
you get the value from `MapView`, not yours. Props named `cluster_id`,
`point_count_abbreviated` and `getExpansionRegion` are left out. Use other names
for your own data.

## Accessibility

Each default cluster bubble passes an `accessibilityLabel` and the `button`
role to its `Marker`. The label is `Cluster of N markers`, or what
`clusterAccessibilityLabel` returns for the number of markers:

```tsx
<MapView
  clusterAccessibilityLabel={(count) => t('map.cluster', { count })}
  {...props}
>
  {/* markers */}
</MapView>
```

The count in a default bubble grows with the system text size. It has a limit
(1.3.0+), because the bubble keeps its size: `5` and `88` grow up to 1.65 times,
`128` up to 1.3 times, and `889k` does not grow. In a wide font
(`clusterFontFamily`, or a system font the user chose), a long count can end in
"…". In 1.2.0 the text has no limit, and a long count wraps and loses its end.

Screen readers do not announce the label yet. `react-native-maps` (up to 1.29)
does not pass a `Marker`'s `accessibilityLabel` or `accessibilityRole` to the
native map annotation: on iOS with Apple Maps, VoiceOver reads a cluster
bubble as "Map pin", and on Android the label does not reach the Google Maps
marker. A `renderCluster` marker has the same limit. The bubbles announce
their label once `react-native-maps` passes it on; follow
[react-native-maps#6046](https://github.com/react-native-maps/react-native-maps/issues/6046).

## Types

```tsx
import type {
  ClusteredMapViewProps,
  RenderClusterProps,
} from 'react-native-better-clustering'
```

`ClusteredMapViewProps` is the full props type for the clustered `MapView`.
