#!/usr/bin/env node
// Static checks for an /agent-plan workflow script's STEPS, run before the plan
// is handed over. Each check is a defect class that stopped a real run.
//
//   node .claude/scripts/plan-lint.mjs <workflow-script.mjs> [--from-wave N]
//
// Errors (exit 1): missing-paths, unowned-sibling-test.
// Warnings: off-layout-tests, same-wave-pattern, unread-symbol.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..', '..')

const args = process.argv.slice(2)
const fromIdx = args.indexOf('--from-wave')
const fromWave = fromIdx === -1 ? -Infinity : Number(args[fromIdx + 1])
const scriptPath = args.find((a, i) => !a.startsWith('--') && (fromIdx === -1 || i !== fromIdx + 1))
if (!scriptPath || Number.isNaN(fromWave)) {
  console.error('Usage: node .claude/scripts/plan-lint.mjs <workflow-script.mjs> [--from-wave N]')
  process.exit(2)
}

// The workflow script cannot be imported (top-level return), so STEPS is sliced
// out and evaluated on its own; it is a pure literal by the command's rules.
const src = readFileSync(path.resolve(scriptPath), 'utf8')
const start = src.indexOf('const STEPS = ')
if (start === -1) {
  console.error(`No "const STEPS = " in ${scriptPath}`)
  process.exit(2)
}
const bodyStart = start + 'const STEPS = '.length
const end = src.indexOf('\nconst ', bodyStart)
const steps = new Function(`return ${src.slice(bodyStart, end === -1 ? undefined : end)}`)()

const TEST_RE = /\.(test|spec)\.[cm]?[tj]sx?$/
const SOURCE_RE = /\.(ts|tsx|js|jsx|mjs|cjs|mts)$/
const TEST_DIRS = new Set(['tests', 'test', '__tests__'])
const STRUCTURAL = new Set(['lib', 'test', 'tests', '__tests__', 'src', 'unit'])
// Roots whose tests sit beside the code rather than in a tests/ directory. None yet:
// every package and the repo tooling keep tests in tests/.
const CO_LOCATED_ROOTS = []

const onDisk = (p) => existsSync(path.join(ROOT, p))
const isDir = (p) => onDisk(p) && statSync(path.join(ROOT, p)).isDirectory()
const creates = (s) => s.files?.create ?? []
const modifies = (s) => s.files?.modify ?? []
const owned = (s) => [...creates(s), ...modifies(s)]
const reported = steps.filter((s) => s.wave >= fromWave)
const allCreated = steps.flatMap(creates)
const createdBefore = (wave) => steps.filter((o) => o.wave < wave).flatMap(creates)
const label = (s) => `${s.id} (wave ${s.wave})`

const featureDir = (file) => {
  let dir = path.dirname(file)
  while (STRUCTURAL.has(path.basename(dir))) dir = path.dirname(dir)
  return dir
}

function walk(dir, skipDir, onFile) {
  const abs = path.join(ROOT, dir)
  if (!existsSync(abs)) return
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (!skipDir(e.name)) walk(rel, skipDir, onFile)
    } else onFile(rel)
  }
}

// 1. missing-paths
const missingPaths = []
for (const s of reported) {
  const earlier = createdBefore(s.wave)
  const satisfied = (f) => onDisk(f) || earlier.includes(f)
  for (const f of modifies(s)) {
    if (!satisfied(f)) missingPaths.push(`${label(s)} modify: ${f}`)
  }
  for (const f of s.context?.read ?? []) {
    if (satisfied(f) || creates(s).includes(f)) continue
    const looksLikeDir = !path.extname(f)
    if (looksLikeDir && earlier.some((c) => c.startsWith(`${f.replace(/\/$/, '')}/`))) continue
    missingPaths.push(`${label(s)} read${looksLikeDir ? ' (dir)' : ''}: ${f}`)
  }
}

// 2. off-layout-tests
const hasTestsDir = (dir) => [...TEST_DIRS].some((t) => isDir(`${dir}/${t}`) || allCreated.some((c) => c.startsWith(`${dir}/${t}/`)))
function hasSource(dir) {
  if (allCreated.some((c) => c.startsWith(`${dir}/`) && SOURCE_RE.test(c) && !TEST_RE.test(c))) return true
  let found = false
  walk(
    dir,
    (name) => found || TEST_DIRS.has(name) || name === 'node_modules',
    (f) => {
      if (SOURCE_RE.test(f) && !TEST_RE.test(f)) found = true
    },
  )
  return found
}
const offLayout = []
for (const s of reported) {
  for (const f of owned(s).filter((x) => TEST_RE.test(x))) {
    const parts = f.split('/')
    const testIdx = parts.findLastIndex((p) => TEST_DIRS.has(p))
    if (testIdx === -1) {
      if (!CO_LOCATED_ROOTS.some((r) => f.startsWith(r))) offLayout.push(`${label(s)} ${f}: not in a tests/ dir`)
      continue
    }
    const parent = parts.slice(0, testIdx).join('/')
    const sub = parts.slice(testIdx + 1, -1)[0]
    if (sub && hasTestsDir(`${parent}/${sub}`)) {
      offLayout.push(`${label(s)} ${f}: ${parent}/${sub}/tests/ is the layout in use`)
    } else if (!hasSource(parent)) {
      offLayout.push(`${label(s)} ${f}: no source beside ${parts.slice(0, testIdx + 1).join('/')}/`)
    }
  }
}

// 3. unowned-sibling-test
const testsCache = new Map()
function testsUnder(dir) {
  if (!testsCache.has(dir)) {
    const out = []
    walk(
      dir,
      (name) => name === 'node_modules',
      (f) => TEST_RE.test(f) && out.push(f),
    )
    testsCache.set(dir, out)
  }
  return testsCache.get(dir)
}
const unownedTests = []
for (const s of reported) {
  const mine = new Set(owned(s))
  const earlierTests = createdBefore(s.wave).filter((f) => TEST_RE.test(f))
  for (const f of modifies(s)) {
    if (TEST_RE.test(f) || !SOURCE_RE.test(f)) continue
    const stem = path.basename(f).replace(SOURCE_RE, '')
    const dir = featureDir(f)
    const candidates = new Set([...testsUnder(dir), ...earlierTests.filter((t) => t.startsWith(`${dir}/`))])
    const missing = [...candidates].filter((t) => path.basename(t).split('.')[0] === stem && featureDir(t) === dir && !mine.has(t))
    if (missing.length) unownedTests.push(`${label(s)} modifies ${f} but not ${missing.join(', ')}`)
  }
}

// 4. same-wave-pattern
const waveOf = new Map(steps.map((s) => [s.id, s.wave]))
const FOLLOW_REF_RE =
  /\b(?:same(?: \w+)? as|(?:shaped |just )?like|follow(?:s|ing)?(?: the \w+ of)?|cop(?:y|ies)(?: of| from)?|reuse[sd]?(?: from)?|mirror(?:s|ing)?|pattern (?:of|from)|as in|based on)\s+(?:step\s+)?(s\d+[a-z]?)\b/gi
const PARALLEL_RE = /in parallel|same wave|do not import|don't import|not that file|follow the plan text/i
const samePattern = []
for (const s of reported) {
  const sentences = `${s.goal} ${s.context?.patterns ?? ''}`.split(/(?<=[.;!?])\s+/)
  const flagged = new Set()
  sentences.forEach((sentence, i) => {
    for (const [, ref] of sentence.matchAll(FOLLOW_REF_RE)) {
      if (ref === s.id || !waveOf.has(ref) || waveOf.get(ref) < s.wave) continue
      if (PARALLEL_RE.test(`${sentence} ${sentences[i + 1] ?? ''}`)) continue
      flagged.add(`${ref}@${waveOf.get(ref)}`)
    }
  })
  if (flagged.size) samePattern.push(`${label(s)} follows ${[...flagged].join(', ')}`)
}

// 5. unread-symbol. Single-word PascalCase names (Empty, Cancel, Stack) are
// mostly prose or UI words, so only compound names count. A covered file that
// already mentions the symbol shows the implementer where it is imported from.
// COMMON names read as prose more often than as symbols; add one when it shows up as a false positive.
const COMMON = new Set()
const EXPORT_RE =
  /^export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:abstract\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm
const LEAN_DECL_RE =
  /^(?:@\[[^\]]*\]\s*)?(?:(?:private|protected|noncomputable|partial|unsafe)\s+)*(?:def|theorem|lemma|abbrev|structure|inductive|class|instance)\s+([A-Za-z_][\w']*)/gm
const SKIP_DIRS = new Set(['node_modules', 'build', 'dist', 'coverage', '.lake', 'tests', 'test', '__tests__'])
const definedIn = new Map()
for (const dir of ['packages', 'lean']) {
  walk(
    dir,
    (name) => SKIP_DIRS.has(name) || name.startsWith('.'),
    (f) => {
      const declarations = f.endsWith('.lean') ? LEAN_DECL_RE : SOURCE_RE.test(f) && !TEST_RE.test(f) ? EXPORT_RE : null
      if (!declarations) return
      for (const [, name] of readFileSync(path.join(ROOT, f), 'utf8').matchAll(declarations)) {
        if (!definedIn.has(name)) definedIn.set(name, new Set())
        definedIn.get(name).add(f)
      }
    },
  )
}
const escape = (s) => s.replace(/[$]/g, '\\$')
const textCache = new Map()
function mentions(file, name) {
  if (!textCache.has(file)) {
    const abs = path.join(ROOT, file)
    const readable = (SOURCE_RE.test(file) || file.endsWith('.lean')) && existsSync(abs) && statSync(abs).isFile()
    textCache.set(file, readable ? readFileSync(abs, 'utf8') : '')
  }
  return new RegExp(`\\b${escape(name)}\\b`).test(textCache.get(file))
}
const unreadSymbols = []
for (const s of reported) {
  const goal = s.goal ?? ''
  const names = new Set([
    ...[...goal.matchAll(/\b[A-Z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*\b/g)].map((m) => m[0]),
    ...[...goal.matchAll(/\b([a-z][a-z0-9]*[A-Z][A-Za-z0-9]*)\s*\(/g)].map((m) => m[1]),
  ])
  const covered = [...(s.context?.read ?? []), ...owned(s)]
  const missing = new Map()
  for (const name of names) {
    const files = definedIn.get(name)
    if (!files || files.size !== 1 || COMMON.has(name)) continue
    const [file] = files
    if (covered.some((c) => c === file || file.startsWith(`${c.replace(/\/$/, '')}/`) || mentions(c, name))) continue
    const selfCreated = new RegExp(`\\b(export(s|ed)?|create[sd]?|add(s|ed)?|define[sd]?|new)\\b[^.;]{0,60}\\b${escape(name)}\\b`, 'i')
    if (selfCreated.test(goal)) continue
    missing.set(name, file)
  }
  if (missing.size) {
    unreadSymbols.push(`${label(s)} ${[...missing].map(([n, f]) => `${n} -> ${f}`).join(', ')}`)
  }
}

const checks = [
  ['missing-paths', 'error', missingPaths],
  ['off-layout-tests', 'warning', offLayout],
  ['unowned-sibling-test', 'error', unownedTests],
  ['same-wave-pattern', 'warning', samePattern],
  ['unread-symbol', 'warning', unreadSymbols],
]
for (const [name, level, findings] of checks) {
  if (!findings.length) continue
  console.log(`\n${name} (${level}):`)
  for (const line of findings) console.log(`  ${line}`)
}
console.log(`\nplan-lint: ${reported.length} of ${steps.length} steps checked`)
for (const [name, level, findings] of checks) console.log(`  ${name.padEnd(21)} ${level.padEnd(8)} ${findings.length}`)
process.exit(missingPaths.length || unownedTests.length ? 1 : 0)
