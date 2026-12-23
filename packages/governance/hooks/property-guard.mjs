#!/usr/bin/env node
// PreToolUse hook for Edit, Write and MultiEdit in a project that uses Zodac.
//
// This is early feedback for an agent, not the protection itself. It reads Lean
// with regular expressions, and a file can change without passing through it.
// `zodac verify` is what catches a change to an approved property.
//
// It denies whatever it cannot check in a configured project: a hook that crashes
// does not block the edit, so every failure has to end in a denial.

import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import process from 'node:process'

const CONFIG = 'zodac.config.json'
const TOOLS = ['Edit', 'Write', 'MultiEdit']
const GENERATED = /^-- Generated from .*Do not edit\./

class Denial extends Error {}

const isText = (value) => typeof value === 'string'
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

// --- Lean text -------------------------------------------------------------

// Identifiers are matched whole so that the quote in `x'` does not open a character.
const TOKEN =
  /--[^\n]*|(?<raw>(?<![\p{L}\p{N}_])r(?<hashes>#*)"[\s\S]*?"\k<hashes>)|[\p{L}_][\p{L}\p{N}_'!?]*|(?<literal>"(?:[^"\\]|\\[\s\S])*"|'(?:\\(?:x[\da-fA-F]{2}|u[\da-fA-F]{4}|[^xu])|[^\\'])'|«[^»\n]*»)|[\s\S]/uy

const encode = (literal) => `"${Array.from(literal, (char) => char.codePointAt(0)).join('_')}"`

function commentEnd(source, start) {
  let depth = 0
  for (const mark of source.slice(start).matchAll(/\/-|-\//g)) {
    depth += mark[0] === '/-' ? 1 : -1
    if (depth === 0) return start + mark.index + 2
  }
  throw new Denial('the Lean text could not be read: a block comment is not closed')
}

/** The source without comments, and with literals as digits, so that neither can look like Lean code. */
function plainLean(source) {
  let out = ''
  let at = 0
  while (at < source.length) {
    if (source.startsWith('/-', at)) {
      at = commentEnd(source, at)
      out += ' '
      continue
    }
    TOKEN.lastIndex = at
    const match = TOKEN.exec(source)
    const token = match[0]
    if (token === '"') throw new Denial('the Lean text could not be read: a string is not closed')
    const literal = match.groups.raw ?? match.groups.literal
    if (literal !== undefined) out += encode(literal)
    else if (!token.startsWith('--')) out += token
    at += token.length
  }
  return out
}

const WORD = String.raw`[\p{L}\p{N}_'!?.]`
const MODIFIER = String.raw`(?:@\[[^\]]*\]|(?:private|protected|public|noncomputable|partial|unsafe|nonrec|local|scoped|deriving|meta)(?!${WORD}))\s*`
const RESERVED = String.raw`theorem|lemma|def|abbrev|structure|class\s+inductive|class|inductive|opaque|axiom|example|instance|namespace|section|end|mutual|variable|universe|notation|infixl|infixr|infix|prefix|postfix|macro_rules|macro|syntax|elab_rules|elab`
// These also occur inside proofs, as `open X in tactic`, so an indented one ending in `in` is not a command.
const AT_LINE_START = String.raw`open|set_option|attribute|include|omit|export|import|#[a-z_]+`
const COMMAND = new RegExp(
  [
    String.raw`(?<!${WORD})(?:${MODIFIER})*(?<reserved>${RESERVED})(?!${WORD})`,
    String.raw`^(?<line>${AT_LINE_START})(?!${WORD})`,
    String.raw`^[ \t]+(?<indented>${AT_LINE_START})(?!${WORD})(?![^\n]*(?<!${WORD})in(?!${WORD}))`,
  ].join('|'),
  'gmu',
)
const STATEMENT_MARK = new RegExp(String.raw`[([{⟨⦃]|[)\]}⟩⦄]|:=|(?<!${WORD})(?:let|letI|have|haveI)(?!${WORD})`, 'gu')

const THEOREM = /^(?:theorem|lemma)$/
const DEFINITION = /^(?:def|abbrev|structure|class|class\s+inductive|inductive|opaque|axiom)$/
const APPLIES_TO_NEXT = /^(?:open|set_option|attribute|include|omit|variable)$/

const squeeze = (text) => text.replace(/\s+/g, ' ').trim()

/** Up to the `:=` that starts the proof. Without one, the whole command, so that nothing in it may change. */
function statementOf(command) {
  let depth = 0
  let bindings = 0
  for (const { 0: mark, index } of command.matchAll(STATEMENT_MARK)) {
    if ('([{⟨⦃'.includes(mark)) depth += 1
    else if (')]}⟩⦄'.includes(mark)) depth -= 1
    else if (depth > 0) continue
    else if (mark !== ':=') bindings += 1
    else if (bindings === 0) return command.slice(0, index)
    else bindings -= 1
  }
  return command
}

function moveScope(scopes, kind, name) {
  const parts = name === '' ? [''] : name.split('.')
  if (kind === 'namespace') scopes.push(...parts)
  else if (kind === 'section' || kind === 'mutual') scopes.push(...parts.map(() => ''))
  else if (kind === 'end') scopes.splice(Math.max(0, scopes.length - parts.length))
}

/**
 * Every named theorem and definition, by full name. `context` holds the commands above it that can
 * change how it reads, such as `open`, `variable`, `notation` and `instance`.
 */
function declarations(source) {
  const text = plainLean(source)
  const starts = [...text.matchAll(COMMAND)]
  const found = new Map()
  const scopes = []
  const context = [squeeze(text.slice(0, starts[0]?.index))]
  let prefix = ''
  for (const [i, start] of starts.entries()) {
    const command = text.slice(start.index, starts[i + 1]?.index)
    const kind = start.groups.reserved ?? start.groups.line ?? start.groups.indented
    if (kind.startsWith('#') || kind === 'example') continue
    if (APPLIES_TO_NEXT.test(kind) && /\sin\s*$/.test(command)) {
      prefix += `${squeeze(command)} `
      continue
    }
    const name = /^\s*([^\s:({[⦃|]*)/.exec(command.slice(start[0].length))[1].replace(/\.$/, '')
    const isDefinition = DEFINITION.test(kind)
    if (name !== '' && (isDefinition || THEOREM.test(kind))) {
      const full = name.startsWith('_root_.') ? name.slice('_root_.'.length) : [...scopes.filter(Boolean), name].join('.')
      const own = prefix + squeeze(isDefinition ? command : statementOf(command))
      const earlier = found.get(full)
      found.set(full, { isDefinition, text: earlier ? `${earlier.text}\n${own}` : own, context: context.join('\n') })
    } else {
      context.push(prefix + squeeze(command))
      moveScope(scopes, kind, name)
    }
    prefix = ''
  }
  return found
}

// --- The project -----------------------------------------------------------

/** Follows links, also for a file that does not exist yet. */
function realPath(path) {
  try {
    return realpathSync.native(path)
  } catch (error) {
    if (error.code !== 'ENOENT' || dirname(path) === path) throw error
    return join(realPath(dirname(path)), basename(path))
  }
}

/** Every directory above the file that holds a config: a new one further down must not hide the project's own. */
function projectsOf(file) {
  const found = []
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (existsSync(join(dir, CONFIG))) found.push(dir)
    if (dirname(dir) === dir) return found
  }
}

function readIfPresent(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return undefined
    throw error
  }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Denial(`${path} could not be read (${error.message})`)
  }
}

function readConfig(root) {
  const path = join(root, CONFIG)
  const config = readJson(path)
  const invalid = (rule) => new Denial(`${path} could not be used: ${rule}`)
  if (!isObject(config) || !isText(config.lean)) throw invalid("it needs a 'lean' directory")
  const { properties = [], approvals } = config
  if (!Array.isArray(properties) || !properties.every((entry) => isText(entry?.module))) {
    throw invalid("'properties' must be a list of entries with a 'module'")
  }
  if ((approvals !== undefined || properties.length > 0) && !isText(approvals?.signers)) {
    throw invalid("'approvals.signers' must name the approver list")
  }
  return {
    lean: realPath(resolve(root, config.lean)),
    modules: properties.map((entry) => entry.module),
    signers: approvals && realPath(resolve(root, approvals.signers)),
  }
}

function readRegistry(path) {
  const registry = readJson(path)
  const { version, properties, approvals } = isObject(registry) ? registry : {}
  if (version !== 1 || !Array.isArray(approvals) || !Array.isArray(properties) || !properties.every((entry) => isText(entry?.theorem))) {
    throw new Denial(`${path} could not be used: it is not a version 1 registry`)
  }
  return { theorems: properties.map((entry) => entry.theorem), hasApprovals: approvals.length > 0 }
}

// --- The edit --------------------------------------------------------------

function applyEdit(text, edit) {
  const { old_string: from, new_string: to, replace_all: all } = isObject(edit) ? edit : {}
  if (!isText(from) || !isText(to)) throw new Denial('the edit could not be read: it needs old_string and new_string')
  if (from === '' && text.trim() === '') return to
  const parts = from === '' ? [text] : text.split(from)
  if (parts.length === 1) throw new Denial('the edit could not be applied: old_string is not in the file')
  if (parts.length > 2 && all !== true) throw new Denial('the edit could not be applied: old_string is in the file more than once')
  return parts.join(to)
}

function textAfter(tool, input, before) {
  if (tool === 'Write') {
    if (!isText(input.content)) throw new Denial('the new text could not be read: it needs content')
    return input.content
  }
  const edits = tool === 'Edit' ? [input] : input.edits
  if (!Array.isArray(edits)) throw new Denial('the edits could not be read: they must be a list')
  return edits.reduce(applyEdit, before)
}

const NEEDS_APPROVAL = "Changing it needs the person's approval through `zodac property approve`."

function checkProperties({ before, after, listed, file }) {
  const old = declarations(before)
  const next = declarations(after)
  const missing = listed.find((name) => !old.has(name))
  if (missing !== undefined) throw new Denial(`the property ${missing} could not be found in ${file}, so the edit cannot be checked`)

  for (const [name, was] of old) {
    if (!was.isDefinition && !listed.includes(name)) continue
    const now = next.get(name)
    if (now?.text === was.text && now.context === was.context) continue
    const how =
      now === undefined
        ? 'remove or rename it'
        : now.text === was.text
          ? 'change a command above it (such as open, variable, notation or instance) that decides how it reads'
          : 'change what it says'
    if (!was.isDefinition) {
      throw new Denial(`this edit would touch the approved property ${name}: it would ${how}. ${NEEDS_APPROVAL} Proofs, comments and new theorems may change.`)
    }
    const short = name.slice(name.lastIndexOf('.') + 1)
    const users = listed.filter((property) => old.get(property).text.includes(short))
    const affected = users.length > 0 ? users : listed
    throw new Denial(
      `this edit would touch the definition ${name}, which approved properties can rest on (${affected.join(', ')}): it would ${how}. ${NEEDS_APPROVAL}`,
    )
  }
}

function check({ tool_name: tool, tool_input: input, cwd }) {
  if (!isText(input?.file_path)) throw new Denial('the call has no file_path')
  const file = realPath(resolve(isText(cwd) ? cwd : process.cwd(), input.file_path))
  for (const root of projectsOf(file)) checkIn(root, { file, tool, input })
}

function checkIn(root, { file, tool, input }) {
  const { lean, modules, signers } = readConfig(root)
  const shown = relative(root, file)

  if (file.startsWith(lean + sep) && file.endsWith('.registry.json')) {
    throw new Denial(`${shown} is a property registry. A person edits it, and approvals are added by \`zodac property approve\`.`)
  }
  if (file === signers) throw new Denial(`${shown} is the approver list. Only a person changes who may approve a property.`)
  if (basename(file) === 'zodac.lock') throw new Denial(`${shown} is written by \`zodac compile\`. Run that instead of editing it.`)

  const before = readIfPresent(file)
  if (before !== undefined && GENERATED.test(before)) {
    throw new Denial(`${shown} is generated. Edit the TypeScript it comes from and run \`zodac compile\`.`)
  }

  const module = modules.find((name) => realPath(join(lean, `${name.replaceAll('.', '/')}.lean`)) === file)
  if (module === undefined) return
  const registry = readRegistry(file.replace(/\.lean$/, '.registry.json'))
  if (!registry.hasApprovals) return
  const namespace = module.split('.').slice(0, -1)
  const current = (before ?? '').replaceAll('\r\n', '\n')
  checkProperties({
    before: current,
    after: textAfter(tool, input, current),
    listed: registry.theorems.map((theorem) => [...namespace, theorem].join('.')),
    file: shown,
  })
}

async function main() {
  let data = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) data += chunk
  let event
  try {
    event = JSON.parse(data)
  } catch (error) {
    throw new Denial(`the hook input could not be read (${error.message})`)
  }
  if (!isObject(event) || !isText(event.tool_name)) throw new Denial('the hook input could not be read: it names no tool')
  if (TOOLS.includes(event.tool_name)) check(event)
}

try {
  await main()
} catch (error) {
  const reason = error instanceof Denial ? error.message : `the edit could not be checked (${error.message})`
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `property-guard: ${reason}` },
    }),
  )
}
