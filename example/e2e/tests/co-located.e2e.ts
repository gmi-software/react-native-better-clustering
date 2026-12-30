// On iOS, react-native-maps reports no region for an animateToRegion that
// leaves a very high zoom for a distant spot, so no test here jumps away from a
// zoomed-in press.
import type { Screen } from 'e2e'
import { expect } from 'e2e'
import type { Hud } from '../support/hud.ts'
import { needsLiveMap, test } from '../support/test.ts'

test.beforeEach(async ({ hud, openScenario, platform }) => {
  test.skip(...needsLiveMap(platform))
  await openScenario('co-located')
  await hud.expect('hud-engine-builds', { timeout: 30_000 }).toBe(1)
})

/** Flies to a spot whose markers are one bubble, in the middle of the map. */
async function flyToBubble(
  hud: Hud,
  screen: Screen,
  button: string,
  points: number
) {
  await screen.getByTestId(button).tap()
  await hud.expect('visible-points').toBe(points)
  await hud.expect('hud-clusters').toBe(1)
  await hud.expect('hud-markers-mounted').toBe(0)
}

/** Presses what is in the middle of the map. */
async function pressBubble(screen: Screen, points: number) {
  const map = screen.getByTestId('map')
  const box = await map.boundingBox()
  if (box == null) {
    throw new Error('The map has no place on the screen.')
  }
  await map.tap({
    position: {
      x: Math.round(box.width / 2),
      y: Math.round(box.height / 2),
    },
  })
  await expect(screen.getByTestId('last-press')).toHaveText(
    `Last cluster press: ${points} markers`
  )
}

test('5 markers at one spot spiderfy from zoom 19, and only there', async ({
  hud,
  screen,
}) => {
  await screen.getByTestId('go-small-close').tap()
  await hud.expect('visible-points').toBe(5)
  await hud.expect('hud-markers-mounted').toBe(5)
  // Nobody pressed them.
  await expect(screen.getByTestId('last-press')).toHaveText(
    'Last cluster press: none'
  )
  await flyToBubble(hud, screen, 'go-small', 5)
})

test('below zoom 19 a press spiderfies them', async ({ hud, screen }) => {
  await flyToBubble(hud, screen, 'go-small', 5)
  await pressBubble(screen, 5)
  await hud.expect('hud-markers-mounted').toBe(5)
})

test('1000 markers at one spot stay a bubble when pressed', async ({
  hud,
  screen,
}) => {
  await flyToBubble(hud, screen, 'go-large', 1000)
  await hud.reset()
  await pressBubble(screen, 1000)
  await hud.expectToStay({
    'hud-marker-mounts': 0,
    'hud-markers-mounted': 0,
    'hud-clusters': 1,
  })
})

test('12 markers close together split by zooming', async ({ hud, screen }) => {
  await screen.getByTestId('go-nearby').tap()
  await hud.expect('visible-points').toBe(12)
  await pressBubble(screen, 12)
  await hud.expect('hud-markers-mounted').toBeGreaterThanOrEqual(6)
  // A spider would add all 12 markers and keep the bubble. After a zoom each
  // marker stands alone or in a bubble, so together they are never more than 12.
  const markers = await hud.settled('hud-markers-mounted')
  expect(markers + (await hud.read('hud-clusters'))).toBeLessThanOrEqual(12)
})
