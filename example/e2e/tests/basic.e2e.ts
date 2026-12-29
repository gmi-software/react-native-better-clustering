import { expect } from 'e2e'
import { test } from '../support/test.ts'

const options = { tags: ['smoke'] }

test(
  'Basic opens on clusters, and back leads to the menu',
  options,
  async ({ hud, openScenario, platform, screen }) => {
    await openScenario('basic')
    await hud.expect('visible-points', { timeout: 30_000 }).toBe(2000)
    await hud.expect('hud-clusters').toBeGreaterThan(0)
    await hud.expect('hud-engine-builds').toBe(1)
    // Every point is on the map, but most of them inside a cluster.
    expect(await hud.read('hud-markers-mounted')).toBeLessThan(2000)
    // The counts come from the index. That a bubble with a count is on the map
    // only iOS can tell: Android draws a marker's view into a bitmap.
    if (platform === 'ios') {
      await expect(screen.getByText(/^\d+$/).first()).toBeVisible()
    }
    await hud.expectToStay({ 'hud-engine-builds': 1 })

    await screen.getByTestId('back').tap()
    await expect(screen.getByTestId('scenario-menu')).toBeVisible()
  }
)
