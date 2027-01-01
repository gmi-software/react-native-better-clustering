import type { Region } from 'react-native-maps'

export interface ThrottleRegionSyncState {
  lastSyncAt: number
  latestRegion: Region | null
  timerId: ReturnType<typeof setTimeout> | null
}

export function createThrottleRegionSyncState(): ThrottleRegionSyncState {
  return {
    lastSyncAt: Number.NEGATIVE_INFINITY,
    latestRegion: null,
    timerId: null,
  }
}

export interface ThrottleRegionSyncDeps {
  intervalMs: number
  /** Whether the sync for a region should wait until the map stops. */
  shouldHold?: (region: Region) => boolean
  now?: () => number
  schedule?: (
    callback: () => void,
    delayMs: number
  ) => ReturnType<typeof setTimeout>
  clearSchedule?: (timerId: ReturnType<typeof setTimeout>) => void
}

/**
 * How long after the last region a held sync happens anyway. react-native-maps
 * does not report every stop, and two fingers can rest on the map.
 */
const HELD_SYNC_DELAY_MS = 300

/**
 * The delay is counted in this many short timers, not in one. While the UI
 * thread draws bubbles, a moving map reports no regions, and a single timer
 * that runs out meanwhile would take that for a stop: it would draw a level the
 * map only passes through, before the final one. On Android, timers wait for
 * the UI thread too, so a block of any length uses up one short timer, and the
 * regions that follow it cancel the rest.
 */
const HELD_SYNC_STEPS = 6

/**
 * Throttles cluster region syncs during continuous map movement.
 *
 * When `intervalMs` is 0, skips in-gesture syncs (caller should flush on settle).
 * Otherwise performs an immediate sync when the interval has elapsed (leading edge)
 * and schedules a trailing sync for the latest region when calls arrive faster
 * than `intervalMs`. A sync that `shouldHold` holds back waits for the settle, or
 * for the regions to stop coming.
 */
export function scheduleThrottledRegionSync(
  region: Region,
  sync: (region: Region) => void,
  state: ThrottleRegionSyncState,
  deps: ThrottleRegionSyncDeps
): void {
  state.latestRegion = region

  if (deps.intervalMs <= 0) {
    return
  }

  // Wrapped so the fallback has the same signature as `deps.schedule`;
  // `setTimeout` itself is overloaded differently per runtime's typings.
  const schedule =
    deps.schedule ??
    ((callback: () => void, delayMs: number) => setTimeout(callback, delayMs))
  const syncOnceStopped = (stepsLeft: number) => {
    state.timerId = schedule(() => {
      state.timerId = null
      if (stepsLeft > 1) {
        syncOnceStopped(stepsLeft - 1)
      } else if (state.latestRegion != null) {
        sync(state.latestRegion)
        state.lastSyncAt = deps.now?.() ?? Date.now()
      }
    }, HELD_SYNC_DELAY_MS / HELD_SYNC_STEPS)
  }
  const syncOrHold = (next: Region) => {
    if (deps.shouldHold?.(next) === true) {
      syncOnceStopped(HELD_SYNC_STEPS)
    } else {
      sync(next)
    }
    state.lastSyncAt = deps.now?.() ?? Date.now()
  }

  const now = deps.now?.() ?? Date.now()
  const elapsed = now - state.lastSyncAt

  if (elapsed >= deps.intervalMs) {
    const clearSchedule = deps.clearSchedule ?? clearTimeout
    if (state.timerId != null) {
      clearSchedule(state.timerId)
      state.timerId = null
    }
    syncOrHold(region)
    return
  }

  if (state.timerId != null) {
    return
  }

  state.timerId = schedule(() => {
    state.timerId = null
    if (state.latestRegion != null) {
      syncOrHold(state.latestRegion)
    }
  }, deps.intervalMs - elapsed)
}

/** Cancels any pending trailing sync and performs an immediate sync. */
export function flushThrottledRegionSync(
  region: Region,
  sync: (region: Region) => void,
  state: ThrottleRegionSyncState,
  deps: Pick<ThrottleRegionSyncDeps, 'now' | 'clearSchedule'> = {}
): void {
  const clearSchedule = deps.clearSchedule ?? clearTimeout

  if (state.timerId != null) {
    clearSchedule(state.timerId)
    state.timerId = null
  }

  state.latestRegion = region
  sync(region)
  state.lastSyncAt = deps.now?.() ?? Date.now()
}

/** Clears a pending trailing sync without syncing (e.g. on unmount). */
export function cancelThrottledRegionSync(
  state: ThrottleRegionSyncState,
  clearSchedule: typeof clearTimeout = clearTimeout
): void {
  if (state.timerId != null) {
    clearSchedule(state.timerId)
    state.timerId = null
  }
}
