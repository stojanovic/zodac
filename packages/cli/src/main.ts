#!/usr/bin/env node
import { type Command, parseArgs } from './args.ts'
import { compile } from './compile.ts'
import { verify } from './verify.ts'

const HELP = `usage:
  zodac compile <file> --module <Module.Name> [--lean-project <dir>] [--out <dir>]
      Check a theorem file, write its AST JSON and generate the Lean definitions and equivalence theorems.
      --lean-project defaults to lean; --out defaults to the lean project.
  zodac verify --module <Module.Name> [--lean-project <dir>] [--json]
      Build the equivalence module and report, per function, whether its translation is proven.
  zodac help
      Print this text.`

function run(command: Command): Promise<number> {
  if (command.command === 'compile') return compile(command)
  if (command.command === 'verify') return verify(command)
  process.stdout.write(HELP + '\n')
  return Promise.resolve(0)
}

// Exit 1 means a theorem file was rejected or a translation is unproven. Anything else that goes
// wrong (a usage error, lake missing, an unreadable file) exits 2, so CI can tell the two apart.
try {
  process.exitCode = await run(parseArgs(process.argv.slice(2)))
} catch (error) {
  process.stderr.write(`zodac: ${(error as Error).message}\n`)
  process.exitCode = 2
}
