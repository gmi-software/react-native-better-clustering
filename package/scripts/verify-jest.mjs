// Runs Jest in an app outside this workspace, to check that an app can test a
// screen with `MapView` as docs/docs/testing.md says. The app is
// test/jest-app: `npm ci` installs its locked dependencies, and the packed
// library is unpacked next to them, as npm would install it. The Jest config,
// the setup file and one test are the page's own code blocks, so the page
// cannot go out of date.
//
// Needs the npm registry. Expects lib/ to be built already (`bun run build`).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const { name } = JSON.parse(
  fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')
)
const PAGE = 'docs/docs/testing.md'

// The titles of the code blocks to use, and the file each one becomes.
const BLOCKS = {
  'jest.config.js (bare React Native)': 'jest.config.js',
  'jest.setup.js': 'jest.setup.js',
  'MapScreen.test.tsx': 'MapScreen.test.tsx',
}

if (!fs.existsSync(path.join(packageRoot, 'lib/commonjs/jest/index.js'))) {
  console.error('lib/ is missing — run `bun run build` first.')
  process.exit(1)
}

const page = fs
  .readFileSync(path.join(packageRoot, '..', PAGE), 'utf8')
  .replaceAll('\r\n', '\n')
const blocks = new Map(
  [...page.matchAll(/^```\w+ title="(.+)"\n([\s\S]*?)^```$/gm)].map(
    ([, title, code]) => [title, code]
  )
)
for (const title of Object.keys(BLOCKS)) {
  if (!blocks.has(title)) {
    console.error(`${PAGE} has no code block with the title "${title}".`)
    process.exit(1)
  }
}

const app = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-jest-'))
try {
  fs.cpSync(path.join(packageRoot, 'test/jest-app'), app, {
    recursive: true,
    filter: (source) => path.basename(source) !== 'node_modules',
  })
  execFileSync(
    'npm',
    ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'],
    { cwd: app, stdio: 'inherit' }
  )

  const tarball = execFileSync(
    'npm',
    ['pack', '--ignore-scripts', '--silent', '--pack-destination', app],
    { cwd: packageRoot, encoding: 'utf8' }
  )
    .trim()
    .split('\n')
    .pop()
  const installed = path.join(app, 'node_modules', name)
  fs.mkdirSync(installed, { recursive: true })
  execFileSync('tar', [
    '-xzf',
    path.join(app, tarball),
    '-C',
    installed,
    '--strip-components=1',
  ])

  for (const [title, file] of Object.entries(BLOCKS)) {
    fs.writeFileSync(path.join(app, file), blocks.get(title))
  }
  execFileSync(
    process.execPath,
    [path.join(app, 'node_modules/jest/bin/jest.js'), '--ci', '--no-cache'],
    { cwd: app, stdio: 'inherit' }
  )
} catch (error) {
  // npm and Jest have already printed what failed.
  console.error(`Jest verification failed: ${error.message}`)
  // Not process.exit(), which would skip the cleanup in `finally`.
  process.exitCode = 1
} finally {
  fs.rmSync(app, { recursive: true, force: true })
}
