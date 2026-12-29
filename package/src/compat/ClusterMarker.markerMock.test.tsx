import { expect, it, mock } from 'bun:test'
import { render } from '@testing-library/react'
import React from 'react'

import type { ClusterFeature } from '../geojson/types'

mock.module('react-native', () => ({
  Platform: { select: (options: Record<string, unknown>) => options.default },
  StyleSheet: { create: (styles: unknown) => styles },
  Text: 'rn-text',
  View: 'rn-view',
}))

mock.module('react-native-reanimated', () => {
  throw new Error("Cannot find module 'react-native-reanimated'")
})

// How apps mock react-native-maps in their own tests: a `Marker` that is a
// host component, whose ref has no `redraw`.
mock.module('react-native-maps', () => ({ Marker: 'rn-marker' }))

const { default: ClusterMarker } = await import('./ClusterMarker')

const withCount = (count: number): ClusterFeature => ({
  type: 'Feature',
  id: 'cluster-1',
  geometry: { type: 'Point', coordinates: [-122.42, 37.78] },
  properties: {
    cluster: true,
    cluster_id: 1,
    point_count: count,
    point_count_abbreviated: String(count),
    getExpansionRegion: () => ({
      latitude: 37.78,
      longitude: -122.42,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    }),
  },
})

it('updates its count when a mocked Marker has no redraw method', () => {
  const props = {
    onPress: () => {},
    clusterColor: '#00B386',
    clusterTextColor: '#FFFFFF',
  }
  const { queryByText, rerender } = render(
    <ClusterMarker {...props} feature={withCount(12)} />
  )

  rerender(<ClusterMarker {...props} feature={withCount(7)} />)

  expect(queryByText('7')).not.toBeNull()
})
