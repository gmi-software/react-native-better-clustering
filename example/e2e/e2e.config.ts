import { mobile } from '@e2e-dev/mobile'
import { defineConfig } from 'e2e'

// A misspelt value would run the tests that a dead map can only fail.
const mapsKey = process.env.ANDROID_MAPS_KEY
if (mapsKey != null && mapsKey !== 'placeholder') {
  throw new Error(
    'ANDROID_MAPS_KEY is `placeholder` or not set; it is not the key itself. See "End-to-end tests" in CONTRIBUTING.md.'
  )
}

const app = { bundleId: 'com.nitromapcluster.example' }

export default defineConfig({
  projectId: 'better-clustering-example',
  tests: ['tests/**/*.e2e.ts'],
  output: 'output',
  workers: 1,
  retries: 0,
  assertionTimeout: 10_000,
  targets: [
    {
      name: 'ios',
      engine: mobile({ platform: 'ios', device: process.env.IOS_DEVICE }),
      app,
    },
    {
      name: 'android',
      engine: mobile({
        platform: 'android',
        device: process.env.ANDROID_SERIAL,
      }),
      app,
    },
  ],
})
