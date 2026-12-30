import { describe, expect, it } from 'bun:test'

import {
  addDrawCostSample,
  canExceedMotionBudget,
  drawCostOf,
  exceedsMotionBudget,
  type DrawCostSamples,
} from './drawCost'

describe('draw cost', () => {
  it('holds nothing before the first sample', () => {
    expect(exceedsMotionBudget([], 10_000)).toBe(false)
    expect(canExceedMotionBudget([])).toBe(false)
  })

  it('counts what drawing took on top of the two frames it waits for', () => {
    const samples: DrawCostSamples = []
    addDrawCostSample(samples, 100, 734)
    expect(drawCostOf(samples)).toBe(7)
    expect(exceedsMotionBudget(samples, 14)).toBe(false)
    expect(exceedsMotionBudget(samples, 15)).toBe(true)
  })

  it('never holds on a device that draws within the frames', () => {
    const samples: DrawCostSamples = []
    addDrawCostSample(samples, 100, 20)
    expect(drawCostOf(samples)).toBe(0)
    expect(canExceedMotionBudget(samples)).toBe(false)
  })

  it('ignores a sample of too few views', () => {
    const samples: DrawCostSamples = []
    addDrawCostSample(samples, 19, 5000)
    expect(samples).toEqual([])
  })

  it('takes the lowest of the last three samples', () => {
    const samples: DrawCostSamples = []
    // The app was in the background: the frames came a minute later.
    addDrawCostSample(samples, 100, 60_034)
    addDrawCostSample(samples, 100, 134)
    expect(drawCostOf(samples)).toBe(1)
    addDrawCostSample(samples, 100, 734)
    addDrawCostSample(samples, 100, 834)
    expect(drawCostOf(samples)).toBe(1)
    addDrawCostSample(samples, 100, 934)
    expect(drawCostOf(samples)).toBe(7)
  })
})
