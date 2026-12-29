import { mobile } from '@e2e-dev/mobile'
import { defineConfig } from 'e2e'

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
