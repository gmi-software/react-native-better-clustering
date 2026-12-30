import { expect } from 'e2e'
import { test } from '../support/test.ts'

/** The time an index took, as the sheet writes it: `0.31 s`. */
const BUILD_TIME = /^\d+\.\d\d s$/

test(
  'Showcase loads its places, filters them, and leads back to the menu',
  { tags: ['smoke'] },
  async ({ openScenario, screen }) => {
    await openScenario('showcase')
    const title = screen.getByTestId('showcase-title')
    // The dot replaces the ring once the index holds the places asked for.
    const ready = screen.getByTestId('showcase-ready')
    await expect(title).toHaveText('50,000 places', { timeout: 60_000 })
    await expect(ready).toBeVisible({ timeout: 60_000 })
    await expect(screen.getByTestId('showcase-built')).toHaveText(BUILD_TIME)

    // A quarter of the places, give or take: each has one of four categories.
    await screen.getByTestId('showcase-category-parks').tap()
    await expect(title).toHaveText(/^1[123],\d{3} parks$/)
    await expect(ready).toBeVisible({ timeout: 30_000 })

    await screen.getByTestId('showcase-category-all').tap()
    await expect(title).toHaveText('50,000 places')
    await expect(ready).toBeVisible({ timeout: 30_000 })

    await screen.getByTestId('back').tap()
    await expect(screen.getByTestId('scenario-menu')).toBeVisible()
  }
)

test('Showcase runs on react-native-map-clustering with the same screen', async ({
  openScenario,
  screen,
}) => {
  await openScenario('showcase')
  const title = screen.getByTestId('showcase-title')
  const subtitle = screen.getByTestId('showcase-subtitle')
  const ready = screen.getByTestId('showcase-ready')
  await expect(ready).toBeVisible({ timeout: 60_000 })

  // Fewer places: that library builds its index on the JS thread.
  await screen.getByTestId('showcase-options').tap()
  await screen.getByTestId('showcase-count-10000').tap()
  await expect(title).toHaveText('10,000 places', { timeout: 60_000 })
  await screen.getByTestId('showcase-options').tap()
  await screen.getByTestId('showcase-lib-rnmc').tap()
  await expect(subtitle).toHaveText('map-clustering 4.0.0')
  await expect(title).toHaveText('10,000 places', { timeout: 60_000 })
  await expect(ready).toBeVisible({ timeout: 60_000 })
  // Its index is the answer here too, without a move of the map.
  await expect(screen.getByTestId('showcase-built')).toHaveText(BUILD_TIME)

  await screen.getByTestId('showcase-category-parks').tap()
  await expect(title).toHaveText(/^2,\d{3} parks$/)
  await expect(ready).toBeVisible({ timeout: 60_000 })
  await expect(screen.getByTestId('showcase-built')).toHaveText(BUILD_TIME)
})
