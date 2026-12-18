---
id: intro
title: Introduction
sidebar_position: 1
slug: /intro
---

# React Native Better Clustering

`react-native-better-clustering` is a drop-in replacement for
**[react-native-map-clustering](https://github.com/tomekvenits/react-native-map-clustering)**:
same `MapView` + `<Marker>` API, with a **C++ supercluster engine** via
[Nitro Modules](https://nitro.margelo.com) instead of supercluster in JavaScript.

## Which map library fits your screen?

- **Keep `react-native-maps` and your existing markers.** Use Better Clustering
  to group nearby points. If your screen already manages its own `MapView`,
  use [`useClusterer`](./api/hooks.md) to get the clusters and render them yourself.
- **Replace the map component.** If you want to pass marker data directly
  to a native map, Better Maps has built-in clustering. Check the
  [migration guide](https://github.com/gmi-software/react-native-better-maps/blob/main/docs/migrating-from-react-native-maps.md)
  for changes to `initialRegion` and `provider`.

Find both libraries in [gmi.software’s React Native project list](https://github.com/gmi-software).

## Migration

```diff
- import MapView from 'react-native-map-clustering'
+ import MapView from 'react-native-better-clustering'
```

See [Migrating from react-native-map-clustering](./migration.md) for the
differences. Coming from another library? See
[Migrating from react-native-clusterer](./migration-clusterer.md) and
[Migrating from use-supercluster](./migration-supercluster.md).

## Why C++/Nitro?

react-native-map-clustering builds its supercluster index in JavaScript, on
the JS thread, so a large dataset holds up touches and renders while it loads.
`MapView` here builds the index in C++ on a background thread instead, without
changing how you write map screens. Reading the clusters for the visible region
is a synchronous native call from the JS thread, and markers still render
through `react-native-maps`.

## Advanced APIs

Need full control over rendering? Use subpath exports:

- `/hooks`: `useClusterer` when you own the `MapView`
- `/engine`: `Supercluster` class and geometry helpers
- `/geojson`: GeoJSON conversion utilities

## Next steps

- [Quick Start](./quick-start.md): install and render your first clustered map.
- [Platform Setup](./setup/installation.md): peers and prebuild.
- [Migrating from react-native-map-clustering](./migration.md): what differs.
- [Migrating from react-native-clusterer](./migration-clusterer.md) or
  [use-supercluster](./migration-supercluster.md): the hook's arguments, and
  what runs on which thread.
- [MapView API](./api/mapview.md): props, callbacks, and customization.
- [Hooks API](./api/hooks.md): `useClusterer` for custom stacks.
