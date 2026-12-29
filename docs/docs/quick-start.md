---
id: quick-start
title: Quick Start
sidebar_position: 2
---

# Quick Start

## Requirements

- React Native **0.78+** with the **New Architecture** enabled. `react-native-maps`
  does not build with 0.89 on Android yet, see
  [Tested versions](./compatibility.md#tested-versions).
- `react-native-nitro-modules` 0.32.0 or newer (required).
- `react-native-maps` 1.20.1 or newer (required).
- `react-native-reanimated` 4.1 or a later 4.x (optional): fades and glides
  the cluster bubbles on zoom.

## Install

```bash
npm install react-native-better-clustering react-native-nitro-modules react-native-maps
cd ios && pod install
```

Expo requires a [development build](https://docs.expo.dev/develop/development-builds/introduction/):

```bash
npx expo install react-native-better-clustering react-native-nitro-modules react-native-maps
```

See [Platform Setup](./setup/installation.md) for `react-native-maps` plugin config
and the optional Reanimated animation.

## Clustered map

```tsx
import MapView from 'react-native-better-clustering'
import { Marker } from 'react-native-maps'

const points = [
  { id: '1', latitude: 52.23, longitude: 21.01 },
  { id: '2', latitude: 52.24, longitude: 21.02 },
]

export function MapScreen() {
  return (
    <MapView
      style={{ flex: 1 }}
      initialRegion={{
        latitude: 52.0,
        longitude: 19.0,
        latitudeDelta: 8,
        longitudeDelta: 8,
      }}
      radius={50}
      minPoints={2}
      clusterColor="#0F52FF"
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
  )
}
```

## Migrating from react-native-map-clustering

Change one import; props and `<Marker>` children carry over:

```diff
- import MapView from 'react-native-map-clustering'
+ import MapView from 'react-native-better-clustering'
```

Coming from 3.x? `onRegionChangeComplete` receives `(region, details, markers)`,
as in 4.x, not `(region, markers)`. See
[Migrating from react-native-map-clustering](./migration.md) for that and the
other differences.

## Custom map stack

If you render your own `react-native-maps` `MapView` and only need cluster
computation, use `useClusterer` from `/hooks`:

```tsx
import { useMemo, useState } from 'react'
import MapView, { Marker } from 'react-native-maps'
import { useClusterer } from 'react-native-better-clustering/hooks'
import {
  coordsToGeoJSONFeature,
  isClusterFeature,
} from 'react-native-better-clustering/geojson'
```

See [Hooks API](./api/hooks.md).
