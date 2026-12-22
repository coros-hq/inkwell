// `pnpm i18n:check`: the locale files agree with English, and no new hard-coded
// interface text has appeared in src/. See docs/i18n.md.
//
// Hard-coded string heuristics (best effort). A string is reported when it has two
// letters in a row and is one of:
//   1. text written directly in JSX;
//   2. a user-facing JSX attribute or object property (title, placeholder, aria-label,
//      alt, label, description, hint, tooltip, message, heading, ...);
//   3. a string rendered by a JSX expression (any case), including ?:, ??, || and && branches;
//      also the label half of an options={[[value, label]]} pair;
//   4. an argument to set…Error/Message/Status/Notice/Toast, alert, confirm, toast, notify or tip;
//   5. any other string or template that starts like a sentence (capital word, then a space).
// Not seen: single lowercase words built in plain code, text assigned through the DOM
// (el.textContent = 'x' without a capital and a space), and Rust strings.
// The pseudo-locale (en-XA, dev builds) catches what this misses.
//
// Deliberate English lives in scripts/i18n-allowlist.json as "file": ["text", ...].

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, sep, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { IntlMessageFormat } from 'intl-messageformat'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'src')
const localeDir = join(src, 'i18n', 'locales')
const allowFile = join(root, 'scripts', 'i18n-allowlist.json')
const errors = []

// ── Locale files ────────────────────────────────────────────────────────────
async function load(code) {
  const js = ts.transpileModule(readFileSync(join(localeDir, `${code}.ts`), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
  }).outputText
  return (await import(`data:text/javascript,${encodeURIComponent(js)}`)).default
}

/** Variables a message takes, and the forms offered by each plural/select. */
function shape(message, code) {
  const vars = new Set()
  const branches = []
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.type === 0 || n.type === 7) continue // literal text, and # inside a plural
      vars.add(n.value)
      if (n.type === 5 || n.type === 6) {
        branches.push({ name: n.value, plural: n.type === 6, forms: Object.keys(n.options) })
        for (const option of Object.values(n.options)) walk(option.value)
      }
    }
  }
  walk(new IntlMessageFormat(message, code, undefined, { ignoreTag: true }).getAst())
  return { vars, branches }
}

const codes = readdirSync(localeDir).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3))
const config = readFileSync(join(src, 'i18n', 'config.ts'), 'utf8')
for (const code of codes) if (!config.includes(`code: '${code}'`)) errors.push(`${code}: has a locale file but is not listed in src/i18n/config.ts`)

const en = await load('en')
const keys = Object.keys(en)
for (const code of codes) {
  const messages = code === 'en' ? en : await load(code)
  const required = new Intl.PluralRules(code).resolvedOptions().pluralCategories
    // CLDR's "many" for French only applies to exact millions; "other" reads correctly there.
    .filter((c) => !(code === 'fr' && c === 'many'))
  for (const key of keys) if (!(key in messages)) errors.push(`${code}: missing key ${key}`)
  for (const key of Object.keys(messages)) {
    if (!(key in en)) { errors.push(`${code}: key ${key} is not in en`); continue }
    let mine, source
    try { mine = shape(messages[key], code); source = shape(en[key], 'en') }
    catch (e) { errors.push(`${code}: ${key}: invalid ICU message (${e.message})`); continue }
    const want = [...source.vars].sort().join(', ')
    const got = [...mine.vars].sort().join(', ')
    if (want !== got) errors.push(`${code}: ${key}: variables [${got}] do not match en [${want}]`)
    for (const b of source.branches) {
      const m = mine.branches.find((x) => x.name === b.name)
      // Languages with a single plural form (zh, ja) may use the variable directly.
      if (!m && !(b.plural && required.length === 1)) errors.push(`${code}: ${key}: {${b.name}} is a ${b.plural ? 'plural' : 'select'} in en but not here`)
    }
    for (const b of mine.branches.filter((x) => x.plural)) {
      const missing = required.filter((c) => !b.forms.includes(c))
      if (missing.length) errors.push(`${code}: ${key}: plural {${b.name}} lacks ${missing.join(', ')}`)
    }
  }
}

// ── Hard-coded strings ──────────────────────────────────────────────────────
const UI_NAME = /^(title|placeholder|aria-label|data-tip|alt|label|description|hint|tooltip|confirmLabel|cancelLabel|message|subtitle|heading|emptyText|desc|body|actionLabel|submitLabel|detail|say|blurb|tip|waitMsg)$/
const CODE_ATTR = /^(className|class|style|d|viewBox|key|id|type|name|value|href|src|fill|stroke|transform|variant|size|side|align|role|data-.*)$/
const UI_CALL = /^(set\w*(Error|Message|Status|Notice|Toast)|confirm|alert|toast|notify|showToast|tip|window\.confirm|window\.alert)$/
const CODE_CALL = /^console\.|querySelector|classList|^cn$|^cva$|Error$|includes|startsWith|endsWith|matches|replace|split|join|addEventListener|invoke|listen|emit/

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const path = join(dir, e.name)
  if (e.isDirectory()) return path === join(src, 'i18n') ? [] : files(path)
  return /\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts') ? [path] : []
}).sort()

const letters = (s) => /\p{L}{2}/u.test(s)

function context(node) {
  let child = node, parent = node.parent
  while (parent && (ts.isParenthesizedExpression(parent)
    || (ts.isConditionalExpression(parent) && parent.condition !== child)
    || (ts.isBinaryExpression(parent) && ['??', '||', '&&'].includes(parent.operatorToken.getText()) && parent.right === child))) {
    child = parent; parent = parent.parent
  }
  if (!parent) return null
  const attr = ts.isJsxAttribute(parent) ? parent : ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent) ? parent.parent : null
  if (attr) { const a = attr.name.getText(); return UI_NAME.test(a) ? 'ui' : CODE_ATTR.test(a) ? 'code' : null }
  if (ts.isJsxExpression(parent)) return 'child' // rendered as is, so even a lowercase word shows
  // the second half of an options pair: options={[['value', 'Shown']]}
  if (ts.isArrayLiteralExpression(parent) && parent.elements.length === 2 && parent.elements[1] === child) {
    for (let up = parent.parent; up; up = up.parent) if (ts.isJsxAttribute(up)) return up.name.getText() === 'options' ? 'ui' : null
  }
  if (ts.isPropertyAssignment(parent) && parent.initializer === child) return UI_NAME.test(parent.name.getText().replace(/['"]/g, '')) ? 'ui' : null
  if (ts.isCallExpression(parent)) {
    const callee = parent.expression.getText()
    if (UI_CALL.test(callee)) return 'ui'
    if (CODE_CALL.test(callee)) return 'code'
  }
  if (ts.isNewExpression(parent) || ts.isImportDeclaration(parent) || ts.isLiteralTypeNode(parent)) return 'code'
  if (ts.isBinaryExpression(parent) && /[=!]==?/.test(parent.operatorToken.getText())) return 'code'
  return null
}

const found = new Map() // file -> Map(text -> line)
for (const path of files(src)) {
  const file = relative(root, path).split(sep).join('/')
  const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const report = (node, text) => {
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!found.has(file)) found.set(file, new Map())
    if (!found.get(file).has(clean)) found.get(file).set(clean, sf.getLineAndCharacterOfPosition(node.getStart()).line + 1)
  }
  const visit = (node) => {
    if (ts.isJsxText(node) && letters(node.text.replace(/&\w+;/g, ''))) report(node, node.text)
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const template = ts.isTemplateExpression(node)
      const text = template ? [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('…') : node.text
      const head = template ? node.head.text : text
      const sentence = /^\p{Lu}[\p{Ll}’']+[,:]?[ …]/u.test(head)
      const isName = ts.isPropertyAssignment(node.parent) && node.parent.name === node
      const where = context(node)
      const looksTechnical = /^[a-z0-9_-]+$|^https?:|^[\w./-]+\.\w+$|^#|^var\(/.test(text)
      if (!isName && where !== 'code' && letters(text) && (where === 'child' ? true : where === 'ui' ? !looksTechnical : sentence)) report(node, text)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}

if (process.argv.includes('--update-allowlist')) {
  const next = Object.fromEntries([...found].map(([f, m]) => [f, [...m.keys()].sort()]))
  writeFileSync(allowFile, JSON.stringify(next, null, 2) + '\n')
}
const allow = JSON.parse(readFileSync(allowFile, 'utf8'))
for (const [file, texts] of found)
  for (const [text, line] of texts) if (!allow[file]?.includes(text)) errors.push(`${file}:${line}: hard-coded string ${JSON.stringify(text)}`)
const stale = Object.entries(allow).flatMap(([f, list]) => list.filter((t) => !found.get(f)?.has(t)).map((t) => `${f}: ${JSON.stringify(t)}`))
for (const entry of stale) errors.push(`allowlist entry no longer matches anything: ${entry}`)

if (errors.length) {
  console.error(errors.join('\n'))
  console.error(`\ni18n:check failed with ${errors.length} problem(s).`)
  process.exit(1)
}
const allowed = [...found.values()].reduce((n, m) => n + m.size, 0)
console.log(`i18n:check passed: ${codes.length} languages (${codes.join(', ')}), ${keys.length} keys each, ${allowed} allow-listed English strings.`)
