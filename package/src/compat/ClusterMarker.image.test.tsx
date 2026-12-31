import { beforeEach, describe, expect, it, jest, mock } from 'bun:test'
import { render } from '@testing-library/react'
import React from 'react'

import { fakeReanimated } from '../__tests__/fakes/fakeReanimated'
import type { ClusterFeature } from '../geojson/types'
import type { BubbleLook } from './bubbleImage'

mock.module('react-native', () => ({
  Platform: { select: (options: Record<string, unknown>) => options.android },
  StyleSheet: { create: (styles: unknown) => styles },
  Text: 'rn-text',
  View: 'rn-view',
}))
mock.module('react-native-reanimated', () => fakeReanimated)

const redraw = jest.fn()
const markerProps: Array<Record<string, unknown>> = []
mock.module('react-native-maps', () => ({
  Marker: class Marker extends React.Component<{ children?: React.ReactNode }> {
    redraw = redraw
    render() {
      markerProps.push(this.props)
      return React.createElement('rn-marker', null, this.props.children)
    }
  },
}))

// What the native module does on Android.
const getBubbleImageUri = jest.fn(
  (look: BubbleLook): string | undefined =>
    `file:///bubble/${look.label}/${look.color}`
)
mock.module('./bubbleImage', () => ({ getBubbleImageUri }))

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

const PROPS = {
  onPress: () => {},
  clusterColor: '#00B386',
  clusterTextColor: '#FFFFFF',
}

describe('ClusterMarker with an image', () => {
  beforeEach(() => {
    markerProps.length = 0
    redraw.mockClear()
  })

  it('gives the marker the image and no views', () => {
    const { queryByText } = render(
      <ClusterMarker {...PROPS} feature={withCount(12)} />
    )

    expect(markerProps.at(-1)?.image).toEqual({
      uri: 'file:///bubble/12/#00B386',
    })
    expect(markerProps.at(-1)?.children).toBeNull()
    expect(queryByText('12')).toBeNull()
  })

  it('keeps the anchor, the press and what a screen reader reads', () => {
    const onPress = jest.fn()
    const feature = withCount(1234)
    render(<ClusterMarker {...PROPS} feature={feature} onPress={onPress} />)

    const props = markerProps.at(-1)!
    expect(props).toMatchObject({
      anchor: { x: 0.5, y: 0.5 },
      accessibilityLabel: 'Cluster of 1234 markers',
      accessibilityRole: 'button',
    })
    ;(props.onPress as () => void)()
    expect(onPress).toHaveBeenCalledWith(feature)
  })

  it('fades like a bubble of views', () => {
    render(
      <ClusterMarker {...PROPS} feature={withCount(12)} fadeInDuration={250} />
    )

    expect(markerProps.at(-1)).toMatchObject({
      image: { uri: 'file:///bubble/12/#00B386' },
      animatedProps: { opacity: 0 },
    })
  })

  it('follows a new image with an update that does not have it', () => {
    // What React sends to the native marker: the props that changed.
    const updates = () =>
      markerProps.slice(1).map((props, index) =>
        Object.keys(props).filter((name) => {
          const [now, before] = [props[name], markerProps[index]![name]]
          return JSON.stringify(now) !== JSON.stringify(before)
        })
      )
    const { rerender } = render(
      <ClusterMarker {...PROPS} feature={withCount(12)} fadeInDuration={250} />
    )
    expect(updates()).toEqual([['draggable']])
    expect(markerProps.at(-1)).toMatchObject({
      image: { uri: 'file:///bubble/12/#00B386' },
      draggable: false,
    })

    markerProps.length = 0
    rerender(
      <ClusterMarker {...PROPS} feature={withCount(7)} fadeInDuration={250} />
    )
    expect(markerProps[0]).toMatchObject({
      image: { uri: 'file:///bubble/7/#00B386' },
    })
    expect(markerProps[0]).not.toHaveProperty('draggable')
    expect(updates().at(-1)).toEqual(['draggable'])
  })

  it('sends a bubble of views no second update', () => {
    getBubbleImageUri.mockReturnValueOnce(undefined)
    render(
      <ClusterMarker {...PROPS} feature={withCount(12)} fadeInDuration={250} />
    )

    expect(markerProps).toHaveLength(1)
    expect(markerProps[0]).not.toHaveProperty('draggable')
  })

  it('asks for the look of the views: abbreviated count, sizes and text scale', () => {
    render(
      <ClusterMarker
        {...PROPS}
        clusterFontFamily="Inter"
        feature={withCount(123_000)}
      />
    )

    expect(getBubbleImageUri).toHaveBeenCalledWith({
      label: '123k',
      imageSize: 72,
      haloSize: 66,
      ringSize: 56,
      innerSize: 51,
      color: '#00B386',
      textColor: '#FFFFFF',
      fontFamily: 'Inter',
      fontSize: 18,
      maxTextScale: 1,
      letterSpacing: -0.3,
      haloOpacity: 0.2,
    })
  })

  it('takes a new image when the count or a colour changes, without a redraw', () => {
    const { rerender } = render(
      <ClusterMarker {...PROPS} feature={withCount(12)} />
    )
    rerender(<ClusterMarker {...PROPS} feature={withCount(7)} />)
    expect(markerProps.at(-1)?.image).toEqual({
      uri: 'file:///bubble/7/#00B386',
    })

    rerender(
      <ClusterMarker {...PROPS} clusterColor="#FF0000" feature={withCount(7)} />
    )
    expect(markerProps.at(-1)?.image).toEqual({
      uri: 'file:///bubble/7/#FF0000',
    })
    expect(redraw).not.toHaveBeenCalled()
  })

  it('falls back to views, redrawn once they are there', () => {
    const { queryByText, rerender } = render(
      <ClusterMarker {...PROPS} feature={withCount(12)} />
    )
    getBubbleImageUri.mockReturnValueOnce(undefined)

    rerender(<ClusterMarker {...PROPS} feature={withCount(7)} />)

    expect(markerProps.at(-1)).not.toHaveProperty('image')
    expect(queryByText('7')).not.toBeNull()
    expect(redraw).toHaveBeenCalledTimes(1)
  })
})
