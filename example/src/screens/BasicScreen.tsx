import { useMemo, useState } from 'react'
import { StyleSheet } from 'react-native'
import MapView from 'react-native-better-clustering'
import { ControlPanel, StatusText } from '../components/Controls'
import {
  countPoints,
  generatePoints,
  POLAND_BOUNDS,
  POLAND_REGION,
} from '../data'
import { CountedMarker } from '../hud/CountedMarker'
import { recordClusters } from '../hud/stats'
import { useEngineBuildCounter } from '../hud/useEngineBuildCounter'

/** The original demo: 2,000 static markers, all inside the initial region. */
export function BasicScreen() {
  const engineRef = useEngineBuildCounter()
  const [visiblePoints, setVisiblePoints] = useState(0)

  // Built once: new children on every status update would make `MapView`
  // convert and compare every marker again.
  const markers = useMemo(
    () =>
      generatePoints(2000, POLAND_BOUNDS, 1).map((point) => (
        <CountedMarker
          key={point.id}
          coordinate={{
            latitude: point.latitude,
            longitude: point.longitude,
          }}
        />
      )),
    []
  )

  return (
    <>
      <MapView
        initialRegion={POLAND_REGION}
        onMarkersChange={(features) => {
          recordClusters(features)
          setVisiblePoints(countPoints(features))
        }}
        style={styles.map}
        superClusterRef={engineRef}
      >
        {markers}
      </MapView>
      <ControlPanel>
        <StatusText testID="visible-points">
          Visible points: {visiblePoints}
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
