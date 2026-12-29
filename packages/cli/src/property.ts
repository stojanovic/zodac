import { spawnSync } from 'node:child_process'
import { closeSync, openSync, readSync, writeSync } from 'node:fs'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { isatty } from 'node:tty'
import { type Call, requestLine } from '@zodacjs/drt'
import {
  type Approval,
  approvedDigest,
  type CheckedTheorem,
  type Entry,
  exampleCases,
  fullName,
  type HeldCase,
  judge,
  parseEntry,
  parseRegistry,
  printedExamples,
  type Property,
  propertyDigest,
  type Registry,
  registryPath,
  renderRegistry,
  signApproval,
} from '@zodacjs/governance'
import type { PropertyRequest } from './args.ts'
import type { Config } from './config.ts'
import { readIfExists } from './generate.ts'
import { modulePath } from './lake.ts'
import { propertyFingerprint } from './lock.ts'
import { buildTools, checkBuilt, type Gate, propertyGate } from './properties.ts'
import { moduleSource, mutationReport } from './report.ts'
import { loadMutation, loadPropertyFacts, type PropertyFacts } from './results.ts'
import { buildProperties, loadInputs, sourceModules } from './test.ts'
import { type Committed, committedModules, propertyReports } from './verify.ts'

export type Terminal = {
  /** False when stdin or stdout is not a terminal: then nobody is asked and nothing is signed. */
  readonly interactive: boolean
  /** Asks on the terminal itself, past any redirection, and returns the line typed. */
  readonly ask: (question: string) => string
}

export type Session = { readonly terminal: Terminal; readonly now: () => Date }

function askOnTerminal(question: string): string {
  const tty = openSync('/dev/tty', 'r+')
  try {
    writeSync(tty, question)
    const typed: number[] = []
    const byte = Buffer.alloc(1)
    while (readSync(tty, byte, 0, 1, null) === 1) {
      if (byte[0] === 0x0a) return Buffer.from(typed).toString('utf8')
      typed.push(byte[0] ?? 0)
    }
    // A terminal that closed before the end of the line gave no answer.
    return ''
  } finally {
    closeSync(tty)
  }
}

const SYSTEM: Session = { terminal: { interactive: isatty(0) && isatty(1), ask: askOnTerminal }, now: () => new Date() }

type Project = {
  readonly config: Config
  /** The config's path as it was given. */
  readonly configFile: string
  readonly current: Committed
  readonly files: readonly PropertyFacts[]
}

type Command = { readonly config: string; readonly request: PropertyRequest }

export async function propertyProject(config: Config, command: Command, session: Session = SYSTEM): Promise<number> {
  const { request } = command
  if (config.properties.length === 0) throw new Error(`the config lists no 'properties'`)
  if ((request.run === 'approve' || request.run === 'retire') && !session.terminal.interactive) {
    process.stderr.write(`property ${request.run} asks a person, so stdin and stdout must be a terminal. Nothing was signed.\n`)
    return 1
  }
  const current = await committedModules(config)
  if (current === undefined) return 1
  const files = await loadPropertyFacts(config, current.hashes)
  const project = { config, configFile: command.config, current, files }
  if (request.run === 'list') return list(project)
  if (request.run === 'show') return show(project, request.name)
  if (request.run === 'examples') return examples(project, request)
  if (request.run === 'approve') return approve(project, request, session)
  return retire(project, request, session)
}

/** Shows a character that could hide or reorder text on a terminal as its code point, so what a person reads is what is there. */
function visible(text: string): string {
  return text.replace(/[^\P{C}\n]|[\u2028\u2029]/gu, (c) => `\\u{${(c.codePointAt(0) ?? 0).toString(16)}}`)
}

/** For a value that belongs on one line: a line break in it must not look like the command's own output. */
const oneLine = (text: string): string => visible(text).replaceAll('\n', '\\n')

const print = (lines: readonly string[]) => process.stdout.write(lines.map((line) => `${line}\n`).join(''))

const complain = (lines: readonly string[]) => process.stderr.write(lines.map((line) => `${line}\n`).join(''))

function listing(files: readonly PropertyFacts[], name: string): PropertyFacts | undefined {
  const [facts, other] = files.filter((file) => file.theorems.includes(name))
  if (other !== undefined) throw new Error(`${name} is listed by both ${facts?.entry.module} and ${other.entry.module}: list it in one of them`)
  return facts
}

function listed(files: readonly PropertyFacts[], name: string): PropertyFacts {
  const facts = listing(files, name)
  if (facts === undefined) throw new Error(`${name} is not a listed property: zodac property list prints them`)
  return facts
}

async function reportsOf({ config }: Project, files: readonly PropertyFacts[], gate: Gate) {
  const reports = await propertyReports(config, files, { tool: await propertyFingerprint(config), judged: gate.judged })
  return files.flatMap((facts, i) => {
    const report = reports[i]
    return report === undefined ? [] : [{ facts, report }]
  })
}

async function gateOf({ config, configFile, current }: Project, files: readonly PropertyFacts[], withText: boolean): Promise<Gate> {
  await buildProperties(config, files)
  return propertyGate(config, { configFile, base: undefined, modules: current.modules, files, print: withText })
}

async function list(project: Project): Promise<number> {
  const gate = await gateOf(project, project.files, false)
  for (const note of gate.approvals.notes) print([`note: ${oneLine(note)}`])
  for (const { report } of await reportsOf(project, project.files, gate)) {
    print([report.file])
    for (const { name, status, proof, tested, approval } of report.properties) {
      const approved = approval.status === 'approved' ? `approved by ${approval.signer} on ${approval.date}` : 'awaits approval'
      print([oneLine(`  ${name}: ${status}, ${approved}`)])
      const reasons = [
        ...(proof.status === 'unproven' ? proof.reasons.map((reason) => `unproven: ${reason}`) : []),
        ...(tested.status === 'failed' ? ['zodac test found a counterexample'] : []),
        ...(approval.status === 'awaiting' ? approval.reasons : []),
      ]
      print(reasons.map((reason) => `    ${oneLine(reason)}`))
    }
    print(report.problems.map((problem) => `  error: ${oneLine(problem)}`))
  }
  print(gate.approvals.problems.map((problem) => `error: ${oneLine(problem)}`))
  return 0
}

async function show({ config, current, files }: Project, name: string): Promise<number> {
  const { entry } = listed(files, name)
  await buildTools(config.lean)
  await buildProperties(
    config,
    files.filter((file) => file.entry === entry),
  )
  const checked = await checkBuilt(config.lean, [{ entry, theorems: [name] }], { modules: current.modules, print: true })
  const theorem = checked?.theorems.find((t) => t.name === name)
  if (theorem?.print === undefined) {
    complain([`the statement cannot be printed: ${oneLine((theorem?.reasons ?? []).join('; '))}`])
    return 1
  }
  const notes = theorem.notes ?? []
  print([...notes.map((note) => `warning: ${oneLine(note)}`), visible(theorem.print.trimEnd())])
  return notes.length > 0 ? 1 : 0
}

const EXAMPLE_INPUTS = 200
const EXAMPLES = 6

type ExamplesRequest = Extract<PropertyRequest, { run: 'examples' }>

async function readAnswers(file: string): Promise<Readonly<Record<string, string>>> {
  let answers: unknown
  try {
    answers = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    throw new Error(`cannot read the answers in ${file}: ${(error as Error).message}`, { cause: error })
  }
  const isObject = typeof answers === 'object' && answers !== null && !Array.isArray(answers)
  if (!isObject || Object.values(answers as object).some((answer) => answer !== 'right' && answer !== 'wrong')) {
    throw new Error(`${file} must be a JSON object that gives each case's id the answer "right" or "wrong"`)
  }
  return answers as Record<string, string>
}

async function examples(project: Project, { name, answers, seed }: ExamplesRequest): Promise<number> {
  const facts = listed(project.files, name)
  const given = answers === undefined ? undefined : await readAnswers(answers)
  // The kills first: a missing result should not cost a Lean run.
  const killed = await savedKills(project, facts, name)
  const { held, texts } = await heldCases(project, facts, { name, seed })
  if (held.some((found) => found.outcome === 'failed')) {
    complain([`${name} does not hold on an input, so there is nothing to judge: run zodac test --config ${project.configFile}`])
    return 1
  }
  const named = killed.map((kill) => ({ ...kill, part: sameText(kill.part, texts) }))
  const found = exampleCases({ held: alike(held, killed), killed: named, count: EXAMPLES, seed })
  if (given === undefined) {
    print([JSON.stringify(printedExamples(name, found), null, 2)])
    return 0
  }
  const differences = judge({ cases: found.cases, answers: given })
  print([JSON.stringify({ theorem: name, differences }, null, 2)])
  return differences.length > 0 ? 1 : 0
}

/**
 * The part as the real cases write it. Lean marks a private name with a dagger only when it prints an imported module,
 * as for the real cases, so the same part of a counterexample would look different.
 */
function sameText(part: string, texts: readonly string[]): string {
  // Without line breaks too: the dagger can move the place where Lean breaks a long line.
  const plain = (text: string) => text.replaceAll('✝', '').replaceAll(/\s+/g, ' ')
  return texts.find((text) => plain(text) === plain(part)) ?? (texts.length === 1 ? (texts[0] ?? part) : part)
}

/** Drops the real inputs longer than any counterexample, which would give themselves away, while enough others are left. */
function alike(held: readonly HeldCase[], killed: readonly { readonly input: unknown }[]): readonly HeldCase[] {
  if (killed.length === 0) return held
  const size = (input: unknown) => JSON.stringify(input).length
  const longest = Math.max(...killed.map(({ input }) => size(input)))
  const kept = new Set<string>()
  return held
    .filter(({ outcome, parts = [] }) => outcome === 'held' && parts.length > 0)
    .toSorted((a, b) => size(a.input) - size(b.input))
    .filter(({ input }) => {
      const keep = size(input) <= longest || kept.size < EXAMPLES
      if (keep) kept.add(JSON.stringify(input))
      return keep
    })
}

async function savedKills({ config, configFile, current, files }: Project, facts: PropertyFacts, name: string) {
  const tool = await propertyFingerprint(config)
  const kills = []
  for (const { entry, ast } of current.modules) {
    const { module } = entry
    // A module of types only has nothing to change, so it has no kills.
    if (!facts.entry.covers.includes(module) || ast.functions.length === 0) continue
    const saved = await loadMutation(config, module)
    const { status } = mutationReport(saved, { module, source: moduleSource(module, ast, current.hashes), tool, files })
    if (saved === undefined || status !== 'scored') {
      throw new Error(`the mutation result for ${module} is ${saved === undefined ? 'missing' : 'stale'}: run zodac mutate --config ${configFile}`)
    }
    kills.push(...saved.kills.filter((kill) => kill.theorem === name).map(({ input, conjunct, sides }) => ({ input, part: conjunct, sides })))
  }
  return kills
}

/** What the real code does on random inputs, each written as the saved counterexamples are, so the form does not tell them apart. */
async function heldCases(
  project: Project,
  facts: PropertyFacts,
  { name, seed }: { readonly name: string; readonly seed: number },
): Promise<{ readonly held: readonly HeldCase[]; readonly texts: readonly string[] }> {
  const { config, current } = project
  const { module, covers } = facts.entry
  await buildProperties(config, [facts])
  // Loaded here, not at the top: it pulls in the TypeScript compiler, which help never needs.
  const { describe, loadFunctions, requestsFor, run, withImports } = await import('@zodacjs/properties')
  const theorem = facts.registry.properties[facts.theorems.indexOf(name)]?.theorem ?? name
  const { lean } = config
  const described = describe({ lean, module }).find((entry) => entry.theorem === theorem)
  const spec = described?.spec
  if (spec === undefined) throw new Error(`Lean cannot evaluate ${name}: ${described?.reason ?? 'the property file has no such theorem'}`)
  const functions = await loadFunctions(withImports(sourceModules(current.modules), covers))
  const requests = requestsFor(new Map([[theorem, spec]]), { functions, inputs: await loadInputs(facts), runs: EXAMPLE_INPUTS, seed })
  const inputs = requests.get(theorem) ?? []
  const [result] = run({ lean, module, requests, each: true })
  if (result?.cases?.length !== inputs.length) throw new Error(`Lean did not judge every input of ${name}: ${result?.reason ?? result?.status ?? 'no result'}`)
  const held = result.cases.map(({ outcome, parts }, i) => ({
    input: codecJson({ function: theorem, args: inputs[i] ?? [] }),
    outcome,
    ...(parts === undefined ? {} : { parts: parts.map(({ conjunct, sides }) => ({ part: conjunct, sides })) }),
  }))
  return { held, texts: result.conjuncts.map(({ text }) => text) }
}

/** The arguments as Lean writes them in a counterexample. */
const codecJson = (call: Call): readonly unknown[] => (JSON.parse(requestLine(call)) as { readonly args: readonly unknown[] }).args

function publicKey(key: string): string {
  const run = spawnSync('ssh-keygen', ['-y', '-f', key], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] })
  if (run.error !== undefined) throw run.error
  if (run.status !== 0) throw new Error(`cannot read the public key of ${key}: ${run.stderr.trim()}`)
  return run.stdout
}

async function explainApproverList({ config }: Project, key: string): Promise<number> {
  const text = (await readIfExists(key.endsWith('.pub') ? key : `${key}.pub`)) ?? publicKey(key)
  const [type = '', data = '', ...comment] = text.trim().split(/\s+/)
  // Anything else could be read as a pattern or a second approver.
  const signer = /^[A-Za-z0-9._@+-]+$/.test(comment.join(' ')) ? comment.join(' ') : 'approver'
  const { signers = '', branch = '' } = config.approvals ?? {}
  print([
    `There is no approver list, so no approval can count. To let this key approve, add this line to ${relative(config.dir, signers)} and merge it to ${branch}:`,
    '',
    `${signer} namespaces="property-approval" ${type} ${data}`,
    '',
    'Nothing was signed.',
  ])
  return 1
}

type Approved = {
  readonly name: string
  readonly file: string
  readonly module: string
  readonly property: Property
  readonly why: readonly string[]
  readonly hashes: NonNullable<CheckedTheorem['hashes']>
  readonly text: string
}

async function approve(project: Project, { names, key }: Extract<PropertyRequest, { run: 'approve' }>, session: Session): Promise<number> {
  const wanted = new Set(names)
  const files = names.length === 0 ? project.files : [...new Set(names.map((name) => listed(project.files, name)))]
  const gate = await gateOf(project, files, true)
  if (gate.approvals.approverList === 'none') return explainApproverList(project, key)

  const approved: Approved[] = []
  const refused: string[] = []
  for (const { facts, report } of await reportsOf(project, files, gate)) {
    const { module } = facts.entry
    for (const [i, { name, proof, tested, approval }] of report.properties.entries()) {
      if (names.length === 0 ? approval.status === 'approved' : !wanted.has(name)) continue
      const property = facts.registry.properties[i]
      const checked = gate.checked.find((theorem) => theorem.module === module && theorem.name === name)
      const reasons = [
        ...(approval.status === 'approved' ? ['it is already approved'] : []),
        ...(proof.status === 'proven' ? [] : ['it is unproven', ...(proof.status === 'unproven' ? proof.reasons : [])]),
        ...(tested.status === 'failed' ? ['zodac test found a counterexample'] : []),
        ...(checked?.notes ?? []).map((note) => `its printed form could mislead: ${note}`),
      ]
      if (reasons.length > 0) refused.push(`${name} cannot be approved: ${reasons.join('; ')}`)
      else if (property === undefined || checked?.hashes === undefined || checked.print === undefined)
        refused.push(`${name} cannot be approved: it was not checked`)
      else {
        const why = approval.status === 'awaiting' ? approval.reasons : []
        approved.push({ name, file: report.file, module, property, why, hashes: checked.hashes, text: checked.print })
      }
    }
  }
  if (refused.length > 0) {
    const others = approved.length > 0 ? [`To approve the others, name them: ${approved.map((a) => a.name).join(' ')}`] : []
    complain([...refused.map(oneLine), ...others, 'Nothing was signed.'])
    return 1
  }
  if (approved.length === 0 || gate.lean === undefined) {
    print(['No property awaits approval. Nothing was signed.'])
    return 1
  }

  for (const note of gate.approvals.notes) print([`note: ${oneLine(note)}`])
  for (const [i, candidate] of approved.entries()) print(described(candidate, `Property ${i + 1} of ${approved.length}`))
  const digest = ({ module, property, hashes }: Approved) => {
    const { theorem, sentence, assumptions, process } = property
    return propertyDigest({ module, theorem, sentence, assumptions, process, freeze: hashes.freeze, assumes: hashes.assumes })
  }
  const frozen = new Map(approved.map((a) => [a.property, a.hashes.frozen]))
  const freeze = (property: Property): Property => {
    const found = frozen.get(property)
    return found === undefined ? property : { ...property, frozen: found }
  }
  const changed = files.filter(({ entry }) => approved.some((a) => a.module === entry.module))
  const changes = new Map(changed.map(({ entry, registry }) => [entry.module, registry.properties.map(freeze)]))
  return sign(
    { project, gate, session },
    {
      question: `Type yes to approve ${approved.length === 1 ? 'this property' : `these ${approved.length} properties`} as written above: `,
      key,
      lean: gate.lean,
      entries: approved.map((a) => `approve ${a.name} ${digest(a)}`),
      changes,
    },
  )
}

function described({ name, file, property, why, text }: Approved, title: string): readonly string[] {
  const { sentence, assumptions, process } = property
  return [
    `${title}: ${oneLine(name)} (${file})`,
    `  Sentence: ${oneLine(sentence)}`,
    ...(assumptions.length === 0 ? ['  Assumptions: none'] : ['  Assumptions:', ...assumptions.map((a) => `    ${oneLine(a)}`)]),
    `  Process: ${process}`,
    '  Since the last approval:',
    ...why.map((reason) => `    ${oneLine(reason)}`),
    '  Statement and what it depends on:',
    '',
    visible(text.trimEnd()),
    '',
  ]
}

function lastMention(registry: Registry | undefined, name: string): Entry | undefined {
  return registry?.approvals.flatMap((approval) => approval.entries.map(parseEntry)).findLast((entry) => entry?.theorem === name)
}

/** The hashes of a theorem its registry does not list any more. Its file is built already, unless that failed. */
async function hashesOf({ config, current }: Project, { entry }: PropertyFacts, name: string) {
  try {
    const checked = await checkBuilt(config.lean, [{ entry, theorems: [name] }], { modules: current.modules, print: false })
    return checked?.theorems[0]?.hashes
  } catch {
    return undefined
  }
}

async function retire(project: Project, { name, key }: Extract<PropertyRequest, { run: 'retire' }>, session: Session): Promise<number> {
  const own = listing(project.files, name)
  const gate = await gateOf(project, project.files, false)
  // A property that was deleted from its registry, or moved to another, is only known to the base, which still asks for its retirement.
  const deleted = project.files.filter(
    (file) => file !== own && gate.before(file.entry.module)?.properties.some((p) => fullName(file.entry.module, p.theorem) === name),
  )
  const facts = deleted.find((file) => lastMention(file.registry, name)?.action !== 'retire') ?? own ?? deleted[0]
  if (facts === undefined) throw new Error(`${name} is not a listed property: zodac property list prints them`)
  if (gate.approvals.approverList === 'none') return explainApproverList(project, key)

  const { module } = facts.entry
  const property = facts.registry.properties.find((p) => fullName(module, p.theorem) === name)
  const last = lastMention(facts.registry, name)
  if (property === undefined && last?.action === 'retire') {
    print([`${name} is already retired. Nothing was signed.`])
    return 1
  }
  const hashes = gate.checked.find((theorem) => theorem.module === module && theorem.name === name)?.hashes
  // What is retired is what the base approved, whatever the property says by now or whether its theorem is still there.
  const now = property && hashes && propertyDigest({ ...property, module, freeze: hashes.freeze, assumes: hashes.assumes })
  const before = gate.before(module)
  const approved = approvedDigest(before?.approvals ?? [], name)
  const digest = approved ?? now ?? last?.digest
  if (digest === undefined) {
    complain([`${name} was never approved and its theorem cannot be checked: delete its registry entry, which needs no signature. Nothing was signed.`])
    return 1
  }
  const signed = approved === undefined ? property : before?.properties.find((p) => fullName(module, p.theorem) === name)
  // Both the base and this registry can have been edited after the approval, and only the digest tells.
  const covering = approved ?? (last?.action === 'approve' ? last.digest : undefined)
  const current = covering === undefined ? undefined : (hashes ?? (await hashesOf(project, facts, name)))
  const isApprovedText =
    covering === undefined || (signed !== undefined && current !== undefined && covering === propertyDigest({ ...signed, module, ...current }))
  print([
    `Retire: ${oneLine(name)} (${relative(project.config.dir, join(project.config.lean, `${modulePath(module)}.lean`))})`,
    ...(own === undefined || own === facts ? [] : [`  It moved to ${own.entry.module}, where it stays required.`]),
    ...(signed === undefined ? [] : [`  Sentence: ${oneLine(signed.sentence)}`]),
    ...(property === undefined || property.sentence === signed?.sentence
      ? []
      : [`  The registry now has another sentence, which was not approved: ${oneLine(property.sentence)}`]),
    ...(isApprovedText ? [] : ['  The property or its code changed after the approval, so this may not be the sentence that was approved.']),
    '  verify will no longer require this property.',
    '',
  ])
  return sign(
    { project, gate, session },
    {
      question: 'Type yes to retire this property: ',
      key,
      lean: gate.lean ?? project.current.lock.lean.replace(/^.*:v?/, ''),
      entries: [`retire ${name} ${digest}`],
      changes: new Map([[module, facts.registry.properties.filter((p) => p !== property)]]),
    },
  )
}

type Signing = { readonly project: Project; readonly gate: Gate; readonly session: Session }

type Signed = {
  readonly question: string
  readonly key: string
  readonly lean: string
  readonly entries: readonly string[]
  /** The new properties of every registry concerned, by module. */
  readonly changes: ReadonlyMap<string, readonly Property[]>
}

/** Why verify would not accept the signed registries. An approval stays in its registry for good, so one that cannot count is never written. */
function rejections(gate: Gate, registries: readonly Registry[], entries: readonly string[]): readonly string[] {
  const reasons = registries.flatMap((registry) => {
    const { states, problems } = gate.judge(registry)
    const known = [...(gate.judged.get(registry.module)?.problems ?? [])]
    // Each known problem excuses one: a second approval that is wrong in the same way is a new problem.
    const added = problems.filter((problem) => {
      const at = known.indexOf(problem)
      if (at >= 0) known.splice(at, 1)
      return at < 0
    })
    const unapproved = entries.flatMap((text) => {
      const entry = parseEntry(text)
      const state = entry?.action === 'approve' ? states.get(entry.theorem) : undefined
      return entry !== undefined && state?.state === 'awaiting' ? [`${entry.theorem}: ${state.reasons.join('; ')}`] : []
    })
    return [...unapproved, ...added]
  })
  return [...new Set(reasons)]
}

async function sign({ project, gate, session }: Signing, { question, key, lean, entries, changes }: Signed): Promise<number> {
  const { config, files } = project
  if (session.terminal.ask(question).trim() !== 'yes') {
    print(['Nothing was signed.'])
    return 1
  }
  // In UTC, as the approver list's own dates are read.
  const approval: Approval = signApproval({ date: session.now().toISOString().slice(0, 10), lean, entries }, key)
  const next = files.flatMap(({ entry, registry }) => {
    const properties = changes.get(entry.module)
    return properties === undefined ? [] : [{ old: registry, registry: { ...registry, properties, approvals: [...registry.approvals, approval] } }]
  })
  const rejected = rejections(
    gate,
    next.map((n) => n.registry),
    entries,
  )
  if (rejected.length > 0) {
    const isRepeat = rejected.some((reason) => reason.endsWith('repeats an earlier approval'))
    complain([
      'verify would not accept this approval, so nothing was written:',
      ...rejected.map((reason) => `  ${oneLine(reason)}`),
      ...(isRepeat ? ['The same text counts once a day (UTC): run the command again tomorrow.'] : []),
    ])
    return 1
  }
  const writes: Write[] = []
  for (const { old, registry } of next) {
    const path = registryPath(config.lean, registry.module)
    const before = await readFile(path, 'utf8')
    if (renderRegistry(parseRegistry(before)) !== renderRegistry(old))
      throw new Error(`${path} changed since it was shown, so nothing was written: run the command again`)
    writes.push({ path, before, text: renderRegistry(registry) })
  }
  await writeAll(writes)
  print([
    `Signed ${entries.length === 1 ? 'one entry' : `${entries.length} entries`} as one approval. Commit:`,
    ...writes.map(({ path }) => `  ${relative(config.dir, path)}`),
  ])
  return 0
}

type Write = { readonly path: string; readonly before: string; readonly text: string }

/** Replaces every file or, when one cannot be written, none. */
export async function writeAll(writes: readonly Write[]): Promise<void> {
  const staged = writes.map((write) => ({ ...write, temporary: `${write.path}.${process.pid}.tmp` }))
  const replaced: Write[] = []
  try {
    for (const { temporary, text } of staged) await writeFile(temporary, text)
    for (const write of staged) {
      await rename(write.temporary, write.path)
      replaced.push(write)
    }
  } catch (error) {
    for (const { path, before } of replaced) await writeFile(path, before)
    throw error
  } finally {
    for (const { temporary } of staged) await rm(temporary, { force: true })
  }
}
