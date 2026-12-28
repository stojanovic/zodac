# Contracts: random TypeScript programs

What the steps of `random-typescript-programs.md` share. A step implements exactly the exports listed for its files. It may add private helpers, and no other export.

Everything lives in `packages/cli/src/programs/`, with tests in `packages/cli/tests/programs/`. It is tooling of this repository. It is not a `zodac` command, `main.ts` of the CLI does not import it, and the packed CLI does not contain it.

No file here uses `Math.random`, `Date` or fast-check for what it generates: the same seed gives the same programs on every machine.

## The reference file

`packages/cli/tests/programs/shapes.theorem.ts.txt` has one function per shape. The comment above each function is the shape's name, and those names are the complete list of shapes. The file was run through the whole path at plan time: it compiles, its definitions build, and Node and Lean agree. Five of its functions do not prove, and that is expected: `brand-passed`, `every-some`, `filtered-to-generic`, `branching-map-inside` and `two-empty-maps`.

Rules of the subset that are easy to break when writing source:

- `/` needs a divisor that came from `nonZero` and was tested for `null`. A literal divisor is rejected.
- The left side of `??` is a variable or a field, never a call.
- `emptyMap()` takes no type argument. It needs a declared type: `const prices: OrderedMap<bigint> = set(emptyMap(), key, price)`.
- An empty array or a `null` needs a declared type: a `let` or `const` with a type, a return, or a field.
- `===` between two literals is a TypeScript error. One operand is always a variable or a field.
- A tag is compared only as the whole condition of an `if`, and only on a variable.
- A field of a union that is read from a record goes into a `const` before it is tested or switched on. The same holds for a nullable field.
- A union's payload is read only where its tag is known.
- A type or function is declared above its first use.
- Never use `range`: it can build an array too large for memory.
- A name is letters and digits, starts with a letter, and is no reserved word (S116).

## `random.ts`

```ts
export type Random = {
  /** Both ends included. */
  readonly int: (min: number, max: number) => number
  readonly pick: <T>(items: readonly T[]) => T
  readonly chance: (percent: number) => boolean
  readonly shuffled: <T>(items: readonly T[]) => readonly T[]
}
/** The same parts always give the same sequence, and different parts independent ones. */
export function randomFrom(...parts: readonly (string | number)[]): Random
```

`randomFrom` hashes `JSON.stringify(parts)` with sha256 and seeds a 32-bit generator with it (mulberry32).

## `words.ts`

```ts
/** Ordinary business words, all accepted as names. */
export const NOUNS: readonly string[]       // at least 60, such as 'price', 'order', 'invoice'
export const VERBS: readonly string[]       // at least 30, such as 'charge', 'collect'
export const ADJECTIVES: readonly string[]  // at least 30, such as 'late', 'taxed'; also used as tags
/** Words Lean keeps for itself. Written out here on purpose, see below. */
export const LEAN_WORDS: readonly string[]
```

`LEAN_WORDS` is a copy of the words in `packages/frontend/src/lean-tokens.json`, written out as text. The file must not import or read `lean-tokens.json`: a word removed there has to stay here, so that the run notices. A comment says so.

## `program.ts`

```ts
export type Type =
  | { readonly kind: 'int' }
  | { readonly kind: 'bool' }
  | RecordType
  | UnionType
  | { readonly kind: 'nullable'; readonly of: Type }
  | { readonly kind: 'array'; readonly of: Type }
  /** Anything a shape writes by hand, such as `Result<bigint, Refusal>`. */
  | { readonly kind: 'text'; readonly text: string }
export type Field = { readonly name: string; readonly type: Type }
export type RecordType = { readonly kind: 'record'; readonly name: string; readonly fields: readonly Field[] }
export type UnionType = { readonly kind: 'union'; readonly name: string; readonly variants: readonly { readonly tag: string; readonly fields: readonly Field[] }[] }

/** `uses` names the declared types and functions the text mentions. */
export type TypeDecl = { readonly name: string; readonly text: string; readonly uses: readonly string[] }
export type FunctionDecl = {
  readonly name: string
  /** The shape's name from the reference file. */
  readonly shape: string
  readonly params: readonly Field[]
  readonly result: Type
  readonly text: string
  readonly uses: readonly string[]
}
export type Program = { readonly types: readonly TypeDecl[]; readonly functions: readonly FunctionDecl[] }

export function typeText(type: Type): string
/** The TypeScript source: the import of what it uses from @zodac/stdlib, then the types, then the functions, in order. */
export function printProgram(program: Program): string
/** Without the named function, everything that uses it directly or through others, and the types nothing needs any more. */
export function without(program: Program, name: string): Program
```

## `world.ts`

A world is one program while it is being written.

```ts
export type Scope = readonly Field[]
export type ShapeWriter = {
  readonly shape: string
  /** Declares one function of this shape in the world and returns it. It may ask the world for types and other functions first. */
  readonly write: (world: World) => FunctionDecl
}
export type World = {
  readonly random: Random
  /** A name nothing in the program has yet. */
  readonly name: (role: 'function' | 'type' | 'field' | 'tag' | 'local') => string
  /** A record with a field of each of these types, an existing one when there is one, and the field for each. */
  readonly record: (...types: readonly Type[]) => { readonly type: RecordType; readonly fields: readonly Field[] }
  /** `plain`: no variant has fields. `payload`: at least one variant has an int field and at least one has none. */
  readonly union: (kind: 'plain' | 'payload') => UnionType
  /** Declares a type written by hand, such as a brand or a recursive union. */
  readonly declareType: (decl: TypeDecl) => void
  /** Adds the function to the program, with `uses` worked out from its text. */
  readonly declare: (fn: Omit<FunctionDecl, 'uses'>) => FunctionDecl
  /** A function of that shape: one the program has, or a new one. */
  readonly use: (shape: string) => FunctionDecl
  /** Expressions over what is in scope, at most `depth` operators deep. */
  readonly int: (scope: Scope, depth?: number) => string
  readonly bool: (scope: Scope, depth?: number) => string
  /** An expression of any type but `text`, for a place whose type TypeScript knows. */
  readonly value: (type: Type, scope: Scope) => string
  /** What was declared so far. */
  readonly program: () => Program
}
export function createWorld(random: Random, writer: (shape: string) => ShapeWriter): World
```

- Global names (functions, types, fields, tags) never repeat in a program. A local name is new too, with one exception: a `const` that holds a field may take the field's name, as in `const discount = order.discount`.
- A type name starts with a capital letter. A function name is a verb and a noun, such as `chargeInvoice`.
- `int` uses int variables, int fields of record variables, literals from `0n` to `1000n`, `+`, `-`, `*`, `min`, `max` and a ternary. `bool` uses bool variables and fields, `<`, `<=`, `>`, `>=`, `===`, `!==`, `&&`, `||` and `!`. Both work with an empty scope.
- `world.use` calls the writer's `write` when the program has no function of that shape.

## `shapes-values.ts` and `shapes-lists.ts`

```ts
export const VALUE_SHAPES: readonly ShapeWriter[]
export const LIST_SHAPES: readonly ShapeWriter[]
```

`VALUE_SHAPES`: `arithmetic`, `early-return`, `nullable-field`, `nullish-default`, `record-build`, `record-update`, `union-switch`, `union-switch-default`, `union-build`, `union-tag-if`, `union-passed-whole`, `union-field-passed`, `union-field-switch`, `union-field-switch-after-check`, `nullable-record-returned`, `null-check-returned`, `recursive-union`, `result-build`, `result-read`, `result-error-switch`, `division-guarded`, `division-result`, `brand-constructor`, `brand-used`, `brand-parameter`, `brand-passed`, `records-equal`, `boolean-mix`, `function-and-split`.

`LIST_SHAPES`: `loop-sum`, `loop-with-condition`, `loop-two-accumulators`, `collect-call`, `loop-from-empty`, `keep-call`, `loop-from-null`, `reduce`, `filter`, `map`, `every-some`, `first-by`, `array-of-unions`, `uncons-recursion`, `head-and-tail-passed`, `countdown`, `ordered-map`, `ordered-map-built`, `generic-function`, `generic-call`, `call-chain`, `filtered-to-generic`, `branching-map-inside`, `two-empty-maps`.

- A writer keeps the structure of its reference function, which is what the shape is about, and varies the rest: the types, the names, the number of variants, the expressions, the order of comparisons.
- A shape that needs a function of another shape gets it from `world.use`. In the reference file these are, for example, `union-passed-whole` (needs `union-switch`), `null-check-returned` (needs `nullable-record-returned`), `loop-from-empty` (needs `collect-call`), `loop-from-null` (needs `keep-call`), `head-and-tail-passed` (needs `uncons-recursion`), `result-read` and `result-error-switch` (need `result-build`), `brand-used` (needs `brand-constructor`), `ordered-map-built` (needs `ordered-map`), and `generic-call` and `filtered-to-generic` (need `generic-function`).
- A function that takes a record passes on what the helper's `params` ask for, with `world.value` for the rest.

## `generate.ts`

```ts
export const SHAPES: readonly string[]            // every shape, values first
export const SHAPES_PER_PROGRAM = 6
/** Depends on nothing but its arguments, so one program can be made again on its own. */
export function generateProgram(seed: number, index: number): Program
```

The shapes come from a deck, so that every shape is written about equally often. The slots of program `index` are `index * 6` to `index * 6 + 5`. Slot `n` is in round `floor(n / SHAPES.length)` at position `n % SHAPES.length`, and round `r` is `randomFrom(seed, 'deck', r).shuffled(SHAPES)`. The world's random is `randomFrom(seed, 'program', index)`. For each slot's shape the generator calls `write` unless the program already has a function of that shape.

## `shrink.ts`

```ts
/** Removes functions, last first, as long as what is left still fails, until none can go. */
export function shrink(program: Program, fails: (smaller: Program) => Promise<boolean>): Promise<Program>
```

## `build.ts`

```ts
export type Source = { readonly module: string; readonly ast: AstModule; readonly definitions: string; readonly equivalence: string }
export type JudgedFunction = {
  readonly name: string
  readonly status: 'proven' | 'unproven'
  /** Lean's message, when this function's own proof was rejected. */
  readonly rejected?: string
  /** What the checker holds against the theorem itself. That is a fault of Zodac, never a proof limit. */
  readonly refused?: string
  /** The unproven functions it depends on, when its own proof was not rejected. */
  readonly blockedBy: readonly string[]
}
export type Built =
  | { readonly kind: 'unbuilt'; readonly error: string }
  | { readonly kind: 'timeout'; readonly stage: 'definitions' | 'proofs' | 'check' }
  | { readonly kind: 'judged'; readonly functions: readonly JudgedFunction[] }
export type BuildOptions = {
  /** A Lean project whose Semantics, translate and check-statements are used. It may be another checkout's. */
  readonly lean: string
  /** An empty directory of the caller's. */
  readonly dir: string
  readonly workers: number
  readonly timeLimitMs: number
}
/** One result per source, in order. One source never changes the result of another. */
export function buildPrograms(sources: readonly Source[], options: BuildOptions): Promise<readonly Built[]>
```

## `run.ts`

```ts
export type Runnable = {
  /** A capital letter, then letters and digits: the last part of the Lean module's name. */
  readonly id: string
  readonly source: string
  /** The shape of each function that counts, by name. Empty for a saved failure. */
  readonly shapes: Readonly<Record<string, string>>
}
export type FunctionOutcome = { readonly name: string; readonly shape: string; readonly status: 'proven' | 'unproven' | 'blocked'; readonly reason?: string }
export type Outcome = { readonly id: string } & (
  | { readonly kind: 'rejected' | 'unbuilt' | 'refused' | 'disagrees'; readonly detail: string }
  | { readonly kind: 'timeout'; readonly detail: string; readonly shapes: readonly string[]; readonly isCompared: boolean }
  | { readonly kind: 'judged'; readonly functions: readonly FunctionOutcome[] }
)
export type RunOptions = { readonly lean: string; readonly workers: number; readonly timeLimitMs: number; readonly runs: number; readonly seed: number; readonly nodes: readonly NodeName[] }
export function runPrograms(programs: readonly Runnable[], options: RunOptions): Promise<readonly Outcome[]>
/** The words of LEAN_WORDS the frontend accepts as a field's name. */
export function acceptedLeanWords(): readonly string[]
```

## `regressions.ts`

```ts
export type SavedProgram = { readonly file: string; readonly source: string }
export function loadPrograms(dir: string): readonly SavedProgram[]
/** Writes `<first 12 hex digits of the source's sha256>.theorem.ts.txt`, with the kind and the first line of the detail as a comment on top. Returns the path. */
export function saveProgram(dir: string, failure: { readonly source: string; readonly kind: string; readonly detail: string }): string
```

The saved files end in `.txt`, so that the linter and the formatter leave them alone.

## `shares.ts`

```ts
export type Share = { readonly proven: number; readonly judged: number; readonly decision?: string }
export type Shares = { readonly version: 1; readonly seed: number; readonly programs: number; readonly shapes: Readonly<Record<string, Share>> }
export type Tally = Readonly<Record<string, { readonly proven: number; readonly unproven: number; readonly blocked: number; readonly timeout: number }>>

export function parseShares(text: string): Shares
export function renderShares(shares: Shares): string
/** `judged` is proven + unproven + timeout. A blocked function counts for neither, because its own proof was never the problem. */
export function sharesOf(tally: Tally): Readonly<Record<string, Share>>
/** One line per shape whose share is lower than before, or that is gone. Compared in whole numbers, never as rounded percentages. */
export function fallen(before: Shares['shapes'], now: Shares['shapes']): readonly { readonly shape: string; readonly text: string }[]
/** The next committed file. A shape that fell gets `decision`; without one this throws and names the shapes. A shape keeps an old decision until its share rises. */
export function updated(before: Shares | undefined, now: Omit<Shares, 'version'>, decision: string | undefined): Shares
/** What is wrong with `current` compared with an earlier commit's file: a shape fell without a new decision that a developer closed. */
export function undecided(base: Shares, current: Shares, developerDecisions: ReadonlySet<string>): readonly string[]
```

A shape that is gone from the current file has no place for a decision, so `undecided` always reports it unless `removed` names it: `Shares` has an optional `removed: Readonly<Record<string, string>>`, the decision by shape. `updated` fills it. Another seed or fewer programs can hide a share that fell, so they need a decision too, in the optional `sample`. The base check accepts only a decision the base commit's log does not have yet.

The file is `packages/cli/programs/shares.json`. The saved failures are in `packages/cli/programs/regressions/`.
