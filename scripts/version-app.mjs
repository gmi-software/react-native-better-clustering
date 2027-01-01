// Creates a new app with one set of versions, installs the packed library in it
// with npm, and makes a Release build of the whole app, as a user would.
//
//   node scripts/version-app.mjs <versions> <ios|android> <library.tgz> <directory>
//
// The app goes to `directory`, which must not exist, and stays there for a
// closer look. Not under /tmp or /var on macOS: both are links, and Metro of
// Expo 54 does not find the app through them. .github/workflows/versions.yml
// runs every row; docs/docs/compatibility.md explains what we support.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const LIBRARY = 'react-native-better-clustering'

/**
 * `expo`: the SDK, whose own pins `expo install` picks. `reactNative`: an app
 * without Expo. Nitro has no Expo pin, so it is the newest unless given.
 *
 * `iosTarget` and `patchFmt` are the changes docs/docs/compatibility.md asks for
 * with a new Xcode. Without them the build stops in another package, before it
 * compiles this library.
 */
const VERSIONS = {
  'expo-latest': { expo: 'latest', reanimated: true },
  'expo-56': { expo: 'sdk-56', reanimated: true },
  // Reanimated 4.1 did not build for us in new Android apps with these React
  // Native versions, also without this library. It is optional.
  'expo-54': { expo: 'sdk-54', iosTarget: '15.1' },
  // The oldest versions docs/docs/compatibility.md supports.
  'minimum': {
    reactNative: '0.78.3',
    maps: '1.20.1',
    nitro: '0.32.0',
    iosTarget: '15.1',
    patchFmt: true,
  },
  'newest': { reactNative: 'latest', maps: 'latest', nitro: 'latest' },
}

/**
 * Failures in other packages that we know. A failed build counts as passed, with
 * a warning, when `error` matches every compile error in its log, so a second
 * problem still fails. Remove an entry once it is fixed.
 */
const KNOWN_FAILURES = [
  {
    platform: 'android',
    error:
      /react-native-maps\/.*RNMapsSpecs-generated\.cpp:.* 'invokeJavaMethod' is deprecated/,
    url: 'https://github.com/react-native-maps/react-native-maps/issues/6081',
  },
]

const [name, platform, tarball, directory] = process.argv.slice(2)
const versions = VERSIONS[name]
if (
  !versions ||
  !['ios', 'android'].includes(platform) ||
  !tarball ||
  !directory
) {
  console.error(
    `Usage: version-app.mjs <${Object.keys(VERSIONS).join('|')}> <ios|android> <library.tgz> <directory>`
  )
  process.exit(1)
}
const library = path.resolve(tarball)
if (!fs.existsSync(library)) {
  console.error(`${library} does not exist.`)
  process.exit(1)
}

const parent = path.resolve(directory)
fs.mkdirSync(parent)
const app = path.join(parent, 'VersionApp')

// CocoaPods stops with an encoding error without a UTF-8 locale.
const env = {
  ...process.env,
  CI: '1',
  EXPO_NO_TELEMETRY: '1',
  LANG: 'en_US.UTF-8',
  LC_ALL: 'en_US.UTF-8',
}

function run(command, args, cwd = app) {
  console.log(`\n$ ${command} ${args.join(' ')}`)
  const { status, error } = spawnSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
  })
  if (error) throw error
  if (status !== 0) {
    fail(`\`${command} ${args.join(' ')}\` failed.`)
  }
}

/** Runs the build, and returns its status and everything it printed. */
function build(command, args, cwd) {
  console.log(`\n$ ${command} ${args.join(' ')}`)
  const log = path.join(parent, 'build.log')
  // A shell pipe, as the log must go to the console while the build runs.
  const { status, error } = spawnSync(
    'bash',
    ['-c', 'set -o pipefail; "$@" 2>&1 | tee "$0"', log, command, ...args],
    { cwd, env, stdio: 'inherit' }
  )
  if (error) throw error
  return { status, output: fs.readFileSync(log, 'utf8') }
}

function fail(message) {
  console.error(`::error title=${name} (${platform})::${message}`)
  process.exit(1)
}

function createExpoApp() {
  run(
    'npx',
    [
      '--yes',
      'create-expo-app@latest',
      'VersionApp',
      '--template',
      `blank-typescript@${versions.expo}`,
    ],
    parent
  )
  const packages = ['react-native-maps', 'react-native-nitro-modules']
  if (versions.reanimated) {
    packages.push('react-native-reanimated', 'react-native-worklets')
  }
  run('npx', ['expo', 'install', ...packages])
  run('npm', ['install', library])

  const file = path.join(app, 'app.json')
  const config = JSON.parse(fs.readFileSync(file, 'utf8'))
  config.expo.ios = { ...config.expo.ios, bundleIdentifier: 'test.versionapp' }
  config.expo.android = { ...config.expo.android, package: 'test.versionapp' }
  fs.writeFileSync(file, JSON.stringify(config, null, 2))
  run('npx', ['expo', 'prebuild', '--clean', '--platform', platform])
}

function createReactNativeApp() {
  run(
    'npx',
    [
      '--yes',
      '@react-native-community/cli@latest',
      'init',
      'VersionApp',
      '--version',
      versions.reactNative,
      '--pm',
      'npm',
      '--skip-git-init',
      '--install-pods',
      'false',
    ],
    parent
  )
  run('npm', [
    'install',
    library,
    `react-native-maps@${versions.maps}`,
    `react-native-nitro-modules@${versions.nitro}`,
  ])
  if (platform === 'ios') run('pod', ['install'], path.join(app, 'ios'))
}

/** The fmt of React Native 0.78 does not compile with a new Xcode. */
function patchFmt() {
  const file = path.join(app, 'ios/Pods/fmt/include/fmt/base.h')
  const source = fs.readFileSync(file, 'utf8')
  const patched = source.replaceAll(
    'define FMT_USE_CONSTEVAL 1',
    'define FMT_USE_CONSTEVAL 0'
  )
  if (patched === source) fail(`Nothing to patch in ${file}.`)
  fs.chmodSync(file, 0o644)
  fs.writeFileSync(file, patched)
}

function printVersions() {
  console.log(`\n${name} on ${platform}:`)
  const packages = [
    'expo',
    'react-native',
    'react-native-maps',
    'react-native-nitro-modules',
    'react-native-reanimated',
    LIBRARY,
  ]
  const rows = []
  for (const dependency of packages) {
    const file = path.join(app, 'node_modules', dependency, 'package.json')
    if (!fs.existsSync(file)) continue
    rows.push([dependency, JSON.parse(fs.readFileSync(file, 'utf8')).version])
  }
  if (platform === 'ios') {
    const { stdout } = spawnSync('xcodebuild', ['-version'], {
      encoding: 'utf8',
    })
    rows.push(['Xcode', stdout.split('\n')[0].replace('Xcode ', '')])
  }
  for (const row of rows) console.log(`  ${row.join(' ')}`)
  if (process.env.GITHUB_STEP_SUMMARY) {
    const table = rows.map((row) => `| ${row.join(' | ')} |`).join('\n')
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### ${name} on ${platform}\n\n| Package | Version |\n| --- | --- |\n${table}\n`
    )
  }
}

if (versions.expo) createExpoApp()
else createReactNativeApp()
if (platform === 'ios' && versions.patchFmt) patchFmt()

// The library's entry point has to go through the app's Metro and Babel too.
fs.writeFileSync(
  path.join(app, 'App.tsx'),
  `import MapView, { Marker } from '${LIBRARY}'

const region = {
  latitude: 52.23,
  longitude: 21.01,
  latitudeDelta: 0.1,
  longitudeDelta: 0.1,
}

export default function App() {
  return (
    <MapView style={{ flex: 1 }} initialRegion={region}>
      <Marker coordinate={{ latitude: 52.23, longitude: 21.01 }} />
      <Marker coordinate={{ latitude: 52.231, longitude: 21.011 }} />
    </MapView>
  )
}
`
)
printVersions()

const { status, output } =
  platform === 'ios'
    ? build(
        'xcodebuild',
        [
          'build',
          '-workspace',
          'VersionApp.xcworkspace',
          '-scheme',
          'VersionApp',
          '-configuration',
          'Release',
          '-destination',
          'generic/platform=iOS Simulator',
          '-derivedDataPath',
          path.join(parent, 'DerivedData'),
          'ARCHS=arm64',
          'ONLY_ACTIVE_ARCH=NO',
          'CODE_SIGNING_ALLOWED=NO',
          ...(versions.iosTarget
            ? [`IPHONEOS_DEPLOYMENT_TARGET=${versions.iosTarget}`]
            : []),
        ],
        path.join(app, 'ios')
      )
    : build(
        './gradlew',
        [
          ':app:assembleRelease',
          '-PreactNativeArchitectures=arm64-v8a',
          '--no-daemon',
          '--console=plain',
        ],
        path.join(app, 'android')
      )

// Clang, javac and Swift print `error:`, Kotlin starts the line with `e:`.
const errors = output.split('\n').filter((line) => /\berror: |^e: /.test(line))
const known =
  status !== 0 &&
  errors.length > 0 &&
  KNOWN_FAILURES.find(
    (failure) =>
      failure.platform === platform &&
      errors.every((line) => failure.error.test(line))
  )
if (known) {
  console.log(
    `::warning title=${name} (${platform})::Failed as expected: ${known.url}`
  )
} else if (status !== 0) {
  fail(`The build failed. The app is in ${app}.`)
} else {
  console.log(`\n${name} builds on ${platform}. The app is in ${app}.`)
}
