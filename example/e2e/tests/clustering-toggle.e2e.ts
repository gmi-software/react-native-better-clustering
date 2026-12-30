import { test } from '../support/test.ts'

test('clusteringEnabled off shows every marker, and on clusters them again', async ({
  hud,
  openScenario,
  screen,
}) => {
  await openScenario('clustering-toggle')
  await hud.expect('hud-engine-builds', { timeout: 30_000 }).toBe(1)
  await hud.expect('hud-clusters').toBeGreaterThan(0)
  await hud.expect('hud-markers-mounted').toBeLessThan(300)

  const toggle = screen.getByTestId('clustering-toggle')
  await toggle.uncheck()
  await hud.expect('hud-markers-mounted').toBe(300)
  await hud.expect('hud-clusters').toBe(0)

  await toggle.check()
  await hud.expect('hud-markers-mounted').toBeLessThan(300)
  await hud.expect('hud-clusters').toBeGreaterThan(0)
  // From the index it kept, so the map was never empty.
  await hud.expect('hud-engine-builds').toBe(1)
})
