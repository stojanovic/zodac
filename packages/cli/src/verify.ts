import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AstModule } from '@zodac/frontend'
import type { Command } from './args.ts'
import { astPath, runLake } from './lake.ts'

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

async function verdicts(command: Extract<Command, { command: 'verify' }>, astFile: string): Promise<readonly Verdict[]> {
  const ast = JSON.parse(await readFile(join(command.leanProject, astFile), 'utf8')) as AstModule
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
    found = await verdicts(command, astPath(command.module))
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
