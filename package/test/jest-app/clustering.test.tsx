import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react-native'
import MapView from 'react-native-better-clustering'
import {
  coordsToGeoJSONFeature,
  isClusterFeature,
} from 'react-native-better-clustering/geojson'
import { useClusterer } from 'react-native-better-clustering/hooks'
import { Marker } from 'react-native-maps'

// More than the page's own test covers. Jest runs this file only in the app
// that scripts/verify-jest.mjs creates.

const region = {
  latitude: 52.2,
  longitude: 21,
  latitudeDelta: 0.08,
  longitudeDelta: 0.05,
}

function Screen({ count }: { count: number }) {
  return (
    <MapView testID="map" initialRegion={region}>
      {Array.from({ length: count }, (_, i) => (
        <Marker
          key={i}
          testID={`marker-${i}`}
          coordinate={{ latitude: 52.2 + i * 1e-4, longitude: 21 + i * 1e-4 }}
        />
      ))}
    </MapView>
  )
}

test('zooming in splits a cluster', async () => {
  await render(<Screen count={2} />)
  await screen.findByText('2')

  await fireEvent(
    screen.getByTestId('map'),
    'regionChangeComplete',
    { ...region, latitudeDelta: 0.0006, longitudeDelta: 0.0004 },
    { isGesture: true }
  )

  expect(await screen.findByTestId('marker-0')).toBeTruthy()
  expect(screen.getByTestId('marker-1')).toBeTruthy()
})

test('new markers change the clusters', async () => {
  const { rerender } = await render(<Screen count={2} />)
  await screen.findByText('2')

  await rerender(<Screen count={3} />)

  expect(await screen.findByText('3')).toBeTruthy()
})

test('works with fake timers', async () => {
  jest.useFakeTimers()
  try {
    await render(<Screen count={2} />)
    await act(async () => {})

    expect(screen.getByText('2')).toBeTruthy()
  } finally {
    jest.useRealTimers()
  }
})

test('useClusterer aggregates clusterProperties', async () => {
  const data = [10, 30, 20].map((price, i) =>
    coordsToGeoJSONFeature([21 + i * 1e-4, 52.2], { price })
  )
  const size = { width: 390, height: 844 }
  const options = {
    clusterProperties: [
      { source: 'price', reduce: 'sum' as const, key: 'total' },
      { source: 'price', reduce: 'min' as const, key: 'from' },
      { source: 'price', reduce: 'max' as const, key: 'to' },
    ],
  }
  const { result } = await renderHook(() =>
    useClusterer(data, size, region, options)
  )

  await waitFor(() => expect(result.current[0]).toHaveLength(1))

  const [cluster] = result.current[0]
  expect(isClusterFeature(cluster!)).toBe(true)
  expect(cluster!.properties).toMatchObject({ total: 60, from: 10, to: 30 })
})
