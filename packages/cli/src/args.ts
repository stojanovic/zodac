import { parseArgs as parseNodeArgs } from 'node:util'

export type Command =
  | { readonly command: 'compile'; readonly file: string; readonly module: string; readonly leanProject: string; readonly out: string }
  | { readonly command: 'verify'; readonly module: string; readonly leanProject: string; readonly json: boolean }
  | { readonly command: 'help' }

export class UsageError extends Error {}

const MODULE_NAME = /^[A-Z][A-Za-z0-9]*(\.[A-Z][A-Za-z0-9]*)*$/

function parseOptions(argv: readonly string[]) {
  try {
    return parseNodeArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        module: { type: 'string' },
        'lean-project': { type: 'string', default: 'lean' },
        out: { type: 'string' },
        json: { type: 'boolean', default: false },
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

export function parseArgs(argv: readonly string[]): Command {
  const { values, positionals } = parseOptions(argv)
  const [command, ...rest] = positionals
  if (values.help || command === undefined || command === 'help') {
    if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}'`)
    return { command: 'help' }
  }
  const leanProject = values['lean-project']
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
  throw new UsageError(`unknown command '${command}': use compile, verify or help`)
}
