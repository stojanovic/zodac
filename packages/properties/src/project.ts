import { pathToFileURL } from 'node:url'
import type { AstModule } from '@zodacjs/frontend'
import { CALENDAR, calendarFunctions } from '@zodacjs/frontend/calendar'
import type { Known } from './inputs.ts'

/** A configured module: its TypeScript file, its Lean module name and the AST compiled from the file. */
export type SourceModule = { readonly file: string; readonly module: string; readonly ast: AstModule }

export function sourceModule(modules: readonly SourceModule[], module: string): SourceModule {
  const found = modules.find((each) => each.module === module)
  if (found === undefined) throw new Error(`no configured module ${module}`)
  return found
}

/** The covered modules and those they import, whose functions a statement can also name. */
export function withImports(modules: readonly SourceModule[], covers: readonly string[]): readonly SourceModule[] {
  const needed = new Set(covers.flatMap((module) => [module, ...(sourceModule(modules, module).ast.imports ?? []).map((each) => each.module)]))
  return modules.filter((each) => needed.has(each.module))
}

/** The exported functions of `modules` by full Lean name. A lifted lambda has no export to call, so it is left out. */
export async function loadFunctions(modules: readonly SourceModule[]): Promise<ReadonlyMap<string, Known>> {
  const known = new Map<string, Known>()
  for (const { file, module, ast } of modules) {
    const loaded = (await import(pathToFileURL(file).href)) as Record<string, unknown>
    for (const fn of ast.functions) {
      const run = loaded[fn.name]
      if (typeof run === 'function') known.set(`${module}.${fn.name}`, { run: run as Known['run'], ast: fn })
    }
  }
  if (!modules.some(usesCalendar)) return known
  const calendar = await calendarFunctions()
  for (const fn of CALENDAR.ast.functions) {
    const run = calendar[fn.name]
    const name = `${CALENDAR.module}.${fn.name}`
    if (typeof run === 'function' && !known.has(name)) known.set(name, { run: run as Known['run'], ast: fn })
  }
  return known
}

/** Whether a module imports the calendar, which no project configures. */
export const usesCalendar = ({ ast }: SourceModule): boolean => (ast.imports ?? []).some((each) => each.module === CALENDAR.module)
