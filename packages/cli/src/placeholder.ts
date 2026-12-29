import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import type { AstModule } from '@zodacjs/frontend'
import { LEAN_PROGRAM, leanProgramFile, toolProject } from '@zodacjs/properties/lean-project'
import { readIfExists } from './generate.ts'
import { astPath, blamed, errorsIn, lakeBuild, type LakeRun, lastLines, type LeanError, modulePath, runProgram } from './lake.ts'
import { functionCalls } from './lock.ts'
import type { Verdict } from './report.ts'
import { brokenProofs, checkedVerdicts, CheckError, type Target } from './statements.ts'

/** `timeout` is the limit of each `lean` process, in milliseconds. */
export type Options = { readonly cwd: string; readonly env: NodeJS.ProcessEnv; readonly timeout?: number }

/** A module whose equivalence file did not build, with the log of building it alone. */
export type Failed = { readonly target: Target; readonly log: string }

/** A module that compiled, with Lean's message for each of its functions that has a replaced proof. */
export type Compiled = { readonly target: Target; readonly rejected: ReadonlyMap<string, string> }

/**
 * The verdicts of modules whose equivalence files do not build, from copies in which every failed proof is a `sorry`.
 * `failed` lists an imported module before the ones that import it. A module that cannot be judged is left out.
 */
export async function recheck(lean: string, failed: readonly Failed[], asts: ReadonlyMap<string, AstModule>): Promise<ReadonlyMap<string, readonly Verdict[]>> {
  const root = resolve(lean)
  const copy = await mkdtemp(join(tmpdir(), 'zodac-placeholder-'))
  try {
    await linkBuilt(
      root,
      copy,
      failed.map((f) => f.target),
    )
    const { dir, leanPath } = toolProject(root)
    const options = { cwd: root, env: { ...process.env, LEAN_PATH: [copy, leanPath].join(delimiter) } }
    const compiled: Compiled[] = []
    for (const { target, log } of failed) {
      const errors = await compileCopy(copy, { target, log }, options)
      if (errors !== undefined) compiled.push({ target, rejected: await brokenProofs(root, target, errors) })
    }
    if (compiled.length === 0) return new Map()
    const targets = compiled.map((c) => c.target)
    const build = await lakeBuild(root, [LEAN_PROGRAM])
    if (!build.ok) throw new CheckError(`zodac-lean did not build:\n${lastLines(build.log)}`)
    const pairs = targets.flatMap(({ module }) => [join(root, astPath(module)), module])
    // `lake exe` would replace LEAN_PATH.
    const check = await runProgram(leanProgramFile(dir), ['check-statements', ...pairs], options)
    return blame(compiled, checkedVerdicts(check, targets), asts)
  } finally {
    await rm(copy, { recursive: true, force: true })
  }
}

/** Lean takes a module from the first directory that has its top-level name, so the copy needs everything under that name. */
async function linkBuilt(root: string, copy: string, failed: readonly Target[]): Promise<void> {
  const built = join(root, '.lake/build/lib/lean')
  // Lake keeps the old output of a module whose import failed, so being there does not make a file current.
  const outdated = new Set(failed.map(({ module }) => join(modulePath(module), 'Equiv.olean')))
  for (const top of new Set(failed.map(({ module }) => module.split('.')[0] ?? module))) {
    const below = existsSync(join(built, top)) ? await readdir(join(built, top), { recursive: true }) : []
    const files = [`${top}.olean`, ...below.map((file) => join(top, file))].filter((file) => file.endsWith('.olean') && !outdated.has(file))
    for (const file of files) {
      if (!existsSync(join(built, file))) continue
      await mkdir(dirname(join(copy, file)), { recursive: true })
      await symlink(join(built, file), join(copy, file))
    }
  }
}

/** Compiles a copy of the equivalence file. Returns the errors of the proofs it replaced, or undefined when it gives up. */
export async function compileCopy(copy: string, { target: { module }, log }: Failed, options: Options): Promise<readonly LeanError[] | undefined> {
  const path = `${modulePath(module)}/Equiv.lean`
  const file = join(copy, path)
  const committed = await readIfExists(join(options.cwd, path))
  if (committed === undefined) return undefined
  await mkdir(dirname(file), { recursive: true })
  const original = committed.split('\n')
  const lines = [...original]
  const replaced = new Set<number>()
  // The copy is compiled without the project's Lean options, so what Lake rejected must not depend on failing here too.
  let errors = errorsIn(log, path)
  if (errors.length === 0 && blamed(log).includes(`${module}.Equiv`)) return undefined
  const found: LeanError[] = []
  // Every round replaces a proof that was not replaced before, or gives up.
  for (;;) {
    // Lean says nothing of the theorems after its error limit.
    if (errors.some(({ message }) => message.startsWith('maximum number of errors'))) return undefined
    const proofs = new Map<number, number>()
    for (const { line } of errors) {
      const proof = proofAt(original, line)
      if (proof === undefined || replaced.has(proof.first)) return undefined
      proofs.set(proof.first, proof.end)
    }
    found.push(...errors)
    for (const [first, end] of proofs) {
      replaced.add(first)
      lines.fill('', first, end)
      lines[first] = '  sorry'
    }
    await writeFile(file, lines.join('\n'))
    const run = await startLean(['--json', `--root=${copy}`, '-o', join(copy, modulePath(module), 'Equiv.olean'), file], options)
    if (run?.code === 0) return found
    errors = run === undefined ? [] : leanErrors(run.stdout)
    if (errors.length === 0) return undefined
  }
}

/** The proof of the theorem that line `line` lies in, as indexes: its first line, and the empty line after its last. */
function proofAt(lines: readonly string[], line: number): { readonly first: number; readonly end: number } | undefined {
  const theorem = lines.slice(0, line).findLastIndex((l) => l.startsWith('theorem '))
  if (theorem === -1) return undefined
  const empty = lines.indexOf('', theorem)
  const end = empty === -1 ? lines.length : empty
  const statementEnd = lines.slice(theorem, end).findIndex((l) => l.endsWith(' := by') || l.endsWith(' :='))
  const first = theorem + statementEnd + 1
  return line > end || statementEnd === -1 || first === end ? undefined : { first, end }
}

/** The errors `lean --json` printed. One without a position gets line 0, which lies in no theorem. */
function leanErrors(stdout: string): readonly LeanError[] {
  return stdout.split('\n').flatMap((text) => {
    let found: { severity?: unknown; pos?: { line?: unknown } | null; data?: unknown } | null
    try {
      found = JSON.parse(text) as typeof found
    } catch {
      return []
    }
    if (found?.severity !== 'error') return []
    const line = found.pos?.line
    return [{ line: typeof line === 'number' ? line : 0, message: String(found.data).split('\n', 1)[0] ?? '' }]
  })
}

/** Undefined when there is no `lean` to start. */
export async function startLean(args: readonly string[], options: Options): Promise<LakeRun | undefined> {
  try {
    return await runProgram('lean', args, options)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

export const SORRY = 'unapproved axioms: sorryAx'

/** Turns the checker's verdicts on the copies into verdicts on the committed files. Never makes one proven. */
export function blame(
  compiled: readonly Compiled[],
  checked: readonly (readonly Verdict[])[],
  asts: ReadonlyMap<string, AstModule>,
): ReadonlyMap<string, readonly Verdict[]> {
  const calls = functionCalls(asts)
  const unproven = compiled.flatMap(({ target: { module, ast }, rejected }) =>
    ast.functions.filter((f) => rejected.has(f.name)).map((f) => ({ module, name: f.name, key: `${module}.${f.name}` })),
  )
  const dependsOn = (module: string, name: string): string => {
    const reached = new Set([`${module}.${name}`])
    // A set visits what is added to it on the way.
    for (const key of reached) for (const callee of calls(key)) reached.add(callee)
    const found = unproven.filter(({ key }) => reached.has(key)).map((f) => (f.module === module ? f.name : f.key))
    return found.length === 0 ? 'depends on a proof Lean rejected' : `depends on unproven ${found.join(', ')}`
  }
  return new Map(
    compiled.map(({ target: { module }, rejected }, i) => [
      module,
      (checked[i] ?? []).map((verdict): Verdict => {
        const { name, reasons } = verdict
        const own = rejected.get(name)
        if (own !== undefined) return { name, status: 'unproven', reasons: [`Lean rejected the proof: ${own}`] }
        if (!reasons.includes(SORRY)) return verdict
        return { name, status: 'unproven', reasons: reasons.map((r) => (r === SORRY ? dependsOn(module, name) : r)) }
      }),
    ]),
  )
}
