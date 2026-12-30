// Verifies what `npm pack` would publish, so a stray file can never reach npm
// again (1.0.0 shipped a compiled arm64 benchmark binary and bench.cpp, which
// defines `int main()` and is compiled by the podspec glob).
//
// Runs `npm pack --dry-run --json`, which also runs the prepack/postpack
// scripts, then checks the file list against a deny-list, a required-list, and
// the packed files' contents (native binaries, `main` definitions).
//
// It also checks that nothing an app needs is left out: the target of every
// `exports` condition, the modules those files import, the files the native
// builds name, and the headers they include. Paths are compared with npm's
// list, never with the disk, so a wrong case fails on macOS too.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const packageRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const manifest = JSON.parse(
  fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')
)

const output = execFileSync('npm', ['pack', '--dry-run', '--json'], {
  cwd: packageRoot,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
})
// Lifecycle scripts (prepack runs nitrogen) print to the same stdout; npm
// writes the JSON report last, starting with a line that is just `[`.
const jsonStart = output.search(/^\[\s*$/m)
if (jsonStart === -1) {
  console.error(output)
  throw new Error('npm pack --json produced no JSON report')
}
const [pack] = JSON.parse(output.slice(jsonStart))
const files = pack.files.map((file) => file.path)
const packed = new Set(files)

const DENIED = [
  { pattern: /(^|\/)bench(\/|\.|$)/, reason: 'benchmark sources or binaries' },
  {
    pattern: /(^|\/)cluster_(test|bench)$/,
    reason: 'locally built test binary',
  },
  { pattern: /\.test\.[cm]?[jt]sx?$|\.test\.cpp$/, reason: 'test file' },
  { pattern: /(^|\/)__(tests|audit)__\//, reason: 'test directory' },
  { pattern: /\.(tgz|o|a|so|dylib|dSYM)$/, reason: 'build artifact' },
]

const REQUIRED = [
  'README.md',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'package.json',
  'nitro.json',
  'react-native.config.js',
  'react-native-better-clustering.podspec',
  'lib/module/index.js',
  'lib/typescript/index.d.ts',
  'nitrogen/generated/ios/NitroMapCluster+autolinking.rb',
  'nitrogen/generated/android/NitroMapCluster+autolinking.gradle',
  'nitrogen/generated/android/NitroMapCluster+autolinking.cmake',
  'cpp/HybridClusterEngine.cpp',
  'android/CMakeLists.txt',
  'android/build.gradle',
  'android/gradle.properties',
  // No build file names these two.
  'android/src/main/AndroidManifest.xml',
  'android/src/main/java/com/margelo/nitro/nitromapcluster/NitroMapClusterPackage.kt',
]

// Apps need every file in these folders, except the ones DENIED names. This
// compares with the disk, so it finds new files, but not deleted ones.
const WHOLE_FOLDERS = ['src', 'android/src', 'nitrogen/generated']

// What each condition of a code entry must lead to.
const CONDITIONS = {
  'types': { folder: 'lib/typescript/', extension: '.d.ts' },
  'react-native': { folder: 'src/', extension: '.ts' },
  'import': { folder: 'lib/module/', extension: '.js' },
  'default': { folder: 'lib/module/', extension: '.js' },
}

// The mock for tests is one CommonJS file. Jest prefers `react-native` over
// `default`, so that condition would make it load TypeScript source.
const TEST_ENTRY = './jest'
const TEST_CONDITIONS = {
  types: CONDITIONS.types,
  default: { folder: 'lib/commonjs/', extension: '.js' },
}

// Resolvers take the first condition that matches, so one that comes too early
// hides these. Nothing after `default` is ever used.
const HIDES = {
  'react-native': ['types'],
  'import': ['types', 'react-native'],
  'require': ['types', 'react-native'],
}

// The fields used by tools that don't read `exports`, and the condition each
// one stands for. All are required except `module`, which the package does not
// have today.
const FIELDS = {
  'types': 'types',
  'react-native': 'react-native',
  'source': 'react-native',
  'module': 'import',
  'main': 'default',
}

// The files that name other files of the package, which the native builds then
// need. Paths in them are relative to `base`. When no path matches `expects`,
// the file was rewritten in a way this script can't read, and that is an error:
// the check would pass without checking anything.
const NATIVE_BUILD_FILES = [
  {
    file: 'react-native-better-clustering.podspec',
    base: '',
    expects: /\.cpp$/,
    names: /['"]([^'"\s]+\.(?:h|hpp|c|cpp|m|mm|swift|rb))['"]/g,
  },
  {
    file: 'android/build.gradle',
    base: 'android',
    expects: /\.gradle$/,
    names: /^\s*apply from: ['"]([^'"]+)['"]/gm,
  },
  ...[
    'android/CMakeLists.txt',
    'nitrogen/generated/android/NitroMapCluster+autolinking.cmake',
  ].map((file) => ({
    file,
    base: 'android',
    expects: /\.cpp$/,
    names: /([^\s"'()]+\.(?:c|cc|cpp|cxx|cmake))(?=[\s"')])/g,
  })),
]

// Mach-O (32/64-bit, both endiannesses, fat) and ELF.
const BINARY_MAGICS = [
  'feedface',
  'cefaedfe',
  'feedfacf',
  'cffaedfe',
  'cafebabe',
  'bebafeca',
  '7f454c46',
]

const NATIVE_SOURCE = /\.(c|cc|cpp|cxx|m|mm)$/
const DEFINES_MAIN = /^\s*(int|auto)\s+main\s*\(/m

const NATIVE_FILE = /\.(h|hpp|c|cc|cpp|cxx|m|mm)$/

const problems = []

// The text of a build file without its `#` comments (but with Ruby's `#{`), or
// '' when it is not on the disk. REQUIRED reports a build file that is gone.
function readBuildFile(file) {
  const absolute = path.join(packageRoot, file)
  if (!fs.existsSync(absolute)) return ''
  return fs.readFileSync(absolute, 'utf8').replace(/(^|\s)#(?!\{).*$/gm, '')
}

// Checks one target and returns the module it leads to, such as `hooks/index`,
// or null when it leads to none.
function moduleOf(label, condition, target, expectations = CONDITIONS) {
  if (typeof target !== 'string' || !target.startsWith('./')) {
    problems.push(
      `${label}: must be a path that starts with ./, not ${JSON.stringify(target)}`
    )
    return null
  }
  const file = target.slice(2)
  if (!packed.has(file)) {
    problems.push(`${label}: ${file} is not in the package`)
  }
  const expected = expectations[condition]
  if (expected == null) return null
  // A component entry may be .tsx.
  const name = file.replace(/(?<!\.d)\.tsx$/, '.ts')
  if (
    !name.startsWith(expected.folder) ||
    !name.endsWith(expected.extension) ||
    (expected.extension === '.ts' && name.endsWith('.d.ts'))
  ) {
    problems.push(
      `${label}: ${file} is not a ${expected.extension} file in ${expected.folder}`
    )
    return null
  }
  return name.slice(expected.folder.length, -expected.extension.length)
}

// `modules` maps each condition or field to its module.
function checkSameModule(label, modules) {
  const known = Object.entries(modules).filter(([, name]) => name != null)
  if (new Set(known.map(([, name]) => name)).size > 1) {
    const list = known.map(([key, name]) => `${key} -> ${name}`).join(', ')
    problems.push(`${label}: must all lead to the same module: ${list}`)
  }
}

function checkEntry(subpath, entry) {
  const label = `exports["${subpath}"]`
  // The root must be code: tools that read `exports` load the library from it.
  if (subpath !== '.' && typeof entry === 'string' && entry.endsWith('.json')) {
    moduleOf(label, null, entry)
    if (subpath === './package.json' && entry !== subpath) {
      problems.push(`${label}: must lead to ${subpath}, not ${entry}`)
    }
    return null
  }
  const targets =
    entry != null && typeof entry === 'object' ? entry : { default: entry }
  const expectations = subpath === TEST_ENTRY ? TEST_CONDITIONS : CONDITIONS
  const conditions = Object.keys(targets)
  for (const condition of Object.keys(expectations)) {
    if (!conditions.includes(condition)) {
      problems.push(`${label}: has no "${condition}" condition`)
    }
  }
  if (subpath === TEST_ENTRY) {
    for (const condition of conditions) {
      if (!(condition in TEST_CONDITIONS)) {
        problems.push(`${label}: must not have a "${condition}" condition`)
      }
    }
  }
  conditions.forEach((condition, index) => {
    for (const later of conditions.slice(index + 1)) {
      if (condition === 'default' || HIDES[condition]?.includes(later)) {
        problems.push(
          `${label}: "${later}" must come before "${condition}", which hides it`
        )
      }
    }
  })
  const modules = {}
  for (const [condition, target] of Object.entries(targets)) {
    modules[condition] = moduleOf(
      `${label}["${condition}"]`,
      condition,
      target,
      expectations
    )
  }
  checkSameModule(label, modules)
  return modules.default
}

// The platforms Metro resolves a relative import for. Each may have its own
// file, such as `Marker.android.tsx` next to `Marker.tsx`.
const PLATFORMS = ['ios', 'android']

// The files a relative import can lead to on one platform.
function importCandidates(file, specifier, platform) {
  const target = path.posix.join(path.posix.dirname(file), specifier)
  if (file.startsWith('lib/typescript/')) {
    return [target.replace(/(\.js)?$/, '.d.ts'), `${target}/index.d.ts`]
  }
  // The build writes `./x.js`, but keeps `./x` when x has a platform file.
  const extensions = file.startsWith('lib/module/') ? ['.js'] : ['.ts', '.tsx']
  const endings = [`.${platform}`, '.native', ''].flatMap((variant) =>
    extensions.map((extension) => variant + extension)
  )
  return [
    target,
    ...endings.map((ending) => target + ending),
    ...endings.map((ending) => `${target}/index${ending}`),
  ]
}

function checkImports(file, text) {
  for (const { fileName } of ts.preProcessFile(text, true, true)
    .importedFiles) {
    if (!fileName.startsWith('.')) continue
    const missing = PLATFORMS.filter(
      (platform) =>
        !importCandidates(file, fileName, platform).some((name) =>
          packed.has(name)
        )
    )
    if (missing.length > 0) {
      const where =
        missing.length < PLATFORMS.length ? ` on ${missing.join(', ')}` : ''
      problems.push(
        `${file}: imports ${fileName}, which does not lead to a file in the package${where}`
      )
    }
  }
}

const headers = files.filter((file) => /\.(h|hpp)$/.test(file))

// By name only: the native builds check the include paths themselves.
function checkIncludes(file, text) {
  for (const [, name] of text.matchAll(
    /^\s*#\s*(?:include|import)\s+"([^"]+)"/gm
  )) {
    // Xcode writes the Swift header during the build.
    if (name.endsWith('-Swift.h')) continue
    const sibling = path.posix.join(path.posix.dirname(file), name)
    if (
      !packed.has(sibling) &&
      !headers.some((header) => header.endsWith(`/${name}`))
    ) {
      problems.push(
        `${file}: includes ${name}, which is not in the package (write <${name}> if it comes from another one)`
      )
    }
  }
}

for (const file of files) {
  for (const { pattern, reason } of DENIED) {
    if (pattern.test(file)) {
      problems.push(`${file}: ${reason} must not be published`)
    }
  }

  const absolute = path.join(packageRoot, file)
  // README.md and LICENSE are copied in by prepack and removed again by
  // postpack.
  if (!fs.existsSync(absolute)) continue

  const fd = fs.openSync(absolute, 'r')
  const head = Buffer.alloc(4)
  fs.readSync(fd, head, 0, 4, 0)
  fs.closeSync(fd)
  if (BINARY_MAGICS.includes(head.toString('hex'))) {
    problems.push(`${file}: native binary must not be published`)
  }

  if (NATIVE_FILE.test(file)) {
    const text = fs.readFileSync(absolute, 'utf8')
    if (NATIVE_SOURCE.test(file) && DEFINES_MAIN.test(text)) {
      problems.push(
        `${file}: defines main() and would be linked into consumer apps`
      )
    }
    checkIncludes(file, text)
  } else if (/^(src|lib)\/.*\.(ts|tsx|js)$/.test(file)) {
    checkImports(file, fs.readFileSync(absolute, 'utf8'))
  }
}

for (const file of REQUIRED) {
  if (!packed.has(file)) {
    problems.push(`${file}: required in the package but missing`)
  }
}

for (const folder of WHOLE_FOLDERS) {
  const entries = fs.existsSync(path.join(packageRoot, folder))
    ? fs.readdirSync(path.join(packageRoot, folder), {
        recursive: true,
        withFileTypes: true,
      })
    : []
  for (const entry of entries) {
    // npm leaves symbolic links out, so those count as missing files.
    if (entry.isDirectory() || entry.name.startsWith('.')) continue
    const file = path
      .relative(packageRoot, path.join(entry.parentPath, entry.name))
      .replaceAll(path.sep, '/')
    if (
      !packed.has(file) &&
      !DENIED.some(({ pattern }) => pattern.test(file))
    ) {
      problems.push(`${file}: exists but is not in the package`)
    }
  }
}

for (const { file, base, names, expects } of NATIVE_BUILD_FILES) {
  const named = [...readBuildFile(file).matchAll(names)].map(([, name]) =>
    path.posix.join(
      base,
      name.replace(/\$\{CMAKE_(CURRENT_)?SOURCE_DIR\}\//, '')
    )
  )
  if (!named.some((name) => expects.test(name))) {
    problems.push(
      `${file}: names no ${expects.source.slice(1, -1)} file that this script can read`
    )
  }
  for (const name of named) {
    if (!packed.has(name)) {
      problems.push(`${file}: names ${name}, which is not in the package`)
    }
  }
}

// The top-level fields must lead to the same module as the root entry.
const rootModules = {}
for (const subpath of ['.', './package.json']) {
  if (manifest.exports?.[subpath] == null) {
    problems.push(`package.json: exports has no "${subpath}" entry`)
  }
}
for (const [subpath, entry] of Object.entries(manifest.exports ?? {})) {
  const module = checkEntry(subpath, entry)
  if (subpath === '.') rootModules['exports["."]'] = module
}
for (const [field, condition] of Object.entries(FIELDS)) {
  const target = manifest[field]
  if (target == null) {
    if (field !== 'module') {
      problems.push(`package.json: has no "${field}" field`)
    }
    continue
  }
  // Unlike in `exports`, the ./ is optional here.
  rootModules[field] = moduleOf(
    `package.json ${field}`,
    condition,
    typeof target === 'string' ? `./${path.posix.normalize(target)}` : target
  )
}
checkSameModule('package.json', rootModules)

if (problems.length > 0) {
  console.error(`npm pack verification failed (${problems.length} problem(s)):`)
  for (const problem of problems) {
    console.error(`  - ${problem}`)
  }
  process.exit(1)
}

console.log(
  `npm pack OK: ${files.length} files, ${(pack.unpackedSize / 1024).toFixed(1)} kB unpacked`
)
