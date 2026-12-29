#!/usr/bin/env node
// Runs the example app's Benchmark scenario and collects the results, with the
// app's memory sampled from the host at each phase.
//
//   node bench/run.mjs --platform ios --device <simulator udid> --out results/ios-main.json
//   node bench/run.mjs --platform android --device emulator-5554 --out results/android-main.json
//
// Options: --app-id (default com.nitromapcluster.example), --libs rnmc,rnbc,
// --counts 10000,50000,100000, --runs 5, --flow flow.yaml (hook-flow.yaml runs
// the hook benchmark instead). A Release build of the app must be installed on
// the device. Exits 1 when a requested run has no measurement. See README.md.
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { androidDevice, iosSimulator } from './devices.mjs'

/**
 * The benchmarks. Each is named after the Maestro flow that once drove it:
 * reports carry the name, and `summarize.mjs` picks the metrics by it.
 */
const FLOWS = ['flow.yaml', 'hook-flow.yaml']
const PLATFORMS = { ios: iosSimulator, android: androidDevice }

function parseArgs(argv) {
  const args = {
    appId: 'com.nitromapcluster.example',
    libs: 'rnmc,rnbc',
    counts: '10000,50000,100000',
    runs: '5',
    flow: 'flow.yaml',
  }
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index].replace(/^--/, '')
    args[key.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = argv[index + 1]
  }
  const usage = (message) => {
    console.error(message)
    process.exit(2)
  }
  for (const required of ['platform', 'device', 'out']) {
    if (args[required] == null) {
      usage(`Missing --${required}`)
    }
  }
  if (!Object.hasOwn(PLATFORMS, args.platform)) {
    usage(`--platform is one of ${Object.keys(PLATFORMS).join(', ')}`)
  }
  if (!FLOWS.includes(args.flow)) {
    usage(`--flow is one of ${FLOWS.join(', ')}`)
  }
  const counts = args.counts.split(',').map(Number)
  const runs = Number(args.runs)
  if (![...counts, runs].every((value) => Number.isInteger(value) && value > 0)) {
    usage('--counts and --runs take positive whole numbers')
  }
  return { ...args, libs: args.libs.split(','), counts, runs }
}

const args = parseArgs(process.argv.slice(2))
const device = PLATFORMS[args.platform](args.device, args.appId)

/**
 * A run takes 1 to 3 minutes, and up to 10 for react-native-map-clustering's
 * 100,000 markers on an Android emulator; a hung app must not stall the rest.
 */
const RUN_TIMEOUT_MS = 15 * 60 * 1000
/** An app that does not know it is benchmarked never reports: a Debug build, or an old one. */
const START_TIMEOUT_MS = 60 * 1000

/** Launches the app with `current` and resolves with what it measured. */
async function measure(current) {
  const { lib, count, memory } = current
  let reached = 'launch'
  const timers = []
  let close
  try {
    return await new Promise((resolve, reject) => {
      const fail = (reason) => reject(new Error(`${reason}, after: ${reached}`))
      const startTimer = setTimeout(
        () => fail('the app did not start the run (is it a Release build?)'),
        START_TIMEOUT_MS
      )
      const runTimer = setTimeout(
        () => fail(`no result in ${RUN_TIMEOUT_MS / 1000}s`),
        RUN_TIMEOUT_MS
      )
      timers.push(startTimer, runTimer)
      const onMessage = async (message) => {
        try {
          clearTimeout(startTimer)
          if (message.type === 'result') {
            resolve(message.result)
          } else if (message.type === 'phase') {
            const { phase } = message
            reached = phase
            memory[phase === 'ready' ? 'baseline' : phase] =
              device.sampleMemory()
          } else {
            reached = message.type
          }
        } catch (error) {
          reject(error)
        }
      }
      const run = {
        id: randomUUID().slice(0, 8),
        flow: args.flow,
        lib,
        count,
      }
      device.start(run, { onMessage, onFailure: fail }).then((stop) => {
        close = stop
      }, reject)
    })
  } finally {
    timers.forEach(clearTimeout)
    close?.()
  }
}

const out = resolve(args.out)
const report = {
  generatedAt: new Date().toISOString(),
  platform: args.platform,
  appId: args.appId,
  flow: args.flow,
  // Reports without a driver came from Maestro, which read the screen during
  // the phases: the two do not compare.
  driver: 'app',
  device: device.info(),
  runs: [],
}
const save = () => writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)

const missing = []
// Runs interleave the libraries and sizes, so drift over time (heat, other
// load on the host) spreads over every case instead of landing on one.
for (let run = 1; run <= args.runs; run += 1) {
  for (const count of args.counts) {
    for (const lib of args.libs) {
      const name = `run ${run} ${lib} ${count}`
      let measured = false
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        const current = { run, lib, count, attempt, memory: {}, result: null }
        const started = Date.now()
        const seconds = () => Math.round((Date.now() - started) / 1000)
        try {
          // A fresh process for each run.
          device.stop()
          current.result = await measure(current)
          const { error, count: measuredCount } = current.result ?? {}
          if (error == null && measuredCount !== count) {
            throw new Error(`the app sent a result for ${measuredCount} points`)
          }
          if (error != null && attempt === 1) {
            throw new Error(`the app: ${error}`)
          }
        } catch (error) {
          console.log(
            `${name}: attempt ${attempt} failed in ${seconds()}s: ${error.message}`
          )
          continue
        }
        report.runs.push(current)
        save()
        const { error } = current.result
        measured = error == null
        console.log(
          `${name}: ${measured ? 'ok' : 'failed'} in ${seconds()}s` +
            (measured ? '' : ` (app: ${error})`)
        )
        break
      }
      if (!measured) {
        missing.push(name)
      }
    }
  }
}
console.log(
  report.runs.length > 0 ? `Wrote ${out}` : `Nothing to write to ${out}`
)
if (missing.length > 0) {
  console.error(`No measurement for: ${missing.join('; ')}`)
  process.exitCode = 1
}
