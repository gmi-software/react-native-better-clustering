import { expect } from 'e2e'
import { test } from '../support/test.ts'

for (const { id, count, timeout } of [
  { id: 'large-10k', count: 10_000, timeout: 60_000 },
  { id: 'large-50k', count: 50_000, timeout: 120_000 },
]) {
  test(
    `${count} markers are all on the map after one build`,
    { timeout: timeout + 120_000 },
    async ({ hud, openScenario }) => {
      await openScenario(id)
      await hud.expect('visible-points', { timeout }).toBe(count)
      await hud.expect('hud-clusters').toBeGreaterThan(0)
      // A number once the first markers are there, `loading…` before.
      expect(await hud.read('first-markers')).toBeGreaterThan(0)
      await hud.expect('hud-engine-builds').toBe(1)
      await hud.expectToStay({ 'hud-engine-builds': 1 })
    }
  )
}
