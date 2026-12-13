#!/usr/bin/env node
// The only writer of roadmap/decision-log.csv. Rows are appended, never edited: a decision that
// changes later gets a new row pointing at the one it replaces through `supersedes`, so the file
// is its own audit trail. Classes and their meaning are defined in .claude/DECISION-CLASS.md.
// Undo decisions are not logged. .gitattributes merges the file with union, so rows appended on
// two branches both survive a merge; random ids keep them from clashing.
//
//   pnpm decision add --plan <file> --decision <ref> --title <text> --problem <text>
//       --class <class> --boundary <B4|B6+B8|unmapped> --event <event>
//       --decided-by <developer|agent> --agent <which agent> --reasoning <text>
//       [--supersedes D-0001] [--model <model id>] [--owner <email>]
//   pnpm decision verify                        (fails if any committed row was changed or removed)
//   pnpm decision export-eval [--out f]   (JSONL: one classification case per live decision)
//
// problem is the evaluation input: the situation and the proposed change, written so a model
// that knows only the boundary map could classify it. It must not name a class or a map row.
// owner is whose session it was (git user.email unless given); agent is which agent wrote the
// row (main-session, implementer s51, gate-repair); decided_by says whether a person made the
// call and the agent recorded it, or the agent made it.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { announce } from './decision-ticker.mjs'

export const LOG_PATH = 'roadmap/decision-log.csv'
export const COLUMNS = [
  'id',
  'timestamp',
  'plan',
  'decision',
  'title',
  'problem',
  'class',
  'boundary',
  'event',
  'decided_by',
  'owner',
  'agent',
  'model',
  'supersedes',
  'reasoning',
]
// Long enough to classify from, short enough to stay a problem statement rather than a design doc.
export const PROBLEM_LENGTH = { min: 80, max: 1200 }
// A problem that names a class or a map row hands the evaluator its answer.
const LEAKS_ANSWER = /\b(Undo|Repair|Migrate|Answer)\b|\[(undo|repair|migrate|answer)\]|\bB\d{1,2}\b|\bclass(ed|es)?\b/
export const CLASSES = ['undo', 'repair', 'migrate', 'answer']
// proposed: raised and still open. closed: settled. reclassified: the class changed.
// reversed: a later change undid it. reclassified and reversed must name the row they replace.
export const EVENTS = ['proposed', 'closed', 'reclassified', 'reversed']
export const DECIDED_BY = ['developer', 'agent']
const NEEDS_SUPERSEDES = new Set(['reclassified', 'reversed'])
const HEADER = COLUMNS.join(',')

export function csvField(value) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (char === '"') {
        quoted = false
      } else {
        field += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') {
      field += char
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

export function readRows(text) {
  const [header, ...rows] = parseCsv(text)
  if (!header || header.join(',') !== HEADER) throw new Error(`decision log header must be: ${HEADER}`)
  return rows.map((cells) => Object.fromEntries(COLUMNS.map((column, i) => [column, cells[i] ?? ''])))
}

// The day plus random hex, not a running number: two branches that each append a row would both
// take the same next number. Rows before this rule keep their D-0001 style ids.
export function newId(now, random = () => randomBytes(3).toString('hex')) {
  return `D-${now.slice(0, 10).replace(/-/g, '')}-${random()}`
}

export function buildRow(entry, rows, now) {
  const required = ['plan', 'decision', 'title', 'problem', 'class', 'boundary', 'event', 'decided_by', 'owner', 'agent', 'reasoning']
  const missing = required.filter((key) => !String(entry[key] ?? '').trim())
  if (missing.length) throw new Error(`missing: ${missing.join(', ')}`)
  // A revert fixes an Undo decision, so it is not worth a row. The one exception lowers a row
  // already logged: committed rows cannot be removed, and the old class would stay the label.
  if (entry.class === 'undo' && entry.event !== 'reclassified') {
    throw new Error('undo decisions are not logged; only a reclassification of a logged row down to undo is')
  }
  // One row per line, so git's union merge keeps both sides' rows whole.
  const multiline = COLUMNS.find((column) => /[\r\n]/.test(String(entry[column] ?? '')))
  if (multiline) throw new Error(`${multiline} must be a single line`)
  const { length } = entry.problem.trim()
  if (length < PROBLEM_LENGTH.min || length > PROBLEM_LENGTH.max) {
    throw new Error(`problem must be ${PROBLEM_LENGTH.min}-${PROBLEM_LENGTH.max} characters, got ${length}`)
  }
  const leak = entry.problem.match(LEAKS_ANSWER)
  if (leak) throw new Error(`problem must not name a class or a map row (found "${leak[0]}"); describe the situation instead`)
  if (!/^(B\d{1,2}(\+B\d{1,2})*|unmapped)$/.test(entry.boundary))
    throw new Error('boundary must be a map row id such as B4, several joined with +, or unmapped')
  if (!CLASSES.includes(entry.class)) throw new Error(`class must be one of ${CLASSES.join(', ')}`)
  if (!EVENTS.includes(entry.event)) throw new Error(`event must be one of ${EVENTS.join(', ')}`)
  if (!DECIDED_BY.includes(entry.decided_by)) throw new Error(`decided_by must be one of ${DECIDED_BY.join(', ')}`)
  const timestamp = entry.timestamp ?? now
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(timestamp)) throw new Error('timestamp must be an ISO 8601 UTC time, e.g. 2026-11-07T14:05:00Z')
  const supersedes = entry.supersedes ?? ''
  if (NEEDS_SUPERSEDES.has(entry.event) && !supersedes) throw new Error(`a ${entry.event} row must name the row it replaces in supersedes`)
  if (supersedes && !rows.some((row) => row.id === supersedes)) throw new Error(`supersedes ${supersedes} is not in the log`)
  let id = newId(timestamp)
  while (rows.some((row) => row.id === id)) id = newId(timestamp)
  return { ...entry, id, timestamp, supersedes, model: entry.model ?? '' }
}

function gitUserEmail() {
  try {
    return execFileSync('git', ['config', 'user.email'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

export function appendDecision(entry, { path = LOG_PATH, now = new Date().toISOString() } = {}) {
  if (!existsSync(path)) writeFileSync(path, `${HEADER}\n`)
  const text = readFileSync(path, 'utf8')
  const row = buildRow({ ...entry, owner: entry.owner || gitUserEmail() }, readRows(text), now)
  const prefix = text.endsWith('\n') ? '' : '\n'
  appendFileSync(path, `${prefix}${COLUMNS.map((column) => csvField(row[column])).join(',')}\n`)
  return row
}

// One case per decision that still stands: a row replaced by a later row is history, not a label.
export function toEvalCases(rows) {
  const replaced = new Set(rows.map((row) => row.supersedes).filter(Boolean))
  return rows
    .filter((row) => !replaced.has(row.id))
    .map((row) => ({
      id: row.id,
      plan: row.plan,
      decision: row.decision,
      problem: row.problem,
      expected: { class: row.class, boundary: row.boundary },
      reasoning: row.reasoning,
      decided_by: row.decided_by,
    }))
}

// Committed rows must survive unchanged, in order, at the top of the working copy.
export function findRewrites(committedText, currentText) {
  const committed = committedText.split('\n').filter(Boolean)
  const current = currentText.split('\n').filter(Boolean)
  return committed.flatMap((line, i) => (current[i] === line ? [] : [{ line: i + 1, committed: line, current: current[i] ?? '(removed)' }]))
}

function parseArgs(argv) {
  const flags = {}
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--')) throw new Error(`unexpected argument: ${argv[i]}`)
    flags[argv[i].slice(2).replace(/-/g, '_')] = argv[i + 1]
  }
  return flags
}

function main([command, ...rest]) {
  if (command === 'add') {
    const row = appendDecision(parseArgs(rest))
    console.log(`${row.id} appended to ${LOG_PATH}`)
    // Announce it in the status bar too. Never let this stop a decision being recorded:
    // the log is the record, the ticker is a convenience on top of it.
    try {
      announce({ id: row.id, class: row.class, title: row.title, decided_by: row.decided_by })
    } catch (error) {
      console.error(`(status bar not updated: ${error.message})`)
    }
    return
  }
  if (command === 'replay') {
    const { count = '1' } = parseArgs(rest)
    const rows = readRows(readFileSync(LOG_PATH, 'utf8')).slice(-Number(count))
    for (const row of rows) {
      if (announce({ id: row.id, class: row.class, title: row.title, decided_by: row.decided_by, at: row.timestamp }) === null) {
        console.error('no session id in tmp/claude.json yet; the status bar writes it on its next render')
        process.exit(1)
      }
      console.log(`${row.id} back on the status bar (${row.class}, decided ${row.timestamp})`)
    }
    return
  }
  if (command === 'export-eval') {
    const { out } = parseArgs(rest)
    const jsonl = toEvalCases(readRows(readFileSync(LOG_PATH, 'utf8')))
      .map((c) => JSON.stringify(c))
      .join('\n')
    if (out) {
      writeFileSync(out, `${jsonl}\n`)
      console.log(`wrote ${out}`)
    } else {
      console.log(jsonl)
    }
    return
  }
  if (command === 'verify') {
    let committed = ''
    try {
      committed = execFileSync('git', ['show', `HEAD:${LOG_PATH}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    } catch {
      console.log(`${LOG_PATH} is not committed yet; nothing to verify`)
      return
    }
    const rewrites = findRewrites(committed, existsSync(LOG_PATH) ? readFileSync(LOG_PATH, 'utf8') : '')
    if (rewrites.length) {
      for (const r of rewrites) console.error(`line ${r.line} changed\n  committed: ${r.committed}\n  now:       ${r.current}`)
      console.error(`\n${LOG_PATH} is append-only. Restore those lines and append a new row instead.`)
      process.exit(1)
    }
    console.log(`${LOG_PATH}: committed rows intact`)
    return
  }
  console.error(
    'usage: decision-log.mjs add --plan ... --decision ... --title ... --problem ... --class ... --boundary ... --event ... --decided-by ... --agent ... --reasoning ... [--supersedes D-0001] [--model ...] [--owner ...] | replay [--count n] | verify | export-eval [--out file]',
  )
  process.exit(2)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    // `pnpm run decision -- add` passes the `--` through; `pnpm decision add` does not.
    const argv = process.argv.slice(2)
    main(argv[0] === '--' ? argv.slice(1) : argv)
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
