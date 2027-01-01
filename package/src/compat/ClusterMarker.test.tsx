import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  mock,
} from 'bun:test'
import { render } from '@testing-library/react'
import React from 'react'

import { fakeReanimated } from '../__tests__/fakes/fakeReanimated'
import type { ClusterFeature } from '../geojson/types'
import type { ClusterMarkerProps } from './ClusterMarker'

const textProps: Array<Record<string, unknown>> = []
const viewProps: Array<Record<string, unknown>> = []

const platform = {
  OS: 'ios',
  select: (options: Record<string, unknown>) => options.default,
}

// Registered before the module under test is imported (below), so its
// react-native / reanimated / maps imports resolve to these stubs.
mock.module('react-native', () => ({
  Platform: platform,
  StyleSheet: { create: (styles: unknown) => styles },
  Text: (props: { children?: React.ReactNode }) => {
    textProps.push(props)
    return React.createElement('rn-text', null, props.children)
  },
  View: (props: { children?: React.ReactNode }) => {
    viewProps.push(props)
    return React.createElement('rn-view', null, props.children)
  },
}))

const withTiming = jest.fn(fakeReanimated.withTiming)
mock.module('react-native-reanimated', () => ({
  ...fakeReanimated,
  withTiming,
}))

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

const { default: ClusterMarker, areClusterMarkerPropsEqual } =
  await import('./ClusterMarker')

const CLUSTER: ClusterFeature = {
  type: 'Feature',
  id: 'cluster-1',
  geometry: { type: 'Point', coordinates: [-122.42, 37.78] },
  properties: {
    cluster: true,
    cluster_id: 1,
    point_count: 12,
    point_count_abbreviated: '12',
    getExpansionRegion: () => ({
      latitude: 37.78,
      longitude: -122.42,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    }),
  },
}

function baseProps(
  overrides: Partial<ClusterMarkerProps> = {}
): ClusterMarkerProps {
  return {
    feature: CLUSTER,
    onPress: jest.fn(),
    clusterColor: '#00B386',
    clusterTextColor: '#FFFFFF',
    ...overrides,
  }
}

describe('ClusterMarker fade', () => {
  beforeEach(() => {
    markerProps.length = 0
  })

  it('drives the native opacity through Reanimated when a fade is requested', () => {
    render(<ClusterMarker {...baseProps({ fadeInDuration: 250 })} />)

    // Mounts transparent; the effect then animates the shared value to 1.
    expect(markerProps.at(-1)?.animatedProps).toEqual({ opacity: 0 })
  })

  it('mounts opaque when it appears instantly', () => {
    render(
      <ClusterMarker
        {...baseProps({ fadeInDuration: 250, appearInstantly: true })}
      />
    )

    expect(markerProps.at(-1)?.animatedProps).toEqual({ opacity: 1 })
  })

  it('fades an exiting bubble out over its fade-out duration', () => {
    const props = baseProps({ fadeInDuration: 250, appearInstantly: true })
    const { rerender } = render(<ClusterMarker {...props} />)
    withTiming.mockClear()

    rerender(<ClusterMarker {...props} exiting />)

    expect(withTiming).toHaveBeenCalledWith(0, { duration: 250 })
  })

  it('keeps an exiting bubble as it is when its fade-out is 0', () => {
    const props = baseProps({
      fadeInDuration: 250,
      fadeOutDuration: 0,
      appearInstantly: true,
    })
    const { rerender } = render(<ClusterMarker {...props} />)
    withTiming.mockClear()

    rerender(<ClusterMarker {...props} exiting />)

    expect(withTiming).not.toHaveBeenCalled()
  })

  it('does not restart the fade when a re-render keeps its target', () => {
    const props = baseProps({ fadeInDuration: 250 })
    const { rerender } = render(<ClusterMarker {...props} />)
    withTiming.mockClear()

    rerender(<ClusterMarker {...props} fadeInDuration={300} />)

    expect(withTiming).not.toHaveBeenCalled()
  })

  it('renders a plain marker when the fade is off', () => {
    render(<ClusterMarker {...baseProps({ fadeInDuration: 0 })} />)

    expect(markerProps.at(-1)).not.toHaveProperty('animatedProps')
  })
})

describe('ClusterMarker glide', () => {
  const at = (latitude: number, longitude: number): ClusterFeature => ({
    ...CLUSTER,
    geometry: { type: 'Point', coordinates: [longitude, latitude] },
  })
  const GLIDE = { duration: 250, easing: 'out(cubic)' }

  beforeEach(() => {
    markerProps.length = 0
    withTiming.mockClear()
  })

  it('mounts at the bubble it split from and glides to its own place', () => {
    render(
      <ClusterMarker
        {...baseProps({
          fadeInDuration: 250,
          glideFrom: { latitude: 37.7, longitude: -122.5 },
        })}
      />
    )

    expect(markerProps.at(-1)?.animatedProps).toMatchObject({
      coordinate: { latitude: 37.7, longitude: -122.5 },
    })
    expect(withTiming).toHaveBeenCalledWith(37.78, GLIDE)
    expect(withTiming).toHaveBeenCalledWith(-122.42, GLIDE)
  })

  it('glides to the new place when its cluster moves', () => {
    const onPress = jest.fn()
    const { rerender } = render(
      <ClusterMarker {...baseProps({ onPress, fadeInDuration: 250 })} />
    )
    withTiming.mockClear()

    rerender(
      <ClusterMarker
        {...baseProps({
          onPress,
          fadeInDuration: 250,
          feature: at(37.8, -122.4),
        })}
      />
    )

    expect(withTiming).toHaveBeenCalledWith(37.8, GLIDE)
    expect(withTiming).toHaveBeenCalledWith(-122.4, GLIDE)
  })

  it('sends its place once it has moved, also back where it mounted', () => {
    const onPress = jest.fn()
    const props = baseProps({ onPress, fadeInDuration: 250 })
    const sent = () => markerProps.at(-1)?.animatedProps
    const { rerender } = render(<ClusterMarker {...props} />)
    expect(sent()).not.toHaveProperty('coordinate')
    expect(markerProps.at(-1)?.coordinate).toEqual({
      latitude: 37.78,
      longitude: -122.42,
    })

    rerender(<ClusterMarker {...props} feature={at(37.8, -122.4)} />)
    expect(sent()).toHaveProperty('coordinate')

    rerender(<ClusterMarker {...props} feature={at(37.78, -122.42)} />)
    expect(sent()).toHaveProperty('coordinate')
  })

  it('glides an exiting bubble into the one that took it in', () => {
    const props = baseProps({ fadeInDuration: 250, appearInstantly: true })
    const { rerender } = render(<ClusterMarker {...props} />)
    withTiming.mockClear()

    rerender(
      <ClusterMarker
        {...props}
        exiting
        glideTo={{ latitude: 37.9, longitude: -122.3 }}
        glideDuration={100}
      />
    )

    const timing = { duration: 100, easing: 'out(cubic)' }
    expect(withTiming).toHaveBeenCalledWith(37.9, timing)
    expect(withTiming).toHaveBeenCalledWith(-122.3, timing)
  })

  it('fades an exiting bubble in place without a bubble to glide into', () => {
    const props = baseProps({ fadeInDuration: 250, appearInstantly: true })
    const { rerender } = render(<ClusterMarker {...props} />)
    withTiming.mockClear()

    rerender(<ClusterMarker {...props} exiting />)

    expect(withTiming).toHaveBeenCalledTimes(1)
    expect(withTiming).toHaveBeenCalledWith(0, { duration: 250 })
  })

  it('moves at once when the glide duration is 0', () => {
    const onPress = jest.fn()
    const props = baseProps({ onPress, fadeInDuration: 250, glideDuration: 0 })
    const { rerender } = render(<ClusterMarker {...props} />)
    withTiming.mockClear()

    rerender(<ClusterMarker {...props} feature={at(37.8, -122.4)} />)

    expect(withTiming).not.toHaveBeenCalled()
  })

  it('does not restart the glide when a re-render keeps its place', () => {
    const onPress = jest.fn()
    const { rerender } = render(
      <ClusterMarker
        {...baseProps({
          onPress,
          fadeInDuration: 250,
          glideFrom: { latitude: 37.7, longitude: -122.5 },
        })}
      />
    )
    withTiming.mockClear()

    rerender(
      <ClusterMarker
        {...baseProps({ onPress, fadeInDuration: 250, glideDuration: 300 })}
      />
    )

    expect(withTiming).not.toHaveBeenCalled()
  })
})

describe('ClusterMarker redraw', () => {
  const withCount = (count: number): ClusterFeature => ({
    ...CLUSTER,
    properties: { ...CLUSTER.properties, point_count: count },
  })

  beforeEach(() => {
    redraw.mockClear()
  })

  it('redraws a bubble once it mounts', () => {
    render(<ClusterMarker {...baseProps()} />)

    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('redraws a fading bubble once it mounts', () => {
    render(<ClusterMarker {...baseProps({ fadeInDuration: 250 })} />)

    expect(markerProps.at(-1)).toHaveProperty('animatedProps')
    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('redraws a mounted bubble when its count or colour changes', () => {
    const onPress = jest.fn()
    const { rerender } = render(
      <ClusterMarker {...baseProps({ onPress, feature: withCount(12) })} />
    )
    redraw.mockClear()

    rerender(
      <ClusterMarker {...baseProps({ onPress, feature: withCount(7) })} />
    )
    expect(redraw).toHaveBeenCalledTimes(1)

    rerender(
      <ClusterMarker
        {...baseProps({
          onPress,
          feature: withCount(7),
          clusterColor: '#FF5722',
        })}
      />
    )
    expect(redraw).toHaveBeenCalledTimes(2)
  })

  it('redraws a fading bubble through its animated marker', () => {
    const onPress = jest.fn()
    const { rerender } = render(
      <ClusterMarker
        {...baseProps({ onPress, fadeInDuration: 250, feature: withCount(12) })}
      />
    )
    redraw.mockClear()

    rerender(
      <ClusterMarker
        {...baseProps({ onPress, fadeInDuration: 250, feature: withCount(7) })}
      />
    )

    expect(markerProps.at(-1)).toHaveProperty('animatedProps')
    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('does not redraw when only the position changes', () => {
    const onPress = jest.fn()
    const { rerender } = render(<ClusterMarker {...baseProps({ onPress })} />)
    redraw.mockClear()

    rerender(
      <ClusterMarker
        {...baseProps({
          onPress,
          feature: {
            ...CLUSTER,
            geometry: { type: 'Point', coordinates: [-122.43, 37.79] },
          },
        })}
      />
    )

    expect(redraw).not.toHaveBeenCalled()
  })

  it('leaves redrawing to the map while tracksViewChanges is on', () => {
    const onPress = jest.fn()
    const { rerender } = render(
      <ClusterMarker {...baseProps({ onPress, tracksViewChanges: true })} />
    )

    rerender(
      <ClusterMarker
        {...baseProps({
          onPress,
          tracksViewChanges: true,
          feature: withCount(7),
        })}
      />
    )

    expect(redraw).not.toHaveBeenCalled()
  })
})

// Google's iOS SDK drops a redraw that follows another within a few frames, and
// paints the first one after a change of size into an image of the old size: a
// bubble kept its old count after a split, or was cut.
describe('ClusterMarker settle redraw on Google Maps for iOS', () => {
  const withCount = (count: number): ClusterFeature => ({
    ...CLUSTER,
    properties: { ...CLUSTER.properties, point_count: count },
  })
  const mounted = (overrides: Partial<ClusterMarkerProps> = {}) => {
    const props = baseProps({ provider: 'google', ...overrides })
    const { rerender, unmount } = render(<ClusterMarker {...props} />)
    // Whatever the mount set off is over.
    jest.advanceTimersByTime(1_000)
    const atMount = redraw.mock.calls.length
    redraw.mockClear()
    return {
      atMount,
      unmount,
      update: (next: Partial<ClusterMarkerProps>) =>
        rerender(<ClusterMarker {...props} {...next} />),
    }
  }

  beforeEach(() => {
    jest.useFakeTimers()
    redraw.mockClear()
  })

  afterEach(() => {
    platform.OS = 'ios'
    jest.useRealTimers()
  })

  it.each([
    ['a plain', 0],
    ['a fading', 250],
  ])('redraws %s bubble once its new size has settled', (_, fade) => {
    const { update } = mounted({ fadeInDuration: fade })

    update({ fadeInDuration: fade, feature: withCount(5) })
    // Too early, the SDK draws it at the old size.
    jest.advanceTimersByTime(50)
    expect(redraw).not.toHaveBeenCalled()

    jest.advanceTimersByTime(1_000)
    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('redraws a single change that keeps the size at once, and only once', () => {
    const { update } = mounted({ feature: withCount(100) })

    update({ feature: withCount(200) })
    expect(redraw).toHaveBeenCalledTimes(1)

    jest.advanceTimersByTime(1_000)
    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('redraws again once after several changes in a row', () => {
    const { update } = mounted({ feature: withCount(100) })

    for (const count of [1_100, 1_000, 340]) {
      update({ feature: withCount(count) })
      jest.advanceTimersByTime(90)
    }
    expect(redraw).toHaveBeenCalledTimes(3)

    jest.advanceTimersByTime(1_000)
    expect(redraw).toHaveBeenCalledTimes(4)
  })

  it('redraws again after a change that was taken back', () => {
    const { update } = mounted({ feature: withCount(100) })

    update({ feature: withCount(1_000) })
    jest.advanceTimersByTime(20)
    update({ feature: withCount(100) })
    redraw.mockClear()

    jest.advanceTimersByTime(1_000)
    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('redraws a bubble that only mounted or moved no more than before', () => {
    const { atMount, update } = mounted()
    expect(atMount).toBe(1)

    update({
      feature: {
        ...CLUSTER,
        geometry: { type: 'Point', coordinates: [-122.43, 37.79] },
      },
    })
    jest.advanceTimersByTime(1_000)

    expect(redraw).not.toHaveBeenCalled()
  })

  it('does not redraw a bubble that is gone', () => {
    const { unmount, update } = mounted()
    update({ feature: withCount(5) })
    redraw.mockClear()

    unmount()
    jest.advanceTimersByTime(1_000)

    expect(redraw).not.toHaveBeenCalled()
  })

  it('leaves it to the map while tracksViewChanges is on', () => {
    const { update } = mounted({ tracksViewChanges: true })

    update({ tracksViewChanges: true, feature: withCount(5) })
    jest.advanceTimersByTime(1_000)

    expect(redraw).not.toHaveBeenCalled()
  })

  it.each([
    ['Apple Maps', 'ios', undefined],
    ['Android', 'android', undefined],
    ['Android with the provider set', 'android', 'google' as const],
  ])('redraws a changed bubble only once on %s', (_, os, provider) => {
    platform.OS = os
    const { update } = mounted({ provider })

    update({ provider, feature: withCount(5) })
    jest.advanceTimersByTime(1_000)

    expect(redraw).toHaveBeenCalledTimes(1)
  })
})

describe('ClusterMarker count', () => {
  const withCount = (count: number): ClusterFeature => ({
    ...CLUSTER,
    properties: { ...CLUSTER.properties, point_count: count },
  })
  const flatStyle = (props?: Record<string, unknown>) =>
    Object.assign({}, ...[props?.style].flat()) as Record<string, number>
  const lastText = () => {
    const props = textProps.at(-1)
    return {
      label: props?.children,
      fontSize: flatStyle(props).fontSize ?? NaN,
      scale: props?.maxFontSizeMultiplier,
    }
  }

  beforeEach(() => {
    textProps.length = 0
    viewProps.length = 0
    redraw.mockClear()
  })

  it.each([
    [999, '999'],
    [1_000, '1k'],
    [1_250, '1.3k'],
    [9_999, '10k'],
    [999_499, '999k'],
    [999_500, '1M'],
    [999_999, '1M'],
    [1_000_000, '1M'],
    [1_250_000, '1.3M'],
    [9_999_999, '10M'],
    [12_345_678, '12M'],
  ])('shows %i markers as %s', (count, label) => {
    const { queryByText } = render(
      <ClusterMarker {...baseProps({ feature: withCount(count) })} />
    )

    expect(queryByText(label)).not.toBeNull()
  })

  // `fits` is the largest font size at which every label of that shape stays
  // inside the bubble, measured on iOS in the heaviest system font. Bold Text
  // cannot go past it, and Roboto is narrower.
  it.each([
    [5, '5', 1.65, 30],
    [88, '88', 1.65, 30],
    [8_000, '8k', 1.65, 30],
    [1_000_000, '1M', 1.65, 30],
    [100, '100', 1.3, 24.6],
    [128, '128', 1.3, 24.6],
    [888, '888', 1.3, 24.6],
    [88_000, '88k', 1.3, 23.9],
    [88_000_000, '88M', 1.2, 22.4],
    [6_800, '6.8k', 1.15, 21],
    [8_888_888, '8.9M', 1.05, 19.6],
    [888_888, '889k', 1, 18.3],
    [888_888_888, '889M', 1, 17.4],
    [4_294_967_295, '4295M', 1, 14],
  ])(
    'enlarges %i as far as "%s" fits the bubble',
    (count, label, scale, fits) => {
      render(<ClusterMarker {...baseProps({ feature: withCount(count) })} />)

      const text = lastText()
      expect(text).toMatchObject({ label, scale })
      expect(text.fontSize * scale).toBeLessThanOrEqual(fits)
    }
  )

  it('draws the count with the look its limits were measured for', () => {
    render(<ClusterMarker {...baseProps({ feature: withCount(128) })} />)

    const text = textProps.at(-1)
    expect(text).toMatchObject({ numberOfLines: 1 })
    // On by default. Without it, the count ignores the system text size.
    expect(text).not.toHaveProperty('allowFontScaling')
    // Android fits the text once, and may use the frame of the old count.
    expect(text).not.toHaveProperty('adjustsFontSizeToFit')
    expect(flatStyle(text)).toMatchObject({
      fontWeight: '700',
      letterSpacing: -0.3,
      fontSize: 18,
    })
    // The coloured circle, the innermost view.
    expect(flatStyle(viewProps.at(-1))).toMatchObject({ width: 51, height: 51 })
  })

  it.each([
    ['a plain', 0],
    ['a fading', 250],
  ])('updates the count of %s mounted bubble', (_, fadeInDuration) => {
    const props = baseProps({ fadeInDuration })
    const { getByText, rerender } = render(
      <ClusterMarker {...props} feature={withCount(5)} />
    )
    const text = getByText('5')
    expect(lastText()).toEqual({ label: '5', fontSize: 14, scale: 1.65 })

    const steps: Array<[number, ReturnType<typeof lastText>]> = [
      [100, { label: '100', fontSize: 18, scale: 1.3 }],
      [5, { label: '5', fontSize: 14, scale: 1.65 }],
      [6_800, { label: '6.8k', fontSize: 18, scale: 1.15 }],
      [888_888, { label: '889k', fontSize: 18, scale: 1 }],
      [100, { label: '100', fontSize: 18, scale: 1.3 }],
    ]
    for (const [count, expected] of steps) {
      redraw.mockClear()
      rerender(<ClusterMarker {...props} feature={withCount(count)} />)

      expect(getByText(expected.label as string)).toBe(text)
      expect(lastText()).toEqual(expected)
      expect(redraw).toHaveBeenCalledTimes(1)
    }
  })
})

describe('ClusterMarker anchor', () => {
  beforeEach(() => {
    markerProps.length = 0
  })

  // Google Maps stands a marker's view on its coordinate unless it is told
  // otherwise: the bubble was drawn half its height above its cluster.
  it('puts the middle of a plain bubble on its coordinate', () => {
    render(<ClusterMarker {...baseProps()} />)

    expect(markerProps.at(-1)).not.toHaveProperty('animatedProps')
    expect(markerProps.at(-1)?.anchor).toEqual({ x: 0.5, y: 0.5 })
  })

  it('puts the middle of a fading bubble there too', () => {
    render(<ClusterMarker {...baseProps({ fadeInDuration: 250 })} />)

    expect(markerProps.at(-1)).toHaveProperty('animatedProps')
    expect(markerProps.at(-1)?.anchor).toEqual({ x: 0.5, y: 0.5 })
  })
})

describe('ClusterMarker on Apple Maps', () => {
  type Box = { width: number; height: number }
  const withCount = (count: number): ClusterFeature => ({
    ...CLUSTER,
    properties: { ...CLUSTER.properties, point_count: count },
  })
  /** The outermost view of the last render, and the halo and bubble in it. */
  const lastBubble = () => {
    const [outer, halo, ring] = viewProps
      .slice(-4)
      .map((props) => Object.assign({}, ...[props.style].flat()) as Box)
    return { collapsable: viewProps.at(-4)?.collapsable, outer, halo, ring }
  }

  beforeEach(() => {
    viewProps.length = 0
  })
  afterEach(() => {
    platform.OS = 'ios'
  })

  // `react-native-maps` gives the native marker the size of its first child, if
  // that is larger, and Apple Maps centres the marker. A flattened outer view
  // leaves the halo as the first child, and the bubble off its coordinate.
  it.each([2, 5, 120, 1_000])(
    'keeps the view that centres a bubble of %i, at the size of its halo',
    (count) => {
      render(<ClusterMarker {...baseProps({ feature: withCount(count) })} />)

      const { collapsable, outer, halo, ring } = lastBubble()
      expect(collapsable).toBe(false)
      expect(outer).toMatchObject({
        width: halo?.width,
        height: halo?.height,
        justifyContent: 'center',
        alignItems: 'center',
      })
      expect(ring?.width).toBeLessThan(outer?.width ?? 0)
    }
  )

  it.each([
    ['a plain', 0],
    ['a fading', 250],
  ])(
    'keeps %s bubble in the middle of the largest marker it has had',
    (_, fadeInDuration) => {
      const props = baseProps({ fadeInDuration })
      const { rerender } = render(
        <ClusterMarker {...props} feature={withCount(5)} />
      )
      const small = lastBubble()
      rerender(<ClusterMarker {...props} feature={withCount(1_000)} />)
      const large = lastBubble()
      rerender(<ClusterMarker {...props} feature={withCount(5)} />)
      const shrunk = lastBubble()

      expect(large.outer?.width).toBeGreaterThan(small.outer?.width ?? NaN)
      // The native marker does not shrink, so its content must not either.
      expect(shrunk.outer).toEqual(large.outer as Box)
      expect(shrunk.halo).toEqual(small.halo as Box)
      expect(shrunk.ring).toEqual(small.ring as Box)
    }
  )

  // They take a picture of the view, which would cut the shadow, and follow its
  // size both ways.
  it.each([
    ['Google Maps on iOS', 'ios', 'google'],
    ['Android', 'android', undefined],
  ] as const)('leaves the bubble on %s as it is', (_, os, provider) => {
    platform.OS = os
    const props = baseProps({ provider })
    const { rerender } = render(
      <ClusterMarker {...props} feature={withCount(1_000)} />
    )
    expect(lastBubble().outer).toMatchObject({ width: 72, height: 72 })
    rerender(<ClusterMarker {...props} feature={withCount(2)} />)

    const { collapsable, outer } = lastBubble()
    expect(collapsable).toBeUndefined()
    expect(outer?.width).toBeLessThan(60)
  })
})

describe('ClusterMarker accessibility', () => {
  beforeEach(() => {
    markerProps.length = 0
  })

  it('announces a plain bubble as a button with its marker count', () => {
    render(<ClusterMarker {...baseProps()} />)

    expect(markerProps.at(-1)).toMatchObject({
      accessibilityLabel: 'Cluster of 12 markers',
      accessibilityRole: 'button',
    })
  })

  it('announces a fading bubble the same way', () => {
    render(<ClusterMarker {...baseProps({ fadeInDuration: 250 })} />)

    expect(markerProps.at(-1)).toHaveProperty('animatedProps')
    expect(markerProps.at(-1)).toMatchObject({
      accessibilityLabel: 'Cluster of 12 markers',
      accessibilityRole: 'button',
    })
  })

  it('uses the label it is given', () => {
    render(
      <ClusterMarker {...baseProps({ accessibilityLabel: '12 Standorte' })} />
    )

    expect(markerProps.at(-1)?.accessibilityLabel).toBe('12 Standorte')
  })
})

describe('areClusterMarkerPropsEqual', () => {
  it('returns true when feature and stable onPress reference are unchanged', () => {
    const onPress = jest.fn()
    const prev = baseProps({ onPress })
    const next = baseProps({ onPress })

    expect(areClusterMarkerPropsEqual(prev, next)).toBe(true)
  })

  it('returns false when onPress reference changes', () => {
    const prev = baseProps({ onPress: jest.fn() })
    const next = baseProps({ onPress: jest.fn() })

    expect(areClusterMarkerPropsEqual(prev, next)).toBe(false)
  })

  it('returns false when fadeInDuration changes', () => {
    const onPress = jest.fn()
    const prev = baseProps({ onPress, fadeInDuration: 0 })
    const next = baseProps({ onPress, fadeInDuration: 250 })

    expect(areClusterMarkerPropsEqual(prev, next)).toBe(false)
  })

  it('returns true when only appearInstantly changes', () => {
    const onPress = jest.fn()
    const prev = baseProps({ onPress, appearInstantly: true })
    const next = baseProps({ onPress, appearInstantly: false })

    expect(areClusterMarkerPropsEqual(prev, next)).toBe(true)
  })

  it('returns true when only glideFrom changes', () => {
    const onPress = jest.fn()
    const prev = baseProps({ onPress })
    const next = baseProps({
      onPress,
      glideFrom: { latitude: 1, longitude: 2 },
    })

    expect(areClusterMarkerPropsEqual(prev, next)).toBe(true)
  })

  it('compares glideTo by position', () => {
    const onPress = jest.fn()
    const glideTo = (latitude: number) => ({ latitude, longitude: 2 })

    expect(
      areClusterMarkerPropsEqual(
        baseProps({ onPress, glideTo: glideTo(1) }),
        baseProps({ onPress, glideTo: glideTo(1) })
      )
    ).toBe(true)
    expect(
      areClusterMarkerPropsEqual(
        baseProps({ onPress, glideTo: glideTo(1) }),
        baseProps({ onPress, glideTo: glideTo(3) })
      )
    ).toBe(false)
    expect(
      areClusterMarkerPropsEqual(
        baseProps({ onPress }),
        baseProps({ onPress, glideTo: glideTo(1) })
      )
    ).toBe(false)
  })

  it('returns false when accessibilityLabel changes', () => {
    const props = baseProps({ accessibilityLabel: 'Cluster of 12 markers' })
    expect(
      areClusterMarkerPropsEqual(props, {
        ...props,
        accessibilityLabel: '12 Standorte',
      })
    ).toBe(false)
  })

  it('returns false when feature reference changes', () => {
    const onPress = jest.fn()
    const otherCluster: ClusterFeature = {
      ...CLUSTER,
      id: 'cluster-2',
      properties: { ...CLUSTER.properties, cluster_id: 2 },
    }

    const prev = baseProps({ onPress, feature: CLUSTER })
    const next = baseProps({ onPress, feature: otherCluster })

    expect(areClusterMarkerPropsEqual(prev, next)).toBe(false)
  })
})
