import type { Screen } from 'e2e'
import { expect } from 'e2e'
import type { Hud } from '../support/hud.ts'
import { needsLiveMap, test } from '../support/test.ts'

const VEHICLES = 20

test.beforeEach(async ({ hud, openScenario, screen }) => {
  await openScenario('live-fleet')
  await expect(screen.getByTestId('fleet-index')).toHaveText('Index: current', {
    timeout: 30_000,
  })
  await screen.getByTestId('rate-10').tap()
  await hud.expect('rate').toBe(10)
})

test('the index keeps up with a feed of 10 updates a second', async ({
  hud,
  screen,
}) => {
  await hud.reset()
  // Ten updates a second over 10k static markers, each a full rebuild.
  const stream = screen.getByTestId('stream-toggle')
  await stream.check()
  await hud
    .expect('hud-engine-builds', { timeout: 30_000 })
    .toBeGreaterThanOrEqual(5)
  await expect(screen.getByTestId('fleet-lag')).toHaveText(
    /^Index lag: \d+ ms \(max \d+ ms\)$/
  )
  await stream.uncheck()
  await expect(stream).not.toBeChecked()

  // The status is sampled apart from the HUD. Its zero comes from a sample
  // after the feed stopped, and so does what it says about the index then.
  await hud.expect('fleet-updates').toBeGreaterThan(0)
  await hud.reset()
  await hud.expect('fleet-updates').toBe(0)
  await expect(screen.getByTestId('fleet-index')).toHaveText('Index: current', {
    timeout: 30_000,
  })
})

/** Takes the vehicles out of the index, which is one build. */
async function uncluster(hud: Hud, screen: Screen) {
  await hud.reset()
  await screen.getByTestId('unclustered-toggle').check()
  await hud.expect('hud-engine-builds', { timeout: 30_000 }).toBe(1)
  await expect(screen.getByTestId('fleet-index')).toHaveText(
    'Index: vehicles not indexed'
  )
  // Now each vehicle is a marker of its own.
  await hud.expect('hud-markers-mounted').toBeGreaterThanOrEqual(VEHICLES)
}

/** Moves the vehicles at least 20 times, counted from zero, and stops them. */
async function drive(hud: Hud, screen: Screen) {
  await hud.reset()
  await hud.expect('fleet-updates').toBe(0)
  await hud.expect('fleet-static-mounts').toBe(0)
  const stream = screen.getByTestId('stream-toggle')
  await stream.check()
  await hud
    .expect('fleet-updates', { timeout: 30_000 })
    .toBeGreaterThanOrEqual(20)
  await stream.uncheck()
  await expect(stream).not.toBeChecked()
}

test('vehicles with cluster={false} move without a build', async ({
  hud,
  screen,
}) => {
  await uncluster(hud, screen)
  await drive(hud, screen)
  await hud.expectToStay({ 'hud-engine-builds': 0 })
})

test('they leave the static markers on the map mounted', async ({
  hud,
  platform,
  screen,
}) => {
  test.skip(...needsLiveMap(platform))
  await screen.getByTestId('static-1000').tap()
  await hud.expect('static-count').toBe(1000)
  await uncluster(hud, screen)
  // From afar every static marker is inside a cluster, where a remount would
  // not show. Zoom in until some stand alone.
  for (let zooms = 0; zooms < 5; zooms += 1) {
    if ((await hud.settled('fleet-static-mounts')) > 0) {
      break
    }
    await screen.doubleTapAt({ x: '50%', y: '35%' })
  }
  await hud.expect('fleet-static-mounts').toBeGreaterThan(0)

  await drive(hud, screen)
  await hud.expectToStay({ 'hud-engine-builds': 0, 'fleet-static-mounts': 0 })
})
