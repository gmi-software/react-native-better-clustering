import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  type Mock,
} from 'bun:test'

import {
  createThrottleRegionSyncState,
  flushThrottledRegionSync,
  scheduleThrottledRegionSync,
  type ThrottleRegionSyncState,
} from './throttleRegionSync'
import type { Region } from 'react-native-maps'

const region = (latitude: number): Region => ({
  latitude,
  longitude: 0,
  latitudeDelta: 1,
  longitudeDelta: 1,
})

describe('scheduleThrottledRegionSync', () => {
  let state: ThrottleRegionSyncState
  let now: number
  let sync: Mock<(region: Region) => void>
  let scheduled: Array<{ callback: () => void; delay: number }>

  beforeEach(() => {
    jest.useFakeTimers()
    state = createThrottleRegionSyncState()
    now = 0
    sync = jest.fn()
    scheduled = []

    jest.spyOn(global, 'setTimeout').mockImplementation(((
      callback: () => void,
      delay?: number
    ) => {
      scheduled.push({ callback, delay: delay as number })
      return scheduled.length as unknown as ReturnType<typeof setTimeout>
    }) as unknown as typeof setTimeout)
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  const deps = () => ({
    intervalMs: 100,
    now: () => now,
    schedule: (callback: () => void, delayMs: number) => {
      scheduled.push({ callback, delay: delayMs })
      return scheduled.length as unknown as ReturnType<typeof setTimeout>
    },
    clearSchedule: jest.fn(),
  })

  it('syncs immediately on the first call (leading edge)', () => {
    scheduleThrottledRegionSync(region(1), sync, state, deps())

    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledWith(region(1))
    expect(scheduled).toHaveLength(0)
  })

  it('performs one leading and one trailing sync for rapid calls within the interval', () => {
    scheduleThrottledRegionSync(region(1), sync, state, deps())
    sync.mockClear()
    now = 10

    scheduleThrottledRegionSync(region(2), sync, state, deps())
    scheduleThrottledRegionSync(region(3), sync, state, deps())
    scheduleThrottledRegionSync(region(4), sync, state, deps())

    expect(sync).not.toHaveBeenCalled()
    expect(scheduled).toHaveLength(1)
    expect(scheduled[0]!.delay).toBe(90)

    now = 100
    scheduled[0]!.callback()

    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledWith(region(4))
  })

  it('syncs again immediately once the interval has elapsed', () => {
    scheduleThrottledRegionSync(region(1), sync, state, deps())
    sync.mockClear()
    now = 150

    scheduleThrottledRegionSync(region(2), sync, state, deps())

    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledWith(region(2))
    expect(scheduled).toHaveLength(0)
  })

  it('skips in-gesture syncs when intervalMs is 0', () => {
    scheduleThrottledRegionSync(region(1), sync, state, {
      ...deps(),
      intervalMs: 0,
    })
    scheduleThrottledRegionSync(region(2), sync, state, {
      ...deps(),
      intervalMs: 0,
    })

    expect(sync).not.toHaveBeenCalled()
    expect(scheduled).toHaveLength(0)
  })

  it('asks again for each region it holds, and syncs once it may', () => {
    const shouldHold = jest.fn((next: Region) => next.latitude < 3)
    const holding = { ...deps(), shouldHold }
    scheduleThrottledRegionSync(region(1), sync, state, holding)
    now = 100
    scheduleThrottledRegionSync(region(2), sync, state, holding)
    expect(sync).not.toHaveBeenCalled()

    now = 200
    scheduleThrottledRegionSync(region(3), sync, state, holding)
    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledWith(region(3))
    // Both held syncs were cancelled: the later region replaces them.
    expect(holding.clearSchedule).toHaveBeenCalledTimes(2)
    expect(state.timerId).toBeNull()
  })

  it('asks no more often than the interval', () => {
    const shouldHold = jest.fn(() => true)
    const holding = { ...deps(), shouldHold }
    for (now = 0; now < 100; now += 16) {
      scheduleThrottledRegionSync(region(now), sync, state, holding)
    }
    expect(shouldHold).toHaveBeenCalledTimes(1)
  })

  it('syncs a held region when no other follows it', () => {
    const holding = { ...deps(), shouldHold: () => true }
    scheduleThrottledRegionSync(region(1), sync, state, holding)
    now = 50
    scheduleThrottledRegionSync(region(2), sync, state, holding)
    expect(scheduled).toHaveLength(1)

    now = 0
    while (state.timerId != null) {
      expect(sync).not.toHaveBeenCalled()
      const timer = scheduled.at(-1)!
      now += timer.delay
      timer.callback()
    }
    expect(now).toBe(300)
    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledWith(region(2))
  })

  it('does not take a blocked UI thread for a map that stopped', () => {
    const holding = { ...deps(), shouldHold: () => true }
    scheduleThrottledRegionSync(region(1), sync, state, holding)

    // No region arrives while bubbles are drawn. Then the timer that ran out
    // meanwhile comes first, and the regions of the moving map after it.
    now = 900
    scheduled[0]!.callback()
    expect(sync).not.toHaveBeenCalled()

    const pending = state.timerId!
    scheduleThrottledRegionSync(region(2), sync, state, holding)
    expect(holding.clearSchedule).toHaveBeenCalledWith(pending)
    expect(sync).not.toHaveBeenCalled()
  })

  it('holds a trailing sync too', () => {
    let hold = false
    const holding = { ...deps(), shouldHold: () => hold }
    scheduleThrottledRegionSync(region(1), sync, state, holding)
    now = 50
    scheduleThrottledRegionSync(region(2), sync, state, holding)
    hold = true
    now = 100
    scheduled[0]!.callback()
    expect(sync).toHaveBeenCalledTimes(1)
    expect(state.timerId).not.toBeNull()
  })
})

describe('flushThrottledRegionSync', () => {
  let state: ThrottleRegionSyncState
  let now: number
  let sync: Mock<(region: Region) => void>
  let clearSchedule: Mock<(timerId: ReturnType<typeof setTimeout>) => void>

  beforeEach(() => {
    state = createThrottleRegionSyncState()
    now = 0
    sync = jest.fn()
    clearSchedule = jest.fn()
  })

  it('cancels a pending trailing sync and syncs the settled region immediately', () => {
    const timerId = 1 as unknown as ReturnType<typeof setTimeout>
    state.timerId = timerId
    state.latestRegion = region(3)

    flushThrottledRegionSync(region(5), sync, state, {
      now: () => now,
      clearSchedule,
    })

    expect(clearSchedule).toHaveBeenCalledWith(timerId)
    expect(state.timerId).toBeNull()
    expect(sync).toHaveBeenCalledWith(region(5))
  })
})
