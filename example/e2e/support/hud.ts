import type { Screen } from 'e2e'
import { expect } from 'e2e'

/** How often the dev HUD and the fleet status read their counters. */
const SAMPLE_INTERVAL_MS = 500

/**
 * The first number of a status line: 40 in `Visible points: 40 of 40`. A line
 * without one, such as `Clusters: –`, throws, so nothing can pass on it.
 */
function parseNumber(testID: string, text: string | null): number {
  const digits = text?.match(/^[^:]+: (\d+)/)?.[1]
  if (digits == null) {
    throw new Error(`${testID} has no number: ${JSON.stringify(text)}`)
  }
  return Number(digits)
}

/** Reads the status lines of a scenario and the dev HUD over it as numbers. */
export class Hud {
  readonly #screen: Screen

  constructor(screen: Screen) {
    this.#screen = screen
  }

  /** What a line says now. */
  async read(testID: string): Promise<number> {
    const line = this.#screen.getByTestId(testID)
    return parseNumber(testID, await line.textContent())
  }

  /** Waits until a line's number passes: `await hud.expect(id).toBe(5)`. */
  expect(testID: string, { timeout }: { timeout?: number } = {}) {
    return expect.poll(() => this.read(testID), { message: testID, timeout })
  }

  /**
   * Zeroes the counters and waits for it. The HUD takes a new sample as it
   * resets, so its gauges are current too.
   */
  async reset(): Promise<void> {
    await this.#screen.getByTestId('hud-reset').tap()
    await this.expect('hud-engine-builds').toBe(0)
    await this.expect('hud-marker-mounts').toBe(0)
  }

  /**
   * Waits until a line keeps its number for three samples and returns it, for
   * the end of a movement whose result depends on the size of the screen.
   */
  async settled(testID: string): Promise<number> {
    let value = await this.read(testID)
    let since = Date.now()
    await expect
      .poll(
        async () => {
          const next = await this.read(testID)
          if (next !== value) {
            value = next
            since = Date.now()
          }
          return Date.now() - since
        },
        { message: `${testID} never settled` }
      )
      .toBeGreaterThanOrEqual(3 * SAMPLE_INTERVAL_MS)
    return value
  }

  /**
   * Fails when one of these numbers changes. Counters are sampled, so a zero on
   * screen may be older than what just happened: prove first that the operation
   * is over, then this reads until three more samples are in.
   */
  async expectToStay(numbers: Record<string, number>): Promise<void> {
    const end = Date.now() + 3 * SAMPLE_INTERVAL_MS
    let last: boolean
    do {
      last = Date.now() >= end
      for (const [testID, value] of Object.entries(numbers)) {
        expect(await this.read(testID), testID).toBe(value)
      }
    } while (!last)
  }
}
