import { expect } from 'e2e'
import { test } from '../support/test.ts'

const options = { tags: ['smoke'] }

test.beforeEach(async ({ hud, openScenario }) => {
  await openScenario('live-data')
  await hud.expect('visible-points', { timeout: 30_000 }).toBe(100)
  await hud.expect('hud-engine-builds').toBe(1)
  await hud.reset()
})

test(
  'every change of the data reaches the map through one build',
  options,
  async ({ hud, screen }) => {
    let builds = 0
    for (const { button, count } of [
      { button: 'append-100', count: 200 },
      { button: 'remove-oldest', count: 199 },
      { button: 'remove-newest', count: 198 },
      { button: 'append-1', count: 199 },
    ]) {
      await screen.getByTestId(button).tap()
      await hud.expect('marker-count').toBe(count)
      await hud.expect('visible-points').toBe(count)
      builds += 1
      await hud.expect('hud-engine-builds').toBe(builds)
    }
    await hud.expectToStay({ 'hud-engine-builds': builds })
  }
)

test(
  'markers that arrive one per second reach the map',
  options,
  async ({ hud, screen }) => {
    await screen.getByTestId('append-100').tap()
    await hud.expect('visible-points').toBe(200)
    const toggle = screen.getByTestId('append-toggle')
    await toggle.check()
    // No upper limit: a slow reader sees the feed further along.
    await hud.expect('visible-points', { timeout: 30_000 }).toBeGreaterThan(201)
    await toggle.uncheck()
    await expect(toggle).not.toBeChecked()

    // The feed is over, so the map has to end at the last marker it sent.
    const count = await hud.read('marker-count')
    await hud.expect('visible-points').toBe(count)
    await hud.expectToStay({ 'marker-count': count, 'visible-points': count })
  }
)
