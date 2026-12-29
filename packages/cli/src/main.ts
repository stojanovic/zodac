#!/usr/bin/env node
import { resolve } from 'node:path'
import { type Command, parseArgs } from './args.ts'
import { compareFiles } from './compare.ts'
import { compile, compileProject } from './compile.ts'
import { loadConfig } from './config.ts'
import { drt, drtProject } from './drt.ts'
import { initHere } from './init.ts'
import { checkInstall } from './install.ts'
import { mutateProject } from './mutate.ts'
import { propertyProject } from './property.ts'
import { readRelease } from './release.ts'
import { semantics } from './semantics.ts'
import { testProject } from './test.ts'
import { verify, verifyProject } from './verify.ts'
import { watchProject } from './watch.ts'

const HELP = `usage:
  zodac init
      Prepare the current directory for Zodac: write a config, an example, a Lean project, ZODAC.md and the files for
      Claude Code. It writes only the files that are missing, and prints what to add to the ones it kept.
  zodac compile --config <zodac.config.json> [--check]
      Generate the AST JSON and the Lean of every module the config lists, and zodac.lock (docs/config.md). Prints
      every module's diagnostics and writes nothing if there are any. With --check it writes nothing at all, and
      exits 1 when a committed file or the lock differs from what the source generates.
  zodac verify --config <zodac.config.json> [--base <commit>] [--json]
      Make the same comparison as compile --check, then build and check every module and every listed property, and
      compare the approvals with --base, or with the config's protected branch (docs/properties.md). Writes
      <Module/Path>.report.json per module and prints a summary, or the whole report as JSON. It exits 1 when a file
      differs, a mustProve module has an unproven function, or a property is unproven, has a counterexample or awaits
      approval, and 2 when the base cannot be read or a generated module does not build. It warns about unproven
      functions of the other modules.
  zodac drt --config <zodac.config.json> [--runs <n>] [--seed <n>]
      Compare every module with Node and save the counts, which verify then reports.
  zodac test --config <zodac.config.json> [--runs <n>] [--seed <n>]
      Evaluate every listed property of the config's property files in Lean on random inputs, and save the results,
      which verify then reports. It exits 1 on a counterexample. --runs defaults to 1000 and --seed to 20261222.
  zodac mutate --config <zodac.config.json> [--base <commit>] [--module <Module.Name>] [--runs <n>] [--seed <n>]
      Change each module in small ways and count the changes its properties notice. --base keeps the modules whose
      zodac.lock entries differ from that commit's, --module keeps one. It prints and saves the scores and the changes
      no property noticed, and exits 1 when a property already fails on the unchanged module. --runs defaults to 300.
  zodac property list --config <zodac.config.json>
      Print every listed property, whether it is proven and approved, and what moved since it was approved.
  zodac property show <Full.Name> --config <zodac.config.json>
      Print the statement and what it depends on, with neutral names and no comments. It exits 1 when a warning says
      that the printed form could mislead.
  zodac property examples <Full.Name> --config <zodac.config.json> [--seed <n>] [--answers <file>]
      Print cases to judge as right or wrong, as JSON. Some may come from changed code that zodac mutate saved, and
      nothing says which. --answers reads {"<id>": "right" | "wrong"}, prints only the answers that differ, and exits
      1 when one does. --seed defaults to 20261222 and must be the same both times.
  zodac property approve [<Full.Name>...] --config <zodac.config.json> --key <file>
      Show the named properties, or every one that awaits approval, ask for yes on the terminal, and sign them as one
      approval with an SSH key of the approver list. It needs a terminal, and exits 1 when nothing was signed.
  zodac property retire <Full.Name> --config <zodac.config.json> --key <file>
      Ask for yes on the terminal, sign that the property is no longer required, and remove it from its registry.
  zodac compare <file.ts> [--runs <n>] [--seed <n>] [--seeds <n>] [--report <file>]
      Run existing code and the code that replaces it on the same fixed and random inputs, and count where they differ
      (docs/comparing-a-port.md). It needs no Lean and no config. The file exports 'comparison'. It exits 1 on a
      difference without a name. --runs defaults to 10000; without --seed a seed is picked and printed. --seeds runs
      that many seeds at the same time, counting up from the first. Long lists are shortened, and --report writes them in full.
  zodac watch --config <zodac.config.json>
      Compile on every save, print every diagnostic, and refresh the generated files that changed.
  zodac compile <file> --module <Module.Name> [--lean-project <dir>] [--out <dir>]
      Check a theorem file, write its AST JSON and generate the Lean definitions and equivalence theorems.
      --lean-project defaults to lean; --out defaults to the lean project.
  zodac verify --module <Module.Name> [--lean-project <dir>] [--json]
      Build the equivalence module and report, per function, whether its translation is proven.
  zodac drt <file> --module <Module.Name> [--lean-project <dir>] [--runs <n>] [--seed <n>]
      Run random inputs through the Lean translation and through Node, and node22 when it is on the PATH, and report
      any disagreement. --runs defaults to 1000; without --seed a seed is picked and printed. Disagreeing cases are
      saved next to the module as <Module/Path>.regressions.json and replayed on the next run.
  zodac semantics [--lean-project <dir>] [--programs <n>] [--runs <n>] [--seed <n>]
      Generate random programs and compare the Lean semantics on random inputs with Node, and node22 when it is on the PATH.
      --programs defaults to 200 and --runs to 20; without --seed a seed is picked and printed. Disagreeing
      cases are saved as semantics.regressions.json in the lean project.
  zodac --version
      Print the version, and the commit its Lean code comes from.
  zodac help
      Print this text.`

async function runProject(command: Extract<Command, { command: 'project' }>): Promise<number> {
  if (command.action === 'watch') return watchProject(command)
  const config = await loadConfig(command.config)
  await checkInstall(config.lean)
  if (command.action === 'verify') return verifyProject(config, command)
  if (command.action === 'drt') return drtProject(config, command)
  if (command.action === 'test') return testProject(config, command)
  if (command.action === 'mutate') return mutateProject(config, command)
  if (command.action === 'property') return propertyProject(config, command)
  return compileProject(config, command)
}

async function run(command: Command): Promise<number> {
  if (command.command === 'help') {
    process.stdout.write(HELP + '\n')
    return 0
  }
  if (command.command === 'version') {
    const release = await readRelease()
    process.stdout.write(release === undefined ? 'from source\n' : `${release.version} (Lean code ${release.lean.rev})\n`)
    return 0
  }
  if (command.command === 'init') return initHere()
  // Before the check of the install: it needs no Lean, so it works before there is a Lean project.
  if (command.command === 'compare') return compareFiles(command)
  if (command.command === 'project') return runProject(command)
  await checkInstall(resolve(command.leanProject))
  if (command.command === 'compile') return compile(command)
  if (command.command === 'verify') return verify(command)
  if (command.command === 'drt') return drt(command)
  return semantics(command)
}

// Exit 1 means a theorem file was rejected or a translation is unproven. Anything else that goes
// wrong (a usage error, lake missing, an unreadable file, generated Lean that does not build) exits 2, so CI can tell
// the two apart.
try {
  process.exitCode = await run(parseArgs(process.argv.slice(2)))
} catch (error) {
  process.stderr.write(`zodac: ${(error as Error).message}\n`)
  process.exitCode = 2
}
