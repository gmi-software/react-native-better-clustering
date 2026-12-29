import { expect } from 'e2e'
import { test } from '../support/test.ts'

const options = { tags: ['smoke'] }

test.beforeEach(async ({ hud, openScenario }) => {
  await openScenario('parent-state')
  // `onMarkersChange={setVisible}` with inline children settles (#12).
  await hud.expect('visible-points', { timeout: 30_000 }).toBe(60)
  await hud.expect('hud-engine-builds').toBe(1)
  // Some markers stand alone, so a remount would count.
  await hud.expect('hud-markers-mounted').toBeGreaterThan(0)
  await hud.reset()
})

test(
  're-renders of the parent neither rebuild nor remount',
  options,
  async ({ hud, screen }) => {
    const toggle = screen.getByTestId('rerender-toggle')
    await toggle.check()
    await hud.expect('rerenders').toBeGreaterThanOrEqual(6)
    await toggle.uncheck()
    await expect(toggle).not.toBeChecked()
    await hud.expectToStay({ 'hud-marker-mounts': 0, 'hud-engine-builds': 0 })
  }
)

// A selected cluster is a prop of the map, a selected marker one of its children.
for (const { kind, text } of [
  { kind: 'cluster', text: /^Cluster of \d+$/ },
  { kind: 'marker', text: /^Marker \d+-\d+$/ },
]) {
  test(`neither does selecting a ${kind}`, options, async ({ hud, screen }) => {
    const selection = screen.getByTestId('selection')
    await expect(selection).toHaveText('Selected: nothing')
    const row = screen.getByText(text).first()
    // The list under the map shows a few rows at a time, clusters first.
    for (let swipes = 0; swipes < 8 && !(await row.isVisible()); swipes += 1) {
      await screen.swipe({
        from: { x: '50%', y: '92%' },
        to: { x: '50%', y: '84%' },
        duration: 400,
      })
    }
    await row.tap()
    await expect(selection).toHaveText(new RegExp(`^Selected: ${kind} `))
    await hud.expectToStay({ 'hud-marker-mounts': 0, 'hud-engine-builds': 0 })
  })
}
