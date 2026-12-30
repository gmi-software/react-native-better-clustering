---
id: testing
title: Testing with Jest
sidebar_position: 6
---

# Testing with Jest

Jest runs without native code, so a test that renders the clustered `MapView`
needs a mock of the C++ engine. The library ships one (1.3.0+) in
`react-native-better-clustering/jest`. Only the engine is replaced. `MapView`,
`useClusterer` and `Supercluster` are the real code, so your test sees real
clusters.

## Set up

Add a setup file to your Jest config.

With Expo and `jest-expo`:

```js title="jest.config.js (Expo)"
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['./jest.setup.js'],
}
```

With bare React Native, Jest must also transform the libraries that ship their
source. The preset transforms only `react-native` itself:

```js title="jest.config.js (bare React Native)"
module.exports = {
  // 'react-native' before React Native 0.85.
  preset: '@react-native/jest-preset',
  setupFiles: ['./jest.setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native(-.*)?|@react-native(-community)?)/)',
  ],
}
```

Then mock Nitro and `react-native-maps`. If your app already has a mock of
`react-native-maps`, keep yours and copy only the first part:

```js title="jest.setup.js"
jest.mock('react-native-nitro-modules', () =>
  require('react-native-better-clustering/jest').createNitroModulesMock()
)

jest.mock('react-native-maps', () => {
  const React = require('react')
  const { View } = require('react-native')

  // Each map component is a View with the same props.
  const mockComponent = (methods) =>
    React.forwardRef(({ children, ...props }, ref) => {
      React.useImperativeHandle(ref, () => methods)
      return React.createElement(View, props, children)
    })

  return {
    __esModule: true,
    default: mockComponent({
      animateToRegion: jest.fn(),
      fitToCoordinates: jest.fn(),
    }),
    Marker: mockComponent({ redraw: jest.fn() }),
    Polyline: mockComponent({}),
  }
})
```

The clustered `MapView` calls the three methods above.

## Write a test

The index builds asynchronously, as in the app. Wait for the first cluster with
`findBy…`. Before that, the map has no markers.

```tsx title="MapScreen.test.tsx"
import { fireEvent, render, screen } from '@testing-library/react-native'
import MapView from 'react-native-better-clustering'
import { Marker } from 'react-native-maps'

const region = {
  latitude: 52.2,
  longitude: 21,
  latitudeDelta: 0.08,
  longitudeDelta: 0.05,
}

test('shows two close markers as one cluster', async () => {
  const onClusterPress = jest.fn()
  await render(
    <MapView initialRegion={region} onClusterPress={onClusterPress}>
      <Marker testID="a" coordinate={{ latitude: 52.2, longitude: 21 }} />
      <Marker testID="b" coordinate={{ latitude: 52.2001, longitude: 21.0001 }} />
      <Marker testID="far" coordinate={{ latitude: 52.2, longitude: 21.02 }} />
    </MapView>
  )

  const cluster = await screen.findByLabelText('Cluster of 2 markers')
  expect(screen.getByTestId('far')).toBeTruthy()
  expect(screen.queryByTestId('a')).toBeNull()

  await fireEvent.press(cluster)
  expect(onClusterPress).toHaveBeenCalled()
})
```

To move the map, call its handler. Give the map a `testID` first:

```tsx
fireEvent(
  screen.getByTestId('map'),
  'regionChangeComplete',
  { ...region, latitudeDelta: 0.0006, longitudeDelta: 0.0004 },
  { isGesture: true }
)
```

The mock also works with Jest's fake timers.

## Other Nitro libraries in your app

All Nitro libraries share one mock of `react-native-nitro-modules`. Pass a
function for each HybridObject that the others create:

```js
jest.mock('react-native-nitro-modules', () =>
  require('react-native-better-clustering/jest').createNitroModulesMock({
    Storage: () => ({ get: jest.fn(), set: jest.fn() }),
  })
)
```

For any other name, `createHybridObject` throws an error with that name in it.

## Limits

- **The mock clusters with [supercluster](https://github.com/mapbox/supercluster),
  not with the C++ engine.** On dense data a point near the edge of the radius
  can be in another cluster than on a device, see
  [supercluster parity](./compatibility.md#supercluster-parity). Keep test points
  clearly close together or clearly apart.
- **Do not compare cluster ids or the order of clusters.** They differ from the
  native engine's.
- **`createClusterEngine()` does not check its options** in the mock.
  `MapView`, `useClusterer` and `Supercluster` do.
- **A warning about the fade.** Without a mock of Reanimated, the library warns
  once per test file that bubbles appear without a fade, also when your app has
  Reanimated. The clusters are the same. To remove the warning, set up
  [Reanimated's own mock](https://docs.swmansion.com/react-native-reanimated/docs/guides/testing/).
