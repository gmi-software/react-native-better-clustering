<div align="center">

<a href="https://gmi.software/open-source?utm_source=github&utm_medium=opensource&utm_campaign=react-native-better-clustering&utm_content=readme-banner">
  <img src="./docs/static/img/readme-banner.png" alt="React Native Better Clustering: marker clustering for react-native-maps, by GMI Software" width="100%" />
</a>

**Does react-native-map-clustering freeze your map with thousands of markers? Change one import.**

`react-native-better-clustering` groups nearby `react-native-maps` markers into clusters. It is a drop-in replacement for **[react-native-map-clustering](https://github.com/tomekvenits/react-native-map-clustering)**: you keep `react-native-maps`, your `<Marker>` children and your props. The cluster index is built in C++ on a background thread, through **[Nitro](https://nitro.margelo.com/)**, and not in JavaScript on the JS thread.

[![npm version](https://img.shields.io/npm/v/react-native-better-clustering.svg)](https://www.npmjs.com/package/react-native-better-clustering)
[![npm downloads](https://img.shields.io/npm/dw/react-native-better-clustering.svg)](https://www.npmjs.com/package/react-native-better-clustering)
[![New Architecture](https://img.shields.io/badge/New_Architecture-required-0F52FF.svg)](https://reactnative.dev/architecture/landing-page)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/gmi-software/react-native-better-clustering/actions/workflows/ci.yml/badge.svg)](https://github.com/gmi-software/react-native-better-clustering/actions/workflows/ci.yml)

[Installation](#installation) • [Quick start](#quick-start) • [Features](#features) • [Performance](#performance) • [Migration](#migration) • [Documentation](#documentation) • [Limitations](#compatibility-and-limitations) • [Example app](#example-app)

</div>

<div align="center">
  <img src="./docs/static/img/montage.gif" alt="Four recordings of the same app, with react-native-better-clustering 1.1.0 on the left and react-native-map-clustering 4.0.0 on the right: a map with 100,000 places opens, the user pans and zooms it, the user filters the places, and 500 vehicles move every second. On the left, the map is up to date first in every scene" width="540" />
  <br />
  <sub>Version 1.1.0 and react-native-map-clustering 4.0.0 in the same app, on the iOS Simulator, October 2026. Played at 1.5× or 2× speed. The times in the picture were read from these recordings, so they are not benchmark results: see <a href="#performance">Performance</a>.</sub>
</div>

## Installation

You need React Native **0.78+** with the **New Architecture**, `react-native-maps` 1.20.1+ and `react-native-nitro-modules` 0.32.0+.

```sh
# Expo, with a development build
npx expo install react-native-better-clustering react-native-nitro-modules react-native-maps

# Without Expo
npm install react-native-better-clustering react-native-nitro-modules react-native-maps
```

**Set a Google Maps key for Android.** Without one, the app crashes when a map mounts. With Expo SDK 55+, pass it to the config plugin of `react-native-maps` in `app.json`. The key goes somewhere else on [older SDKs](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation#expo) and [without Expo](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation#android-google-maps-key-bare-rn). iOS uses Apple Maps and needs no key.

```json
{
  "expo": {
    "plugins": [
      ["react-native-maps", { "androidGoogleMapsApiKey": "YOUR_GOOGLE_MAPS_API_KEY" }]
    ]
  }
}
```

**Rebuild the native app.** Expo Go does not work, because this library has native code.

```sh
# Expo. --clean generates ios/ and android/ again, so changes made there by hand are lost
npx expo prebuild --clean
npx expo run:ios             # or run:android

# Without Expo
cd ios && pod install && cd ..
npx react-native run-ios     # or run-android
```

[Reanimated](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation#reanimated-optional) 4.1+ is optional. With it, the cluster bubbles fade and glide on zoom.

This README marks what needs version 1.3.0 with `(1.3.0+)`. The npm badge above shows the newest release.

## Quick start

A complete `App.tsx`:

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
      onClusterPress={(cluster, markers) => {
        console.log(cluster.properties.point_count, markers.length)
      }}
    >
      {places.map(({ id, latitude, longitude }) => (
        <Marker key={id} coordinate={{ latitude, longitude }} />
      ))}
    </MapView>
  )
}
```

On most phones, held upright, the three places in the centre of Warsaw become one bubble, and the other two stay markers. Press the bubble, and the map zooms in to its places.

Give each `Marker` a stable `key`, not the array index. `<Marker cluster={false} … />` keeps a marker out of the clusters.

## Features

- **[Your own bubbles](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#custom-cluster-ui)** with `renderCluster`. [`getLeaves`](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#use-the-markers-in-a-cluster) gives it the markers in the cluster, for example to choose a color (1.3.0+). Return `null` to hide a cluster and its markers (1.3.0+).
- **[Live data](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#live-updates).** The previous markers stay on the map while a new index builds. With the default `minPoints`, only the clusters around the changed markers are computed again when a few markers change.
- **[Markers at one address](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#markers-at-the-same-location).** Up to 50 markers that zooming cannot separate spread into a spiral.
- **[Zoom only until the cluster splits](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview#clustering-props)** after a press, with `clusterPressZoom="split"` (1.3.0+). The default fits all markers of the cluster.
- **[Your own map screen](https://gmi-software.github.io/react-native-better-clustering/docs/api/hooks).** `useClusterer` returns the points and clusters, and you render them. It can also give each cluster the sum, minimum or maximum of a number.

## Performance

50,000 markers on a mid-range Android phone, in the same app with the same bubble:

| | map-clustering 4.0.0 | better-clustering, before 1.2.0 |
| --- | ---: | ---: |
| First markers rendered | 5.5 s | **1.1 s** |
| Longest JS freeze while the map opens | 5.2 s | **0.58 s** |
| JS blocked by 10 renders with new marker elements | 53 s | **1.2 s** |
| Average age of the positions while 20 vehicles move | 2.8 s | **0.44 s** |

Realme 8 Pro (Snapdragon 720G, Android 13), Google Maps, Release builds, medians of 3 runs, 2 November 2026. This library was a build of `main` between 1.1.0 and 1.2.0 (`db677a7`). [All results](./example/bench/results/android-phone-2026-11-02/README.md), [method](./example/bench/README.md). "Blocked" adds up the part over 50 ms of every gap between two JS frames.

react-native-map-clustering builds its index on the JS thread, and builds it again when the children change. If you keep the same children between renders, for example with `useMemo`, it does not rebuild, and the third row does not apply.

**It is not faster everywhere:**

- **While the map zooms,** react-native-map-clustering blocked the UI thread for less time: 1.8 s against 3.3 s. It changes the clusters only when the map stops, and this library also changes them on the way. Pass `clusterUpdateIntervalMs={0}` to wait too. [This run](./example/bench/results/android-phone-2026-12-28/README.md) is from 28 December 2026, with the same phone, 50,000 markers and one bubble for both. The build was `main` after 1.2.0 (`6674068`) with a benchmark patch, not a release.
- **After a cluster press,** both were about equal in that December run: the map reported that it had stopped after 0.54 s, against 0.53 s. With the default bubble of this library, which is animated, it took 1.06 s.
- **With 10,000 markers** the difference is smaller. In the November run, the first markers came after 0.78 s against 1.1 s.
- **Drawing is the limit in both.** `react-native-maps` mounts a native annotation for every visible marker and bubble, and a zoom that replaces hundreds of them stutters. [Slower phones](https://gmi-software.github.io/react-native-better-clustering/docs/performance#slower-phones) lists the props that help.

## Migration

### From react-native-map-clustering

[Install](#installation) this library, then change one import:

```diff
- import MapView from 'react-native-map-clustering'
+ import MapView from 'react-native-better-clustering'
  import { Marker } from 'react-native-maps'
```

Your markers, clustering props and `react-native-maps` props carry over. The differences you are most likely to meet:

- Bubbles are blue. Pass `clusterColor="#00B386"` to keep the green ones.
- `style` applies to a `View` around the map, so `padding` makes the map smaller.
- Type the map ref with the map of `react-native-maps`: `useRef<RNMapView>(null)`, after `import type RNMapView from 'react-native-maps'`. The `MapView` of this package works as that type too (1.3.0+).
- Read `superClusterRef` in event handlers, not in `renderCluster`. There it is `null` or belongs to the previous markers. Use `getLeaves` of the cluster instead (1.3.0+).
- If you come from 3.x, `onRegionChangeComplete` now receives `(region, details, markers)`, as in 4.x.

The [migration guide](https://gmi-software.github.io/react-native-better-clustering/docs/migration) lists every difference, and the [problems of 4.0.0](https://gmi-software.github.io/react-native-better-clustering/docs/migration#known-fixes-over-react-native-map-clustering) that you leave behind.

### From react-native-clusterer or use-supercluster

`useClusterer` takes its arguments in the same order as the hook of react-native-clusterer:

```diff
- import { useClusterer } from 'react-native-clusterer'
+ import { useClusterer } from 'react-native-better-clustering/hooks'
```

- Pass `{ minZoom: 0, maxZoom: 16 }` to keep your clusters. The defaults here are 1 and 20.
- The hook returns `[]` until its first index is ready. react-native-clusterer has clusters on the first render.
- Keep your points in `useMemo` or state. In 1.2.0, a new array in every render ends in "Too many re-renders".
- Points typed as `Feature<Point, P>` from the `geojson` package work without a cast (1.3.0+). In 1.2.0, make them with `coordsToGeoJSONFeature` from `react-native-better-clustering/geojson`.

Guides: [react-native-clusterer](https://gmi-software.github.io/react-native-better-clustering/docs/migration-clusterer), [use-supercluster](https://gmi-software.github.io/react-native-better-clustering/docs/migration-supercluster). Both show measurements of the hooks.

### When to choose something else

- **You need Expo Go or the old architecture.** react-native-map-clustering has no native code of its own.
- **You cluster on the web, or need `getTile` or your own `reduce` function.** Use supercluster or use-supercluster.
- **You can replace `react-native-maps`.** [react-native-better-maps](https://github.com/gmi-software/react-native-better-maps) takes the markers as data, without a React view for each one, and has clustering built in.

## Documentation

| Page | What is in it |
| --- | --- |
| [Platform setup](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation) | Expo and bare React Native, Google Maps keys, Reanimated |
| [MapView](https://gmi-software.github.io/react-native-better-clustering/docs/api/mapview) | Every prop and callback, custom bubbles, live updates, accessibility |
| [Hooks](https://gmi-software.github.io/react-native-better-clustering/docs/api/hooks), [`Clusterer`](https://gmi-software.github.io/react-native-better-clustering/docs/api/clusterer), [engine](https://gmi-software.github.io/react-native-better-clustering/docs/api/engine), [types](https://gmi-software.github.io/react-native-better-clustering/docs/api/types) | Clustering for your own map screen |
| [Performance](https://gmi-software.github.io/react-native-better-clustering/docs/performance) | What runs on which thread, and the benchmarks |
| [Compatibility](https://gmi-software.github.io/react-native-better-clustering/docs/compatibility) | Versions, and how the clusters compare with supercluster |
| [Troubleshooting](https://gmi-software.github.io/react-native-better-clustering/docs/troubleshooting) | Blank maps, build errors, flickering markers |

## Compatibility and limitations

- **Only iOS and Android, only the New Architecture.** No web and no Expo Go. Android needs a Google Maps key.
- **Tested versions.** In December 2026 we built new apps with version 1.2.0 and React Native 0.78 to 0.89. Some builds failed or needed a workaround, because of problems in other packages. We started only the app with 0.88, on a simulator and an emulator: see the [table](https://gmi-software.github.io/react-native-better-clustering/docs/compatibility#tested-versions).
- **React Native 0.89 on Android** does not build yet, because of [a react-native-maps bug](https://github.com/react-native-maps/react-native-maps/issues/6081).
- **Expo SDK 58 on Android:** Release builds crash on launch because of [a react-native-maps bug](https://github.com/react-native-maps/react-native-maps/issues/6044). There is a [workaround](https://gmi-software.github.io/react-native-better-clustering/docs/setup/installation#expo-58-android-release).
- **This library replaces the clustering, not the map.** You can still meet bugs of `react-native-maps` itself, such as markers that stay on an Android map.
- **Screen readers do not say how many markers a cluster has.** `react-native-maps` does not pass the label on ([#6046](https://github.com/react-native-maps/react-native-maps/issues/6046)).
- **The 180° meridian.** Markers on its two sides never join one cluster. In 1.2.0 on Android, all clustered markers disappear while the map crosses it. This is fixed (1.3.0+).
- **There is no Jest mock yet** ([#30](https://github.com/gmi-software/react-native-better-clustering/issues/30)).

## Example app

Scenarios with up to 50,000 markers, and the benchmark: [example README](./example/README.md). You need [Bun](https://bun.sh), and for Android a Google Maps key in `example/app.json`.

```sh
git clone https://github.com/gmi-software/react-native-better-clustering.git
cd react-native-better-clustering && bun install
cd example && bunx expo prebuild
bunx expo run:ios            # or run:android
```

## More from GMI Software

| Library | Description |
| --- | --- |
| [react-native-better-maps](https://github.com/gmi-software/react-native-better-maps) | Apple Maps and Google Maps behind one typed API |
| [react-native-better-pdf](https://github.com/gmi-software/react-native-better-pdf) | PDF viewer using the engines built into iOS and Android |
| [@gmisoftware/react-native-pay](https://github.com/gmi-software/react-native-pay) | Apple Pay and Google Pay in one package |
| [react-native-better-toasts](https://github.com/gmi-software/react-native-better-toasts) | Native toasts for iOS and Android |

[All our public repositories](https://github.com/gmi-software)

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](./CONTRIBUTING.md) has the setup and the checks, and [RELEASING.md](./RELEASING.md) the release process. Report vulnerabilities privately: [SECURITY.md](./SECURITY.md).

## License

MIT, see [LICENSE](./LICENSE). The C++ engine is based on supercluster and kdbush: see the [notices](./package/THIRD_PARTY_NOTICES.md).

---

<div align="center">

Built and maintained by [GMI Software](https://gmi.software/open-source?utm_source=github&utm_medium=opensource&utm_campaign=react-native-better-clustering&utm_content=readme-footer). If it helps your map screen, a ⭐ helps other React Native developers find it.

</div>
