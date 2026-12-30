<div align="center">

<a href="https://gmi.software/open-source?utm_source=github&utm_medium=opensource&utm_campaign=react-native-better-clustering&utm_content=readme-banner">
  <img src="./docs/static/img/readme-banner.png" alt="React Native Better Clustering: marker clustering for react-native-maps. The index is built in C++, off the JS thread. By GMI Software" width="100%" />
</a>

**Does your `react-native-maps` screen freeze with thousands of markers? Change one import.**

`react-native-better-clustering` is a `MapView` that groups nearby markers into clusters. You keep your `<Marker>` children and your props. The cluster index is built in C++ on a background thread, through **[Nitro](https://nitro.margelo.com/)**, not on the JS thread. It is a drop-in replacement for **[react-native-map-clustering](https://github.com/tomekvenits/react-native-map-clustering)**.

[![npm version](https://img.shields.io/npm/v/react-native-better-clustering.svg)](https://www.npmjs.com/package/react-native-better-clustering)
[![npm downloads](https://img.shields.io/npm/dw/react-native-better-clustering.svg)](https://www.npmjs.com/package/react-native-better-clustering)
[![GitHub stars](https://img.shields.io/github/stars/gmi-software/react-native-better-clustering?style=flat)](https://github.com/gmi-software/react-native-better-clustering/stargazers)
[![New Architecture](https://img.shields.io/badge/New_Architecture-required-0F52FF.svg)](https://reactnative.dev/architecture/landing-page)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/gmi-software/react-native-better-clustering/actions/workflows/ci.yml/badge.svg)](https://github.com/gmi-software/react-native-better-clustering/actions/workflows/ci.yml)

[Why](#why) • [Quick start](#quick-start) • [Migration](#migration) • [Features](#features) • [Documentation](#documentation) • [Example app](#example-app)

</div>

<div align="center">
  <img src="./docs/static/img/comparison.gif" alt="Two phones play the same script in the same app, react-native-better-clustering on the left and react-native-map-clustering 4.0.0 on the right. A map with 100,000 places opens: its markers are there after 0.7 s on the left and after 2.9 s on the right. Three taps on the filters: the left map follows each within 0.4 s, the right one in 0.7 to 2.5 s. 24 couriers move: in 5.5 s the left map draws them 21 times, the right one twice" width="540" />
  <br />
  <sub>A build of <code>main</code> before 1.3.0 (<code>628b698</code>) and react-native-map-clustering 4.0.0 in the same app, which plays the same script with 100,000 places. iOS Simulator, 30 December 2026, in real time. Each scene starts at the same step of the script on both phones. The waits between the scenes are cut, and each scene ends on a still. The times and counts were read from the recordings. They are not benchmark results: see <a href="#why">Why</a>.</sub>
</div>

## Why

react-native-map-clustering builds its cluster index in JavaScript, on the JS thread. Until the first markers appear, no touch, timer or state update runs. It builds the index again on each re-render that gives the map new marker elements.

Here the build runs on a background thread. The previous markers stay on the map until the new clusters are ready, and a re-render with the same markers builds nothing.

50,000 markers on a mid-range Android phone, in the same app with the same bubble:

| | map-clustering 4.0.0 | better-clustering, before 1.3.0 |
| --- | ---: | ---: |
| First markers rendered | 5.4 s | **1.0 s** |
| Longest JS freeze while the map opens | 5.2 s | **0.55 s** |
| JS blocked by 10 renders with new marker elements | 53 s | **1.0 s** |
| Average age of the positions while 20 vehicles move | 2.8 s | **0.18 s** |

<sub>Realme 8 Pro (Snapdragon 720G), Release builds, medians of 3 runs, 30 December 2026, with a build of `main` before 1.3.0 (`628b698`). "Blocked" adds up the part over 50 ms of every gap between two frames. The age is timed when React hands a position to the map, which draws it later. The third row does not apply if you keep the same children, for example with `useMemo`. [All results](./example/bench/results/android-phone-2026-12-30-benchmark/README.md), [method](./example/bench/README.md).</sub>

Zooming over a country with the same phone, markers and bubble, with the defaults of 1.3.0:

| | map-clustering 4.0.0 | better-clustering, 1.3.0 defaults |
| --- | ---: | ---: |
| Map blocked, four zooms added up | 6.6 s | **3.1 s** |
| Longest freeze | 3.0 s | **0.8 s** |

<sub>Medians of 3 runs, 30 December 2026, a build after 1.2.0. With the default bubble of each library, the longest freezes are again 3.0 s and 0.8 s. The added-up times are too close to call: 6.7 s against 5.6 s, with runs that overlap. [Zoom results](./example/bench/results/android-phone-2026-12-30/README.md).</sub>

**It is not faster everywhere:**

- **Zooming in 1.2.0.** Its map froze for longer than with react-native-map-clustering, which changes the clusters only when the map stops. There, `clusterUpdateIntervalMs={0}` does the same.
- **Pressing a cluster.** Until the map stopped, both took about 0.5 s with the same bubble. With its default, animated bubble, this library needed 1.06 s.
- **10,000 markers.** The difference is smaller: first markers after 0.69 s against 1.04 s.
- **Drawing is the limit in both.** A zoom is not smooth when it replaces hundreds of markers. [These props help](https://gmi-software.github.io/react-native-better-clustering/docs/performance#slower-phones).

<sub>Press and zooming in 1.2.0: [28 December 2026](./example/bench/results/android-phone-2026-12-28/README.md), same phone, 50,000 markers, a patched build of `main` after 1.2.0, not a release.</sub>

## Quick start

You need React Native **0.78+** ([tested versions](https://gmi-software.github.io/react-native-better-clustering/docs/compatibility#tested-versions)) with the **New Architecture**, `react-native-maps` 1.20.1+ and `react-native-nitro-modules` 0.32.0+. On Android, use React Native 0.88 or older for now ([why](#compatibility-and-limitations)).

```sh
npx expo install react-native-better-clustering react-native-nitro-modules react-native-maps
```

**Set a Google Maps key for Android.** Without one, the app crashes when a map mounts. [Get a key](https://developers.google.com/maps/documentation/android-sdk/get-api-key), then add this entry to `plugins` in your `app.json` (Expo SDK 55+):

```json
["react-native-maps", { "androidGoogleMapsApiKey": "YOUR_GOOGLE_MAPS_API_KEY" }]
```

Apple Maps on iOS needs no key. Then rebuild the native app:

```sh
npx expo prebuild --clean    # removes manual changes in ios/ and android/
npx expo run:ios             # or run:android
```

<details>
<summary>Without Expo, older Expo SDKs, Reanimated</summary>

```sh
npm install react-native-better-clustering react-native-nitro-modules react-native-maps
cd ios && pod install && cd ..
npx react-native run-ios     # or run-android
```

- The Google Maps key [without Expo](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation#android-google-maps-key-bare-rn) and on [older Expo SDKs](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation#expo).
- With [Reanimated](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation#reanimated-optional) 4.1+ (optional), the cluster bubbles fade and glide on zoom.

</details>

A complete screen, for `App.tsx`, or for `src/app/index.tsx` with Expo Router:

```tsx
import MapView from 'react-native-better-clustering'
import { Marker } from 'react-native-maps'

const places = [
  { id: 'old-town', latitude: 52.2497, longitude: 21.0122 },
  { id: 'royal-castle', latitude: 52.248, longitude: 21.0153 },
  { id: 'palace-of-culture', latitude: 52.2318, longitude: 21.006 },
  { id: 'lazienki-park', latitude: 52.2148, longitude: 21.0355 },
  { id: 'wilanow-palace', latitude: 52.1651, longitude: 21.0905 },
]

export default function App() {
  return (
    <MapView
      style={{ flex: 1 }}
      initialRegion={{
        latitude: 52.21,
        longitude: 21.04,
        latitudeDelta: 0.35,
        longitudeDelta: 0.35,
      }}
    >
      {places.map(({ id, latitude, longitude }) => (
        <Marker key={id} coordinate={{ latitude, longitude }} />
      ))}
    </MapView>
  )
}
```

On most phones in portrait mode, three places become one bubble. Press it, and the map zooms in to them.

Give each `Marker` a stable `key`, not the array index. `<Marker cluster={false} … />` keeps a marker out of the clusters.

## Migration

[Install](#quick-start) this library, then change one import:

```diff
- import MapView from 'react-native-map-clustering' // or from 'react-native-maps'
+ import MapView from 'react-native-better-clustering'
  import { Marker } from 'react-native-maps'
```

Your markers and props work as before. The most common differences from react-native-map-clustering:

- Bubbles are blue. Pass `clusterColor="#00B386"` to keep the green ones.
- Type the map ref with the `MapView` type of `react-native-maps`. The `MapView` of this library works too (1.3.0+).
- Do not read `superClusterRef` in `renderCluster`: it is `null` or old there. Use `getLeaves` (1.3.0+).

The [migration guide](https://gmi-software.github.io/react-native-better-clustering/docs/migration) lists every difference, also for 3.x. There are also guides for [react-native-clusterer](https://gmi-software.github.io/react-native-better-clustering/docs/migration-clusterer) and [use-supercluster](https://gmi-software.github.io/react-native-better-clustering/docs/migration-supercluster).

## Features

`(1.3.0+)` marks what needs version 1.3.0. If the npm badge above shows an older one, it is not released yet.

- **[Your own bubbles](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#custom-cluster-ui)** with `renderCluster`. It can [read the markers in the cluster](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#use-the-markers-in-a-cluster) with `getLeaves` (1.3.0+), or return `null` to hide them (1.3.0+).
- **[Live data](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#live-updates).** The previous markers stay on the map while the new clusters are built.
- **[Markers at one address](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#markers-at-the-same-location).** Up to 50 of them spread into a spiral.
- **[Adapts to the phone](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#updates-while-the-map-moves)** (1.3.0+). Clusters change while you zoom. Where drawing them is too slow for the phone, they wait until the map stops.
- **[Shorter zoom](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#clustering-props)** after a press, only until the cluster splits: `clusterPressZoom="split"` (1.3.0+).
- **[Your own map screen](https://gmi-software.github.io/react-native-better-clustering/docs/api/hooks).** `useClusterer` returns the points and clusters, and you render them.

## Documentation

| Page | What is in it |
| --- | --- |
| [Platform setup](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation) | Expo, bare React Native, Google Maps keys |
| [MapView](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview) | Every prop, custom bubbles, accessibility |
| [Hooks](https://gmi-software.github.io/react-native-better-clustering/docs/api/hooks), [`Clusterer`](https://gmi-software.github.io/react-native-better-clustering/docs/api/clusterer), [engine](https://gmi-software.github.io/react-native-better-clustering/docs/api/engine), [types](https://gmi-software.github.io/react-native-better-clustering/docs/api/types) | Clustering for your own map screen |
| [Performance](https://gmi-software.github.io/react-native-better-clustering/docs/performance) | What runs on which thread, benchmarks |
| [Compatibility](https://gmi-software.github.io/react-native-better-clustering/docs/compatibility) | Versions, supercluster parity |
| [Testing with Jest](https://gmi-software.github.io/react-native-better-clustering/docs/testing) | A mock of the native engine for your tests |
| [Troubleshooting](https://gmi-software.github.io/react-native-better-clustering/docs/troubleshooting) | Blank maps, build errors, flicker |

## Compatibility and limitations

- **Only iOS and Android, only the New Architecture.** No web and no Expo Go. For Expo Go or the old architecture, use react-native-map-clustering.
- **Tested versions.** We built apps with version 1.2.0 and React Native 0.78 to 0.89, and started only the one with 0.88. Some builds failed or needed a workaround: [table](https://gmi-software.github.io/react-native-better-clustering/docs/compatibility#tested-versions).
- **Bugs in `react-native-maps` on Android.** React Native 0.89 [does not build](https://github.com/react-native-maps/react-native-maps/issues/6081). With Expo SDK 58, Release builds [crash on launch](https://github.com/react-native-maps/react-native-maps/issues/6044): use the [workaround](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation#expo-58-android-release).
- **Screen readers** do not say how many markers a cluster has ([#6046](https://github.com/react-native-maps/react-native-maps/issues/6046)).
- **The 180° meridian.** Markers on its two sides never join one cluster. In 1.2.0 on Android, all clustered markers disappear while the map crosses it. The fix needs 1.3.0+.
- **Jest:** tests that render `MapView` need the [mock from `/jest`](https://gmi-software.github.io/react-native-better-clustering/docs/testing) (1.3.0+).

## Example app

A places map with 50,000 markers, filters and couriers that move, which also runs on react-native-map-clustering. Then the scenarios of the end-to-end tests, and the benchmark. [How to run it](./example/README.md#running-it).

## Built by GMI Software

[GMI Software](https://gmi.software/?utm_source=github&utm_medium=opensource&utm_campaign=react-native-better-clustering&utm_content=readme-about) is a software house from Gdańsk, Poland. We build mobile apps with React Native and Expo, and publish the libraries we write on the way.

**Do you need help with maps, performance or the New Architecture in your app?** [Talk to us](https://gmi.software/contact?utm_source=github&utm_medium=opensource&utm_campaign=react-native-better-clustering&utm_content=readme-cta), or read about [React Native at GMI](https://gmi.software/technologies/react-native?utm_source=github&utm_medium=opensource&utm_campaign=react-native-better-clustering&utm_content=readme-react-native).

| Library | What it does |
| --- | --- |
| [react-native-better-maps](https://github.com/gmi-software/react-native-better-maps) | Apple Maps and Google Maps behind one typed API |
| [react-native-better-pdf](https://github.com/gmi-software/react-native-better-pdf) | PDF viewer using the engines built into iOS and Android |
| [@gmisoftware/react-native-pay](https://github.com/gmi-software/react-native-pay) | Apple Pay and Google Pay in one package |
| [react-native-better-toasts](https://github.com/gmi-software/react-native-better-toasts) | Native toasts for iOS and Android |

[All our open source](https://gmi.software/open-source?utm_source=github&utm_medium=opensource&utm_campaign=react-native-better-clustering&utm_content=readme-libraries) • [GitHub](https://github.com/gmi-software)

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Report vulnerabilities privately: [SECURITY.md](./SECURITY.md).

## License

MIT, see [LICENSE](./LICENSE). The C++ engine is based on supercluster and kdbush: see the [notices](./package/THIRD_PARTY_NOTICES.md).

The map in the banner: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

---

<div align="center">

Built and maintained by [GMI Software](https://gmi.software/open-source?utm_source=github&utm_medium=opensource&utm_campaign=react-native-better-clustering&utm_content=readme-footer). If it helps you, a ⭐ helps others find it.

</div>
