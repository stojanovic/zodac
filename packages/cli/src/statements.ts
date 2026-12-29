import { join } from 'node:path'
import type { AstModule } from '@zodacjs/frontend'
import { readIfExists } from './generate.ts'
import { type LakeRun, type LeanError, modulePath } from './lake.ts'
import type { Verdict } from './report.ts'

/** A failure of the tooling, not of a proof: reported with exit code 2, never as a verdict. */
export class CheckError extends Error {}

export type Target = { readonly module: string; readonly ast: AstModule }

function isVerdict(v: unknown): v is Verdict {
  if (typeof v !== 'object' || v === null) return false
  const { name, status, reasons } = v as Record<string, unknown>
  return typeof name === 'string' && typeof status === 'string' && Array.isArray(reasons) && reasons.every((r) => typeof r === 'string')
}

/** One line of check-statements output per module, in the order they were asked for. */
export function parseVerdicts(stdout: string, targets: readonly Target[]): readonly (readonly Verdict[])[] {
  // Lake's build log may come first.
  const lines = stdout.trimEnd().split('\n').slice(-targets.length)
  return targets.map(({ module, ast }, i) => {
    const line = lines[i] ?? ''
    let functions: unknown
    try {
      const parsed = JSON.parse(line) as { module?: unknown; functions?: unknown }
      if (parsed.module === module) functions = parsed.functions
    } catch {
      // Falls through to the error below: lake's build log or nothing at all.
    }
    if (!Array.isArray(functions) || !functions.every(isVerdict)) {
      throw new CheckError(`check-statements printed no verdicts for ${module}; it printed: ${line || '(nothing)'}`)
    }
    // The verdicts must cover exactly the AST's functions.
    const found = functions.map((v) => v.name).join(', ')
    const declared = ast.functions.map((f) => f.name).join(', ')
    if (found !== declared) throw new CheckError(`check-statements reported ${found} for ${module}, but the AST declares ${declared}`)
    return functions
  })
}

/** The verdicts of a finished check-statements process. Its exit code has to agree with them. */
export function checkedVerdicts(check: LakeRun, targets: readonly Target[]): readonly (readonly Verdict[])[] {
  if (check.code !== 0 && check.code !== 1) throw new CheckError(`check-statements failed (exit ${check.code}): ${check.stderr.trimEnd()}`)
  const found = parseVerdicts(check.stdout, targets)
  const allProven = found.flat().every((v) => v.status === 'proven')
  if (allProven !== (check.code === 0)) throw new CheckError(`check-statements exited ${check.code}, which disagrees with its verdicts`)
  return found
}

/** The functions whose proofs Lean rejected, with its message, from its errors in the equivalence file. */
export async function brokenProofs(leanProject: string, target: Target, errors: readonly LeanError[]): Promise<ReadonlyMap<string, string>> {
  const file = `${modulePath(target.module)}/Equiv.lean`
  const text = (await readIfExists(join(leanProject, file)))?.split('\n') ?? []
  const names = new Set(target.ast.functions.map((f) => f.name))
  const broken = new Map<string, string>()
  for (const { line, message } of errors) {
    const theorem = text.slice(0, line).findLast((l) => l.startsWith('theorem '))
    const name = /^theorem (\w+)__(?:limit|within|correct|returns|applies|imported)\b/.exec(theorem ?? '')?.[1]
    if (name !== undefined && names.has(name) && !broken.has(name)) broken.set(name, `${message} (${file}:${line})`)
  }
  return broken
}
