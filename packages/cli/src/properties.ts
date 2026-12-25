import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, relative } from 'node:path'
import {
  type ApprovalState,
  approvalStates,
  type Base,
  type CheckedProperties,
  type CheckedTheorem,
  checkProperties,
  droppedModuleProblems,
  fullName,
  type PropertyFile,
  readBase,
  type Registry,
  registryPath,
  trustedSigners,
} from '@zodac/governance'
import { type Config, parseConfig } from './config.ts'
import { type GeneratedModule, readIfExists } from './generate.ts'
import { blamed, errorsIn, lakeBuild, lastLines, modulePath } from './lake.ts'
import type { ApprovalsReport, JudgedFile } from './report.ts'
import { type PropertyFacts, readRegistry } from './results.ts'

type GateInput = {
  /** The config's path as it was given. The base's config is read from the same place. */
  readonly configFile: string
  readonly base: string | undefined
  readonly modules: readonly GeneratedModule[]
  readonly files: readonly PropertyFacts[]
  /** Also print each theorem, with the warnings about its printed form. */
  readonly print?: boolean
  /** Also look for the theorems no registry lists, which costs one Lean process per file. */
  readonly helpers?: boolean
  /** Why each generated module that does not build was not checked. A file that covers one is not judged. */
  readonly unbuilt?: ReadonlyMap<string, string>
}

export type Gate = {
  readonly approvals: ApprovalsReport
  /** By property module. */
  readonly judged: ReadonlyMap<string, JudgedFile>
  /** What the states were computed from. `lean` is undefined when there was no theorem to check. */
  readonly checked: readonly CheckedTheorem[]
  readonly lean: string | undefined
  /** Judges another version of a registry by the same check and the same base. */
  readonly judge: (registry: Registry) => ReturnType<typeof approvalStates>
  /** The base's registry of a property module. */
  readonly before: (module: string) => Registry | undefined
}

/** Builds and checks every property file, and compares the approvals with the base. Throws when a tool fails or the base cannot be read. */
export async function propertyGate(config: Config, input: GateInput): Promise<Gate> {
  const { files, modules } = input
  const base = baseFacts(config, input)
  const notChecked = ({ entry }: PropertyFacts) => entry.covers.flatMap((module) => input.unbuilt?.get(module) ?? [])[0]
  const judgeable = files.filter((file) => notChecked(file) === undefined)
  const unbuilt = await buildFiles(config.lean, judgeable)
  const built = judgeable.filter((file) => !unbuilt.has(file.entry.module))
  const found = await checkBuilt(config.lean, built, { modules, print: input.print ?? false })
  const checked = [...(found?.theorems ?? []), ...[...unbuilt.values()].flat()]
  const judge = (registry: Registry) => approvalStates({ registry, checked, base: base.stateOf(registry.module), signersFile: base.signersFile })
  const judged = new Map<string, JudgedFile>()
  for (const file of files) {
    const { registry } = file
    const { module } = file.entry
    const reason = notChecked(file)
    if (reason !== undefined) {
      judged.set(module, { proofs: new Map(), approvals: new Map(), helpers: null, problems: [], notChecked: reason })
      continue
    }
    const { states, problems } = judge(registry)
    judged.set(module, {
      proofs: new Map(checked.filter((t) => t.module === module).map((t) => [t.name, t.reasons])),
      approvals: states,
      helpers: input.helpers !== true || unbuilt.has(module) ? null : await unlisted(config.lean, module, registry),
      problems,
    })
  }
  const states = [...judged.values()].flatMap((file) => [...file.approvals.values()])
  return {
    approvals: { ...base.report, notes: [...base.report.notes, ...upgradeNotes(states, found?.lean)], problems: await droppedProblems(config, base) },
    judged,
    checked,
    lean: found?.lean,
    judge,
    before: (module) => base.stateOf(module).registry,
  }
}

/** An approval covers Lean's own definitions by name only, so an upgrade that changes one leaves the approval standing. */
function upgradeNotes(states: readonly ApprovalState[], lean: string | undefined): readonly string[] {
  const versions = states.flatMap((s) => (s.state === 'approved' && s.lean !== lean ? [s.lean] : []))
  if (lean === undefined) return []
  return [...new Set(versions)].map((version) => {
    const count = versions.filter((v) => v === version).length
    const approved = count === 1 ? '1 property was approved' : `${count} properties were approved`
    return `${approved} under Lean ${version}, and this is Lean ${lean}: read in Lean's release notes whether a built-in definition the statements use changed`
  })
}

type BaseFacts = {
  readonly report: Omit<ApprovalsReport, 'problems'>
  /** The property modules the base's config lists. */
  readonly modules: readonly string[]
  readonly stateOf: (module: string) => { readonly registry: Registry | undefined; readonly hasSigners: boolean }
  readonly signersFile: string | undefined
}

function readConfig(base: Base, dir: string, file: string): Config | undefined {
  const text = base.read(file)
  if (text === undefined) return undefined
  try {
    // The working tree may no longer have the base's `inputs` files, which parseConfig looks for and the gate never reads.
    return parseConfig(
      JSON.parse(text, (key, value: unknown) => (key === 'inputs' ? undefined : value)),
      dir,
    )
  } catch (error) {
    throw new Error(`cannot use ${file} at the base '${base.name}': ${(error as Error).message}`, { cause: error })
  }
}

function baseFacts(config: Config, input: GateInput): BaseFacts {
  const { dir } = config
  const base = readBase({ dir, base: input.base, branch: config.approvals?.branch ?? '' })
  const file = basename(input.configFile)
  const before = readConfig(base, dir, file)
  const approvals = before?.approvals ?? config.approvals
  const { signersFile, hasSigners } =
    approvals === undefined
      ? { signersFile: undefined, hasSigners: false }
      : trustedSigners({ base, path: relative(dir, approvals.signers), workingFile: (config.approvals ?? approvals).signers })
  const approverList = hasSigners ? 'base' : signersFile === undefined ? 'none' : 'working-tree'
  const notes: string[] = []
  if (before === undefined) notes.push(`${file} is not at the base '${base.name}', so a property file it no longer lists cannot be noticed`)
  if (config.approvals !== undefined && approverList !== 'base') {
    const { signers, branch } = config.approvals
    notes.push(
      approverList === 'none'
        ? `there is no approver list: write the keys that may approve to ${relative(dir, signers)} and merge it to ${branch}`
        : `the approver list is not on ${branch} yet`,
    )
  }
  const lean = relative(dir, before?.lean ?? config.lean)
  return {
    report: { base: base.name, commit: base.commit, approverList, notes },
    modules: before?.properties.map((p) => p.module) ?? [],
    stateOf: (module) => {
      const path = registryPath(lean, module)
      const text = base.read(path)
      return { registry: text === undefined ? undefined : readRegistry(text, { module, where: `${path} at the base '${base.name}'` }), hasSigners }
    },
    signersFile,
  }
}

async function droppedProblems(config: Config, base: BaseFacts): Promise<readonly string[]> {
  const configured = new Set(config.properties.map((p) => p.module))
  const problems: string[] = []
  for (const module of base.modules.filter((m) => !configured.has(m))) {
    const where = registryPath(config.lean, module)
    const text = await readIfExists(where)
    const registry = text === undefined ? undefined : readRegistry(text, { module, where })
    problems.push(...droppedModuleProblems({ module, registry, base: base.stateOf(module), signersFile: base.signersFile }))
  }
  return problems
}

/** Apart from the property files, so that a tool that does not build is never read as an unproven property. */
export async function buildTools(lean: string): Promise<void> {
  const tools = await lakeBuild(lean, ['@zodac/check-properties', '@zodac/property-run'])
  if (!tools.ok) throw new Error(`check-properties and property-run did not build:\n${lastLines(tools.log)}`)
}

/** The listed theorems of each file that did not build, by module. A file that does not build does not stop the others. */
async function buildFiles(lean: string, files: readonly PropertyFacts[]): Promise<ReadonlyMap<string, readonly CheckedTheorem[]>> {
  const unbuilt = new Map<string, readonly CheckedTheorem[]>()
  if (files.length === 0) return unbuilt
  await buildTools(lean)
  const all = await lakeBuild(
    lean,
    files.map((f) => f.entry.module),
  )
  if (all.ok) return unbuilt
  process.stderr.write(lastLines(all.log) + '\n')
  for (const file of files) {
    const { module } = file.entry
    const one = files.length === 1 ? all : await lakeBuild(lean, [module])
    if (one.ok) continue
    const reasons = await buildReasons(lean, file, one.log)
    unbuilt.set(
      module,
      [...reasons].map(([name, why]) => ({ module, name, reasons: why })),
    )
  }
  return unbuilt
}

const DECLARATION =
  /^\s*(?:@\[[^\]]*\]\s*)*(?:(?:private|protected|noncomputable|unsafe|partial|nonrec|local|scoped)\s+)*(theorem|lemma|def|abbrev|instance|example|structure|class|inductive|axiom|opaque|macro|syntax|elab|notation)\b\s*([^\s:({[⦃]*)/

/** The one listed theorem line `line` is in, or undefined when the name fits none or several of them. */
function theoremAt(text: readonly string[], line: number, theorems: readonly string[]): string | undefined {
  const start = text.slice(0, line).findLast((l) => DECLARATION.test(l))
  const [, kind, name] = DECLARATION.exec(start ?? '') ?? []
  if (name === undefined || name === '' || (kind !== 'theorem' && kind !== 'lemma')) return undefined
  // The file may open further namespaces, so its own name for a theorem is only the end of the full one.
  const fitting = theorems.filter((theorem) => theorem.endsWith(`.${name}`))
  return fitting.length === 1 ? fitting[0] : undefined
}

/** Why each listed theorem of a file that did not build is unproven: Lean's error for those it names, and what stopped the others. */
export async function buildReasons(lean: string, facts: PropertyFacts, log: string): Promise<ReadonlyMap<string, readonly string[]>> {
  const { entry, theorems } = facts
  const file = `${modulePath(entry.module)}.lean`
  const text = ((await readIfExists(join(lean, file))) ?? '').split('\n')
  const broken = new Map<string, string>()
  const errors: string[] = []
  for (const { line, message } of errorsIn(log, file)) {
    const error = `${message} (${file}:${line})`
    errors.push(error)
    const name = theoremAt(text, line, theorems)
    if (name !== undefined && !broken.has(name)) broken.set(name, error)
  }
  const elsewhere = blamed(log).filter((m) => m !== entry.module)
  const cause =
    broken.size > 0
      ? `${[...broken.keys()].join(', ')} failed`
      : (errors[0] ?? (elsewhere.length > 0 ? `${elsewhere.join(', ')} did not build` : (/^error: (.*)$/m.exec(log)?.[1] ?? 'lake gave no error')))
  return new Map(
    theorems.map((theorem) => {
      const own = broken.get(theorem)
      return [theorem, [own === undefined ? `the property file did not build: ${cause}` : `Lean rejected the theorem: ${own}`]]
    }),
  )
}

type Printing = { readonly modules: readonly GeneratedModule[]; readonly print: boolean }

/** What check-properties says of the theorems of files already built, or undefined when they list none. */
export async function checkBuilt(
  lean: string,
  built: readonly Pick<PropertyFacts, 'entry' | 'theorems'>[],
  { modules, print }: Printing,
): Promise<CheckedProperties | undefined> {
  const files = built.map(({ entry, theorems }): PropertyFile => ({ module: entry.module, theorems, print })).filter((f) => f.theorems.length > 0)
  if (files.length === 0) return undefined
  const dir = await mkdtemp(join(tmpdir(), 'zodac-asts-'))
  try {
    // What an AST lists is frozen by signature only, so it must come from the TypeScript, not from a file anyone can edit.
    const generated: { module: string; ast: string }[] = []
    for (const { entry, ast } of modules) {
      const path = join(dir, `${entry.module}.ast.json`)
      await writeFile(path, JSON.stringify(ast))
      generated.push({ module: entry.module, ast: path })
    }
    return checkProperties({ lean, files, generated })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** The full names of a built file's public theorems its registry does not list. */
async function unlisted(lean: string, module: string, registry: Registry): Promise<readonly string[]> {
  // Loaded here, not at the top: it pulls in the TypeScript compiler, which help never needs.
  const { describe } = await import('@zodac/properties')
  const listed = new Set(registry.properties.map((p) => p.theorem))
  return describe({ lean, module })
    .filter(({ theorem }) => !listed.has(theorem))
    .map(({ theorem }) => fullName(module, theorem))
}
