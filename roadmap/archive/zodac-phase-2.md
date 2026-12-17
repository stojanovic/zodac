# Zodac phase 2: data modelling

Phase 2 of `roadmap/feature-prep-provable-typescript→lean-compiler.md`, "2. Data modelling", as one plan. The intent brief is `roadmap/prep/phase-2-data-modelling.md` (gitignored working notes). Phase 3 (collections) is the next plan.

## Summary

**Highest decision class: Migrate.** This plan:

- widens the subset (decision 1, B13);
- changes `eval`, its values and the tactic (decision 2, B12);
- changes the codec (decision 3, B21);
- freezes three new properties (decision 7, B15).

The developer settled all of them in the feature-prep interview and signed off the trusted-base design on 2026-12-15, with plan-time prototype evidence. Every step carries out a decision already closed here.

### Current State

- **The subset is phase 1's plus the hardening pass.** Integers, records, arrays, `const`, `if`, `?:`, calls and `reduce`, compiled through a typed-tree frontend. Every import is rejected.
- **`eval` (`lean/Semantics/Core.lean`) has integer, boolean, record and array values.** Booleans are only comparison results.
- **The codec rejects strings, booleans and `null`.**
- **Written at plan time and validated** (see the runbook):
  - **The trusted-base targets:** `roadmap/zodac-phase-2.core.lean.txt` and `.tactic.lean.txt`.
  - **The decision golden module, in every form:**
    - its TypeScript (`.decision.theorem.ts.txt`);
    - its AST JSON (`.decision.ast.json`);
    - its generated Lean (`.decision.lean.txt`);
    - its equivalence theorems (`.decision-equiv.lean.txt`);
    - its three properties (`.decision-properties.lean.txt`).
  - **The standard library** (`.stdlib.ts.txt`).
  - **The contracts:** the version 3 AST schema (`.ast-schema.md`), the render rules (`.render-rules.md`) and the diagnostics (`.diagnostics.json`).
  - **The standard-library package scaffold,** `packages/stdlib`, linked into `examples/golden`, and as a dev dependency into `packages/frontend`.
  - **The three committed AST JSON files moved to version 3.**
- **Red until the run:** every Lean test that loads an AST JSON file is red until step s4 teaches Lean to read version 3. The frontend's golden test is red until step s3 writes version 3. The TypeScript codec test is red against the new vectors until s5.

### Target State

- **`examples/golden/src/decision.theorem.ts` compiles, and all eight equivalence theorems prove automatically.** It uses:
  - a `Decision` union with a `switch`;
  - `Result` validation and consumption;
  - a checked `Cents` brand and an unchecked `RequestId`;
  - `T | null` with `??`;
  - booleans;
  - division by a `NonZero`, and `divide()`.
- **Its three approved properties prove.**
- **The statement checker reports all eight functions proven.** It rejects a stronger brand predicate, a reordered union and a wrong variant encoder.
- **Node and Lean agree on the module** in the end-to-end loop and in CI.
- **The semantics loop covers every new construct.**
- **The frontend and lint report every new rejection** with a coded diagnostic and a rewrite.

## Architecture Overview

```
decision.theorem.ts ──frontend (typed tree)──▶ AST JSON v3 ──Ast.Json.erase──▶ Semantics.Expr ──eval (trusted)
        │   switch → match, ?? → coalesce, ok/err/divide, casts          │         match → if chain on the tag,
        │   (structured, so the translator keeps the source shape)        │         ifNull/coalesce → if (x = null),
        │                                                                 │         ok/err/divide → records
        └── Node runs the TypeScript                                      └── translate ──▶ inductive, Option,
                                                                                Except, subtype, match; proofs case-
                                                                                split union/nullable/result arguments
```

- **`eval` stays small.** The new constructs that are only structure (`switch`, `??`, `ok`, `err`, `divide`) never reach it:
  - the frontend writes structured nodes, which the translator needs for readable Lean;
  - `Expr.erase` lowers them to the `if` chains and records `eval` already runs;
  - the equivalence theorem's AST constant is that erased form, so the statement checker binds the proof to exactly what `eval` runs.
- **`&&`, `||` and `!` go through `eval`'s existing `choose`.** The right operand runs only when JavaScript would run it.
- **The tactic gains only a final `rfl` step.** Generated proofs case-split union, nullable and result arguments before calling it.
- **The codec carries tags, booleans and `null` as native JSON.** Bigints stay tagged.

## Implementation Plan

### Step s1: eval, its values, the tactic and the Lean codec for phase 2 ✅ COMPLETED (2026-12-15)

```yaml step
id: s1
wave: 1
complexity: complex
class: migrate
dependsOn: []
goal: >
  Carry out the approved trusted-base change (decision 2 of this plan, signed off by the developer with
  prototype evidence; do not redesign it). lean/Semantics/Core.lean becomes an exact copy of
  roadmap/zodac-phase-2.core.lean.txt and lean/Semantics/Tactic.lean an exact copy of
  roadmap/zodac-phase-2.tactic.lean.txt: both were built and proven at plan time in a scratch copy of lean/.
  lean/Semantics/Tests.lean: add `example`s proved by `rfl` or `by decide` that pin the new meanings: `eval
  noCalls (.and (.bool false) (.var "missing")) []` is `.ok (.bool false)` and `.or (.bool true) (.var
  "missing")` is `.ok (.bool true)` (the right operand is never evaluated); `.not (.bool true)` is `.ok (.bool
  false)`; `.bin .div (.int (-7)) (.int 2)` is `.ok (.int (-3))`, `.bin .mod (.int (-7)) (.int 2)` is `.ok (.int
  (-1))`, `.bin .div (.int 7) (.int (-2))` is `.ok (.int (-3))`, `.bin .mod (.int 7) (.int (-2))` is `.ok (.int
  1)` (JavaScript truncates toward zero; Lean's `/` would give -4), and `.bin .div (.int 5) (.int 0)` is `.error
  "division by zero"`; `.bin .eq .null .null` is `.ok (.bool true)`, `.bin .eq (.int 1) .null` is `.ok (.bool
  false)`, `.bin .eq (.str "a") (.str "a")` is `.ok (.bool true)`, `.bin .ne (.bool true) (.bool false)` is `.ok
  (.bool true)`, and `.bin .eq (.record []) (.record [])` is `.error "type error in binop"` (records are never
  compared); `.str "x"` evaluates to `.ok (.str "x")`. If one does not hold as written, return blocked with what
  Lean evaluates it to: never change Core.lean away from the data file. lean/Codec/Value.lean: the codec carries
  the new values as JavaScript holds them (decision 3). `toJson`: `.str s` is the JSON string `s`, `.null` is
  JSON null, `.bool b` is JSON true or false (no longer an error). `fromJson`: a JSON string, null or boolean
  decodes to `.str`, `.null` or `.bool`; numbers stay invalid; the object rules (a `$bigint` object alone,
  identifier keys) do not change. packages/codec/tests/vectors.json, the contract both codecs test against: move
  the entries `"15000"`, `true` and `null` and `{"x":null}` from `invalid` to `valid` (each canonical is its
  compact form), and add valid entries with their canonical (keys sorted):
  `{"kind":"approved","amount":{"$bigint":"500"}}` → `{"amount":{"$bigint":"500"},"kind":"approved"}`;
  `{"ok":true,"value":{"$bigint":"1"}}` (canonical the same); `{"ok":false,"error":{"kind":"divisionByZero"}}` →
  `{"error":{"kind":"divisionByZero"},"ok":false}`; `[true,null,"a"]` (the same). Every other invalid entry
  stays invalid. lean/Codec/Tests.lean: replace the check that `render (.bool true)` fails with checks that
  `.bool true`, `.str "a"` and `.null` render to `true`, `"a"` and `null`. The TypeScript codec is updated in a
  later step; its test fails on the new vectors until then, which is expected. lean/Translate/Render.lean: only
  what the new `Semantics.Expr` and `BinOp` constructors force, so the file still compiles: `term` renders `.str
  s` as `.str "s"`, `.null` as `.null`, `.bool b` as `.bool true` or `.bool false`, `.and a b` and `.or a b` as
  `.and (a) (b)` and `.or (a) (b)`, `.not a` as `.not (a)`, each argument in parentheses as the other cases do;
  `opName` gives `.div` and `.mod`; `symbol` gives `/` and `%` (unused until the translator step); `calls`
  returns `[]` for the three literals and the calls of the operands for `and`, `or` and `not`. Change nothing
  else there. Everything that proves today must still prove unchanged; a plan-time scratch build showed it does.
  lean/Translate/Tests.lean, lean/StatementCheck/Tests.lean, lean/Acceptance/Tests.lean, lean/Ast/Tests.lean and
  lean/Drt/Tests.lean load the AST JSON files, which are at version 3 since plan time while the Lean reader
  still reads version 2 until a later step: they are expected to fail now, so do not list or run them.
files:
  modify:
    - lean/Semantics/Core.lean
    - lean/Semantics/Tactic.lean
    - lean/Semantics/Tests.lean
    - lean/Codec/Value.lean
    - lean/Codec/Tests.lean
    - packages/codec/tests/vectors.json
    - lean/Translate/Render.lean
tests:
  - lean/Semantics/Tests.lean
  - lean/Codec/Tests.lean
  - lean/Golden/Purchase/Properties.lean
  - lean/Golden/Purchase/Equiv.lean
  - lean/Acceptance/Refactored/Properties.lean
  - lean/Acceptance/Shapes/Equiv.lean
  - lean/CheckFixtures/ExtraHypothesis.lean
  - lean/CheckFixtures/SwappedStatement.lean
context:
  read:
    - roadmap/zodac-phase-2.core.lean.txt
    - roadmap/zodac-phase-2.tactic.lean.txt
    - lean/Semantics/Core.lean
    - lean/Semantics/Tactic.lean
    - lean/Semantics/Tests.lean
    - lean/Codec/Value.lean
    - lean/Codec/Tests.lean
    - packages/codec/tests/vectors.json
    - lean/Translate/Render.lean
  patterns: "lean/Semantics/Tests.lean already pins eval with rfl examples; follow its style."
```

### Step s2: The standard library package ✅ COMPLETED (2026-12-15)

```yaml step
id: s2
wave: 1
complexity: standard
class: repair
dependsOn: []
goal: >
  Create packages/stdlib/src/index.ts as an exact copy of roadmap/zodac-phase-2.stdlib.ts.txt (decision 5: the
  one import theorem files may use; it runs in production, so nothing beyond it). It type-checked under tsc
  --strict at plan time. packages/stdlib/package.json and tsconfig.json exist since plan time (the package is
  linked into examples/golden and, as a dev dependency, packages/frontend); add `"scripts": { "typecheck": "tsc
  --noEmit -p tsconfig.json" }` after `exports` in package.json. packages/stdlib/tests/index.test.ts (use
  test(), not it()): `ok(1n)` is `{ ok: true, value: 1n }` and `err(e)` is `{ ok: false, error: e }`;
  `nonZero(0n)` is `null` and `nonZero(-3n)` is `-3n`; `divide(-7n, 2n)` is `{ ok: true, value: -3n }`,
  `remainder(-7n, 2n)` is `{ ok: true, value: -1n }`, `divide(5n, 0n)` and `remainder(5n, 0n)` are `{ ok: false,
  error: { kind: 'divisionByZero' } }`; and a type-level check, written as a function that must compile, that a
  `Checked<bigint, 'X'>` is assignable to `bigint` but a plain `bigint` is not assignable to it (use `//
  @ts-expect-error` for the second line, which is allowed here because this is not a theorem file).
files:
  create:
    - packages/stdlib/src/index.ts
    - packages/stdlib/tests/index.test.ts
  modify:
    - packages/stdlib/package.json
tests:
  - packages/stdlib/tests/index.test.ts
context:
  read:
    - roadmap/zodac-phase-2.stdlib.ts.txt
    - packages/stdlib/package.json
    - packages/stdlib/tsconfig.json
    - packages/codec/package.json
  patterns: "packages/codec/package.json is the package.json shape to follow."
```

### Step s3: Frontend: version 3 types, declarations, imports and diagnostics ✅ COMPLETED (2026-12-15)

```yaml step
id: s3
wave: 1
complexity: complex
class: repair
dependsOn: []
goal: >
  Move packages/frontend to AST JSON version 3 (decision 4) for everything except expressions, which a later
  step adds: types, type declarations, the standard-library import, and the diagnostics table.
  roadmap/zodac-phase-2.ast-schema.md is the contract; copy it to docs/ast-schema.md exactly. src/ast.ts:
  `AstModule.version` is `3`; `AstType` and a new `AstTypeDecl` union (record, union, brand) and the new
  `AstExpr` kinds exactly as the schema lists them, all readonly, keys declared in the schema's order.
  src/typed.ts: `Type` becomes `AstType` (bool is now an AstType kind); keep `BOOL` and `INT`; `toAst` for a
  `record` node and the `Typed` union are otherwise unchanged in this step. src/types.ts: compile type aliases
  into `AstTypeDecl`s with `kind`: a record alias as before; a union of object types whose common field has a
  distinct string-literal type in each variant is a `union` (field `tag` is that field's name; each variant's
  fields in declared order, the tag field typed `{ kind: 'literal', value }`); anything else union-shaped gets
  S124. `Brand<bigint, 'X'>` and `Checked<bigint, 'X'>` (type references to the names imported from
  @zodac/stdlib) declare a `brand` with `base` int; for `Brand`, `check` is `null`; for `Checked`, `check` is
  filled in by the later expressions step from the brand's constructor, so here write `check: null` for it too
  and record in the context that the brand is checked. In `compileType`: `boolean` is `bool`; `T | null` is
  `nullable` (S105 for `undefined` or a nested nullable); `Result<T, E>` from the standard library is `result`;
  `NonZero` and `DivisionByZero` from the standard library are `library`; a union or brand name is `union` or
  `brand`. src/compile.ts: version 3; an import declaration from `@zodac/stdlib` with named imports from the set
  Brand, Checked, Result, ok, err, NonZero, nonZero, divide, remainder, DivisionByZero (type-only or not) is
  accepted and remembered in the context; every other import, and any other name, stays S113. src/diagnostics.ts
  and docs/diagnostics.md: apply roadmap/zodac-phase-2.diagnostics.json exactly: the reworded reasons and
  rewrites, and the added codes S121 to S126. Keep S117 in place in this step (the later expressions step
  retires it, because src/expressions.ts still emits it). Tests: lean/Golden/Purchase.ast.json,
  lean/Acceptance/Refactored.ast.json and lean/Acceptance/Shapes.ast.json are at version 3 since plan time
  (version and `"kind": "record"` on each type declaration); tests/compile.test.ts's golden test must pass byte
  for byte against Purchase.ast.json (update only expectations that spell out version 2 or a declaration without
  `kind`); tests/subset.test.ts and tests/diagnostics.test.ts keep passing, updated only where they pin a
  reworded text; add tests/types.test.ts compiling small theorem files (written to a temp directory, importing
  from @zodac/stdlib, which resolves through the package's dev dependency) whose declarations give: a
  two-variant union, a union missing a common literal tag (S124), a Brand, a Checked brand recorded as checked,
  `bigint | null`, `Result<Totals, Err>`, `NonZero`, and a non-stdlib import (S113).
files:
  create:
    - packages/frontend/tests/types.test.ts
  modify:
    - packages/frontend/src/ast.ts
    - packages/frontend/src/typed.ts
    - packages/frontend/src/types.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/tests/compile.test.ts
    - packages/frontend/tests/subset.test.ts
    - packages/frontend/tests/diagnostics.test.ts
    - docs/ast-schema.md
    - docs/diagnostics.md
tests:
  - packages/frontend/tests/types.test.ts
  - packages/frontend/tests/compile.test.ts
  - packages/frontend/tests/subset.test.ts
  - packages/frontend/tests/diagnostics.test.ts
context:
  read:
    - roadmap/zodac-phase-2.ast-schema.md
    - roadmap/zodac-phase-2.diagnostics.json
    - packages/frontend/src/ast.ts
    - packages/frontend/src/typed.ts
    - packages/frontend/src/types.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/src/checker.ts
    - packages/frontend/tests/compile.test.ts
    - packages/frontend/tests/subset.test.ts
    - packages/frontend/tests/diagnostics.test.ts
    - docs/ast-schema.md
    - docs/diagnostics.md
    - lean/Golden/Purchase.ast.json
    - roadmap/zodac-phase-2.stdlib.ts.txt
  patterns: "types.ts already compiles record aliases and type references with coded rejections; extend that, keeping one dispatch table."
```

### Step s4: Lean reads AST JSON version 3 and erases it to what eval runs ✅ COMPLETED (2026-12-15)

```yaml step
id: s4
wave: 2
complexity: complex
class: repair
dependsOn: [s1, s3]
goal: >
  Move lean/Ast/Json.lean to AST JSON version 3 exactly as docs/ast-schema.md specifies (decision 4). `Ast.Ty`
  gains bool, union, brand, nullable, result, library and literal; `Ast.TypeDecl` becomes an inductive with
  record, union (name, tag, variants with their fields) and brand (name, base, check as `Option (String ×
  Expr)`); `Ast.Expr` gains every version 3 kind with its keys. `Expr.erase` follows the schema's E column
  exactly, including the `match` rule (each arm tested in order against `.str tag`, or `.bool tag` for a boolean
  tag, the default or else the last arm untested at the end), `ifNull`, `coalesce`, `cast` (erased to its
  value), `ok`, `err`, `divide` and `matchResult`. `Module.fromJson?` accepts only version 3 (`unsupported AST
  version <n>`). Create lean/Golden/Decision.ast.json as an exact copy of
  roadmap/zodac-phase-2.decision.ast.json. lean/Ast/Tests.lean: the existing golden checks move to version 3;
  add a check that every function of Golden/Decision.ast.json decodes and that `toString (repr (toFunDecl
  f).body)` equals the `repr` of the expected `Semantics.Expr`, written in the test as the Lean term on the
  `body :=` line of the same function in roadmap/zodac-phase-2.decision.lean.txt (that file is the translator's
  target, generated at plan time from this JSON with these erase rules); and decode-error checks for version 2,
  an unknown type kind and an unknown expression kind. Keep the rest of lean/ compiling with the new types,
  without implementing them: lean/Translate/Render.lean and lean/StatementCheck/Check.lean match on `Ast.Ty`,
  `Ast.TypeDecl` and `Ast.Expr`. In Render.lean, records keep their exact current rendering, and every new type,
  declaration and expression renders the placeholder text `(phase 2: not rendered yet)`; in Check.lean, records
  keep their exact current checks, and a new type or declaration makes `leanType` return `mkConst ``Unit`,
  `encoder` and `structureReason` throw or report `phase 2 type not checked yet`. The translator and checker
  steps replace these. lean/Acceptance/Tests.lean and lean/Drt/Tests.lean then pass again unchanged, because the
  golden, refactored and shapes modules use records only. lean/Translate/Tests.lean and
  lean/StatementCheck/Tests.lean build `Ast.TypeDecl` values with structure notation, which an inductive does
  not accept: change only those sites, `{ name := n, fields := fs }` to `.record n fs` and a `{ t with ... }`
  update to the equivalent `.record`, and every expectation in them stays as it is. A first attempt left the
  rest of this step in the tree; continue from it.
files:
  create:
    - lean/Golden/Decision.ast.json
  modify:
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
    - lean/Translate/Render.lean
    - lean/StatementCheck/Check.lean
    - lean/Translate/Tests.lean
    - lean/StatementCheck/Tests.lean
tests:
  - lean/Ast/Tests.lean
  - lean/Translate/Tests.lean
  - lean/StatementCheck/Tests.lean
  - lean/Acceptance/Tests.lean
  - lean/Drt/Tests.lean
context:
  read:
    - docs/ast-schema.md
    - roadmap/zodac-phase-2.decision.ast.json
    - roadmap/zodac-phase-2.decision.lean.txt
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
    - lean/Translate/Render.lean
    - lean/StatementCheck/Check.lean
    - lean/Semantics/Core.lean
    - lean/Golden/Purchase.ast.json
  patterns: "Ast/Json.lean already decodes version 2 with exact error texts and erases its typed Expr; extend both the same way."
```

### Step s5: The TypeScript codec carries strings, booleans and null ✅ COMPLETED (2026-12-15)

```yaml step
id: s5
wave: 2
complexity: complex
class: migrate
dependsOn: [s1]
goal: >
  packages/codec/src/index.ts carries the new values as JavaScript holds them (decision 3): `Value` becomes
  `bigint | boolean | string | null | readonly Value[] | { readonly [field: string]: Value }`; `toJson` passes
  strings, booleans and null through unchanged; `fromJson` accepts JSON strings, booleans and null; numbers,
  `undefined` and everything else rejected before stay rejected with the same path messages, and the object
  rules (a `$bigint` object alone, identifier keys, keys sorted on encode) do not change.
  packages/codec/tests/codec.test.ts: the shared vectors (updated at the previous wave) pass in full; add round
  trips of a union-shaped object, a Result in both shapes, an array mixing booleans, null and strings, and a
  record with a null field; `encode(1 as never)` and `encode(undefined as never)` still throw.
files:
  modify:
    - packages/codec/src/index.ts
    - packages/codec/tests/codec.test.ts
tests:
  - packages/codec/tests/codec.test.ts
context:
  read:
    - packages/codec/src/index.ts
    - packages/codec/tests/codec.test.ts
    - packages/codec/tests/vectors.json
    - lean/Codec/Value.lean
  patterns: "lean/Codec/Value.lean is the other half of the contract: mirror its rules."
```

### Step s6: Frontend: phase 2 expressions and statements ✅ COMPLETED (2026-12-15)

```yaml step
id: s6
wave: 2
complexity: complex
class: migrate
dependsOn: [s2, s3]
goal: >
  Compile phase 2's expressions and statements to AST JSON version 3 (docs/ast-schema.md; decision 1 lists what
  the subset admits). Each new construct is its own module under src/constructs/ reached through the dispatch
  tables in src/expressions.ts and src/statements.ts; src/typed.ts gains a `Typed` node per new kind and `toAst`
  writes it with the schema's key order. Booleans: `true`/`false`, `&&`, `||`, `!` and comparisons are values of
  type bool; `===`/`!==` compare two bigints, two booleans or a value with `null` (records still S107); a
  condition must be bool-typed, otherwise S106 as before. Retire S117: remove it from src/diagnostics.ts and
  every place that emits it. Division: `/` and `%` are `bin` `div`/`mod` only when the right operand's type is
  the standard library's `NonZero`, otherwise S110. Absent values: `null` literal; `if (x === null)` / `x !==
  null` and `?:` on them, where `x` is a variable of nullable type, become `ifNull` (narrowing `x` in the
  non-null branch); `a ?? b` becomes `coalesce`; truthiness, `?.`, `undefined` stay rejected. Unions: an object
  literal whose expected type is a union picks its variant by the tag field's literal value and is a `record`
  whose `type` is the union name with the variant's fields in declared order; `switch (x.tag)` over a
  union-typed variable becomes `match` (every case returns, else S125; a case naming no or a repeated tag, S126;
  without `default` every variant needs a case, else S121); an `if` or `?:` testing `x.tag === 'v'` or `!==`
  becomes a one-arm `match` as the schema describes; inside an arm, field reads of `x` see the narrowed variant.
  Result: `ok(v)`, `err(e)` become `ok`/`err` with the expected result type; `if (r.ok)` / `if (!r.ok)` on a
  result-typed variable becomes `matchResult`. Standard library: `divide(a, b)` and `remainder(a, b)` become
  `divide`; `nonZero(n)` becomes the `if`/`cast`/`null` form the schema gives. Brands: `x as B` for an unchecked
  brand is a `cast`; for a checked brand it is allowed only in the brand's one constructor, whose whole body is
  `return predicate ? (param as B) : null`, otherwise S122; a Checked brand with no or more than one such
  constructor gets S123; src/compile.ts fills the brand declaration's `check` with that constructor's `param`
  and `predicate`. Tests: tests/subset.test.ts gains a case per construct and per new diagnostic code (S106,
  S110, S121 to S126 with their positions); tests/fixtures/decision.theorem.ts is an exact copy of
  roadmap/zodac-phase-2.decision.theorem.ts.txt, and tests/decision.test.ts checks that compileFile of it
  (source root: the fixture's directory, so `source` is `decision.theorem.ts`) equals
  roadmap/zodac-phase-2.decision.ast.json parsed, except for `source`. The existing golden test in
  tests/compile.test.ts keeps passing byte for byte. src/types.ts: a type alias whose body is one object type
  with a string-literal field is a one-variant union tagged by that field (`RequestError` in the decision AST);
  `true`/`false` literal types follow the schema's boolean tag instead of S117, so S117 can leave
  src/diagnostics.ts. src/constructs/field.ts type-checks against the type declaration kinds of version 3.
  tests/types.test.ts: a Checked brand with no constructor is S123. tests/expected-types.test.ts: a comparison
  outside a condition compiles, since booleans are values; its S106 case stays. A first attempt left the rest of
  this step in the tree; continue from it.
files:
  create:
    - packages/frontend/src/constructs/logical.ts
    - packages/frontend/src/constructs/nullable.ts
    - packages/frontend/src/constructs/union.ts
    - packages/frontend/src/constructs/result.ts
    - packages/frontend/src/constructs/brand.ts
    - packages/frontend/src/constructs/division.ts
    - packages/frontend/tests/fixtures/decision.theorem.ts
    - packages/frontend/tests/decision.test.ts
  modify:
    - packages/frontend/src/typed.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/src/statements.ts
    - packages/frontend/src/functions.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/src/constructs/literal.ts
    - packages/frontend/src/constructs/comparison.ts
    - packages/frontend/src/constructs/arithmetic.ts
    - packages/frontend/src/constructs/conditional.ts
    - packages/frontend/src/constructs/record.ts
    - packages/frontend/src/constructs/call.ts
    - packages/frontend/tests/subset.test.ts
    - packages/frontend/tests/compile.test.ts
    - packages/frontend/tests/diagnostics.test.ts
    - packages/frontend/src/types.ts
    - packages/frontend/src/constructs/field.ts
    - packages/frontend/tests/types.test.ts
    - packages/frontend/tests/expected-types.test.ts
tests:
  - packages/frontend/tests/subset.test.ts
  - packages/frontend/tests/decision.test.ts
  - packages/frontend/tests/compile.test.ts
  - packages/frontend/tests/diagnostics.test.ts
  - packages/frontend/tests/types.test.ts
  - packages/frontend/tests/expected-types.test.ts
context:
  read:
    - docs/ast-schema.md
    - roadmap/zodac-phase-2.decision.theorem.ts.txt
    - roadmap/zodac-phase-2.decision.ast.json
    - roadmap/zodac-phase-2.diagnostics.json
    - roadmap/zodac-phase-2.stdlib.ts.txt
    - packages/frontend/src/ast.ts
    - packages/frontend/src/typed.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/src/statements.ts
    - packages/frontend/src/functions.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/types.ts
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/src/constructs/literal.ts
    - packages/frontend/src/constructs/comparison.ts
    - packages/frontend/src/constructs/arithmetic.ts
    - packages/frontend/src/constructs/conditional.ts
    - packages/frontend/src/constructs/record.ts
    - packages/frontend/src/constructs/call.ts
    - packages/frontend/src/constructs/fold.ts
    - packages/frontend/tests/subset.test.ts
    - packages/frontend/tests/compile.test.ts
  patterns: "Each existing construct module (constructs/*.ts) takes a Site and a node and returns a Typed node or a coded rejection; new constructs follow the same shape and register in the dispatch tables."
```

### Step s7: The lint plugin follows the phase 2 subset ✅ COMPLETED (2026-12-15)

```yaml step
id: s7
wave: 2
complexity: standard
class: repair
dependsOn: [s3]
goal: >
  packages/lint/src/plugin.mjs: remove `no-boolean` (S117 is retired: booleans are values); `no-absent` (S105)
  no longer reports a `null` literal, only `undefined`, optional chaining and optional properties or parameters;
  remove `no-division` (S110 now depends on the divisor's type, which a syntactic rule cannot see; the frontend
  reports it); `no-string` (S115) reports only template literals (a string literal may be a union tag, which
  needs types to tell); `no-imports` (S113) allows an import from `@zodac/stdlib`. Messages keep the `<code>
  <construct>: <reason> Rewrite: <rewrite>` form with texts from packages/frontend/src/diagnostics.ts, whose
  reworded S105, S113 and S115 entries were set in the previous wave (a sibling step removes S117 from that file
  in this wave; no rule here uses S117 any more). Update packages/lint/src/plugin.d.mts if an export changes.
  packages/lint/tests/plugin.test.ts: the sample theorem file and the expected list change to match (both oxlint
  and ESLint must still report the same list), and add a sample with `true && x`, `a / b`, `null`, a string tag
  and an @zodac/stdlib import that both linters accept without a report.
files:
  modify:
    - packages/lint/src/plugin.mjs
    - packages/lint/src/plugin.d.mts
    - packages/lint/tests/plugin.test.ts
tests:
  - packages/lint/tests/plugin.test.ts
context:
  read:
    - packages/lint/src/plugin.mjs
    - packages/lint/src/plugin.d.mts
    - packages/lint/tests/plugin.test.ts
    - packages/frontend/src/diagnostics.ts
    - roadmap/zodac-phase-2.diagnostics.json
  patterns: "Each rule is built with the existing rule(code, visitors) helper."
```

### Step s8: The translator renders phase 2 constructs, and the decision module's Lean ✅ COMPLETED (2026-12-15)

```yaml step
id: s8
wave: 3
complexity: complex
class: repair
dependsOn: [s4]
goal: >
  Implement roadmap/zodac-phase-2.render-rules.md in lean/Translate/Render.lean (decision 6), replacing the
  placeholders the AST step left: type blocks for checked and unchecked brands and unions, the new types, the
  new inline and statement forms (`.val` on checked brands, `some` into nullable, union constructors, `match`
  with one explicit arm per variant, `ifNull`, `coalesce`, `matchResult`, `divide`, the checked constructor's
  `if h :` form), the new AST terms, and the `cases p <;>` prefix in the equivalence file for union, nullable
  and result parameters. Merge roadmap/zodac-phase-2.render-rules.md into docs/render-rules.md, each section
  into the section of the same name. Create lean/Golden/Decision.lean, lean/Golden/Decision/Equiv.lean and
  lean/Golden/Decision/Properties.lean as exact copies of roadmap/zodac-phase-2.decision.lean.txt,
  roadmap/zodac-phase-2.decision-equiv.lean.txt and roadmap/zodac-phase-2.decision-properties.lean.txt (built
  and proven at plan time; the properties are approved, decision 7: never change a statement).
  lean/Translate/Tests.lean: `renderDefs` and `renderEquiv` of Golden/Decision.ast.json with module name
  `Golden.Decision` equal the two committed files byte for byte, like the existing Purchase round trip; plus a
  unit test per new construct, including a boolean-tagged union and a name clash in a match arm. The Purchase,
  Refactored and Shapes round trips keep passing unchanged.
files:
  create:
    - lean/Golden/Decision.lean
    - lean/Golden/Decision/Equiv.lean
    - lean/Golden/Decision/Properties.lean
  modify:
    - lean/Translate/Render.lean
    - lean/Translate/Tests.lean
    - docs/render-rules.md
tests:
  - lean/Translate/Tests.lean
  - lean/Golden/Decision/Properties.lean
  - lean/Golden/Decision/Equiv.lean
  - lean/Acceptance/Tests.lean
context:
  read:
    - roadmap/zodac-phase-2.render-rules.md
    - roadmap/zodac-phase-2.decision.ast.json
    - roadmap/zodac-phase-2.decision.lean.txt
    - roadmap/zodac-phase-2.decision-equiv.lean.txt
    - roadmap/zodac-phase-2.decision-properties.lean.txt
    - docs/render-rules.md
    - docs/ast-schema.md
    - lean/Translate/Render.lean
    - lean/Translate/Tests.lean
    - lean/Ast/Json.lean
    - lean/Golden/Purchase.lean
  patterns: "Render.lean already types every expression (typeOf, anchored) and renders type blocks, bodies and theorems; the new rules extend those same functions."
```

### Step s9: DRT generators, printer and inputs for phase 2 ✅ COMPLETED (2026-12-15)

```yaml step
id: s9
wave: 3
complexity: complex
class: migrate
dependsOn: [s4, s5]
goal: >
  packages/drt/src/arbitrary.ts: generators for every version 3 type: bool; a union (one variant chosen, the
  record built with the tag field's literal value in declared order); a brand (unchecked: its base; checked:
  base values filtered by the brand's `check` predicate, evaluated by a small evaluator of `int`, `var`, `bin`,
  `cmp`, `and`, `or`, `not` over the parameter, and with values in [-3, 3] mixed in before filtering so a
  boundary value such as 1n appears); `library NonZero` (non-zero bigints, including 1n and -1n); `library
  DivisionByZero` (the one value); `nullable` (null a quarter of the time); `result` (ok or err, half each).
  `arbitraryFor` takes the module's declarations of every kind. packages/drt/src/generate.ts and print-js.ts:
  generated programs also use booleans (literals, `and`, `or`, `not`, comparisons as values, `eq`/`ne` on
  booleans), nullable parameters with `ifNull`, `coalesce` and `null`, unions (a union type per program with 2
  or 3 variants and string tags, record literals of it, `match` with and without `default`),
  `ok`/`err`/`matchResult` on a result-typed parameter, and `divide` (both ops). The printer writes each new
  form as plain JavaScript with the same meaning as `eval` (no import): `match` as nested `?:` over `x.tag ===
  'v'`, `ifNull` as `x === null ? … : …`, `coalesce` as `??`, `ok`/`err` as object literals, `divide` as `r ===
  0n ? { ok: false, error: { kind: 'divisionByZero' } } : { ok: true, value: l / r }`, `cast` as its value.
  `coverage` gains keys for each new kind and `bin:div`, `bin:mod`. Tests: packages/drt/tests/arbitrary.test.ts
  (a checked brand only produces predicate-satisfying values and includes its boundary value; a union produces
  every variant), generate.test.ts and print-js.test.ts extended, and packages/drt/tests/semantics.test.ts (200
  programs, 20 runs, seed 1, both Node binaries against Lean) finds no disagreement with every coverage key
  non-zero. A disagreement there is a real difference between eval and Node: return blocked with the program and
  the arguments, never change lean/Semantics.
files:
  modify:
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/generate.ts
    - packages/drt/src/print-js.ts
    - packages/drt/tests/arbitrary.test.ts
    - packages/drt/tests/generate.test.ts
    - packages/drt/tests/print-js.test.ts
tests:
  - packages/drt/tests/arbitrary.test.ts
  - packages/drt/tests/generate.test.ts
  - packages/drt/tests/print-js.test.ts
  - packages/drt/tests/semantics.test.ts
  - packages/drt/tests/e2e.test.ts
context:
  read:
    - docs/ast-schema.md
    - lean/Semantics/Core.lean
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/generate.ts
    - packages/drt/src/print-js.ts
    - packages/drt/tests/arbitrary.test.ts
    - packages/drt/tests/generate.test.ts
    - packages/drt/tests/print-js.test.ts
    - packages/drt/tests/semantics.test.ts
    - packages/frontend/src/ast.ts
    - packages/codec/src/index.ts
  patterns: "generate.ts keeps the invariant that a feasible type never leaves choices empty: every new construct registers under the same feasible/choices discipline."
```

### Step s10: The statement checker checks phase 2 types ✅ COMPLETED (2026-12-15)

```yaml step
id: s10
wave: 4
complexity: complex
class: migrate
dependsOn: [s8]
goal: >
  lean/StatementCheck/Check.lean, replacing the placeholders the AST step left (the checker decides verdicts,
  decision 2): `leanType` maps bool to `Bool`, a union or brand to its constant in the defs namespace, nullable
  to `Option`, result `v e` to `Except e v`, and library NonZero and DivisionByZero to `Semantics.NonZero` and
  `Semantics.DivisionByZero`. `encoder` builds each expected encoder from the AST alone, as it does for records:
  bool through `Semantics.instEncodeBool`; nullable through `Option.elim o .null enc`; a checked brand or
  NonZero as the base encoder applied to `Subtype.val`; an unchecked brand as its base encoder; DivisionByZero
  through `Semantics.instEncodeDivisionByZero`; result through `Except.casesOn` with motive `fun _ => Value` and
  the two record shapes `[("ok", .bool true), ("value", ...)]` and `[("ok", .bool false), ("error", ...)]`; a
  union through `<U>.casesOn` with motive `fun _ => Value`, one minor premise per variant building the variant's
  record in declared order (the tag as `.str tag`, or `.bool tag`, the other fields through their encoders).
  `structureReason` covers the new declarations: a union must be an inductive whose constructors are exactly the
  tag values (`true_`/`false_` for boolean tags) in variant order, each with the variant's non-tag fields' Lean
  types in order; an unchecked brand must be definitionally `Int`; a checked brand must be definitionally `{ p :
  Int // P }` where `P` is built from the AST predicate (`cmp` to `<`, `≤`, `>`, `≥`, `=`, `≠` on Int,
  `and`/`or`/`not` to `∧`/`∨`/`¬`, the parameter, int literals). The predicate check is what keeps an
  equivalence theorem from quantifying over fewer inputs than TypeScript accepts. New fixtures in
  lean/CheckFixtures, each a small module in the layout of the existing ones and each one Lean accepts:
  StrongerBrand (a checked brand declared `{ n : Int // n > 100 }` where the AST predicate is `n > 0`, with a
  function and theorem over it), WrongVariantOrder (a union whose constructors are in a different order than the
  AST's variants), and WrongVariantEncoder (a union whose Encode instance writes the tag after the other
  fields). lean/StatementCheck/Tests.lean: Golden/Decision.ast.json against Golden.Decision reports all eight
  functions proven, and each new fixture is rejected with a reason naming the structure or statement; every
  existing expectation holds.
files:
  create:
    - lean/CheckFixtures/StrongerBrand.lean
    - lean/CheckFixtures/WrongVariantOrder.lean
    - lean/CheckFixtures/WrongVariantEncoder.lean
  modify:
    - lean/StatementCheck/Check.lean
    - lean/StatementCheck/Tests.lean
tests:
  - lean/StatementCheck/Tests.lean
context:
  read:
    - docs/ast-schema.md
    - lean/StatementCheck/Check.lean
    - lean/StatementCheck/Tests.lean
    - lean/CheckFixtures/WrongEncoder.lean
    - lean/CheckFixtures/SwappedStatement.lean
    - lean/Semantics/Core.lean
    - lean/Ast/Json.lean
    - lean/Golden/Decision.lean
    - lean/Golden/Decision/Equiv.lean
    - lean/Golden/Decision.ast.json
  patterns: "encoder and structureReason already build and check records from the AST alone; the new types follow the same principle, and the existing fixtures show the fixture layout."
```

### Step s11: The decision golden module end to end ✅ COMPLETED (2026-12-15)

```yaml step
id: s11
wave: 4
complexity: standard
class: undo
dependsOn: [s6, s8, s9]
goal: >
  Create examples/golden/src/decision.theorem.ts as an exact copy of
  roadmap/zodac-phase-2.decision.theorem.ts.txt (the phase 2 sample, decision 1).
  examples/golden/tests/decision.test.ts: compileFile of it with the repository root as source root serialises
  exactly to lean/Golden/Decision.ast.json; Node behaviour on saved examples (validate accepts 4000n and rejects
  0n with nonPositiveAmount; $200 committed plus $40 is approved; 90000n is rejected with excess 10000n; a
  waived request over the limit is approved; budget used is 2000n basis points for 20000n of 100000n;
  averageAmount(-7n, 2n) is ok -3n and averageAmount(5n, 0n) is the divisionByZero error); and runEndToEnd on it
  with lean/Golden/Decision.ast.json, runs 200, seed 1, both Node binaries, finds no disagreement (vitest
  timeout 600000 ms). scripts/drt-ci.mjs adds the decision module (`examples/golden/src/decision.theorem.ts`,
  `Golden.Decision`) to its list of DRT commands, and scripts/drt-ci.test.mjs expects it.
files:
  create:
    - examples/golden/src/decision.theorem.ts
    - examples/golden/tests/decision.test.ts
  modify:
    - scripts/drt-ci.mjs
    - scripts/drt-ci.test.mjs
tests:
  - examples/golden/tests/decision.test.ts
  - scripts/drt-ci.test.mjs
context:
  read:
    - roadmap/zodac-phase-2.decision.theorem.ts.txt
    - lean/Golden/Decision.ast.json
    - examples/golden/tests/refactored.test.ts
    - examples/golden/tests/acceptance.test.ts
    - scripts/drt-ci.mjs
    - scripts/drt-ci.test.mjs
    - packages/drt/src/index.ts
  patterns: "examples/golden/tests/refactored.test.ts compares a compiled fixture with its AST JSON; acceptance.test.ts shows the runEndToEnd call."
```

## Success Criteria

- The gate is green: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format:check`, `pnpm check:words`, `pnpm lean:build` and `pnpm decision verify`.
- `lake exe check-statements Golden/Decision.ast.json Golden.Decision` reports all eight functions proven. Golden Purchase, Refactored and Shapes still report all proven.
- `lean/Golden/Decision/Properties.lean` proves the three approved statements, unchanged from the data file.
- `zodac drt examples/golden/src/decision.theorem.ts --module Golden.Decision --runs 1000` agrees on both Node binaries.
- The semantics loop at 200 programs and seed 1 agrees, and every coverage key is non-zero.
- `lean/Semantics/Core.lean` and `Tactic.lean` equal their plan data files.

## Out of scope

- **Later phases:**
  - collections beyond phase 1's fold (phase 3);
  - recursion, imports beyond `@zodac/stdlib`, and user-declared generics (phase 4);
  - verdict report, mutation testing and governance tooling (phase 5).
- **General strings** (only union tags), floats, `undefined` and optional properties.
- **Brands over a base other than `bigint`.**
- **Phase 1's golden module:** it changes only in its AST JSON's version.

## Key Design Decisions

Logged in `roadmap/decision-log.csv` under this plan.

1. **The phase 2 subset.** [Migrate, B13] Closed by the developer.
   - Literal tags only, with `switch` exhaustive or ending in `default`.
   - Absent values through `=== null`, `!== null` and `??`.
   - `Result` from the standard library.
   - Explicit `Brand` (erased) and `Checked` (a subtype with one fixed-shape constructor).
   - Division both as `/` and `%` with a `NonZero` divisor, and as `divide()` and `remainder()`.
2. **`eval`, its values and the tactic.** [Migrate, B12] Signed off with plan-time evidence. Exactly `roadmap/zodac-phase-2.core.lean.txt` and `.tactic.lean.txt`. The scratch build proved:
   - all eight decision theorems, on `propext`, `Classical.choice` and `Quot.sound`;
   - the golden Purchase, Refactored and Shapes modules;
   - all seven checker fixtures;
   - the trusted-base tests.
3. **The codec carries values as JavaScript holds them.** [Migrate, B21] Closed by the developer.
4. **AST JSON version 3.** [Repair, B2] `roadmap/zodac-phase-2.ast-schema.md`. The structured forms erase to what `eval` runs.
5. **The `@zodac/stdlib` package.** [Repair, B10] Closed by the developer. The package scaffold was installed before the run.
6. **The generated Lean shapes.** [Repair, B17] `roadmap/zodac-phase-2.render-rules.md`. The decision target is what they produce, byte for byte.
7. **The three decision-module properties.** [Migrate, B15] Approved by the developer as stated in `roadmap/zodac-phase-2.decision-properties.lean.txt`.

## Open risks for the end-of-run review

- **The frontend steps (s3, s6) are the largest in the plan.** s6 must reproduce the decision AST JSON exactly. A mismatch blocks s6 with a diff, and doesn't pass silently.
- **The semantics loop now generates unions, nullables and booleans.** A disagreement there is a real difference between `eval` and Node; s9 blocks rather than touching the trusted base.
- **The checker's encoders for unions and `Except` use `casesOn` built in Meta code.** That's the most intricate new trusted code. The three new fixtures are its negative tests.
- **The type-dependent rules are reported only by the frontend.** Lint drops `no-boolean` and `no-division` and narrows `no-string`, as the spec foresees for rules that need types.

## Wave Plan

| Wave | Steps | Why they are independent |
| --- | --- | --- |
| 1 | s1, s2, s3 | s1 is Lean (Semantics, Codec, `Render.lean`'s `term`) and the shared vectors. s2 is the new package. s3 is the frontend's types, declarations and diagnostics. None reads a file another changes. s1 avoids the Lean tests that load AST JSON. |
| 2 | s4, s5, s6, s7 | s4 is Lean's reader, with placeholders in `Render.lean` and `Check.lean`. s5 is the TypeScript codec, on s1's vectors. s6 is the frontend's expressions, on s3. s7 is lint, on s3's diagnostics. s6 removes S117 from `diagnostics.ts`, which s7 reads only for codes it still uses. |
| 3 | s8, s9 | s8 is the translator and the decision module's Lean, on s4. s9 is DRT, on s4 (drt-eval reads version 3) and s5. |
| 4 | s10, s11 | s10 is the checker, which needs s8's Lean module. s11 is the module's TypeScript and its end-to-end test, on s6, s8 and s9. |

Agents by tier:
- **standard (inherited model, medium):** three (s2, s7, s11).
- **complex (inherited model, high):** eight (s1, s3, s4, s5, s6, s8, s9, s10).

The gate checks the tree after wave 3. A wave check starts once 8 steps have run.

## Affected Files Summary

| Area | Written by steps | Written at plan time |
| --- | --- | --- |
| Trusted base | `lean/Semantics/{Core,Tactic,Tests}.lean` (s1) | `roadmap/zodac-phase-2.{core,tactic}.lean.txt` |
| Codec | `lean/Codec/*`, `packages/codec/tests/vectors.json` (s1); `packages/codec/src`, tests (s5) | none |
| AST and reader | `lean/Ast/*`, `lean/Golden/Decision.ast.json` (s4); `docs/ast-schema.md` (s3) | `roadmap/zodac-phase-2.{ast-schema.md,decision.ast.json}`; the three AST JSON files at version 3 |
| Translator | `lean/Translate/*`, `docs/render-rules.md`, `lean/Golden/Decision{.lean,/Equiv.lean,/Properties.lean}` (s1, s4, s8) | `roadmap/zodac-phase-2.{render-rules.md,decision*.lean.txt}` |
| Checker | `lean/StatementCheck/*`, `lean/CheckFixtures/{StrongerBrand,WrongVariantOrder,WrongVariantEncoder}.lean` (s4, s10) | none |
| Frontend | `packages/frontend/src/**`, tests, `docs/diagnostics.md` (s3, s6) | `roadmap/zodac-phase-2.diagnostics.json`; `packages/frontend/package.json` dev dependency |
| Standard library | `packages/stdlib/src`, tests (s2) | `packages/stdlib/{package.json,tsconfig.json}`, `roadmap/zodac-phase-2.stdlib.ts.txt` |
| Lint | `packages/lint/{src,tests}` (s7) | none |
| DRT | `packages/drt/src/{arbitrary,generate,print-js}.ts`, tests (s9) | none |
| Golden | `examples/golden/{src/decision.theorem.ts,tests/decision.test.ts}`, `scripts/drt-ci*` (s11) | `examples/golden/package.json` dependency, `roadmap/zodac-phase-2.decision.theorem.ts.txt` |

## Runbook

### Before the run (done at plan time, reviewed with this plan)

1. **Prototype.** In a scratch copy of `lean/`, the main session:
   - applied the `eval` and tactic changes;
   - hand-wrote the decision module's target Lean;
   - proved all eight equivalence theorems and the three properties on the approved axioms;
   - rebuilt every existing proof module.
   
   The data files are those exact builds. The target's AST lines were generated from the AST JSON with the schema's erase rules, then proven again.
2. **TypeScript.** The decision sample and the standard library type-check under `tsc --strict`. Node gives the expected values on the saved examples.
3. **Truncating division.** The names were confirmed against the pinned toolchain: `Int.tdiv` and `Int.tmod` match JavaScript on every sign combination.
4. **Decisions** 1 to 7 are logged.
5. **Packages.** `packages/stdlib/{package.json,tsconfig.json}` were created, the two dependents declared it, and `pnpm install` linked it (decision 5).
6. **AST JSON.** The three committed AST JSON files were moved to version 3.
7. **Trust dialog.** Accept the workspace trust dialog, so the agents' frontmatter hooks restrict their Bash.

### Running the plan

1. The developer asks to run it: Workflow with `scriptPath: roadmap/workflows/zodac-phase-2.mjs`.
2. On green, the scribe has written the Progress section. Spot-check it against `results`.
3. **If `status` is `blocked`:**
   - Fix the plan for the blocked steps, regenerate the script, and rerun with `args: { completed: <the returned results> }` and no `resumeFromRunId`.
   - On `red`, fix it in the main session.
   - Read `acceptance` even on green.
4. On green, run `/simplify`, then the two review passes of `.claude/REVIEW-RISKS.md`:
   - **Pass 1:** `/code-review` at medium effort, delegated to a `model: sonnet` agent.
   - **Pass 2:** one agent per risk category. Almost every category has files: "The trusted base", "JavaScript and Lean disagreeing", "The value boundary", "Generated and locked output".
5. Run `lake exe check-statements Golden/Decision.ast.json Golden.Decision` and `node scripts/drt-ci.mjs --runs 100 --programs 50 --semantics-runs 5`.
6. Record every decision an agent reports with `pnpm decision add`.
7. Emit the **Final report**. Never `git add` or `git commit`.

## Progress

---
**Progress Update - Step s1** (2026-12-15)

✅ Completed
- `lean/Semantics/Core.lean` and `Tactic.lean` carry the approved trusted-base change; `lean/Semantics/Tests.lean` pins the new meanings (short-circuit `and`/`or`, `not`, truncating `div`/`mod`, division by zero, equality on null, strings and booleans, record comparison rejected, `.str` evaluation).
- `lean/Codec/Value.lean` carries strings, booleans and null as native JSON; `lean/Codec/Tests.lean` and `packages/codec/tests/vectors.json` updated.
- `lean/Translate/Render.lean`: only what the new constructors forced.
- `make step-test` passed for Semantics.Tests, Codec.Tests, Golden.Purchase.Properties, Golden.Purchase.Equiv, Acceptance.Refactored.Properties, Acceptance.Shapes.Equiv, CheckFixtures.ExtraHypothesis and CheckFixtures.SwappedStatement. `make step-check` passed (build of 6 modules, no `sorry`, words).

📝 Important notes:
- Two more checks in `lean/Codec/Tests.lean` changed, because decision 3 makes their inputs valid: `nested bool renders` now expects `[{"$bigint":"1"},false]`, and the parse-rejection entry `[{"$bigint":"1"},true]` became `[{"$bigint":"1"},1]`. Added checks the plan did not list: a round trip for a string with an escaped quote, and rejection of `{"$bigint":true}`, `[true,null,"a",0]` and `{"ok":true,"value":1.5}`.
- Extra Semantics examples beyond the required list: the non-short-circuit paths, `.not` and `.and` on a non-boolean, -7/-2, 0/5, mod by zero, unequal strings, `.ne` against null, int against string, `.lt` on strings, and the `.null` and `.bool` literals.
- Both `by decide` examples became `by rfl`: `Value` does not derive DecidableEq.
- The agent guard allowed only make step-test, make step-check, git status and git diff, so `diff` against the `.txt` data files was not run.
- Main session after run 1: `packages/codec/tests/vectors.json` reformatted with oxfmt (the gate's format:check flagged it).

🔍 Considerations for next steps:
- Render's `term` writes `.str s` without escaping quotes or backslashes, as `.var` already does; a string literal holding `"` would render invalid Lean until the translator step deals with it.
- `symbol` gives `/` and `%`; Render's `isComparison` treats `.div` and `.mod` as comparisons and `typeOf` returns none for them. Left alone as the plan said.
- The five AST-JSON test modules were not run, as instructed.
---

---
**Progress Update - Step s2** (2026-12-15)

✅ Completed
- `packages/stdlib/src/index.ts` is a byte-for-byte copy of `roadmap/zodac-phase-2.stdlib.ts.txt`; `packages/stdlib/package.json` has the `typecheck` script after `exports`; `packages/stdlib/tests/index.test.ts` added.
- The test failed first with "Cannot find module '../src/index.ts'", then passed: 1 file, 5 tests. `make step-check` passed (format, lint, types for packages/stdlib, words).

📝 Important notes:
- No deviations. The type-level check is a function inside a test, called with real values; its plain-bigint-to-Checked line carries `// @ts-expect-error`, which `tsc --noEmit` consumed.

🔍 Considerations for next steps:
- None.
---

---
**Progress Update - Step s3** (2026-12-15)

✅ Completed
- Frontend moved to AST JSON version 3 for types, declarations, the stdlib import and the diagnostics table: `src/ast.ts`, `typed.ts`, `types.ts`, `context.ts`, `compile.ts`, `diagnostics.ts`, plus `docs/ast-schema.md` and `docs/diagnostics.md`.
- Tests: `tests/types.test.ts` added; `compile.test.ts` and `diagnostics.test.ts` updated. 4 files, 83 tests passed. `make step-check` passed (two test files reformatted by the formatter).

📝 Important notes (choices the plan did not settle; each is fixed by a revert):
- A brand's label must equal the alias name, or it is S112.
- Accepted stdlib names are also added to `ctx.globals`, so nothing can shadow `divide`, `ok` and the like. A record field with one of those names, when imported, is S116.
- Only string-literal tags were accepted in this step (boolean tags came in s6).
- When several fields qualify as the tag, the first in the first variant's declared order wins; the other literal fields get S115.
- Only inline object variants are accepted; a union built from aliases, or parenthesized variants, is S124.
- A one-member union written with a leading `|` is accepted as a one-variant union.
- Brand, Checked, and a Result with the wrong number of arguments, used directly in a type position, are S119.
- `docs/diagnostics.md`: the title now says phase 2; the Construct column for S121 to S126 and the reworded rows were written by the implementer, because the JSON gives no construct text.

🔍 Considerations for next steps:
- `AstTypeDecl` is now a union and `BinOp` and `AstType` are wider; step-check runs tsc only on the listed files, so the not-yet-updated `expressions.ts`, `functions.ts` and `statements.ts` were not type-checked here (covered by s6).
- Uncovered: template-literal tags (fail safe), import attributes on a stdlib import (ignored).
- `types.test.ts` writes temporary files under `packages/frontend/tests/tmp-types-*` and removes them in `finally`.
---

---
**Progress Update - Step s4** (2026-12-15)

✅ Completed
- `lean/Ast/Json.lean` reads AST JSON version 3 and `Expr.erase` follows the schema (match, ifNull, coalesce, cast, ok, err, divide, matchResult). `lean/Golden/Decision.ast.json` created, byte-identical to `roadmap/zodac-phase-2.decision.ast.json` (`git diff --no-index`).
- `lean/Translate/Render.lean` and `lean/StatementCheck/Check.lean` keep the record paths exact and use placeholders or "phase 2 type not checked yet" for the new forms; `Translate/Tests.lean` and `StatementCheck/Tests.lean` changed only at the `Ast.TypeDecl` structure-notation sites (three in Translate, the `Box` declaration and `withTotalsReordered` in StatementCheck).
- `lean/Ast/Tests.lean`: all eight functions of the decision file decode and their erased bodies equal the terms from `roadmap/zodac-phase-2.decision.lean.txt`; exact decode-error texts for versions 1 and 2, unknown expression, type and declaration kinds, nested nullable, unknown library type, non-name tag, match on a non-union, match with neither arms nor default, missing `default`, non-canonical integers.
- `make step-test` passed for Ast.Tests, Translate.Tests, StatementCheck.Tests, Acceptance.Tests and Drt.Tests. `make step-check` passed (6 modules, no `sorry`, words).

📝 Important notes:
- The first attempt had already written Json.lean, Ast/Tests.lean, Render.lean, Check.lean and Decision.ast.json; they were checked against the brief and the schema and left as they were. This run replaced only the structure-notation sites. `withTotalsReordered` now pattern-matches `.record "Totals" (a :: b :: rest)` instead of `{ t with fields := ... }`; every expectation is unchanged.
- The eight erased terms were compared with the `.lean.txt` by eye; each differs only by the closing `)` of its tuple.

🔍 Considerations for next steps:
- The reader does not check duplicate tag values in a union, a match arm whose tag no variant has, or a `match` whose `on` variable lacks the union's type. The schema leaves the first two to the frontend and the third to the checker.
- New types and expressions render the placeholder, so any statement using them fails toward rejection until s8 and s10.
---

---
**Progress Update - Step s5** (2026-12-15)

✅ Completed
- `packages/codec/src/index.ts` carries strings, booleans and null as JavaScript holds them; `packages/codec/tests/codec.test.ts` updated. 62 tests passed. `make step-check` passed.

📝 Important notes:
- Added a rule the plan did not list: a string containing a lone UTF-16 surrogate is rejected with a path message on encode and decode (`/\p{Cs}/u`), because a Lean String cannot hold one. A valid surrogate pair is accepted and tested.
- Existing tests changed: the reject list no longer has 'a string', 'a boolean' and 'null' (now valid) and rejects a number, NaN, a boxed string and a boxed boolean instead; two path tests now use the number 1 as their bad value.
- Main session after run 1: `packages/drt/tests/protocol.test.ts` now reads `{"ok":null}` as a value instead of rejecting it (decision 3; the gate flagged it).

🔍 Considerations for next steps:
- Left uncovered: duplicate JSON keys (unchanged by this step) and a NUL character inside a string.
---

---
**Progress Update - Step s6** (2026-12-15)

✅ Completed
- Phase 2 expressions and statements compile to AST JSON version 3: new modules `constructs/logical.ts`, `result.ts`, `brand.ts`, `division.ts`, `union.ts`, `nullable.ts`, and changes to the dispatch tables, `typed.ts`, `types.ts`, `compile.ts`, `diagnostics.ts` and the existing construct modules. S117 is retired.
- `tests/decision.test.ts` compiles `tests/fixtures/decision.theorem.ts` and compares it with the plan's AST JSON both structurally and on the bytes of `JSON.stringify(..., null, 2) + '\n'`, so key order counts; a second test checks the fixture is an exact copy of the plan's `.txt`. The golden purchase test still passes byte for byte.
- 13 tests added or changed. 6 files, 139 tests passed (re-run after the formatter touched `record.ts` and `types.test.ts`). `make step-check` over all 27 files passed.
- Continued from the first attempt's tree. This session: a one-object-type alias with a string-literal field is a one-variant union (`RequestError`); `true`/`false` literal types are tag values; `field.ts` returns S112 on a non-record declaration; `typed.ts` `join` is nullable when either branch is nullable (previously `c ? (x: Id | null) : (y: bigint)` claimed the brand for a plain bigint), and `nullable.ts` uses it for `??`.

📝 Important notes:
- Boolean-tag support goes beyond the declaration side: record literals, `switch` cases and `===`/`!==` tag tests also work with `true`/`false`, through a shared `tagLiteral` helper in `constructs/literal.ts`; tested in `subset.test.ts`.
- The implementer read `constructs/name.ts`, outside the file list, only to confirm it does not emit S117 (it emits S105 and S108); not changed.
- The fixture's lint warning `repo(no-pass-through-wrapper)` at `decision.theorem.ts:84:8` was left, because the fixture must stay byte-for-byte equal to the plan's data file.

🔍 Considerations for next steps:
- Not covered by tests: negative operands for `/` and `%` (truncation belongs to Lean and DRT); `undefined` as a value (tsc rejects it first); a one-variant object type whose boolean-literal field precedes its string-literal field (rejected, since the boolean becomes the tag and the string field is S115); `?:` joining unrelated types (fails loudly in Lean).
---

---
**Progress Update - Step s7** (2026-12-15)

✅ Completed
- `packages/lint/src/plugin.mjs`: `no-boolean` and `no-division` removed, `no-absent` no longer reports `null`, `no-string` reports only template literals, `no-imports` allows `@zodac/stdlib`. `packages/lint/tests/plugin.test.ts` updated, with a sample both linters accept.
- `make step-test` and `make step-check` passed (format, lint, types for packages/lint, words).

📝 Important notes:
- The S107 text in the plugin's DIAGNOSTICS was also updated to match the reworded entry in `packages/frontend/src/diagnostics.ts`, because the test builds its expected messages from it.
- `no-imports` allows `@zodac/stdlib` only on ImportDeclaration; re-exports from any source are still reported.
- The orphaned `isModuleSource` helper was removed. S110 and S117 were removed from the plugin's own DIAGNOSTICS table.
- `packages/lint/src/plugin.d.mts` is unchanged, because the exported shape did not change.

🔍 Considerations for next steps:
- None.
---

---
**Progress Update - Step s8** (2026-12-15)

✅ Completed
- `lean/Translate/Render.lean` renders the phase 2 constructs; `docs/render-rules.md` merged; `lean/Golden/Decision.lean`, `Decision/Equiv.lean` and `Decision/Properties.lean` created as exact copies of the plan's data files (`git diff --no-index` showed no difference after step-check; Properties unchanged).
- `lean/Translate/Tests.lean`: a round trip renders Golden/Decision.ast.json to exactly the two committed files, plus unit tests per new construct (11 tests added or updated).
- `make step-test` passed for Translate.Tests, Golden.Decision.Properties, Golden.Decision.Equiv and Acceptance.Tests; all 8 `_correct` theorems are kernel-checked. `make step-check` passed (5 modules, no `sorry`, words). One warning, from `Acceptance/Shapes.lean:25:25`, a file this step does not own.
- Fail-safe: a node no well-typed AST contains renders `Translate.unrenderable` = "(no Lean form for this AST node)", which cannot parse; a test covers six such inputs.

📝 Important notes (decisions the plan left open or the golden file forced; each is written in `docs/render-rules.md`):
- Left-associative chains: a left operand that is a `bin` at the same precedence is not wrapped, because the committed Decision.lean has `totals.approved + totals.escalated + request.amount.val` for (a + b) + c. Right operands and different precedences still wrap.
- A nullable or result inside an `array` is parenthesized.
- If `h` is already in scope, the checked-constructor proof is named `h_`.
- matchResult binders that clash with a name in scope become `on_value` / `on_error`.
- Match, ifNull and matchResult have no inline form in the rules; the one-line form is rendered in parentheses.
- When the receiver of `.tdiv`, `.tmod`, `.getD` or `.val` is not anchored, it is ascribed: `(7 : Int).tdiv k.val`.
- Booleans and and/or/not count as anchored; a cast is never anchored.
- The rendering functions (`typeOf`, `inline`, `statement` and helpers) are now `partial def`; `term`, `calls` and `anchored` stay structural. `Scope` has two new fields with defaults, `params` and `narrowed`. `inlineFields` and `inlineArgs` were orphaned and removed.

🔍 Considerations for next steps:
- Not covered: negative literals as divide operands (`((-k) : Int).tdiv` by construction), deep nesting of a match inside an inline match, an empty union (Lean rejects it loudly), and a union field named like a Semantics identifier such as `encode` (breaks the build loudly; no rule added).
---

---
**Progress Update - Step s9** (2026-12-15)

✅ Completed
- `packages/drt/src/arbitrary.ts`, `generate.ts` and `print-js.ts` cover every version 3 type and construct; tests extended (38 added or updated).
- `make step-test`: 5 files, 56 tests passed, including `semantics.test.ts` (200 programs x 20 runs on node and node22 against Lean, no disagreement, every coverage key non-zero; it checks `result.cases` equals functions x 20, so the Lean comparison ran). `make step-check` passed. Attempt 1 reformatted 5 files and found one type error in `print-js.ts` (the `str` case narrowed to `never`); fixed by reading the value as `unknown`, with a test that rejects a `str` holding a boolean.

📝 Important notes:
- Checked-brand generation does not use `fc.filter`, which would loop forever on an unsatisfiable predicate. It draws 64 candidates (values in [-3,3] mixed with base values) and keeps the first accepted; if none match it throws an error naming the brand.
- Generated programs declare no user brands. `cast` appears only in the schema's exact `nonZero(n)` shape, which gives `NonZero | null`; a test checks every cast has this shape.
- Generated `if` conditions are any boolean expression, and `if` is offered from budget 2 instead of 3. Record fields can also be booleans, arrays of booleans, or nullable int and bool; each program ends with one union `p<i>T<n>` (tag field `tag`, variants v0..v2); parameter, let and result types also cover bool, the union, NonZero, DivisionByZero, `Result<int, DivisionByZero>` and nullable int, bool and NonZero.
- The match printer writes `s.kind === 'line'` with no parentheses around `s`; `divide` prints the plan's form wrapped in parentheses.
- In `print-js.test.ts`, the case that expected `bin div` to be rejected now uses `pow`, because `div` is valid in version 3.

🔍 Considerations for next steps:
- The whole step-test run took 1.87 s, fast for that workload; none of the 56 tests was skipped.
---

---
**Progress Update - Step s10** (2026-12-15)

✅ Completed
- `lean/StatementCheck/Check.lean` checks phase 2 types: `leanType`, `encoder` (bool, nullable, checked and unchecked brands, NonZero, DivisionByZero, result, union) and `structureReason` (union constructors and field types, brand definitional equality, checked-brand predicate built from the AST). Fixtures `StrongerBrand.lean`, `WrongVariantOrder.lean` and `WrongVariantEncoder.lean` created; `StatementCheck/Tests.lean` extended (11 tests added or updated).
- `make step-test` passed for StatementCheck.Tests. `make step-check` passed (5 modules, no `sorry`, words).
- Results: Golden/Decision.ast.json against Golden.Decision gives all 8 proven. StrongerBrand is rejected with the brand structure reason (a control run with the AST predicate `n > 100` reports get proven). WrongVariantOrder is rejected with "constructors square, circle, expected circle, square". WrongVariantEncoder is rejected with "statement differs from the expected statement". Weakened `Cents`, `RequestId` checked only in the AST, and `Cents` checked only in Lean each reject all 8 Decision functions with the exact reason.

📝 Important notes:
- Added in `Tests.lean`: a small boolean-tagged union (`StatementCheck.Tests.Toggle`) with a theorem, covering `true_`/`false_` naming and `.bool` tags.
- `leanType` maps literal and unknown library types to an undeclared constant (`StatementCheck.noLeanType`) instead of Unit; the kernel rejects anything using it and `encoder` throws on a literal.
- New structure-check rules: a union with no variants is rejected, and a union must be in Type with no parameters, indices or universe parameters, and not unsafe.

🔍 Considerations for next steps:
- Not covered by a test (all fail toward rejection or a thrown error): `&&`, `||`, `!` and negative literals in brand predicates; predicates with arithmetic or a variable other than the parameter (these throw); unions with parameters, indices, universe parameters, unsafe or Prop; arrays of unions or brands; Except nested inside a union field.
---

---
**Progress Update - Step s11** (2026-12-15)

✅ Completed
- `examples/golden/src/decision.theorem.ts` is a byte-for-byte copy of the plan's `.txt`. `examples/golden/tests/decision.test.ts` checks the compiled module against `lean/Golden/Decision.ast.json`, the saved Node examples, and `runEndToEnd` (200 runs, seed 1, nodes `node` and `node22`, timeout 600000 ms). `scripts/drt-ci.mjs` lists the decision module and `scripts/drt-ci.test.mjs` expects it.
- Tests were written first and confirmed failing. `make step-test`: 2 files, 9 tests passed (6 added). `make step-check` passed (format, lint, types for examples/golden, words).

📝 Important notes:
- One lint warning remains in the sample, `averageAmount` (rule `repo(no-pass-through-wrapper)`, `decision.theorem.ts:84`), because the step requires an exact copy; changing the sample is the plan owner's call.
- The step did not name the two Node binaries; the implementer found `'node'` and `'node22'` through a temporary type-checker line, since removed.
- `Limits.hard` has type NonZero, so the test imports that type from `@zodac/stdlib` and casts `100000n` to it.
- The division-by-zero error value is assumed to be `{ kind: 'divisionByZero' }`; the test that checks it passes.

🔍 Considerations for next steps:
- The whole step-test run took 541 ms although it includes the 200-case Node-against-Lean run; the test requires at least one case and no disagreements, so the Lean side probably came from an earlier build. A cold run will be much slower.
---

---
**Progress Update - Run (plan as a whole)** (2026-12-15)

✅ Completed
- All eleven steps (s1 to s11) are done, and the gate verdict is green with no failures.
- One repair round happened (`repair-w3-1`): `AstExpr` in `packages/frontend/src/ast.ts` gained new kinds, and the `switch` in `subToAdd` (the simulated frontend bug in `examples/golden/tests/acceptance.test.ts`) did not cover them, so TS2366 fired. The fix changed only that test file: the switch now names every `AstExpr` kind and recurses into every child expression (a bare `default: return e` would have silently weakened the mutation). It has an explicit return type and no default, so a new kind raises TS2366 again. `make step-test` (5 files, 124 tests) and `make step-check` (format, lint, types for examples/golden and packages/frontend, words) passed.
- Gate unexpected files, as the verdict listed them: CONTRIBUTING.md, examples/golden/package.json, examples/golden/tests/acceptance.test.ts, lean/Acceptance/Refactored.ast.json, lean/Acceptance/Shapes.ast.json, lean/Golden/Purchase.ast.json, packages/frontend/package.json, packages/drt/tests/protocol.test.ts, pnpm-lock.yaml, roadmap/decision-log.csv, roadmap/workflows/, roadmap/archive/, and the plan and its `zodac-phase-2.*` data files.

📝 Important notes (acceptance `note` findings, declared deviations):
- S117 and docs: S117 is gone from `packages/frontend/src/diagnostics.ts` and the lint plugin, but `docs/diagnostics.md` still has the S117 row ("Boolean values are not in phase 1.") and its S106 Construct cell still says "a condition that is not a comparison of two bigint values". The doc's header claims its Reason and Rewrite columns are the exact strings DIAGNOSTICS holds, which is no longer true. s3 was told to keep S117 and s6 does not list `docs/diagnostics.md`, so no step owned removing the row; a gap in the plan, not an implementer omission.
- 1000-run check: no step runs 1000 cases. s11's end-to-end test uses 200 runs, and `scripts/drt-ci.mjs` lists the decision module but runs it with whatever `--runs` it is given (the runbook uses 100). The Success Criteria's `zodac drt ... --runs 1000` check is left to a manual post-run step. Run after the workflow: `node packages/cli/src/main.ts drt examples/golden/src/decision.theorem.ts --module Golden.Decision --runs 1000` (seed 1326465070, `node` and `node22`): all eight functions, 1000 cases each, agree.
- s11 lint warning: the byte-exact sample leaves `repo(no-pass-through-wrapper)` on `averageAmount` at line 84. The CONTRIBUTING lint policy says new code adds no warnings, so changing the approved sample or exempting it is the developer's call.
- s7: `packages/lint/src/plugin.d.mts` is unchanged; it declares only `default` and `recommended`, whose shape did not change, so the condition in the step was never triggered.

🔍 Considerations for next steps:
- Remove the S117 row and update the S106 Construct cell in `docs/diagnostics.md`.
- Done after the run: `lake exe check-statements Golden/Decision.ast.json Golden.Decision` first exited 2 with "type class instance expected LT Int". `StatementCheck.Tests` runs `checkModule` inside an elaborated environment, so it could not see that `StatementCheck/Main.lean` imported without `loadExts`, leaving no instances for the brand predicates' `<`. A first fix, `(loadExts := true)`, let an `LT Int` instance in the proof's imports decide what the AST's `<` means, so a stronger brand passed (found by the trusted-base review and reproduced with the real binary). The fix that stands: `predicateProp` names `Int.instLTInt` and `Int.instLEInt` instead of synthesizing them, and `loadExts` is off again. `StatementCheck/Tests.lean` rejects the stronger brand with a hostile `LT Int` in scope, and `packages/cli/tests/cli.test.ts` "verify proves the decision module" runs the executable. All eight functions report proven.
- Run the remaining DRT runs of the Runbook, then the review passes.
- Decide on the `no-pass-through-wrapper` warning in `examples/golden/src/decision.theorem.ts` and its fixture copy `packages/frontend/tests/fixtures/decision.theorem.ts`.
---
**Progress Update - Review and follow-ups** (2026-12-15)

✅ Completed
- Developer decisions: `decide` stays unreserved; `averageAmount` carries an `oxlint-disable-next-line repo/no-pass-through-wrapper` with its reason in all three copies of the sample; S117 is marked retired in `docs/diagnostics.md` and the S106 Construct cell is corrected.
- Runbook: `/simplify` (tag helpers moved to `Ast.Tag.ctorName` and `Ast.variantTag`, `isNonZero`, one integer generator in drt, phase wording out of test titles), Pass 1 `/code-review` at medium, Pass 2 over the trusted base, JavaScript and Lean disagreeing, the value boundary, and generated output. Skipped categories: verdicts (its only change, in the checker's entry point, was reviewed under the trusted base) and adopter material (the sample was written at plan time).
- Fixes from the review, each with a test that failed first: decision 8 (checker builds brand predicates with the core Int order instances, loads no extensions, runs no initializers), decision 9 (subset rejects library type names, Lean keywords, inductive helper names, translator names, arm-binder capture, calls in checked-brand predicates, and `??` on anything but `x` or `x.f`; S103, S104 and S108 no longer mention phases), decision 10 (both codecs reject lone surrogate escapes and duplicate keys), decision 11 (`drt-eval` checks every argument against its parameter type and exits 3 on a mismatch), and checked-brand generation now tries each predicate literal and its neighbours.
- Gate after the fixes: `pnpm lean:build`, `pnpm format:check`, `pnpm typecheck`, `pnpm check:words` clean; `pnpm lint` only the existing warning in `scripts/decision-log.mjs`; `pnpm test` 928 passed; `node scripts/drt-ci.mjs --runs 100 --programs 50 --semantics-runs 5` agrees; `check-statements` proves all eight decision functions.

📝 Closed before phase 3
- Decision 12: Lean's codec renders tab, backspace and form feed as `\t`, `\b`, `\f`, as JavaScript does; shared vectors cover them.
- `drt-eval` answering an unknown function, a wrong argument count or a bad request with an `{"error"}` reply needs no change: `compare.ts` never counts an error as agreement, so such a run already fails as a disagreement.
- The `lake exe drt-eval` relink race: `scripts/lean-prebuild.setup.mjs`, a vitest global setup, builds `drt-eval`, `check-statements` and `translate` once before any test file runs. A failed build is reported, not thrown, so TypeScript-only tests still run while Lean is red.
- `make step-test` can reuse a cached `Codec.Tests` after `packages/codec/tests/vectors.json` changes, because Lake does not track the file the module reads; CI builds fresh. `lake env lean Codec/Tests.lean` rechecks it locally.

📝 Left for phase 3's plan
- Deferred refactors from `/simplify`: narrowing kept outside type objects, one member-access path in the frontend, a stdlib call arity table, memoised `feasible` in the program generator, stopping checked-brand generation at the first match.
---
