import { test as base } from '@e2e-dev/mobile'
import type { Locator, Screen } from 'e2e'
import { expect } from 'e2e'
import { Hud } from './hud.ts'

interface Fixtures {
  /**
   * Starts the app again and opens a scenario from its menu. The app keeps
   * nothing on disk, so a new process is a known state.
   */
  openScenario: (id: string) => Promise<void>
  hud: Hud
}

interface WorkerFixtures {
  /** Closes the app after the last test, with any feed that still runs in it. */
  closeAppAtEnd: void
}

export const test = base.extend<Fixtures, WorkerFixtures>({
  closeAppAtEnd: [
    async ({ device }, provide) => {
      await provide()
      await device.closeApp()
    },
    { scope: 'worker', auto: true },
  ],
  openScenario: async ({ app, screen }, provide) => {
    await provide(async (id) => {
      await app.open()
      await expect(screen.getByTestId('scenario-menu')).toBeVisible({
        timeout: 60_000,
      })
      const item = screen.getByTestId(`scenario-${id}`)
      await scrollToRow(screen, item)
      await item.tap()
      await expect(screen.getByTestId('back')).toBeVisible()
    })
  },
  hud: async ({ screen }, provide) => {
    await provide(new Hud(screen))
  },
})

/**
 * Scrolls the menu to a row, and up from its bottom tenth. The list runs on
 * under Android's navigation bar, and for a moment after the start the runner
 * takes a row under the bar for a visible one. Then the row is gone.
 */
async function scrollToRow(screen: Screen, row: Locator): Promise<void> {
  await screen.scrollUntilVisible(row)
  const menu = screen.getByTestId('scenario-menu')
  const list = await menu.boundingBox()
  // The menu itself once the row is gone: a read of the row would wait for it.
  const box = await row.or(menu).last().boundingBox()
  if (
    list != null &&
    box != null &&
    box.y + box.height > list.y + list.height * 0.9
  ) {
    // Slow enough not to fling the list, so the row stays on the screen.
    await screen.swipe({
      from: { x: '50%', y: '75%' },
      to: { x: '50%', y: '45%' },
      duration: 600,
    })
  }
}

/**
 * With the placeholder key of `app.json`, Google Maps draws nothing, reports no
 * region and does not move its camera. A test that needs any of these starts
 * with `test.skip(...needsLiveMap(platform))`.
 */
export function needsLiveMap(platform: string): [boolean, string] {
  const key = process.env.ANDROID_MAPS_KEY
  if (platform === 'android' && key && key !== 'placeholder') {
    // Misspelt, it would run a test that a dead map can only fail.
    throw new Error(
      'ANDROID_MAPS_KEY is `placeholder` or not set; it is not the key itself. See "End-to-end tests" in CONTRIBUTING.md.'
    )
  }
  return [
    platform === 'android' && key === 'placeholder',
    'needs a map that moves: this build has the placeholder Google Maps key',
  ]
}
