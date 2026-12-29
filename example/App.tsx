import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { prepareHostedRun } from './src/bench/hostedRun'
import { startStats } from './src/hud/stats'
import { ScenarioMenu } from './src/ScenarioMenu'
import { ScenarioScreen } from './src/ScenarioScreen'
import { SCENARIOS } from './src/scenarios'

export default function App() {
  const [scenarioId, setScenarioId] = useState<string | null>(null)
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
      <StatusBar style="dark" />
      {scenario == null ? (
        <ScenarioMenu onOpen={open} />
      ) : (
        <ScenarioScreen key={scenario.id} onBack={close} scenario={scenario} />
      )}
    </SafeAreaProvider>
  )
}
