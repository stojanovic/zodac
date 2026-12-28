import type { ESLint } from 'eslint'

declare const plugin: ESLint.Plugin
export default plugin

export declare const recommended: Readonly<Record<string, 'error'>>

export declare const CALENDAR_NAMES: ReadonlySet<string>

export declare const LEAN_TOKENS: ReadonlySet<string>

export declare const RESERVED_NAMES: ReadonlySet<string>

export declare const STDLIB_NAMES: ReadonlySet<string>

export declare const THEOREM_SUFFIXES: readonly string[]
