---
id: performance
title: Performance model
sidebar_position: 5
---

# Performance model

The index builds asynchronously, queries are synchronous, and rendering is the
ceiling. Where each step runs decides what a large dataset costs.

## What runs where

| Step | Where it runs | When |
|------|---------------|------|
| Turning `<Marker>` children into points, and comparing them with the previous points | JS thread | Each render with new children |
| Packing the points into a buffer and copying them into the engine (`setPoints`) | JS thread; the copy is a synchronous native call | When markers are added, removed, moved or reordered. Only the markers that changed are packed again; all of them are copied |
| Building the index | A background thread | After each copy; when a few markers moved and `minPoints` is 2 or less, only around them (see [live updates](./api/engine.md#live-updates)) |
| Finding the clusters in the region (`getClusters`) | JS thread, a synchronous native call | Each region update; while the map moves, as often as [`clusterUpdateIntervalMs`](./api/mapview.md#updates-while-the-map-moves) allows; after a cluster press, once the camera settles |
| Reading a cluster's markers (`getLeaves`) | JS thread, a synchronous native call | On a cluster press with `onClusterPress`, for spiderfy, and each time `renderCluster` calls `getLeaves` (1.3.0+) |
| Mounting and drawing markers and cluster bubbles | `react-native-maps`, on the UI thread | Whenever the visible markers and clusters change |
| Fading and gliding the default bubbles | Reanimated, on the UI thread | On zoom |

## What it means

- **Building.** react-native-map-clustering builds its supercluster index on
  the JS thread. Here, turning the children into points, packing them and
  copying them into the engine run there, but the build does not. Those steps
  still grow with the number of markers, though an update that changes a few
  markers packs only those. For that, the packed points stay in memory: 20 bytes
  per marker, and 8 more for each `clusterProperties` entry. After markers are
  removed, it can be up to twice as much as the ones left need.
- **Querying.** A query blocks the JS thread for as long as it takes, and
  returns only the features in the region.
- **Rendering is the ceiling.** Each visible marker and cluster is a native map
  annotation that `react-native-maps` mounts. On Android with
  `react-native-maps` 1.29.0 or newer, equal default bubbles share one image
  instead of each drawing its own views, except where a colour is a platform
  colour (`PlatformColor`). With hundreds on screen, a zoom
  step that replaces them costs more than clustering. Keep the count down with
  a larger `radius` (see
  [Zooming stutters with many markers](./troubleshooting.md#zooming-stutters-with-many-markers)),
  a smaller `clusterRenderMargin`, and stable `key`s on your markers.

## Slower phones

On a slower phone, a zoom over many markers can freeze the map. The time goes
into mounting and drawing markers and bubbles, not into clustering.

Two things keep that short:

- **From 1.3.0, the default `clusterUpdateIntervalMs="auto"` adapts to the
  phone.** A new cluster level that it would draw too slowly waits until the map
  stops. See
  [Updates while the map moves](./api/mapview.md#updates-while-the-map-moves).
- **From 1.4.0, the default bubble is cheap to draw on Android.** With
  `react-native-maps` 1.29.0 or newer, equal bubbles share one image. An update
  that swaps more than 40 bubbles does not animate.

On a Realme 8 Pro (Snapdragon 720G, Android 13) with Google Maps and 50,000
markers, on 1 January 2027, medians of 5 runs in milliseconds:

| | 1.4.0 | 1.3.0 | react-native-map-clustering 4.0.0 |
|---|---|---|---|
| Default bubble, four zooms over a country: blocked | 716 | 10,987 | 8,685 |
| Default bubble, the same zooms: longest freeze | 230 | 2,404 | 3,164 |
| Default bubble, fast pan: blocked | 0 | 830 | 1,326 |
| One simple `renderCluster` bubble for all, the same zooms: blocked | 4,336 | 4,303 | 8,225 |
| The same bubble: longest freeze | 1,361 | 1,393 | 3,131 |

"Blocked" adds up the time in which the map drew no new frame: for each gap
between two frames, the part over 50 ms. 1.4.0 is its code before the release
(`38f2e17`). All three ran with React Native 0.88.2 and `react-native-maps`
1.29.11. The
[full results](https://github.com/gmi-software/react-native-better-clustering/blob/main/example/bench/results/android-phone-2027-01-01/README.md)
have every range and how we measured.

**A bubble of your own does not get this.** What `renderCluster` returns is made
of views, and the phone draws each one by itself. If zooms stutter with it, try
the default bubble with your `clusterColor`, or one of the props below.

These props change how much of the work there is, and when it runs:

| Change | What it helps | What it costs |
|--------|---------------|---------------|
| `radius={Dimensions.get('window').width * 0.12}`: twice the default | Zooms: blocked for 477 ms instead of 716, longest freeze 147 ms instead of 230. **Start here**, above all with a bubble of your own | Fewer and larger clusters: 77 on the map instead of 326. A press on a cluster zooms in less |
| `clusterUpdateIntervalMs={0}`: no updates while the map moves | A zoom, while it runs. `'auto'` does this by itself where it helps | The old clusters stay until the map stops. The work can then come as one freeze at the end. After a fast pan, that freeze is 82 ms instead of 33 |

`animationEnabled={false}` should make little difference on Android now: large updates
already come without the animation.

Half the default `clusterRenderMargin` and 1.5 times the default `radius` gave no
clear gain with the default bubble of 1.4.0. A longer
`clusterUpdateIntervalMs`, such as 500, did not help in an older test: one change
of the clusters is enough to freeze the map.

These are numbers for one phone, one marker count and one set of points. The app
moved the map, not a finger. Older results, from
[28 December](https://github.com/gmi-software/react-native-better-clustering/blob/main/example/bench/results/android-phone-2026-12-28/README.md)
and
[30 December 2026](https://github.com/gmi-software/react-native-better-clustering/blob/main/example/bench/results/android-phone-2026-12-30/README.md),
used other moves or older versions of React Native, so don't compare them with
the table above.

### Google Maps on iOS

Use react-native-maps 1.29.9 or newer there, with version 1.3.1 or newer of this
library.

- At least 1.26.0 to 1.28.2 ignore `tracksViewChanges={false}` when a marker
  mounts with it, so Google Maps keeps drawing that marker again and again
  ([react-native-maps#6089](https://github.com/react-native-maps/react-native-maps/issues/6089)).
  We found this in the code and did not measure it.
- 1.29.0 to 1.29.8 draw no cluster bubbles at all. We measured 1.29.0; the
  others lack the same code.
- From 1.29.9 on, bubbles of version 1.3.0 can keep the count they had before
  their cluster split, or be cut off. Version 1.3.1 fixes that for the default
  bubble. A [custom bubble](./api/mapview.md#custom-cluster-ui) needs the
  second `redraw()` its example shows.
- Default pins next to many bubbles can be cut or missing, with every version we
  measured. Google's iOS SDK damages their image when many other markers get a
  new one, and this library cannot prevent that. The more bubbles change at
  once, the more likely it is.

## Measurements

The [core benchmark](https://github.com/gmi-software/react-native-better-clustering/tree/main/package/bench)
measures the C++ engine alone on a desktop CPU: build and query times, and
memory, for six datasets of up to 100k points. It says nothing about Hermes,
the JS layer or rendering on a phone, so it cannot back a claim about app
frame rates.

The [device benchmark](https://github.com/gmi-software/react-native-better-clustering/tree/main/example/bench)
measures the whole pipeline instead: the example app in a Release build on
Hermes, rendering included, running this library and react-native-map-clustering
4.0.0 through the same script. Its
[first run](https://github.com/gmi-software/react-native-better-clustering/blob/main/example/bench/results/ios-simulator-2026-10-14/README.md),
of the 1.1.0 release candidate on the iOS Simulator, reports the time to the
first markers, JS freezes, memory, zoom and cluster presses for 10k, 50k and
100k markers. Since
29 October 2026, on the
[iOS Simulator](https://github.com/gmi-software/react-native-better-clustering/blob/main/example/bench/results/ios-simulator-2026-10-29/README.md)
and an
[Android emulator](https://github.com/gmi-software/react-native-better-clustering/blob/main/example/bench/results/android-emulator-2026-10-29/README.md),
it also moves 20 vehicles over the markers 10 times a second, and reports how
many updates reach the map, how late and how old the map is, and how long JS
is blocked meanwhile. A simulator runs on the Mac's CPU: neither the times nor
the ratios between the libraries carry over to a phone. On
[a mid-range Android phone](https://github.com/gmi-software/react-native-better-clustering/blob/main/example/bench/results/android-phone-2027-01-01-benchmark/README.md)
(Realme 8 Pro, Snapdragon 720G), with 50k markers the map stays on average
0.17 s old, against 2.8 s with react-native-map-clustering. Both are timed when
React hands an update to the map, which draws it later. The simulator and
emulator runs since 29 October used builds between 1.1.0 and 1.2.0, the
phone's the code of 1.4.0 before its release.

### The hook benchmark

The [hook benchmark](https://github.com/gmi-software/react-native-better-clustering/tree/main/example/bench#the-hook-benchmark)
runs `useClusterer`, react-native-clusterer 5.0.2's `useClusterer` and
use-supercluster 1.2.0 (on supercluster 8.0.1) in the same Release build, with
the same points and options and no map: what clustering costs the JS thread,
not rendering. Its
[first run](https://github.com/gmi-software/react-native-better-clustering/blob/main/example/bench/results/ios-simulator-2026-10-30/README.md),
on the iOS Simulator (iPhone 17 Pro, Apple M5 Pro), with this library between
1.1.0 and 1.2.0, medians of 3:

| Points | Library | Index build, on the JS thread | Index build, until it answers queries | Each re-render, same props | Each pan | Each data change, until the new index |
|--------|---------|------|------|------|------|------|
| 10,000 | react-native-clusterer 5.0.2 | 19 ms | 19 ms | 21 ms | 43 ms | 63 ms |
| | use-supercluster 1.2.0 | 229 ms | 229 ms | 0.7 ms | 223 ms | 226 ms |
| | **This library** | **1.2 ms** | **9.5 ms** | **0.7 ms** | **0.7 ms** | **14 ms** |
| 50,000 | react-native-clusterer 5.0.2 | 104 ms | 104 ms | 111 ms | 216 ms | 321 ms |
| | use-supercluster 1.2.0 | 1,126 ms | 1,126 ms | 0.7 ms | 1,205 ms | 1,202 ms |
| | **This library** | **5 ms** | **50 ms** | **0.6 ms** | **0.8 ms** | **59 ms** |
| 100,000 | react-native-clusterer 5.0.2 | 234 ms | 234 ms | 238 ms | 455 ms | 674 ms |
| | use-supercluster 1.2.0 | 2,340 ms | 2,340 ms | 0.7 ms | 2,380 ms | 2,338 ms |
| | **This library** | **11 ms** | **125 ms** | **0.7 ms** | **0.7 ms** | **152 ms** |

- **Building.** react-native-clusterer reads the points and builds its index
  in one synchronous JSI call, and supercluster builds in JavaScript: the whole
  build blocks the JS thread. Here only checking and packing the points does.
- **Re-renders and pans.** react-native-clusterer 5.0.2 builds a full index on
  every render of the component that calls its hook, so one for each re-render
  and two for each pan. use-supercluster builds one for each pan unless its
  options spell out every supercluster option, which the benchmark's don't (see
  [Migrating from use-supercluster](./migration-supercluster.md#what-runs-on-which-thread)).
  Here a pan only queries the index. Times below a frame (16.7 ms) are mostly
  the wait for React to commit.
- **Where this library is behind.** Its hook has no clusters on the first
  render: they arrive with the first build, 15 ms after the mount at 10,000
  points and 165 ms at 100,000. react-native-clusterer has them on the first
  render, by building during it. While a new index builds, the hook keeps
  returning the clusters of the previous points: 152 ms at 100,000 here.
- **Feature counts.** With the same options, `useClusterer` and
  react-native-clusterer returned the same number of features at every step.

## Roadmap

This library moves clustering compute to C++ and stays on top of
`react-native-maps`: visible markers are still rendered through its `<Marker>`
components, which is the ceiling described above.

We measured two more ideas for 1.4.0 and dropped them. Reusing mounted markers
between zoom steps was slower than mounting new ones, and other defaults gave no
clear gain, or showed far fewer clusters.

There is no plan for a native render layer here. If your app needs one, see
[react-native-better-maps](https://github.com/gmi-software/react-native-better-maps),
which draws markers and clusters natively, with no view per marker.

Track progress in
[GitHub Issues](https://github.com/gmi-software/react-native-better-clustering/issues).
