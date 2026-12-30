import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Marker, type MapMarker } from 'react-native-maps'
import MapView, {
  type RenderClusterProps,
} from 'react-native-better-clustering'
import { ControlPanel, StatusText } from '../components/Controls'
import { generatePoints, KRAKOW_BOUNDS, KRAKOW_REGION } from '../data'
import { CountedMarker } from '../hud/CountedMarker'
import { recordClusters, recordCustomClusterMount, stats } from '../hud/stats'
import { useEngineBuildCounter } from '../hud/useEngineBuildCounter'

const SAMPLE_INTERVAL_MS = 500
const BUBBLE_ANCHOR = { x: 0.5, y: 0.5 }

/** The bubble. An effect counts its mounts, so drawing one sets no state. */
function CustomBubble({ label }: { label: string }) {
  useEffect(() => recordCustomClusterMount(), [])
  return (
    <View style={styles.cluster}>
      <Text style={styles.clusterLabel} testID="custom-cluster">
        {label}
      </Text>
    </View>
  )
}

/**
 * How many bubbles are mounted, sampled like the HUD, so it never re-renders
 * the map. It shows that `renderCluster` draws the clusters without looking
 * inside a marker, which Android turns into a bitmap.
 */
function CustomClusterStatus() {
  const [mounted, setMounted] = useState(0)

  useEffect(() => {
    const interval = setInterval(
      () => setMounted(stats.customClustersMounted),
      SAMPLE_INTERVAL_MS
    )
    return () => clearInterval(interval)
  }, [])

  return (
    <StatusText testID="custom-clusters">
      Custom clusters mounted: {mounted}
    </StatusText>
  )
}

function CustomCluster({
  geometry,
  properties,
  onPress,
  tracksViewChanges,
}: RenderClusterProps) {
  const [longitude, latitude] = geometry.coordinates
  const label = properties.point_count_abbreviated

  // With `tracksViewChanges` off, Google Maps keeps the first image of a
  // marker. On Android it takes that image before the bubble has its layout,
  // without the label, so ask for a new one after the mount too.
  const marker = useRef<MapMarker>(null)
  useEffect(() => {
    marker.current?.redraw()
  }, [label])

  return (
    <Marker
      ref={marker}
      // The middle of the bubble on the cluster: Google Maps would stand it on
      // the coordinate.
      anchor={BUBBLE_ANCHOR}
      coordinate={{ latitude, longitude }}
      onPress={onPress}
      tracksViewChanges={tracksViewChanges}
    >
      <CustomBubble label={label} />
    </Marker>
  )
}

/**
 * Defined outside the component: `MapView` re-renders every cluster when the
 * renderer's identity changes.
 */
const renderCluster = (cluster: RenderClusterProps) => (
  <CustomCluster {...cluster} />
)

/** Clusters drawn by the app through `renderCluster`, pressable as usual. */
export function CustomClusterScreen() {
  const engineRef = useEngineBuildCounter()
  const points = useMemo(() => generatePoints(300, KRAKOW_BOUNDS, 8), [])

  return (
    <>
      <MapView
        initialRegion={KRAKOW_REGION}
        onMarkersChange={recordClusters}
        renderCluster={renderCluster}
        style={styles.map}
        superClusterRef={engineRef}
      >
        {points.map((point) => (
          <CountedMarker
            key={point.id}
            coordinate={{
              latitude: point.latitude,
              longitude: point.longitude,
            }}
          />
        ))}
      </MapView>
      <ControlPanel>
        <CustomClusterStatus />
      </ControlPanel>
    </>
  )
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
  },
  cluster: {
    minWidth: 36,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#7C3AED',
  },
  clusterLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
})
