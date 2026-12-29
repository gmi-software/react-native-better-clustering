import { expect } from 'e2e'
import { needsLiveMap, test } from '../support/test.ts'

test('markers on both sides of ±180° are all found', async ({
  hud,
  openScenario,
}) => {
  await openScenario('antimeridian')
  await hud.expect('hud-engine-builds', { timeout: 30_000 }).toBe(1)
  await hud.expect('visible-points').toBe(40)
  await hud.expectToStay({ 'hud-engine-builds': 1 })
})

test('they are found again after the map moved away and back', async ({
  hud,
  openScenario,
  platform,
  screen,
}) => {
  test.skip(...needsLiveMap(platform))
  await openScenario('antimeridian')
  await hud.expect('visible-points', { timeout: 30_000 }).toBe(40)

  // Moving away first makes the 40 at the end a new answer, not the old one.
  await screen.swipe({
    from: { x: '90%', y: '55%' },
    to: { x: '10%', y: '55%' },
    duration: 300,
  })
  await hud.expect('visible-points').toBeLessThan(40)
  // On iOS, react-native-maps can report no region for an animateToRegion that
  // interrupts the glide after a swipe, so let the map come to rest.
  expect(await hud.settled('visible-points')).toBeLessThan(40)
  await screen.getByTestId('recentre').tap()
  await hud.expect('visible-points').toBe(40)
})
