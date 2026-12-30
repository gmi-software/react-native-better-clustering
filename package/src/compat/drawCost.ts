/** Interval between cluster updates while the map moves, with `'auto'`. */
export const AUTO_INTERVAL_MS = 100

/**
 * Longest a change of the cluster level may hold the map while it moves. A
 * change that takes longer waits until the map stops.
 */
const MOTION_BUDGET_MS = 100

/** Fewer views than this draw too fast to time against a frame. */
const MIN_MEASURED_VIEWS = 20

const KEPT_SAMPLES = 3

/** The two frames a sample waits for, which pass even when nothing is drawn. */
const TWO_FRAMES_MS = 34

/** More views than a screen has room for. */
const MOST_VIEWS = 500

/**
 * What drawing one new marker view costs on this device, in ms: the last few
 * samples, oldest first.
 */
export type DrawCostSamples = number[]

/** Notes that `views` new marker views were on the map after `elapsedMs`. */
export function addDrawCostSample(
  samples: DrawCostSamples,
  views: number,
  elapsedMs: number
): void {
  if (views < MIN_MEASURED_VIEWS) {
    return
  }
  samples.push(Math.max(0, elapsedMs - TWO_FRAMES_MS) / views)
  if (samples.length > KEPT_SAMPLES) {
    samples.shift()
  }
}

/**
 * The cost of one view: the lowest of the samples. Other work, such as an app
 * that starts or was in the background, only ever makes a sample longer. `0`
 * before the first one.
 */
export function drawCostOf(samples: DrawCostSamples): number {
  return samples.length === 0 ? 0 : Math.min(...samples)
}

/** Whether drawing `views` new marker views is too slow for a moving map. */
export function exceedsMotionBudget(
  samples: DrawCostSamples,
  views: number
): boolean {
  return drawCostOf(samples) * views > MOTION_BUDGET_MS
}

/** Whether any change of the cluster level could be: when not, don't count. */
export function canExceedMotionBudget(samples: DrawCostSamples): boolean {
  return exceedsMotionBudget(samples, MOST_VIEWS)
}
