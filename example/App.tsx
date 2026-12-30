import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { prepareHostedRun } from './src/bench/hostedRun'
import { startStats } from './src/hud/stats'
import { ScenarioMenu } from './src/ScenarioMenu'
import { ScenarioScreen } from './src/ScenarioScreen'
import { SCENARIOS, SHOWCASE } from './src/scenarios'
import { readShowcaseLaunch } from './src/showcase/launch'

export default function App() {
  // A screen recording launches the app straight into the showcase.
  const [scenarioId, setScenarioId] = useState<string | null>(() =>
    readShowcaseLaunch() == null ? null : SHOWCASE.id
  )
  const scenario = SCENARIOS.find(({ id }) => id === scenarioId)

  const open = (id: string) => {
    // Each scenario starts its HUD counters from zero.
    startStats()
    setScenarioId(id)
  }
  const close = useCallback(() => setScenarioId(null), [])

  // `bench/run.mjs` launches the app with the benchmark run it wants.
  useEffect(() => {
    void prepareHostedRun().then((id) => id != null && open(id))
  }, [])

  return (
    <SafeAreaProvider>
      <StatusBar style={scenario?.fullScreen ? 'light' : 'dark'} />
      {scenario == null ? (
        <ScenarioMenu onOpen={open} />
      ) : (
        <ScenarioScreen key={scenario.id} onBack={close} scenario={scenario} />
      )}
    </SafeAreaProvider>
  )
}
