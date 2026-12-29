// Compares the published types with the committed snapshot, package/api.json,
// so a change to the public API shows up in review. It covers the exports of
// every `exports` subpath, the package's own types those refer to, and what
// the package adds to other modules. Members marked `@internal` are left out.
//
//   node scripts/verify-api.mjs           lists the differences and exits 1
//   node scripts/verify-api.mjs --update  writes the snapshot
//
// Expects lib/ to be built already (`bun run build`).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const packageRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const typesRoot = path.join(packageRoot, 'lib/typescript') + path.sep
const snapshotPath = path.join(packageRoot, 'api.json')
const manifest = JSON.parse(
  fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')
)

const entries = Object.entries(manifest.exports)
  .filter(([, target]) => target.types != null)
  .map(([subpath, target]) => [subpath, path.join(packageRoot, target.types)])
const missing = entries.filter(([, file]) => !fs.existsSync(file))
if (missing.length > 0) {
  console.error(
    `No types for ${missing.map(([subpath]) => subpath).join(', ')}. Run \`bun run build\` first.`
  )
  process.exit(1)
}

const program = ts.createProgram(
  entries.map(([, file]) => file),
  {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noEmit: true,
    types: [],
  }
)
const checker = program.getTypeChecker()
const printer = ts.createPrinter({ removeComments: true })
const isOurs = (node) =>
  path.normalize(node.getSourceFile().fileName).startsWith(typesRoot)
const isHidden = (node) =>
  ts.getJSDocTags(node).some((tag) => tag.tagName.text === 'internal') ||
  (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Private) !== 0 ||
  (node.name != null && ts.isPrivateIdentifier(node.name))
const sorted = (object) =>
  Object.fromEntries(
    Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  )

const resolve = (symbol) =>
  symbol.flags & ts.SymbolFlags.Alias
    ? checker.getAliasedSymbol(symbol)
    : symbol

// Whether apps get only the type of a class, function or constant, because a
// re-export on the way to it says `export type`.
function isTypeOnly(symbol) {
  while (symbol.flags & ts.SymbolFlags.Alias) {
    if (symbol.declarations.some(ts.isTypeOnlyImportOrExportDeclaration)) {
      return (resolve(symbol).flags & ts.SymbolFlags.Value) !== 0
    }
    symbol = checker.getImmediateAliasedSymbol(symbol)
  }
  return false
}

// The node without members and statements marked `@internal`.
function withoutHidden(root) {
  const { transformed } = ts.transform(root, [
    (context) => () => {
      const visit = (node) =>
        node !== root &&
        (ts.isTypeElement(node) || ts.isStatement(node)) &&
        isHidden(node)
          ? undefined
          : ts.visitEachChild(node, visit, context)
      return visit(root)
    },
  ])
  return transformed[0]
}

const queue = []
const imports = {}

// Records where a name comes from when the code alone does not tell: another
// package, or one of this package's types under another name.
function recordImport(symbol) {
  const node = symbol.declarations?.find(
    (declaration) =>
      ts.isImportSpecifier(declaration) ||
      ts.isImportClause(declaration) ||
      ts.isNamespaceImport(declaration)
  )
  if (node == null) return
  const from = ts.findAncestor(node, ts.isImportDeclaration).moduleSpecifier
    .text
  const target = resolve(symbol)
  const isPackage = !from.startsWith('.')
  if (!isPackage && target.name === symbol.name) return
  const imported = ts.isImportSpecifier(node)
    ? (node.propertyName ?? node.name).text
    : ts.isImportClause(node)
      ? 'default'
      : '*'
  const source = isPackage ? `${imported} from ${from}` : target.name
  imports[symbol.name] = [
    ...new Set([...(imports[symbol.name]?.split(', ') ?? []), source]),
  ]
    .sort()
    .join(', ')
}

// The code of a node on one line, without comments or traces of formatting. Queues the package's own
// types it names.
function print(original) {
  const node = withoutHidden(original)
  const visit = (child) => {
    if (ts.isIdentifier(child)) {
      const symbol = checker.getSymbolAtLocation(child)
      if (symbol != null) {
        recordImport(symbol)
        enqueue(resolve(symbol))
      }
    }
    ts.forEachChild(child, visit)
  }
  visit(node)
  return printer
    .printNode(ts.EmitHint.Unspecified, node, original.getSourceFile())
    .replace(/\s+/g, ' ')
    .replace(/,(?= ?[)\]}>])/g, '')
    .replace(/"([^"']*)"/g, "'$1'")
    .replace(/^(export )?(default )?(declare )?/, '')
    .replace(/;$/, '')
    .trim()
}

function enqueue(symbol) {
  const isDeclaration = symbol.declarations?.some(
    (node) =>
      isOurs(node) &&
      (ts.isSourceFile(node.parent) ||
        ts.isVariableDeclarationList(node.parent))
  )
  if (isDeclaration && !queue.includes(symbol)) queue.push(symbol)
}

function describe(symbol) {
  const shape = {}
  for (const node of symbol.declarations.filter(isOurs)) {
    if (!ts.isInterfaceDeclaration(node) && !ts.isClassDeclaration(node)) {
      // One text per overload.
      const text = print(node)
      shape[''] = shape[''] == null ? text : `${shape['']}; ${text}`
      continue
    }
    const isAbstract = node.modifiers?.some(
      ({ kind }) => kind === ts.SyntaxKind.AbstractKeyword
    )
    const kind = ts.isInterfaceDeclaration(node)
      ? 'interface'
      : isAbstract
        ? 'abstract class'
        : 'class'
    const generics = node.typeParameters?.map(print).join(', ')
    const heritage = node.heritageClauses?.map(print) ?? []
    shape[''] = [
      kind,
      symbol.name + (generics ? `<${generics}>` : ''),
      ...heritage,
    ].join(' ')
    for (const member of node.members) {
      if (isHidden(member)) continue
      const name = member.name?.getText() ?? ts.SyntaxKind[member.kind]
      const text = print(member)
      shape[name] = shape[name] == null ? text : `${shape[name]}; ${text}`
    }
  }
  const { '': only, ...members } = shape
  return Object.keys(members).length > 0 ? sorted(shape) : only
}

function readApi() {
  const exportsBySubpath = {}
  for (const [subpath, file] of entries) {
    const module = checker.getSymbolAtLocation(program.getSourceFile(file))
    exportsBySubpath[subpath] = sorted(
      Object.fromEntries(
        checker
          .getExportsOfModule(module)
          .filter((exported) => !resolve(exported).declarations.some(isHidden))
          .map((exported) => {
            const symbol = resolve(exported)
            enqueue(symbol)
            const name = checker.symbolToString(symbol)
            return [exported.name, isTypeOnly(exported) ? `type ${name}` : name]
          })
      )
    )
  }

  const augmentations = {}
  for (const file of program.getSourceFiles().filter(isOurs)) {
    for (const node of file.statements) {
      // `declare module 'other-package'` and `declare global`.
      if (!ts.isModuleDeclaration(node)) continue
      const name = node.name.text
      const text = print(node.body)
      augmentations[name] =
        augmentations[name] == null ? text : `${augmentations[name]}; ${text}`
    }
  }

  const declarations = {}
  // `print` adds to the queue while this runs.
  for (const symbol of queue) {
    let name = checker.symbolToString(symbol)
    if (declarations[name] != null) {
      const { fileName } = symbol.declarations.find(isOurs).getSourceFile()
      name += ` (${path.relative(typesRoot, fileName).replaceAll(path.sep, '/')})`
    }
    declarations[name] = describe(symbol)
  }
  return {
    exports: exportsBySubpath,
    augmentations: sorted(augmentations),
    imports: sorted(imports),
    declarations: sorted(declarations),
  }
}

function differences(before, after, at = []) {
  if (before === after) return []
  if (typeof before === 'object' && typeof after === 'object') {
    return Object.keys({ ...before, ...after }).flatMap((key) =>
      differences(before[key], after[key], [...at, key || '(declaration)'])
    )
  }
  const text = (value) =>
    typeof value === 'object' ? value[''] || JSON.stringify(value) : value
  return [
    at.join(' > '),
    ...(before == null ? [] : [`  - ${text(before)}`]),
    ...(after == null ? [] : [`  + ${text(after)}`]),
  ]
}

const api = readApi()
if (process.argv.includes('--update')) {
  fs.writeFileSync(snapshotPath, `${JSON.stringify(api, null, 2)}\n`)
  console.log('Wrote api.json')
} else {
  const lines = differences(
    JSON.parse(fs.readFileSync(snapshotPath, 'utf8')),
    api
  )
  if (lines.length > 0) {
    console.error(
      `The public API differs from package/api.json:\n\n${lines.join('\n')}\n\n` +
        'If you meant to change it, run `bun run verify:api --update` and commit api.json.'
    )
    process.exit(1)
  }
  console.log('Public API OK: it matches api.json')
}
