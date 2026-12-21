import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AstModule } from '@zodac/frontend'
import type { Command } from './args.ts'
import { CONSTRUCTS, type Config, type ConfigModule, checkImportOrder, constructs } from './config.ts'
import { astPath, modulePath, runLake } from './lake.ts'

type Verdict = { readonly name: string; readonly status: string; readonly reasons: readonly string[] }

/** A failure of the tooling, not of a proof: reported with exit code 2, never as a verdict. */
class CheckError extends Error {}

function isVerdict(v: unknown): v is Verdict {
  if (typeof v !== 'object' || v === null) return false
  const { name, status, reasons } = v as Record<string, unknown>
  return typeof name === 'string' && typeof status === 'string' && Array.isArray(reasons) && reasons.every((r) => typeof r === 'string')
}

function parseVerdicts(stdout: string): readonly Verdict[] {
  const line = stdout.trimEnd().split('\n').at(-1) ?? ''
  try {
    const parsed = JSON.parse(line) as { functions?: unknown }
    if (Array.isArray(parsed.functions) && parsed.functions.every(isVerdict)) return parsed.functions
  } catch {
    // Falls through to the error below: lake's build log or nothing at all.
  }
  throw new CheckError(`check-statements printed no verdicts; its last line was: ${line || '(nothing)'}`)
}

type Target = { readonly module: string; readonly leanProject: string }

async function readAst(target: Target): Promise<AstModule> {
  return JSON.parse(await readFile(join(target.leanProject, astPath(target.module)), 'utf8')) as AstModule
}

async function verdicts(command: Target, ast: AstModule): Promise<readonly Verdict[]> {
  const astFile = astPath(command.module)
  const names = ast.functions.map((f) => f.name)
  if (names.length === 0) throw new CheckError(`${astFile} declares no functions, so there is nothing to verify`)
  const build = await runLake(command.leanProject, ['build', `${command.module}.Equiv`])
  if (build.code === null) throw new CheckError('lake build was killed before it finished')
  if (build.code !== 0) {
    process.stderr.write((build.stdout + build.stderr).trimEnd().split('\n').slice(-20).join('\n') + '\n')
    return names.map((name) => ({ name, status: 'unproven', reasons: ['equivalence module did not build'] }))
  }
  const check = await runLake(command.leanProject, ['exe', 'check-statements', astFile, command.module])
  if (check.code !== 0 && check.code !== 1) throw new CheckError(`check-statements failed (exit ${check.code}): ${check.stderr.trimEnd()}`)
  const found = parseVerdicts(check.stdout)
  // The verdicts must cover exactly the AST's functions, and agree with the checker's own exit code.
  if (found.map((v) => v.name).join('\n') !== names.join('\n')) {
    throw new CheckError(`check-statements reported ${found.map((v) => v.name).join(', ')}, but the AST declares ${names.join(', ')}`)
  }
  const allProven = found.every((v) => v.status === 'proven')
  if (allProven !== (check.code === 0)) throw new CheckError(`check-statements exited ${check.code}, which disagrees with its verdicts`)
  return found
}

export function toReport(module: string, found: readonly Verdict[]) {
  return {
    module,
    functions: found.map((v) => ({
      name: v.name,
      translation: { status: v.status === 'proven' ? ('proven' as const) : ('unproven' as const), reasons: v.reasons },
      nodeComparison: { status: 'not-run' as const },
      properties: { status: 'not-tracked' as const },
    })),
  }
}

export async function verify(command: Extract<Command, { command: 'verify' }>): Promise<number> {
  let found: readonly Verdict[]
  try {
    found = await verdicts(command, await readAst(command))
  } catch (error) {
    process.stderr.write(`zodac verify: ${(error as Error).message}\n`)
    return 2
  }
  if (command.json) process.stdout.write(JSON.stringify(toReport(command.module, found)) + '\n')
  else
    for (const v of found) {
      const translation = v.status === 'proven' ? 'proven' : `unproven (${v.reasons.join('; ')})`
      process.stdout.write(`${v.name}: translation from AST ${translation} | Node comparison: not run | properties: not tracked\n`)
    }
  return found.every((v) => v.status === 'proven') ? 0 : 1
}

/** One module's report.json. A function without a verdict counts as unproven, never as proven. */
export function moduleReport(entry: ConfigModule, ast: AstModule, found: readonly Verdict[]) {
  const byName = new Map(found.map((v) => [v.name, v]))
  const functions = ast.functions.map((fn) => {
    const v = byName.get(fn.name)
    return {
      name: fn.name,
      verdict: v?.status === 'proven' ? ('proven' as const) : ('unproven' as const),
      reasons: v?.reasons ?? ['check-statements gave no verdict'],
      constructs: constructs(ast, fn),
    }
  })
  const proven = functions.filter((f) => f.verdict === 'proven').length
  return { module: entry.module, mustProve: entry.mustProve, proven, total: functions.length, functions }
}

type ModuleReport = ReturnType<typeof moduleReport>

export function summary(reports: readonly ModuleReport[]): string {
  const width = Math.max(...CONSTRUCTS.map((c) => c.length), ...reports.map((r) => r.module.length)) + 2
  const lines = [`${'module'.padEnd(width)}proven/total`]
  for (const r of reports) lines.push(`${r.module.padEnd(width)}${r.proven}/${r.total}${r.mustProve ? ' (must prove)' : ''}`)
  lines.push('', `${'construct'.padEnd(width)}functions  proven  share`)
  const all = reports.flatMap((r) => r.functions)
  for (const c of CONSTRUCTS) {
    const using = all.filter((f) => f.constructs.includes(c))
    if (using.length === 0) continue
    const proven = using.filter((f) => f.verdict === 'proven').length
    // Rounded down and compared in integers, so a share just under 90% is never shown or treated as 90%.
    const share = Math.floor((proven * 100) / using.length)
    const mark = proven * 10 < using.length * 9 ? '  below 90%' : ''
    lines.push(`${c.padEnd(width)}${String(using.length).padEnd(11)}${String(proven).padEnd(8)}${share}%${mark}`)
  }
  return lines.join('\n') + '\n'
}

/** Writes a report per module; exits 1 only when a mustProve module has an unproven function. */
export async function verifyProject(config: Config): Promise<number> {
  const reports: ModuleReport[] = []
  try {
    for (const entry of config.modules) {
      const target = { module: entry.module, leanProject: config.lean }
      const ast = await readAst(target)
      checkImportOrder(config, entry.module, ast)
      // A module of types only, which other modules import, has no statement to check: it reports 0/0.
      const report = moduleReport(entry, ast, ast.functions.length === 0 ? [] : await verdicts(target, ast))
      await writeFile(join(config.lean, `${modulePath(entry.module)}.report.json`), JSON.stringify(report, null, 2) + '\n')
      reports.push(report)
    }
  } catch (error) {
    process.stderr.write(`zodac verify: ${(error as Error).message}\n`)
    return 2
  }
  for (const r of reports) {
    for (const f of r.functions.filter((g) => g.verdict !== 'proven')) {
      process.stderr.write(`${r.mustProve ? 'error' : 'warning'}: ${r.module}.${f.name} is unproven (${f.reasons.join('; ')})\n`)
    }
  }
  process.stdout.write(summary(reports))
  return reports.some((r) => r.mustProve && r.proven < r.total) ? 1 : 0
}
