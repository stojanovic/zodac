import { parseArgs as parseNodeArgs } from 'node:util'

export type Command =
  | { readonly command: 'init' }
  | {
      readonly command: 'compare'
      readonly file: string
      readonly runs: number
      readonly seed: number | undefined
      readonly seeds: number
      readonly report: string | undefined
    }
  | { readonly command: 'compile'; readonly file: string; readonly module: string; readonly leanProject: string; readonly out: string }
  | { readonly command: 'verify'; readonly module: string; readonly leanProject: string; readonly json: boolean }
  | {
      readonly command: 'drt'
      readonly file: string
      readonly module: string
      readonly leanProject: string
      readonly runs: number
      readonly seed: number | undefined
    }
  | {
      readonly command: 'semantics'
      readonly leanProject: string
      readonly programs: number
      readonly runs: number
      readonly seed: number | undefined
    }
  | { readonly command: 'project'; readonly action: 'compile'; readonly config: string; readonly check: boolean }
  | { readonly command: 'project'; readonly action: 'verify'; readonly config: string; readonly base: string | undefined; readonly json: boolean }
  | { readonly command: 'project'; readonly action: 'watch'; readonly config: string }
  | {
      readonly command: 'project'
      readonly action: 'drt'
      readonly config: string
      readonly runs: number
      readonly seed: number | undefined
    }
  | { readonly command: 'project'; readonly action: 'test'; readonly config: string; readonly runs: number; readonly seed: number }
  | {
      readonly command: 'project'
      readonly action: 'mutate'
      readonly config: string
      readonly base: string | undefined
      readonly module: string | undefined
      readonly runs: number
      readonly seed: number
    }
  | { readonly command: 'project'; readonly action: 'property'; readonly config: string; readonly request: PropertyRequest }
  | { readonly command: 'help' }
  | { readonly command: 'version' }

export type PropertyRequest =
  | { readonly run: 'list' }
  | { readonly run: 'show'; readonly name: string }
  | { readonly run: 'examples'; readonly name: string; readonly answers: string | undefined; readonly seed: number }
  /** Without names, every property that awaits approval. */
  | { readonly run: 'approve'; readonly names: readonly string[]; readonly key: string }
  | { readonly run: 'retire'; readonly name: string; readonly key: string }

export class UsageError extends Error {}

export const MODULE_NAME = /^[A-Z][A-Za-z0-9]*(\.[A-Z][A-Za-z0-9]*)*$/

function parseOptions(argv: readonly string[]) {
  try {
    return parseNodeArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        config: { type: 'string' },
        module: { type: 'string' },
        base: { type: 'string' },
        'lean-project': { type: 'string' },
        out: { type: 'string' },
        json: { type: 'boolean', default: false },
        check: { type: 'boolean', default: false },
        runs: { type: 'string' },
        programs: { type: 'string' },
        seed: { type: 'string' },
        seeds: { type: 'string' },
        report: { type: 'string' },
        key: { type: 'string' },
        answers: { type: 'string' },
        help: { type: 'boolean', default: false },
        version: { type: 'boolean', default: false },
      },
    })
  } catch (error) {
    // node:util parseArgs throws only TypeError.
    throw new UsageError((error as Error).message)
  }
}

function givenModule(module: string | undefined): string {
  if (module === undefined) throw new UsageError('missing --module <Module.Name>')
  return module
}

export function moduleName(given: string | undefined): string {
  const module = givenModule(given)
  if (!MODULE_NAME.test(module)) throw new UsageError(`invalid module name '${module}': use dotted capitalised names like Golden.Purchase`)
  return module
}

function integerOption(option: string, value: string, min: number): number {
  const parsed = /^\d+$/.test(value) ? Number(value) : Number.NaN
  if (!Number.isSafeInteger(parsed) || parsed < min) {
    throw new UsageError(`invalid --${option} '${value}': use ${min === 0 ? 'a non-negative' : 'a positive'} integer`)
  }
  return parsed
}

type Values = ReturnType<typeof parseOptions>['values']

function runsAndSeed(values: Values, defaultRuns: number) {
  const runs = values.runs === undefined ? defaultRuns : integerOption('runs', values.runs, 1)
  const seed = values.seed === undefined ? undefined : integerOption('seed', values.seed, 0)
  return { runs, seed }
}

const PROJECT_ACTIONS = ['compile', 'verify', 'drt', 'test', 'mutate', 'watch'] as const

type ProjectAction = (typeof PROJECT_ACTIONS)[number]

/** Fixed, so a property's saved result can be reproduced without looking its seed up. */
const PROPERTY_SEED = 20261222

const SAMPLED = { runs: 'drt, test, mutate, compare and semantics', seed: 'drt, test, mutate, compare, property examples and semantics' } as const

function projectCommand(action: ProjectAction, config: string, { values, rest }: { values: Values; rest: readonly string[] }): Command {
  if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}': with --config the config lists the files`)
  const given = (['module', 'lean-project', 'out'] as const).find((option) => values[option] !== undefined && !(option === 'module' && action === 'mutate'))
  if (given !== undefined) throw new UsageError(`--${given} does not apply with --config: the config names the modules and the lean project`)
  if (values.json && action !== 'verify') throw new UsageError('--json applies only to verify')
  if (values.programs !== undefined) throw new UsageError('--programs applies only to semantics')
  if (action === 'drt') return { command: 'project', action, config, ...runsAndSeed(values, 1000) }
  if (action === 'test') {
    const { runs, seed = PROPERTY_SEED } = runsAndSeed(values, 1000)
    return { command: 'project', action, config, runs, seed }
  }
  if (action === 'mutate') {
    const { runs, seed = PROPERTY_SEED } = runsAndSeed(values, 300)
    const module = values.module === undefined ? undefined : moduleName(values.module)
    return { command: 'project', action, config, base: values.base, module, runs, seed }
  }
  const sampling = (['runs', 'seed'] as const).find((option) => values[option] !== undefined)
  if (sampling !== undefined) throw new UsageError(`--${sampling} applies only to ${SAMPLED[sampling]}`)
  if (action === 'compile') return { command: 'project', action, config, check: values.check }
  if (action === 'watch') return { command: 'project', action, config }
  return { command: 'project', action, config, base: values.base, json: values.json }
}

const PROPERTY_COMMANDS = ['list', 'show', 'examples', 'approve', 'retire'] as const

function propertyCommand(config: string, { values, rest }: { values: Values; rest: readonly string[] }): Command {
  const [given, ...names] = rest
  const use = 'use list, show, examples, approve or retire'
  if (given === undefined) throw new UsageError(`missing property command: ${use}`)
  const run = PROPERTY_COMMANDS.find((c) => c === given)
  if (run === undefined) throw new UsageError(`unknown property command '${given}': ${use}`)
  const other = (['module', 'lean-project', 'out', 'runs', 'programs'] as const).find((option) => values[option] !== undefined)
  if (other !== undefined) throw new UsageError(`--${other} does not apply to property`)
  if (values.json) throw new UsageError('--json applies only to verify')
  if (values.answers !== undefined && run !== 'examples') throw new UsageError('--answers applies only to property examples')
  if (values.seed !== undefined && run !== 'examples') throw new UsageError(`--seed applies only to ${SAMPLED.seed}`)
  if (values.key !== undefined && run !== 'approve' && run !== 'retire') throw new UsageError('--key applies only to property approve and property retire')
  const project = { command: 'project', action: 'property', config } as const
  const key = () => {
    if (values.key === undefined || values.key === '') throw new UsageError(`missing --key <file> for property ${run}`)
    return values.key
  }
  if (run === 'approve') return { ...project, request: { run, names, key: key() } }
  const [name, ...extra] = names
  const unexpected = run === 'list' ? name : extra[0]
  if (unexpected !== undefined) throw new UsageError(`unexpected argument '${unexpected}'`)
  if (run === 'list') return { ...project, request: { run } }
  if (name === undefined) throw new UsageError(`missing <Full.Name> for property ${run}`)
  if (run === 'show') return { ...project, request: { run, name } }
  if (run === 'retire') return { ...project, request: { run, name, key: key() } }
  const seed = values.seed === undefined ? PROPERTY_SEED : integerOption('seed', values.seed, 0)
  return { ...project, request: { run, name, answers: values.answers, seed } }
}

export function parseArgs(argv: readonly string[]): Command {
  const { values, positionals } = parseOptions(argv)
  const [command, ...rest] = positionals
  if (values.version) {
    if (command !== undefined) throw new UsageError('--version stands alone')
    return { command: 'version' }
  }
  if (values.help || command === undefined || command === 'help') {
    if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}'`)
    return { command: 'help' }
  }
  if (command === 'init') {
    const given = Object.entries(values).find(([, value]) => value !== undefined && value !== false)
    if (given !== undefined) throw new UsageError(`--${given[0]} does not apply to init`)
    if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}'`)
    return { command }
  }
  if (command === 'compare') {
    const { runs: _runs, seed: _seed, seeds, report, ...others } = values
    const given = Object.entries(others).find(([, value]) => value !== undefined && value !== false)
    if (given !== undefined) throw new UsageError(`--${given[0]} does not apply to compare`)
    const [file, ...extra] = rest
    if (file === undefined) throw new UsageError('missing <file> for compare')
    if (extra.length > 0) throw new UsageError(`unexpected argument '${extra[0]}'`)
    if (report === '') throw new UsageError('missing <file> for --report')
    return { command, file, ...runsAndSeed(values, 10_000), seeds: seeds === undefined ? 1 : integerOption('seeds', seeds, 1), report }
  }
  const onlyCompare = (['seeds', 'report'] as const).find((option) => values[option] !== undefined)
  if (onlyCompare !== undefined) throw new UsageError(`--${onlyCompare} applies only to compare`)
  if (values.check && (command !== 'compile' || values.config === undefined)) throw new UsageError('--check applies only to compile --config')
  if (values.base !== undefined && command !== 'mutate' && (command !== 'verify' || values.config === undefined)) {
    throw new UsageError('--base applies only to verify --config and mutate')
  }
  if (command !== 'property') {
    if (values.key !== undefined) throw new UsageError('--key applies only to property approve and property retire')
    if (values.answers !== undefined) throw new UsageError('--answers applies only to property examples')
  }
  if (values.config !== undefined) {
    if (command === 'property') return propertyCommand(values.config, { values, rest })
    const action = PROJECT_ACTIONS.find((a) => a === command)
    if (action !== undefined) return projectCommand(action, values.config, { values, rest })
    if (command === 'semantics') throw new UsageError('--config applies only to compile, verify, drt, test, mutate, property and watch')
  }
  if (command === 'watch' || command === 'test' || command === 'mutate' || command === 'property') {
    throw new UsageError(`missing --config <zodac.config.json> for ${command}`)
  }
  const leanProject = values['lean-project'] ?? 'lean'
  if (command === 'compile') {
    if (values.json) throw new UsageError('--json applies only to verify')
    const [file, ...extra] = rest
    if (file === undefined) throw new UsageError('missing <file> for compile')
    if (extra.length > 0) throw new UsageError(`unexpected argument '${extra[0]}'`)
    // Its form is checked by compile, after the Lean project: without one, a good name would not help.
    return { command, file, module: givenModule(values.module), leanProject, out: values.out ?? leanProject }
  }
  if (command === 'verify') {
    if (values.out !== undefined) throw new UsageError('--out applies only to compile')
    if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}'`)
    return { command, module: moduleName(values.module), leanProject, json: values.json }
  }
  if (command === 'drt') {
    if (values.out !== undefined) throw new UsageError('--out applies only to compile')
    if (values.json) throw new UsageError('--json applies only to verify')
    if (values.programs !== undefined) throw new UsageError('--programs applies only to semantics')
    const [file, ...extra] = rest
    if (file === undefined) throw new UsageError('missing <file> for drt')
    if (extra.length > 0) throw new UsageError(`unexpected argument '${extra[0]}'`)
    return { command, file, module: moduleName(values.module), leanProject, ...runsAndSeed(values, 1000) }
  }
  if (command === 'semantics') {
    if (values.module !== undefined) throw new UsageError('--module applies only to compile, verify, drt and mutate')
    if (values.out !== undefined) throw new UsageError('--out applies only to compile')
    if (values.json) throw new UsageError('--json applies only to verify')
    if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}'`)
    const programs = values.programs === undefined ? 200 : integerOption('programs', values.programs, 1)
    const runs = values.runs === undefined ? 20 : integerOption('runs', values.runs, 1)
    const seed = values.seed === undefined ? undefined : integerOption('seed', values.seed, 0)
    return { command, leanProject, programs, runs, seed }
  }
  throw new UsageError(`unknown command '${command}': use compile, verify, drt, test, mutate, property, watch, compare, init, semantics or help`)
}
