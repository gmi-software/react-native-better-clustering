---
id: compatibility
title: Compatibility
sidebar_position: 4
---

# Compatibility

| Requirement | Supported |
|-------------|-----------|
| React Native | 0.78+ (New Architecture required). `react-native-maps` does not build with 0.89 on Android yet, see [Tested versions](#tested-versions) |
| Map rendering | `react-native-maps` |
| Expo | Development build (not Expo Go) |

## Peer dependencies

| Package | Version | Required |
|---------|---------|----------|
| `react-native-maps` | `>=1.20.1` | Yes |
| `react-native-nitro-modules` | `>=0.32.0` | Yes (declared optional, see below) |
| `react-native-reanimated` | `^4.1.0` | No: only animates the default cluster bubbles |

- **`react-native-maps`**: 1.20.1 is the version Expo SDK 54 installs. It runs
  on the New Architecture through React Native's interop layer; 1.21.0 is the
  first release with native Fabric components.
- **`react-native-nitro-modules`**: the generated bindings need 0.32.0 or newer
  and fail to compile against older versions. The package declares it as an
  optional `*` peer, as Nitro recommends for libraries, so the app chooses the
  Nitro version and a pre-release Nitro never gets a second, stable copy
  installed next to it. Install it yourself.
- **`react-native-reanimated`**: when it is missing, cluster bubbles render
  without the fade or glide. `react-native-worklets` is Reanimated's own dependency, not
  this library's; install the version your Reanimated asks for.

## Tested versions

We created new apps, installed version 1.2.0 of this library from npm, and made
Release builds. The Android test with Expo 58 is from 29 December 2026, all
others are from 28 December 2026. The tools were Xcode 27.2 with the iOS
Simulator, and JDK 17 for Android.

- **Builds** means that the app compiled. We did not start it.
- **Runs** means that the app also started and reported clusters. On Android we
  used an emulator without a real Google Maps key, so we did not see the
  clusters on a map there.

| React Native | Expo SDK | `react-native-maps` | Nitro | iOS | Android |
|--------------|----------|---------------------|-------|-----|---------|
| 0.89.1 | Not used | 1.29.11 | 0.37.2 | Builds | Fails in `react-native-maps` ([#6081](https://github.com/react-native-maps/react-native-maps/issues/6081)) |
| 0.88.2 | 58 | 1.29.11 | 0.37.2 | Runs | Runs, with [two R8 rules](./setup/installation.md#expo-58-android-release) |
| 0.85.3 | 56 | 1.27.2 | 0.37.2 | Builds, with static frameworks | Not tested in a new app |
| 0.81.5 | 54 | 1.20.1 | 0.37.2 | Fails with Xcode 27 ([see below](#known-problems-in-other-packages)) | Builds, without Reanimated |
| 0.78.3 | Not used | 1.20.1 | 0.32.0 | Builds with Xcode 27 after two changes ([see below](#known-problems-in-other-packages)) | Builds, without Reanimated |

The first row has the newest stable release of each package on 29 December
2026. The Reanimated versions were 4.9.0 with React Native 0.89.1, 4.3.1 with
0.85.3, and 4.1.7 on iOS with 0.81.5 and 0.78.3. The Expo 58 app did not have
Reanimated. A new app with Expo 56 is not tested on Android, but this
repository's example app used Expo 56 until version 1.3.1, and CI compiled the
library in it for both platforms. The example app now uses Expo 58.

On 30 December 2026 we also ran the end-to-end tests of the example app with the
code of version 1.3.0 and Expo 58: React Native 0.88.2, `react-native-maps`
1.29.11, Nitro 0.37.2 and Reanimated 4.7.1. All 19 pass in Release builds on the
iOS Simulator with Apple Maps, and on a phone with Android 13, Google Maps and
the two R8 rules. On the phone we also checked that the clusters look right on
the map.

Expo SDK 59 is not released yet and we did not test it. Its preview on npm uses
React Native 0.89.1 and `react-native-maps` 1.29.11. That is the pair that fails
on Android in the first row, so expect the same error.

### Known problems in other packages

These problems are not in this library, but you can meet them when you install
it.

- **React Native 0.89 on Android.** `react-native-maps` 1.29.11 does not
  compile. It calls a deprecated React Native method, and its build treats
  warnings as errors
  ([#6081](https://github.com/react-native-maps/react-native-maps/issues/6081)).
  This library compiles with 0.89. Stay on React Native 0.88 until
  `react-native-maps` has a fix.
- **`react-native-maps` 1.20.1 with Xcode 27**, for example on Expo SDK 54. The
  build stops because the resource bundle of `react-native-maps` targets iOS
  11, and Xcode 27 needs 15.0 or newer. Set `IPHONEOS_DEPLOYMENT_TARGET` of the
  pod targets to `15.1`. The usual place is the `post_install` step of your
  `Podfile`. With this change the native code of our Expo 54 app compiled, but
  we did not finish that Release build. In an Expo app, `expo prebuild --clean`
  creates the `Podfile` again and removes your change, so make the change in a
  [config plugin](https://docs.expo.dev/config-plugins/introduction/).
- **React Native 0.78 with Xcode 27.** It needs the change above, and one more:
  its version of the `fmt` library does not compile with the new compiler. Our
  app compiled after we set `FMT_USE_CONSTEVAL` to `0` in
  `ios/Pods/fmt/include/fmt/base.h`. The change is lost when CocoaPods
  installs `fmt` again.
- **Reanimated 4.1.7 on Android**, with React Native 0.81.5 and 0.78.3. Our
  Release builds failed while they compiled Reanimated. The Expo 54 app failed
  in the same way without this library: `libworklets.so` was missing. We do not
  know the cause, and it may be our setup. Reanimated is [optional](./setup/installation.md#reanimated-optional).
- **Dynamic frameworks on iOS.** With Expo 56, `use_frameworks!` with dynamic
  linkage failed in `react-native-maps` 1.27.2 and in Nitro 0.37.2, also without
  this library. Static linkage works.
- **A map across the 180° meridian on Android.** `react-native-maps` reports a
  negative `longitudeDelta` there. If you pass that region back, in the `region`
  prop or to `animateToRegion`, the map can jump to longitude 0°. To avoid it,
  add 360 to a negative `longitudeDelta` first. We saw this on an emulator with
  `react-native-maps` 1.29.11, and 1.27.2 has the same code
  ([#6095](https://github.com/react-native-maps/react-native-maps/issues/6095)).

## Migrate from react-native-map-clustering

Change one import; the props and `<Marker>` children carry over. See
[Migrating from react-native-map-clustering](./migration.md) for the
differences, and for `onRegionChangeComplete` when you come from 3.x.

## Migrate from react-native-clusterer

`useClusterer`, `Clusterer` and `Supercluster` take the same arguments, from
the `/hooks`, `/clusterer` and `/engine` subpaths. Pass `minZoom: 0` and
`maxZoom: 16` to keep react-native-clusterer's zoom range. See
[Migrating from react-native-clusterer](./migration-clusterer.md) for the
differences and what runs on which thread.

## Migrate from use-supercluster

Render your markers as children of the main `MapView`, or pass your points,
region and map size to `useClusterer`. See
[Migrating from use-supercluster](./migration-supercluster.md).

## supercluster parity

The C++ engine reproduces [supercluster](https://github.com/mapbox/supercluster)'s
algorithm feature-for-feature. Checked-in fixtures in
`package/cpp/ClusterEngineCore.test.cpp`, generated from supercluster 8.0.1
and verified in CI, pin it (we have not compared the newest version, 9.1.0, yet):

- **Six seeded cases** of 3,000–8,000 points spread over the world (`extent`
  256, 512 and 1024, `minPoints: 2`): at every zoom from `minZoom` to
  `maxZoom + 1`, where every point stands on its own, the engine must return
  the same number of features and of clusters, group the same points into
  each cluster, and give each cluster the same expansion zoom.
- **The six benchmark datasets** (uniform, a city, blobs, identical points, a
  grid and points across the antimeridian, 5,000 points each) at every zoom
  from 1 to 21, with and without `clusterProperties`: the same checks, plus
  each cluster's centroid and its `sum`, `min` and `max` aggregates.
- **Viewport queries around the antimeridian**, with the bbox written
  unwrapped, wrapped, far outside ±180° and 360° or wider.

Two deliberate differences remain:

- **Precision.** supercluster rounds projected coordinates to `Float32` and
  keeps its KD-trees in a `Float32Array`; the C++ engine keeps them as
  `double`. Centroids are therefore slightly more accurate here (supercluster's
  can be off by up to about 2e-5° of longitude), and on dense data a point near
  the edge of the radius can fall on the other side of it, which changes which
  points share a cluster. On the benchmark's city dataset (5,000 points within
  about 50 km) that happens at 10 of 21 zooms: 64 to 131 points end up in
  another cluster at zooms 7 to 10, where clusters are largest, and 1 to 11
  from zoom 11 up. The sparser datasets differ for one point at one zoom, or
  not at all. The fixtures compare against
  supercluster with that rounding taken out, which the engine matches exactly,
  and list the zooms where stock supercluster differs.
- **Tie-breaking with `minPoints` above 2.** Clustering is a greedy single pass,
  so the order in which equidistant neighbours are visited can decide which of
  two overlapping groups wins. The engine and supercluster walk their KD-trees in
  different orders. With the default `minPoints: 2` this is unobservable.

### Zoom selection

Clustering parity also depends on which zoom a map region is queried at, and the
two upstreams disagree by a whole zoom level. `viewportTileSize` selects which
one you get:

| Entry point | `viewportTileSize` | Matches |
|-------------|--------------------|---------|
| `MapView` (main export) | `256` | react-native-map-clustering |
| `useClusterer`, `Supercluster` | `extent` (`512`) | react-native-clusterer |

`useClusterer` and `Supercluster` accept a `viewportTileSize` option to override
their default; pass `256` to query the same zoom as `MapView`. `MapView` has no
such prop and always uses `256`, as react-native-map-clustering does. See
[`SuperclusterOptions`](./api/types.md#viewport-tile-size).

> Earlier releases normalised the cluster radius incorrectly, clustering at
> roughly half the requested `radius` on the default `extent: 512`, and queried
> `MapView` one zoom level below react-native-map-clustering. The two errors
> largely cancelled at the shipped defaults, so `MapView` looked about right
> while `useClusterer` did not. Both are fixed. If you tuned `radius` against
> the old `/engine` or `/hooks` behaviour, multiply it by `256 / extent` to keep
> the previous clustering: halve it at the default `extent: 512`, keep it at
> `256`, quarter it at `1024`.

> Earlier releases also clamped every query to `maxZoom`, so `/engine` and
> `/hooks` never returned unclustered points: points closer than the cluster
> radius at `maxZoom` stayed clustered however far the map zoomed in. As in
> supercluster and react-native-clusterer, a query above `maxZoom` now returns
> every point on its own (see [Above `maxZoom`](./api/engine.md#above-maxzoom)).
> `MapView` is unchanged: it stops at `maxZoom` and spiderfies those clusters.
