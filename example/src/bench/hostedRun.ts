import { BackHandler, Linking, Platform, Settings } from 'react-native'
import { HOOK_LIBRARIES } from './hookLibraries'
import { BENCH_LIBRARIES } from './libraries'
import { sleep } from './wait'

/**
 * A benchmark run that `example/bench/run.mjs` started. The host hands it over
 * at launch and the app runs it by itself: nobody taps, and nothing reads the
 * screen while it is measured. Without one, the benchmarks work by hand.
 */
export interface HostedRun {
  /** Marks this run's messages, so the host ignores those of an earlier one. */
  id: string
  /** The benchmark, by the name reports carry in `flow`. */
  flow: string
  lib: string
  count: number
  /** iOS: where the host listens. */
  collector?: string
  /** Android: when the host launched the app, by the device's clock. */
  launchedAt?: number
}

/** What the app tells the host, in this order. */
type Message =
  | { type: 'started' }
  /** The run waits at `phase` until the host has sampled the app's memory. */
  | { type: 'phase'; phase: string }
  | { type: 'result'; result: unknown }

/** The benchmark each flow runs: its scenario and its libraries. */
const BENCHMARKS: Record<string, { scenario: string; libraries: object }> = {
  'flow.yaml': { scenario: 'benchmark', libraries: BENCH_LIBRARIES },
  'hook-flow.yaml': { scenario: 'hook-benchmark', libraries: HOOK_LIBRARIES },
}

/**
 * Android keeps the URL that opened the app. When it kills the app in the
 * background and somebody opens it again, the URL of an old run comes back.
 */
const MAX_LAUNCH_AGE_MS = 60_000
/** The app's own start-up must be over before a run takes its baseline. */
const LAUNCH_SETTLE_MS = 5000
/** Between the host's answer and the next phase, for what the answer itself costs. */
const ANSWER_SETTLE_MS = 500
/** Android cuts a log line at 4,068 bytes; a character takes at most 3 here. */
const LOG_CHUNK = 1000

let hostedRun: HostedRun | null = null

/** The run the host started for `flow`, once: leaving a scenario must not repeat it. */
export function takeHostedRun(flow: string): HostedRun | null {
  const run = hostedRun?.flow === flow ? hostedRun : null
  if (run != null) {
    hostedRun = null
  }
  return run
}

/**
 * What the host launched the app with: a launch argument on iOS, where opening
 * a URL would ask the person first, and the intent's URL on Android. Both hold
 * the same JSON, percent-encoded.
 */
async function readLaunchConfig(): Promise<string | null> {
  if (Platform.OS === 'ios') {
    return Settings.get('bench') ?? null
  }
  const url = await Linking.getInitialURL()
  return url?.split('://bench/')[1] ?? null
}

/**
 * Prepares the run the host started, if any, and returns the scenario that
 * runs it.
 */
export async function prepareHostedRun(): Promise<string | null> {
  const config = await readLaunchConfig()
  if (config == null) {
    return null
  }
  const run: HostedRun = JSON.parse(decodeURIComponent(config))
  if (Date.now() - (run.launchedAt ?? Date.now()) > MAX_LAUNCH_AGE_MS) {
    return null
  }
  const benchmark = BENCHMARKS[run.flow]
  if (benchmark == null || !Object.hasOwn(benchmark.libraries, run.lib)) {
    const known = Object.keys(benchmark?.libraries ?? BENCHMARKS).join(', ')
    const error = `unknown ${benchmark == null ? `flow ${run.flow}` : `library ${run.lib}`}, expected one of ${known}`
    await tellHost(run, { type: 'result', result: { error } })
    return null
  }
  await tellHost(run, { type: 'started' })
  await sleep(LAUNCH_SETTLE_MS)
  hostedRun = run
  return benchmark.scenario
}

/** Holds the run at `phase` until the host has sampled the app's memory. */
export async function waitForHost(run: HostedRun, phase: string) {
  await tellHost(run, { type: 'phase', phase })
  await sleep(ANSWER_SETTLE_MS)
}

export function sendResult(run: HostedRun, result: unknown) {
  return tellHost(run, { type: 'result', result })
}

/**
 * Sends the host a message; one about a phase resolves once the host answers.
 *
 * On iOS over HTTP, which a simulator shares with its Mac. An Android Release
 * build may not use plain HTTP, so there messages go to the log, which the
 * host follows, and the host answers by pressing Back. An intent would answer
 * too, but it pauses and resumes the activity, and the map with it.
 */
async function tellHost(run: HostedRun, message: Message): Promise<void> {
  if (Platform.OS === 'ios') {
    await fetch(`${run.collector}/${run.id}`, {
      method: 'POST',
      body: JSON.stringify(message),
    })
    return
  }
  const answered = message.type === 'phase' ? nextBackPress() : null
  const text = JSON.stringify(message)
  const chunks = Math.ceil(text.length / LOG_CHUNK)
  for (let index = 0; index < chunks; index += 1) {
    const chunk = text.slice(index * LOG_CHUNK, (index + 1) * LOG_CHUNK)
    console.log(`[bench ${run.id} ${index + 1}/${chunks}] ${chunk}`)
  }
  await answered
}

/** The next press of Back, which then does not leave the scenario. */
function nextBackPress(): Promise<void> {
  return new Promise((resolve) => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        subscription.remove()
        resolve()
        return true
      }
    )
  })
}
