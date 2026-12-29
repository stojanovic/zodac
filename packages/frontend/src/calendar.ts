import type { AstModule } from './ast.ts'
import calendarJson from './calendar.ast.json' with { type: 'json' }

/**
 * The calendar of @zodacjs/stdlib is a theorem file, so its names are imported like those of any other. Its Lean and its proofs
 * ship with Zodac: this is the AST they were made from, the same file as `lean/Zodac/Calendar.ast.json`.
 */
export const CALENDAR = {
  module: 'Zodac.Calendar',
  source: '@zodacjs/stdlib/calendar',
  ast: calendarJson as unknown as AstModule,
} as const

/** What a project can import. The library does not pass on the functions of the file that are only its own parts. */
const PRIVATE: ReadonlySet<string> = new Set(['calendarDay'])

export const CALENDAR_NAMES: ReadonlySet<string> = new Set(
  [...CALENDAR.ast.types, ...CALENDAR.ast.functions].map(({ name }) => name).filter((name) => !PRIVATE.has(name)),
)

/** The functions themselves, as a project runs them. */
export const calendarFunctions = async (): Promise<Readonly<Record<string, unknown>>> => ({ ...(await import('@zodacjs/stdlib')) })

/** Whether a Lean module ships with Zodac, so that no project configures it. */
export const isShipped = (module: string): boolean => module === CALENDAR.module
