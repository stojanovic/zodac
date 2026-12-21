import { parseArgs as parseNodeArgs } from 'node:util'

export type Command =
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
  | { readonly command: 'project'; readonly action: 'compile' | 'verify'; readonly config: string }
  | {
      readonly command: 'project'
      readonly action: 'drt'
      readonly config: string
      readonly runs: number
      readonly seed: number | undefined
    }
  | { readonly command: 'help' }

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
        'lean-project': { type: 'string' },
        out: { type: 'string' },
        json: { type: 'boolean', default: false },
        runs: { type: 'string' },
        programs: { type: 'string' },
        seed: { type: 'string' },
        help: { type: 'boolean', default: false },
      },
    })
  } catch (error) {
    // node:util parseArgs throws only TypeError.
    throw new UsageError((error as Error).message)
  }
}

function moduleName(module: string | undefined): string {
  if (module === undefined) throw new UsageError('missing --module <Module.Name>')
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

function projectCommand(action: 'compile' | 'verify' | 'drt', config: string, { values, rest }: { values: Values; rest: readonly string[] }): Command {
  if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}': with --config the config lists the files`)
  const given = (['module', 'lean-project', 'out'] as const).find((option) => values[option] !== undefined) ?? (values.json ? 'json' : undefined)
  if (given !== undefined) throw new UsageError(`--${given} does not apply with --config: the config names the modules and the lean project`)
  if (values.programs !== undefined) throw new UsageError('--programs applies only to semantics')
  if (action !== 'drt') {
    const sampling = (['runs', 'seed'] as const).find((option) => values[option] !== undefined)
    if (sampling !== undefined) throw new UsageError(`--${sampling} applies only to drt and semantics`)
    return { command: 'project', action, config }
  }
  return { command: 'project', action, config, ...runsAndSeed(values, 1000) }
}

export function parseArgs(argv: readonly string[]): Command {
  const { values, positionals } = parseOptions(argv)
  const [command, ...rest] = positionals
  if (values.help || command === undefined || command === 'help') {
    if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}'`)
    return { command: 'help' }
  }
  if (values.config !== undefined) {
    if (command === 'compile' || command === 'verify' || command === 'drt') return projectCommand(command, values.config, { values, rest })
    if (command === 'semantics') throw new UsageError('--config applies only to compile, verify and drt')
  }
  const leanProject = values['lean-project'] ?? 'lean'
  if (command === 'compile') {
    if (values.json) throw new UsageError('--json applies only to verify')
    const [file, ...extra] = rest
    if (file === undefined) throw new UsageError('missing <file> for compile')
    if (extra.length > 0) throw new UsageError(`unexpected argument '${extra[0]}'`)
    return { command, file, module: moduleName(values.module), leanProject, out: values.out ?? leanProject }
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
    if (values.module !== undefined) throw new UsageError('--module applies only to compile, verify and drt')
    if (values.out !== undefined) throw new UsageError('--out applies only to compile')
    if (values.json) throw new UsageError('--json applies only to verify')
    if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}'`)
    const programs = values.programs === undefined ? 200 : integerOption('programs', values.programs, 1)
    const runs = values.runs === undefined ? 20 : integerOption('runs', values.runs, 1)
    const seed = values.seed === undefined ? undefined : integerOption('seed', values.seed, 0)
    return { command, leanProject, programs, runs, seed }
  }
  throw new UsageError(`unknown command '${command}': use compile, verify, drt, semantics or help`)
}
