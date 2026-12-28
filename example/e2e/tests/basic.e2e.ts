import { expect } from 'e2e'
import { test } from '../support/test.ts'

test('Basic opens on clusters, and back leads to the menu', async ({
  hud,
  openScenario,
  screen,
}) => {
  await openScenario('basic')
  await hud.expect('visible-points', { timeout: 30_000 }).toBe(2000)
  await hud.expect('hud-clusters').toBeGreaterThan(0)
  await hud.expect('hud-engine-builds').toBe(1)
  // Every point is on the map, but most of them inside a cluster.
  expect(await hud.read('hud-markers-mounted')).toBeLessThan(2000)

  await screen.getByTestId('back').tap()
  await expect(screen.getByTestId('scenario-menu')).toBeVisible()
})
