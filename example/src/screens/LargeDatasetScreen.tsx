import { useMemo, useState } from 'react'
import { Dimensions, StyleSheet } from 'react-native'
import MapView from 'react-native-better-clustering'
import { ControlPanel, ControlRow, StatusText } from '../components/Controls'
import {
  countPoints,
  generatePoints,
  POLAND_BOUNDS,
  POLAND_REGION,
} from '../data'
import { CountedMarker } from '../hud/CountedMarker'
import { recordClusters, stats } from '../hud/stats'
import { useEngineBuildCounter } from '../hud/useEngineBuildCounter'

/**
 * About twice the default: at the default radius this many markers cover the
 * map with overlapping bubbles and stall every zoom step.
 */
const RADIUS = 56

/** What `MapView` uses without a `radius`: 6% of the window width. */
const DEFAULT_RADIUS = Math.round(Dimensions.get('window').width * 0.06)

/**
 * `count` markers across Poland, all inside the initial region. Reports the
 * time from the tap that opened the scenario to the first markers, so it
 * covers generating the points and the first render: the cold-mount number
 * #20 tracks.
 */
export function LargeDatasetScreen({ count }: { count: number }) {
  const engineRef = useEngineBuildCounter()
  const [visiblePoints, setVisiblePoints] = useState(0)
  const [firstMarkersMs, setFirstMarkersMs] = useState<number | null>(null)

  // Built once: new children on every status update would make `MapView`
  // convert and compare every marker again.
  const markers = useMemo(
    () =>
      generatePoints(count, POLAND_BOUNDS, 7).map((point) => (
        <CountedMarker
          key={point.id}
          coordinate={{
            latitude: point.latitude,
            longitude: point.longitude,
          }}
        />
      )),
    [count]
  )

  return (
    <>
      <MapView
        initialRegion={POLAND_REGION}
        radius={RADIUS}
        onMarkersChange={(features) => {
          recordClusters(features)
          setVisiblePoints(countPoints(features))
          setFirstMarkersMs(
            (previous) =>
              previous ?? Math.round(performance.now() - stats.openedAt)
          )
        }}
        style={styles.map}
        superClusterRef={engineRef}
      >
        {markers}
      </MapView>
      <ControlPanel>
        <ControlRow>
          <StatusText testID="marker-count">Markers: {count}</StatusText>
          <StatusText testID="visible-points">
            Visible points: {visiblePoints}
          </StatusText>
        </ControlRow>
        <StatusText testID="radius">
          Radius: {RADIUS} (default {DEFAULT_RADIUS})
        </StatusText>
        <StatusText testID="first-markers">
          First markers:{' '}
          {firstMarkersMs == null ? 'loading…' : `${firstMarkersMs} ms`}
        </StatusText>
      </ControlPanel>
    </>
  )
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
  },
})
