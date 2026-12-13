// The at-a-glance half of the decision log: what was just decided, in the status bar,
// for a few minutes. The log is the permanent record; this is the announcement.
//
// Ephemeral and gitignored. A decision from an hour ago, or from the task
// before this one, is not something to keep nagging about: it is in the log, and /decisions
// reads the log. The status bar only ever answers "what did it just decide on my behalf".
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import path from 'node:path'

export const TICKER_PATH = 'tmp/decision-ticker.json'
export const DEFAULT_TTL_MINUTES = 10

export function readTicker(root = process.cwd()) {
  const file = path.join(root, TICKER_PATH)
  if (!existsSync(file)) return []
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    // A half-written file is not worth failing a decision over.
    return []
  }
}

// Must match the status line, which reads the same variable, or an entry it still shows is deleted here.
export function ttlMinutes(env = process.env) {
  const minutes = Number(env.DECISION_TICKER_TTL_MIN)
  return minutes > 0 ? minutes : DEFAULT_TTL_MINUTES
}

// Expiry only. Several sessions can share one checkout and this file, so another session's
// live entries are kept; the status line shows each session only its own.
export function prune(entries, { now, ttl = ttlMinutes() }) {
  const cutoff = now - ttl * 60_000
  return entries.filter((entry) => Date.parse(entry.shown_at ?? entry.at) > cutoff)
}

// Claude Code gives every command it runs its own session id. tmp/claude.json holds whichever
// session's status line rendered last, so it is only the fallback for a plain terminal.
export function currentSession(root = process.cwd(), env = process.env) {
  if (env.CLAUDE_CODE_SESSION_ID) return env.CLAUDE_CODE_SESSION_ID
  const file = path.join(root, 'tmp/claude.json')
  if (!existsSync(file)) return null
  try {
    return JSON.parse(readFileSync(file, 'utf8')).session ?? null
  } catch {
    return null
  }
}

// `at` is when it was decided and drives the "5m ago"; `shown_at` is when it was put on the bar
// and drives expiry. A replayed decision keeps its real age rather than claiming "just now".
export function announce(entry, root = process.cwd()) {
  const session = currentSession(root)
  if (!session) return null
  const now = new Date().toISOString()
  const kept = prune(readTicker(root), { now: Date.parse(now) }).filter((e) => !(e.id === entry.id && e.session === session))
  kept.push({ ...entry, session, at: entry.at ?? now, shown_at: now })
  const file = path.join(root, TICKER_PATH)
  mkdirSync(path.dirname(file), { recursive: true })
  // Rename is atomic, so a reader never sees half a file. A half file reads as empty and the
  // next write would then drop every session's entries, not just one.
  const partial = `${file}.${process.pid}.tmp`
  writeFileSync(partial, JSON.stringify(kept, null, 2))
  renameSync(partial, file)
  return kept.length
}
