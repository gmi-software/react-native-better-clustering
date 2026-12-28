import { expect } from 'e2e'
import { test } from '../support/test.ts'

test.beforeEach(async ({ hud, openScenario }) => {
  await openScenario('parent-state')
  // `onMarkersChange={setVisible}` with inline children settles (#12).
  await hud.expect('visible-points', { timeout: 30_000 }).toBe(60)
  await hud.expect('hud-engine-builds').toBe(1)
  // Some markers stand alone, so a remount would count.
  await hud.expect('hud-markers-mounted').toBeGreaterThan(0)
  await hud.reset()
})

test('re-renders of the parent neither rebuild nor remount', async ({
  hud,
  screen,
}) => {
  const toggle = screen.getByTestId('rerender-toggle')
  await toggle.check()
  await hud.expect('rerenders').toBeGreaterThanOrEqual(6)
  await toggle.uncheck()
  await expect(toggle).not.toBeChecked()
  await hud.expectToStay({ 'hud-marker-mounts': 0, 'hud-engine-builds': 0 })
})

test('neither does a selection', async ({ hud, screen }) => {
  const selection = screen.getByTestId('selection')
  await expect(selection).toHaveText('Selected: nothing')
  await screen.getByTestId('visible-row-0').tap()
  await expect(selection).toHaveText(/^Selected: (marker|cluster of) \S+$/)
  await hud.expectToStay({ 'hud-marker-mounts': 0, 'hud-engine-builds': 0 })
})
