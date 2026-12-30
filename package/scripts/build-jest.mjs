// Builds `react-native-better-clustering/jest` from src/jest: one CommonJS
// file with supercluster in it. Jest loads that without a transform, and apps
// install nothing more. supercluster 8 itself is an ES module, which Jest
// cannot `require`.
//
// Runs with Bun after `bob build`, as part of `bun run build`. bob writes the
// types, and leaves src/jest out of lib/module: app code must not import it.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'bun'

const packageRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)

await build({
  entrypoints: [path.join(packageRoot, 'src/jest/index.ts')],
  outdir: path.join(packageRoot, 'lib/commonjs/jest'),
  format: 'cjs',
  target: 'node',
  banner:
    '// Includes supercluster and kdbush (ISC). See THIRD_PARTY_NOTICES.md.',
  // Never runs. Node reads the names a CommonJS file exports from its text,
  // and needs this line for `import { createNitroModulesMock }`.
  footer: '0 && (module.exports = { createNitroModulesMock })',
})
console.log('Wrote lib/commonjs/jest/index.js')
