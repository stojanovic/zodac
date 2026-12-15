#!/usr/bin/env node
import { type Command, parseArgs } from './args.ts'
import { compile } from './compile.ts'
import { drt } from './drt.ts'
import { semantics } from './semantics.ts'
import { verify } from './verify.ts'

const HELP = `usage:
  zodac compile <file> --module <Module.Name> [--lean-project <dir>] [--out <dir>]
      Check a theorem file, write its AST JSON and generate the Lean definitions and equivalence theorems.
      --lean-project defaults to lean; --out defaults to the lean project.
  zodac verify --module <Module.Name> [--lean-project <dir>] [--json]
      Build the equivalence module and report, per function, whether its translation is proven.
  zodac drt <file> --module <Module.Name> [--lean-project <dir>] [--runs <n>] [--seed <n>]
      Run random inputs through the Lean translation and both Node binaries and report any disagreement.
      --runs defaults to 1000; without --seed a seed is picked and printed. Disagreeing cases are saved
      next to the module as <Module/Path>.regressions.json and replayed on the next run.
  zodac semantics [--lean-project <dir>] [--programs <n>] [--runs <n>] [--seed <n>]
      Generate random programs and compare the Lean semantics with both Node binaries on random inputs.
      --programs defaults to 200 and --runs to 20; without --seed a seed is picked and printed. Disagreeing
      cases are saved as semantics.regressions.json in the lean project.
  zodac help
      Print this text.`

function run(command: Command): Promise<number> {
  if (command.command === 'compile') return compile(command)
  if (command.command === 'verify') return verify(command)
  if (command.command === 'drt') return drt(command)
  if (command.command === 'semantics') return semantics(command)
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
