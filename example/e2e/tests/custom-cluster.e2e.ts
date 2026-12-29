import { expect } from 'e2e'
import { test } from '../support/test.ts'

test('renderCluster draws every cluster', async ({
  hud,
  openScenario,
  platform,
  screen,
}) => {
  await openScenario('custom-cluster')
  await hud.expect('hud-engine-builds', { timeout: 30_000 }).toBe(1)
  await hud.expect('hud-clusters').toBeGreaterThan(0)
  // As many bubbles of the app as the library reports clusters.
  await expect(async () => {
    expect(await hud.read('custom-clusters')).toBe(
      await hud.read('hud-clusters')
    )
  }).toPass({ timeout: 10_000 })
  // Mounted is not yet in the right place. Android draws a marker's view into a
  // bitmap, so only iOS can tell.
  if (platform === 'ios') {
    await expect(screen.getByTestId('custom-cluster').first()).toBeVisible()
  }
})
