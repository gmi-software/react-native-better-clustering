// What run.mjs needs from a device: launch the app with a run, exchange messages
// with it, sample its memory, stop it. The app's side is ../src/bench/hostedRun.ts.
//
// Nothing here reads the screen. On a map, that walks every marker on the UI
// thread the benchmark measures.
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

/** A stuck command must not outlive the run's own timeout. */
const COMMAND_TIMEOUT_MS = 60 * 1000

const execute = (command, args) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    timeout: COMMAND_TIMEOUT_MS,
    // What a command complains about ends up in the error it throws.
    stdio: ['ignore', 'pipe', 'pipe'],
  })

/** The run as the app reads it: no character that a shell or a URL changes. */
const encode = (run) => encodeURIComponent(JSON.stringify(run))

/**
 * An iOS Simulator. The app gets its run as a launch argument (opening a URL
 * would ask the person first) and posts its messages to this process: a
 * simulator shares the Mac's network. The response to a message is the answer.
 */
export function iosSimulator(udid, appId) {
  const simctl = (...args) => execute('xcrun', ['simctl', ...args])
  let pid = null
  return {
    info() {
      const { devices } = JSON.parse(simctl('list', 'devices', '--json'))
      for (const [runtime, list] of Object.entries(devices)) {
        const device = list.find((candidate) => candidate.udid === udid)
        if (device != null) {
          return {
            kind: 'iOS Simulator',
            name: device.name,
            runtime: runtime.split('.').pop(),
            host: execute('sysctl', ['-n', 'machdep.cpu.brand_string']).trim(),
          }
        }
      }
      return { kind: 'iOS Simulator', udid }
    },

    /** The app's `phys_footprint` in bytes. */
    sampleMemory() {
      const dir = mkdtempSync(join(tmpdir(), 'footprint-'))
      try {
        const file = join(dir, 'footprint.json')
        execute('footprint', ['-p', String(pid), '--noCategories', '-j', file])
        const report = JSON.parse(readFileSync(file, 'utf8'))
        return { footprintBytes: report.processes[0].footprint }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },

    stop() {
      try {
        simctl('terminate', udid, appId)
      } catch {
        // Not running.
      }
    },

    async start(run, { onMessage, onFailure }) {
      const server = createServer(async (request, response) => {
        response.setHeader('Connection', 'close')
        try {
          let body = ''
          for await (const chunk of request.setEncoding('utf8')) {
            body += chunk
          }
          if (request.url === `/${run.id}`) {
            await onMessage(JSON.parse(body))
          }
          response.end('ok')
        } catch (error) {
          onFailure(`a message from the app failed: ${error.message}`)
          response.destroy()
        }
      })
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      const collector = `http://127.0.0.1:${server.address().port}`
      let watch
      const close = () => {
        clearInterval(watch)
        server.close()
      }
      try {
        // Prints `<app id>: <pid>`. The app is a process of the Mac.
        const launched = simctl(
          'launch',
          udid,
          appId,
          '-bench',
          encode({ ...run, collector })
        )
        pid = Number(launched.trim().split(' ').pop())
      } catch (error) {
        close()
        throw error
      }
      watch = setInterval(() => {
        try {
          process.kill(pid, 0)
        } catch {
          onFailure('the app exited')
        }
      }, 1000)
      return close
    },
  }
}

/**
 * An Android device or emulator. The app gets its run in the URL of the intent
 * that starts it. A Release build may not use plain HTTP, so it writes its
 * messages to the log, and a press of Back answers it.
 */
export function androidDevice(serial, appId) {
  const adb = join(
    process.env.ANDROID_HOME ?? join(process.env.HOME, 'Library/Android/sdk'),
    'platform-tools/adb'
  )
  const shell = (command) => execute(adb, ['-s', serial, 'shell', command])
  return {
    info() {
      const prop = (name) => shell(`getprop ${name}`).trim()
      return {
        kind:
          prop('ro.kernel.qemu') === '1' ? 'Android emulator' : 'Android device',
        model: prop('ro.product.model'),
        android: prop('ro.build.version.release'),
        abi: prop('ro.product.cpu.abi'),
      }
    },

    /** The app's total PSS and two of its parts, in bytes. */
    sampleMemory() {
      const meminfo = shell(`dumpsys meminfo ${appId}`)
      const bytes = (label) => {
        const match = meminfo.match(new RegExp(`${label}:?\\s+([\\d,]+)`))
        return match == null ? null : Number(match[1].replace(/,/g, '')) * 1024
      }
      // Android 10 and older print `TOTAL:`.
      const pssBytes = bytes('TOTAL PSS') ?? bytes('TOTAL:')
      if (pssBytes == null) {
        throw new Error(`no memory of ${appId}: ${meminfo.trim().slice(0, 80)}`)
      }
      return {
        pssBytes,
        nativeHeapBytes: bytes('Native Heap'),
        javaHeapBytes: bytes('Java Heap'),
      }
    },

    stop() {
      shell(`am force-stop ${appId}`)
    },

    async start(run, { onMessage, onFailure }) {
      // From the device's current second on: following the log takes a moment
      // to begin, and the app must not be faster.
      const [seconds, since] = shell(`date +'%s|%m-%d %H:%M:%S.000'`)
        .trim()
        .split('|')
      const launchedAt = Number(seconds) * 1000
      const logcat = spawn(
        adb,
        [
          ...['-s', serial, 'logcat', '-v', 'tag', '-T', since],
          ...['-b', 'main,events', '-s', 'ReactNativeJS:I'],
          ...['am_proc_start:I', 'am_proc_died:I'],
        ],
        { stdio: ['ignore', 'pipe', 'inherit'] }
      )
      let closing = false
      logcat.on('close', () => closing || onFailure('adb logcat ended'))
      const close = () => {
        closing = true
        logcat.kill()
      }

      let pid = null
      let text = ''
      let parts = 0
      createInterface({ input: logcat.stdout }).on('line', async (line) => {
        // [user, pid, uid, process, …] and [user, pid, process, …]
        const event = line.match(/am_proc_(start|died): \[\d+,(\d+),(.*)\]/)
        if (event?.[1] === 'start' && event[3].split(',')[1] === appId) {
          pid = event[2]
        } else if (event?.[1] === 'died' && event[2] === pid) {
          onFailure('the app exited')
        }

        // A message is cut into numbered parts: a log line has a length limit.
        const part = line.match(
          /ReactNativeJS: \[bench (\w+) (\d+)\/(\d+)\] (.*)/
        )
        if (part == null || part[1] !== run.id) {
          return
        }
        parts += 1
        if (Number(part[2]) !== parts) {
          onFailure(`the log lost a part of the app's message`)
          return
        }
        text += part[4]
        if (part[2] !== part[3]) {
          return
        }
        const complete = text
        text = ''
        parts = 0
        try {
          const message = JSON.parse(complete)
          await onMessage(message)
          if (message.type === 'phase' && !closing) {
            shell('input keyevent KEYCODE_BACK')
          }
        } catch (error) {
          onFailure(`a message from the app failed: ${error.message}`)
        }
      })

      try {
        // With the package, so no other app with this scheme can take the URL.
        shell(
          `am start -a android.intent.action.VIEW -d 'nitro-map-cluster-example://bench/${encode({ ...run, launchedAt })}' ${appId}`
        )
      } catch (error) {
        close()
        throw error
      }
      return close
    },
  }
}
