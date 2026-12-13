#!/usr/bin/env node
// Words that are vague filler or read as machine-written. Run `pnpm check:words`, or pass
// file paths to check only those. There is no inline ignore on purpose: a rule that can be
// switched off inside a file stops being a rule.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const word = (alternatives) => new RegExp(`\\b(?:${alternatives})\\b`, 'gi')

export const RULES = [
  {
    name: 'harness',
    pattern: word('harness(?:es|ed|ing)?'),
    hint: 'Name the thing that runs it: test wrapper, fixture runner, test suite',
  },
  {
    name: 'seam',
    pattern: word('seam(?:s|less|lessly)?'),
    hint: 'Name the mechanism: the port, the check, the boundary, the interface',
  },
  {
    name: 'load-bearing',
    pattern: word('load[- ]bearing'),
    hint: 'Say what depends on it and what breaks without it',
  },
  {
    name: 'em-dash',
    pattern: /—/g,
    hint: 'Use a spaced hyphen - in code. In docs, rewrite with a comma, colon, parentheses or two sentences',
  },
  {
    name: 'deliberately',
    pattern: word('deliberate(?:ly)?'),
    hint: 'State the reason itself. A comment already implies the choice was intentional',
  },
  {
    name: 'silently',
    pattern: word('silently|quietly'),
    hint: 'Say what happens instead: returns undefined, skips the row, logs nothing, no error is thrown',
  },
  {
    name: 'genuinely',
    pattern: word('genuine(?:ly)?'),
    hint: 'Drop it, or state what makes the case real (the condition, the check)',
  },
  {
    name: 'filler-adverb',
    pattern: word('outright|merely|plainly|precisely|legitimately|honest(?:ly)?'),
    hint: 'Delete it. The sentence says the same without it',
  },
  {
    name: 'provably',
    pattern: word('provabl[ey]|demonstrabl[ey]'),
    hint: 'Point at the test or the check that shows it',
  },
  {
    name: 're-derive',
    pattern: word('re-deriv(?:e|ed|es|ing|ation)'),
    hint: 'Use recompute, recalculate or rebuild',
  },
  {
    name: 'vacuous',
    pattern: word('vacuous(?:ly)?'),
    hint: 'Say what the test or condition fails to check',
  },
  {
    name: 'byte-identical',
    pattern: word('(?:byte|bit)-identical(?:ly)?|byte-for-byte|byte-exact'),
    hint: 'Say identical, or name the comparison (deep-equal, same hash, same string)',
  },
  {
    name: 'metaphor',
    pattern: word('tripwire|backstop|chokepoint|smuggled|papered over'),
    hint: 'Name the mechanism: the check, the fallback, the single entry point',
  },
  {
    name: 'plan-step-in-comment',
    // A bare `step 3` or a `Step 2b:` heading is a wizard or procedure step; a lettered step
    // mid-sentence, a slice or a wave only ever points at a plan
    pattern: /\b(?:step[ -]?\d+[a-z]\b(?!:)|(?:slice|wave)[ -]?\d+\b)/gi,
    hint: 'Plans go stale. Say what the code does, or move the history to the commit message',
    scope: 'comments',
  },
]

const EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.md', '.mdx', '.yaml', '.yml'])
const SCRIPT_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const YAML_EXTENSIONS = new Set(['.yaml', '.yml'])

// roadmap/ holds plans, which are dated and step-numbered by nature
const SKIPPED_PREFIXES = ['roadmap/']
const EXEMPT_FILES = new Set(['scripts/word-blocklist.mjs', 'scripts/word-blocklist.test.mjs'])

export function isChecked(path) {
  if (!EXTENSIONS.has(extname(path))) return false
  if (EXEMPT_FILES.has(path)) return false
  return !SKIPPED_PREFIXES.some((prefix) => path.startsWith(prefix))
}

// Comments are read off the parsed tree rather than a raw token scan, which would misread
// `//` inside a template literal or regex as the start of a comment
function scriptCommentRanges(text, path) {
  const kind = path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, kind)
  const ranges = new Map()
  const collect = (found) => found?.forEach(({ pos, end }) => ranges.set(pos, [pos, end]))
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.JsxText) return
    collect(ts.getLeadingCommentRanges(text, node.pos))
    collect(ts.getTrailingCommentRanges(text, node.end))
    node.getChildren(source).forEach(visit)
  }
  visit(source)
  collect(ts.getLeadingCommentRanges(text, source.endOfFileToken.pos))
  return [...ranges.values()]
}

function yamlCommentRanges(text) {
  const ranges = []
  let offset = 0
  for (const line of text.split('\n')) {
    let quote = null
    for (let i = 0; i < line.length; i++) {
      const char = line[i]
      if (quote) {
        if (char === quote) quote = null
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        ranges.push([offset + i, offset + line.length])
        break
      }
    }
    offset += line.length + 1
  }
  return ranges
}

function commentRanges(text, path) {
  const ext = extname(path)
  if (SCRIPT_EXTENSIONS.has(ext)) return scriptCommentRanges(text, path)
  if (YAML_EXTENSIONS.has(ext)) return yamlCommentRanges(text)
  return []
}

function position(text, index) {
  const before = text.slice(0, index)
  const line = before.split('\n').length
  return { line, col: index - before.lastIndexOf('\n') }
}

export function findViolations(text, path) {
  const violations = []
  const matchIn = (rule, start, end) => {
    for (const match of text.slice(start, end).matchAll(rule.pattern)) {
      violations.push({ rule, match: match[0], ...position(text, start + match.index) })
    }
  }
  let comments
  for (const rule of RULES) {
    if (rule.scope === 'comments') {
      comments ??= commentRanges(text, path)
      for (const [start, end] of comments) matchIn(rule, start, end)
    } else {
      matchIn(rule, 0, text.length)
    }
  }
  return violations.sort((a, b) => a.line - b.line || a.col - b.col)
}

function trackedFiles() {
  const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return output.split('\0').filter(Boolean)
}

function main(args) {
  const files = (args.length ? args : trackedFiles()).filter(isChecked)
  let count = 0
  for (const path of files) {
    let text
    try {
      text = readFileSync(path, 'utf8')
    } catch (error) {
      // a file listed by git but deleted in the working tree has nothing to check
      if (error.code === 'ENOENT') continue
      throw error
    }
    for (const { rule, match, line, col } of findViolations(text, path)) {
      console.log(`${path}:${line}:${col}: "${match}" - ${rule.hint}`)
      count++
    }
  }
  if (count) {
    console.error(`\n${count} word-blocklist violation(s). Rules: scripts/word-blocklist.mjs`)
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
