/**
 * The engine of `react-native-better-clustering/jest` (`src/jest`), plus what
 * only the tests of this library need: counters of native traffic, and builds
 * that wait until a test lets them finish.
 *
 * Wire it up by mocking `react-native-nitro-modules` so that
 * `NitroModules.createHybridObject('ClusterEngine')` returns
 * `createFakeClusterEngine()`.
 */
import {
  createClusterEngineMock,
  type ClusterEngineMock,
} from '../../jest/clusterEngine'

/** Counters shared by every fake engine, for asserting native traffic. */
export interface FakeClusterEngineStats {
  created: number
  builds: number
  buildsFromPrevious: number
  getClusters: number
  getLeaves: number
  getChildren: number
  getClusterBounds: number
  getClusterExpansionZoom: number
  disposed: number
}

export const fakeClusterEngineStats: FakeClusterEngineStats = {
  created: 0,
  builds: 0,
  buildsFromPrevious: 0,
  getClusters: 0,
  getLeaves: 0,
  getChildren: 0,
  getClusterBounds: 0,
  getClusterExpansionZoom: 0,
  disposed: 0,
}

export function resetFakeClusterEngineStats(): void {
  for (const key of Object.keys(fakeClusterEngineStats)) {
    fakeClusterEngineStats[key as keyof FakeClusterEngineStats] = 0
  }
}

/**
 * While `hold` is set, every `buildAsync()` waits in `held`, oldest first,
 * until a test runs it: a native build that outlasts the updates around it.
 */
export const fakeClusterEngineBuilds = {
  hold: false,
  held: [] as Array<() => void>,
}

function scheduleBuild(build: () => void): void {
  const run = (): void => {
    fakeClusterEngineStats.builds++
    build()
  }
  if (fakeClusterEngineBuilds.hold) {
    fakeClusterEngineBuilds.held.push(run)
  } else {
    // A timer rather than the mock's microtask: a native build lands on a
    // later tick, after the effects of the commit that started it.
    setTimeout(run, 0)
  }
}

/** Counts every call of `method` in `stat`, also one that then throws. */
function count<Method extends keyof ClusterEngineMock>(
  engine: ClusterEngineMock,
  method: Method,
  stat: keyof FakeClusterEngineStats
): void {
  const call = engine[method] as (...args: unknown[]) => unknown
  const counted = (...args: unknown[]): unknown => {
    fakeClusterEngineStats[stat]++
    return call(...args)
  }
  engine[method] = counted as ClusterEngineMock[Method]
}

export function createFakeClusterEngine(): ClusterEngineMock {
  fakeClusterEngineStats.created++
  const engine = createClusterEngineMock(scheduleBuild)
  count(engine, 'build', 'builds')
  count(engine, 'buildAsyncFrom', 'buildsFromPrevious')
  count(engine, 'getClusters', 'getClusters')
  count(engine, 'getChildren', 'getChildren')
  count(engine, 'getLeaves', 'getLeaves')
  count(engine, 'getClusterBounds', 'getClusterBounds')
  count(engine, 'getClusterExpansionZoom', 'getClusterExpansionZoom')
  count(engine, 'dispose', 'disposed')
  return engine
}
