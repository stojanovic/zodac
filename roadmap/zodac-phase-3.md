# Zodac phase 3: collections

## Summary

Phase 3 widens the subset to collections: immutable arrays and their combinators, `for…of` loops over `let` accumulators, a stable sort, structural `equals`, and an ordered map keyed by bigint. Every combinator gets one `eval` form and one proven lemma, so code using them proves automatically. A new golden module, the ledger, proves nine functions and four approved business properties. It is the spec's "3. Collections" row; the brief is `roadmap/prep/phase-3-collections.md`.

Every hard part was proven at plan time in a scratch copy of `lean/` (decision 10 of the brief): the new `eval` and its lemmas, the tactic, the ledger's nine equivalence theorems and four properties, the `__` renames and `deriving DecidableEq` across every existing generated file, all using only the approved axioms. The run copies those files from `roadmap/zodac-phase-3.lean/` and builds the TypeScript, the reader, the translator, the checker and DRT around them.

### Current State

- **Subset.** One array operation, `xs.reduce(f, init)`, dispatched by name (`packages/frontend/src/constructs/call.ts:22`). Every other method call is S108 (:26); `for…of` is S103 (`statements.ts:29`), `let` S102 (:65), assignment S109 (`expressions.ts:59–61`). `xs.length` and `xs[i]` fall to the generic S112 (`field.ts:9`, `expressions.ts:71`). `===` on records and arrays is S107 (`comparison.ts:37–39`).
- **Names.** User names match `/^[A-Za-z][A-Za-z0-9]*$/` (`context.ts:34`). The translator generates names with a single `_` (`f_ast`, `table_f`, `f_correct`, `table_f_skip`, `T.field_x`, `T.encode_mk`, `T.encode_<ctor>`, `x_f`, `h_`, `true_`/`false_`, `on_value`/`on_error`), and generated modules `open Semantics`, whose public names are not reserved.
- **`eval`** (`lean/Semantics/Core.lean`): `Value.array`, `Value.record`; the only collection form is `Expr.foldl` (:34), evaluated at :102–105; the only collection lemma is `foldlM_encode` (:221–228). `same` (:56–65) never compares records or arrays.
- **AST JSON** is version 3 (`ast.ts:40`, `Json.lean:288`); `AstType.library` is closed at `NonZero | DivisionByZero` (`ast.ts:10`).
- **DRT** cannot build an array: there is no array literal and folds never produce one (`generate.ts:443`).
- **Carry-in from phase 2** (`roadmap/archive/zodac-phase-2.md`, "Left for phase 3's plan"): narrowing stored as hidden keys on type objects (`typed.ts:53–85`), member access repeated in four places, per-handler arity checks, unmemoised `feasible` (`generate.ts:253–264`), checked-brand generation drawing 64 candidates up front (`arbitrary.ts:71–83`).

### Target State

- **Arrays:** `xs.map(f)`, `xs.filter(f)`, `xs.reduce(f, init)`, `xs.concat(ys)` as methods; `length(xs)`, `elementAt(xs, i)` (`T | null`), `slice(xs, start, end)`, `range(start, end)` from `@zodac/stdlib`, all bigint. Callbacks are inline arrows. Raw `xs.length` and `xs[i]` are S127.
- **Loops:** `for (const x of xs)`, including over `range(a, b)`, whose body only updates `let` accumulators, written as one fold. Several accumulators share a generated record `<function>__loop<N>`.
- **`sortBy(xs, (x) => key)`**, stable by bigint key; **`equals(a, b)`** by type; **`OrderedMap<V>`** with `emptyMap`, `get`, `set`, `remove`, `size`, `entries`.
- **`eval`** gains one form per combinator with one lemma each; generated structures and inductives derive `DecidableEq`.
- **Names:** user names may contain single `_` between letters or digits; every generated name contains `__`; every `@zodac/stdlib` export and public `Semantics` name is reserved.
- **AST JSON version 4**; the codec format does not change.
- **Golden.Ledger:** nine functions proven, four approved properties proven, DRT agrees, checker reports all proven.

## Architecture Overview

The trust chain is unchanged; each link grows by the new constructs.

| Link | Change | Trusted |
| --- | --- | --- |
| `@zodac/stdlib` | 13 new exports, with JavaScript semantics fixed here and matched by `eval` | No: DRT compares it with `eval` |
| Frontend | methods, stdlib calls, S127, loops written as folds, generated loop records, names | No: end-to-end DRT |
| AST JSON v4 | 17 expression kinds, 2 type kinds, a Loops section | Contract |
| Lean reader | decodes v4, computes the `equals` shape, erases to `eval` | No: a wrong erasure fails the equivalence proof or DRT |
| `eval` + lemmas | one `Expr` form per combinator, one `*_encode` lemma each, `IntMap` | **Yes** (proven at plan time) |
| Tactic | collection steps, `equals` through `EqualsEncode` instances | No: kernel-checked |
| Translator | renders v4, `__` names, `deriving DecidableEq` | No: the equivalence theorem |
| Statement checker | `orderedMap` and `entry` in `leanType` and `encoder`; `__` names | **Yes** |
| DRT | generators, printer, Lean argument check for maps | Tested |

The ordered map crosses the codec as a sorted array of `{ key, value }` records, so neither codec changes.

**Known proof limit (accepted):** a callback that case-splits on a value it computes (`elementAt`, `get`, a union `match`) proves automatically only when its combinator is the function's whole result. Such a function compiles and is DRT-tested but not "translation proven"; the workaround is to move the callback body into a function. `Semantics/TacticTests.lean` pins the failing shape so a fix shows up. A function using `emptyMap()` at two different value types cannot be proven either.

## Implementation Plan

### Step s1: Lean foundations: eval, lemmas, tactic, `__` names, `deriving DecidableEq` ✅ COMPLETED (2026-12-17)

Copies the plan-time scratch build. Everything it lands was built and proven together, so it is one step.

```yaml step
id: s1
wave: 1
complexity: complex
class: migrate
dependsOn: []
goal: >
  Carry out the approved trusted-base and generated-name changes (decisions 9, 10, 12 and 13 of this plan,
  signed off with plan-time proofs; do not redesign anything). Each file below becomes an EXACT copy of
  roadmap/zodac-phase-3.lean/<same path>.txt, where <same path> is the file's path under lean/ (for example
  lean/Semantics/Core.lean is a copy of roadmap/zodac-phase-3.lean/Semantics/Core.lean.txt). Read each .txt in
  full and Write the target with exactly its contents; change nothing else and add no file beyond the list. The
  set was built and proven together in a scratch copy of lean/: the new eval forms and lemmas, the tactic,
  every generated name moved to `__` (`f__ast`, `table__f`, `f__correct`, `table__f__skip`, `T.field__x`,
  `T.encode__mk`, `T.encode__<ctor>`, `x__f`, `h__`, `true__`/`false__`, `on__value`/`on__error`) in the
  translator and in every committed generated file, one `deriving DecidableEq` line per generated structure and
  inductive, and three new Semantics test modules. lean/Golden/Ledger* are NOT part of this step. Then verify:
  every listed Lean module must build. If a module fails to build, do not edit it to make it pass: return blocked
  with the exact error, because the scratch build proved this exact set.
files:
  create:
    - lean/Semantics/CollectionTests.lean
    - lean/Semantics/EqualsTests.lean
    - lean/Semantics/TacticTests.lean
  modify:
    - lean/Semantics/Attr.lean
    - lean/Semantics/Core.lean
    - lean/Semantics/Tactic.lean
    - lean/Semantics/Tests.lean
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
    - lean/Translate/Render.lean
    - lean/Translate/Tests.lean
    - lean/StatementCheck/Check.lean
    - lean/StatementCheck/Tests.lean
    - lean/Golden/Purchase.lean
    - lean/Golden/Purchase/Equiv.lean
    - lean/Golden/Decision.lean
    - lean/Golden/Decision/Equiv.lean
    - lean/Acceptance/Refactored.lean
    - lean/Acceptance/Refactored/Equiv.lean
    - lean/Acceptance/Shapes.lean
    - lean/Acceptance/Shapes/Equiv.lean
    - lean/CheckFixtures/ExtraHypothesis.lean
    - lean/CheckFixtures/Literal.lean
    - lean/CheckFixtures/Missing.lean
    - lean/CheckFixtures/StrongerBrand.lean
    - lean/CheckFixtures/SwappedStatement.lean
    - lean/CheckFixtures/UnapprovedAxiom.lean
    - lean/CheckFixtures/UncheckedProof.lean
    - lean/CheckFixtures/WrongEncoder.lean
    - lean/CheckFixtures/WrongVariantEncoder.lean
    - lean/CheckFixtures/WrongVariantOrder.lean
tests:
  - lean/Semantics/Tests.lean
  - lean/Semantics/CollectionTests.lean
  - lean/Semantics/EqualsTests.lean
  - lean/Semantics/TacticTests.lean
  - lean/Golden/Purchase/Properties.lean
  - lean/Golden/Decision/Properties.lean
  - lean/Acceptance/Refactored/Properties.lean
  - lean/Acceptance/Shapes/Equiv.lean
  - lean/Ast/Tests.lean
  - lean/Translate/Tests.lean
  - lean/StatementCheck/Tests.lean
  - lean/Drt/Tests.lean
  - lean/Codec/Tests.lean
context:
  read:
    - roadmap/zodac-phase-3.lean/Semantics/Attr.lean.txt
    - roadmap/zodac-phase-3.lean/Semantics/Core.lean.txt
    - roadmap/zodac-phase-3.lean/Semantics/Tactic.lean.txt
    - roadmap/zodac-phase-3.lean/Semantics/Tests.lean.txt
    - roadmap/zodac-phase-3.lean/Semantics/CollectionTests.lean.txt
    - roadmap/zodac-phase-3.lean/Semantics/EqualsTests.lean.txt
    - roadmap/zodac-phase-3.lean/Semantics/TacticTests.lean.txt
    - roadmap/zodac-phase-3.lean/Ast/Json.lean.txt
    - roadmap/zodac-phase-3.lean/Ast/Tests.lean.txt
    - roadmap/zodac-phase-3.lean/Translate/Render.lean.txt
    - roadmap/zodac-phase-3.lean/Translate/Tests.lean.txt
    - roadmap/zodac-phase-3.lean/StatementCheck/Check.lean.txt
    - roadmap/zodac-phase-3.lean/StatementCheck/Tests.lean.txt
    - roadmap/zodac-phase-3.lean/Golden/Purchase.lean.txt
    - roadmap/zodac-phase-3.lean/Golden/Purchase/Equiv.lean.txt
    - roadmap/zodac-phase-3.lean/Golden/Decision.lean.txt
    - roadmap/zodac-phase-3.lean/Golden/Decision/Equiv.lean.txt
    - roadmap/zodac-phase-3.lean/Acceptance/Refactored.lean.txt
    - roadmap/zodac-phase-3.lean/Acceptance/Refactored/Equiv.lean.txt
    - roadmap/zodac-phase-3.lean/Acceptance/Shapes.lean.txt
    - roadmap/zodac-phase-3.lean/Acceptance/Shapes/Equiv.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/ExtraHypothesis.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/Literal.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/Missing.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/StrongerBrand.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/SwappedStatement.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/UnapprovedAxiom.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/UncheckedProof.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/WrongEncoder.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/WrongVariantEncoder.lean.txt
    - roadmap/zodac-phase-3.lean/CheckFixtures/WrongVariantOrder.lean.txt
  patterns: "Each target is a byte-for-byte copy of its .txt; nothing is edited by hand."
```

### Step s2: Frontend carry-in refactors: narrowing, member access, arity table ✅ COMPLETED (2026-12-17)

Behaviour-preserving cleanups phase 2 deferred, landed before phase 3 builds on the same code.

```yaml step
id: s2
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: >
  Three behaviour-preserving refactors of packages/frontend; every existing test keeps passing unchanged and no
  AST output changes (tests/compile.test.ts and tests/decision.test.ts compare it byte for byte). (1) Narrowing
  out of the type objects: today a narrowed union or Result is a type object with hidden `variant` / `ok` keys
  (src/typed.ts:53–85: `Narrowed`, `valueType`, `narrowed`, `variantOf`, `okOf`; `sameType` :96–98 compares JSON
  after `valueType`). Add a `narrowings: ReadonlyMap<string, { readonly variant: string | boolean } | { readonly ok:
  boolean }>` to `Site` (src/context.ts:10) beside `scope`, REQUIRED, so a site that forgets it fails the type
  check rather than silently losing a narrowing. Child sites are rebuilt as `{ ctx, scope }` or
  `{ ctx, scope, expected }` in several places that must now pass `narrowings` on (or spread the parent site):
  src/constructs/arithmetic.ts:15,16,24, logical.ts:8,9,16, conditional.ts:34–35, record.ts:63, brand.ts:46,47,60,
  union.ts:78–79, call.ts:17,27, fold.ts:25 and src/statements.ts:41,47,62,73; each function body's starting
  site is built in src/functions.ts (give it an empty map). Write narrowings where narrowing happens
  (src/constructs/union.ts:24, src/constructs/result.ts:37), read it where `variantOf`/`okOf` are read today
  (union.ts:33,84; result.ts:34,49; context.ts:55–69 `boundFields`), and make every type in `scope` a plain
  AstType. Then delete `Narrowed`, `narrowed`, `variantOf` and `okOf`, make `sameType` a structural comparison
  of plain AstTypes (no JSON), and drop the `valueType` calls that only stripped the keys (src/statements.ts:74,
  src/constructs/fold.ts:20, nullable.ts:42, literal.ts:24, comparison.ts:33) or keep `valueType` only if
  another use remains. (2) One member-access path: `compileMember` (src/expressions.ts:96–101), `subjectOf` and
  `compileVariantField` (union.ts:28–38, 77–93), `okTest` and `compileResultField` (result.ts:27–54) and
  `compileField` (src/constructs/field.ts:5–16) each re-derive "an identifier receiver with no `?.`, looked up
  in scope"; make one helper in context.ts return that variable's name, its type and its narrowing, and have
  every one of them use it. (3) Arity column: `LIBRARY` (src/constructs/call.ts:8–14) becomes a map from name
  to `{ arity, compile }`, checked once in call.ts with the same S112 at the call node the handlers report
  today; remove the per-handler checks (src/constructs/division.ts:22–23, 32–33; result.ts:19–20). Add tests in
  tests/subset.test.ts only where a refactor could change behaviour unnoticed: a narrowed variable copied into
  a `const` keeps the plain type; narrowings nest (a test on another variable inside a narrowed branch); a
  narrowing reaches field reads inside arithmetic, `&&`/`||`, record fields, casts, a nested `?:` and a reduce
  callback; `(s).r` still takes the plain record-field path; `s?.kind` is not a tag test; a call to `ok`, `err`,
  `divide`, `remainder` or `nonZero` with zero arguments or one too many is S112 at the call node.
files:
  modify:
    - packages/frontend/src/typed.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/src/statements.ts
    - packages/frontend/src/constructs/union.ts
    - packages/frontend/src/constructs/result.ts
    - packages/frontend/src/constructs/field.ts
    - packages/frontend/src/constructs/call.ts
    - packages/frontend/src/constructs/division.ts
    - packages/frontend/src/constructs/fold.ts
    - packages/frontend/src/constructs/nullable.ts
    - packages/frontend/src/constructs/literal.ts
    - packages/frontend/src/constructs/comparison.ts
    - packages/frontend/src/constructs/arithmetic.ts
    - packages/frontend/src/constructs/logical.ts
    - packages/frontend/src/constructs/conditional.ts
    - packages/frontend/src/constructs/record.ts
    - packages/frontend/src/constructs/brand.ts
    - packages/frontend/src/functions.ts
    - packages/frontend/tests/subset.test.ts
tests:
  - packages/frontend/tests/subset.test.ts
  - packages/frontend/tests/compile.test.ts
  - packages/frontend/tests/decision.test.ts
  - packages/frontend/tests/types.test.ts
  - packages/frontend/tests/expected-types.test.ts
  - packages/frontend/tests/diagnostics.test.ts
context:
  read:
    - packages/frontend/src/typed.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/src/statements.ts
    - packages/frontend/src/constructs/union.ts
    - packages/frontend/src/constructs/result.ts
    - packages/frontend/src/constructs/field.ts
    - packages/frontend/src/constructs/call.ts
    - packages/frontend/src/constructs/division.ts
    - packages/frontend/src/constructs/fold.ts
    - packages/frontend/src/constructs/nullable.ts
    - packages/frontend/src/constructs/literal.ts
    - packages/frontend/src/constructs/comparison.ts
    - packages/frontend/src/constructs/arithmetic.ts
    - packages/frontend/src/constructs/logical.ts
    - packages/frontend/src/constructs/conditional.ts
    - packages/frontend/src/constructs/record.ts
    - packages/frontend/src/constructs/brand.ts
    - packages/frontend/src/constructs/name.ts
    - packages/frontend/src/functions.ts
    - packages/frontend/src/ast.ts
    - packages/frontend/tests/subset.test.ts
  patterns: "Site in context.ts already carries scope and expected; narrowings sits beside them and is extended the way scope is (a new Map per narrowed branch)."
```

### Step s3: DRT carry-in refactors: memoised `feasible`, first-match brand generation ✅ COMPLETED (2026-12-17)

```yaml step
id: s3
wave: 1
complexity: standard
class: undo
dependsOn: []
goal: >
  Two refactors in packages/drt. (1) `feasible` (src/generate.ts:253–264) recurses through `variants`,
  `coalescible`, `readable` and `callable` (:267–293) and is called again from `choices` (:361, 400, 414–415,
  422, 441, 443, 455) with no memo. Memoise it per generated program: key on the site's scope and reads (by
  identity of the arrays `bind`, `narrowed` and `nonNull` (:295–309) create, or a string of their contents), the
  type (its JSON) and the budget. For a given seed the generated programs must stay exactly the same: add a test
  in tests/generate.test.ts that generates 50 programs with seed 1 twice and compares them, and run the existing
  tests unchanged. (2) Checked-brand generation (src/arbitrary.ts:71–83, `brandFor`) draws all 64 candidates up
  front (`fc.array(candidates, { minLength: 64, maxLength: 64 })` at :78, then `.find` at :79). Draw candidates
  one at a time with a bounded retry (at most the existing constant at :14) so a satisfying candidate stops the
  search; keep every candidate source (the [-3, 3] values, the base generator, each predicate literal and its
  neighbours) and keep the loud error when no candidate satisfies (tests/arbitrary.test.ts:215 must still pass).
  Values must still satisfy the predicate; the existing boundary tests must still pass.
files:
  modify:
    - packages/drt/src/generate.ts
    - packages/drt/src/arbitrary.ts
    - packages/drt/tests/generate.test.ts
    - packages/drt/tests/arbitrary.test.ts
tests:
  - packages/drt/tests/generate.test.ts
  - packages/drt/tests/arbitrary.test.ts
  - packages/drt/tests/semantics.test.ts
context:
  read:
    - packages/drt/src/generate.ts
    - packages/drt/src/arbitrary.ts
    - packages/drt/tests/generate.test.ts
    - packages/drt/tests/arbitrary.test.ts
  patterns: "generate.ts keeps the invariant that a feasible type never leaves choices empty; the memo must return the same answer feasible computes."
```

### Step s4: The standard library's collection functions ✅ COMPLETED (2026-12-17)

```yaml step
id: s4
wave: 1
complexity: standard
class: migrate
dependsOn: []
goal: >
  packages/stdlib/src/index.ts becomes an exact copy of roadmap/zodac-phase-3.stdlib.ts.txt (decisions 1–6 of
  this plan; it passed tsc --strict at plan time and its semantics are the ones eval implements). Update the
  `description` in packages/stdlib/package.json to name the collection functions. packages/stdlib/tests/index.test.ts:
  keep every existing test and add one per new export with these exact results (each confirmed in Node 22 at plan
  time): length([10n,20n,30n]) is 3n; elementAt(xs, -1n) and elementAt(xs, 3n) are null, elementAt(xs, 0n) is 10n,
  elementAt(xs, 2n) is 30n, for xs = [10n,20n,30n]; slice(xs, -5n, 2n) is [10n,20n], slice(xs, 1n, 99n) is
  [20n,30n], slice(xs, 2n, 1n) is [], slice(xs, -1n, 3n) is [10n,20n,30n]; range(3n,3n) and range(5n,2n) are [],
  range(-2n, 2n) is [-2n,-1n,0n,1n]; sortBy of four records with keys 2n,1n,2n,1n and ids 1–4 gives ids 2,4,1,3
  (stable); set into emptyMap() with keys 5n, 1n, 3n gives keys 1n,3n,5n in order; set on an existing key
  replaces its value; remove of a missing key leaves the map equal; get of a present key returns its value and of
  a missing key null; size is the entry count as bigint; entries returns the entries in key order; equals is true
  for two records with the same fields written in different key order, false for arrays of different length, and
  true for equal nested arrays of records. Add a test that every export's name is a plain identifier the subset
  could import: no `_` at either end and no `__`.
files:
  modify:
    - packages/stdlib/src/index.ts
    - packages/stdlib/package.json
    - packages/stdlib/tests/index.test.ts
tests:
  - packages/stdlib/tests/index.test.ts
context:
  read:
    - roadmap/zodac-phase-3.stdlib.ts.txt
    - packages/stdlib/src/index.ts
    - packages/stdlib/package.json
    - packages/stdlib/tests/index.test.ts
  patterns: "The existing tests in tests/index.test.ts (Result, nonZero, divide) are the style to follow."
```

### Step s5: Frontend: AST version 4 types and kinds, names, diagnostics ✅ COMPLETED (2026-12-17)

The contract every later step builds on. It also moves the four committed AST JSON files and the DRT generator's version line to 4 in the same change, so frontend and goldens stay in step. The Lean tests that read AST JSON are red from here until s6, and the lint test is red until s8; no wave check runs in between.

```yaml step
id: s5
wave: 2
complexity: complex
class: migrate
dependsOn: [s2, s4]
goal: >
  Move the frontend's contract to AST JSON version 4 as roadmap/zodac-phase-3.ast-schema.md specifies, without
  compiling any new expression yet (later steps do). (a) src/ast.ts: `version: 4` (:40); AstType gains
  `{ kind: 'orderedMap'; value: AstType }` and `{ kind: 'entry'; value: AstType }`; AstExpr gains the 17 kinds of
  the schema's table with exactly those keys (map, filter, concat, length, elementAt, slice, range, sortBy, equals,
  emptyMap, get, set, remove, size, entries). src/typed.ts: a `Typed` node per new kind and `toAst` writing the
  schema's key order. src/compile.ts: write version 4 (:73); STDLIB_NAMES (:76) gains every new
  roadmap/zodac-phase-3.stdlib.ts.txt export (length, elementAt, slice, range, sortBy, equals, Entry, OrderedMap,
  emptyMap, get, set, remove, size, entries). src/types.ts `libraryType` (:161–170): `OrderedMap<V>` is
  `orderedMap`, `Entry<V>` is `entry`; a nullable V in either is S112 (schema, "value is never nullable").
  packages/drt/src/generate.ts:77 writes version 4, and packages/drt/tests/generate.test.ts:448–456 expects it.
  lean/Golden/Purchase.ast.json, lean/Golden/Decision.ast.json,
  lean/Acceptance/Refactored.ast.json and lean/Acceptance/Shapes.ast.json: change only `"version": 3` to
  `"version": 4`. (b) Names: src/context.ts:34 `NAME` becomes /^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/;
  RESERVED_NAMES (src/diagnostics.ts:108) gains every STDLIB_NAMES entry and every name in the `names` array of
  roadmap/zodac-phase-3.semantics-names.json. Create packages/frontend/src/semantics-names.json holding exactly
  that `names` array (a later Lean test compares it with the built environment) and have diagnostics.ts read it
  (readFileSync on a URL relative to import.meta.url) instead of inlining the list. tests/fixtures/subset-tour.theorem.ts
  declares a field `length` (:8, read at :38), now reserved: rename it to `distance` in both places and update
  whatever tests/compile.test.ts and tests/typescript-versions.test.ts pin about it. (c) Diagnostics, texts exact from
  roadmap/zodac-phase-3.diagnostics.json: reworded S102, S103, S109, S112, S116 and new S127 in src/diagnostics.ts;
  the same rows in docs/diagnostics.md (Reason and Rewrite equal DIAGNOSTICS; S127's Construct is "array length
  or index access: xs.length, xs[i]"). tests/diagnostics.test.ts: the code list (:5) gains S127; the pinned S112
  reason (:55) follows; add tests that every STDLIB_NAMES entry and every semantics name is reserved, that no
  STDLIB_NAMES entry is in the Lean keyword part of RESERVED_NAMES, that STDLIB_NAMES equals the stdlib package's
  exports (read packages/stdlib/src/index.ts), and that `month_totals` and `v2_rate` are names while `_x`, `x_`
  and `a__b` are S116 (in tests/subset.test.ts). (d) docs/ast-schema.md: apply roadmap/zodac-phase-3.ast-schema.md
  section by section as it instructs. tests/types.test.ts: OrderedMap<bigint> and Entry<bigint> become the new
  type kinds; OrderedMap<bigint | null> is S112.
files:
  create:
    - packages/frontend/src/semantics-names.json
  modify:
    - packages/frontend/src/ast.ts
    - packages/frontend/src/typed.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/types.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/tests/diagnostics.test.ts
    - packages/frontend/tests/types.test.ts
    - packages/frontend/tests/subset.test.ts
    - packages/frontend/tests/compile.test.ts
    - packages/frontend/tests/typescript-versions.test.ts
    - packages/frontend/tests/fixtures/subset-tour.theorem.ts
    - packages/drt/src/generate.ts
    - packages/drt/tests/generate.test.ts
    - lean/Golden/Purchase.ast.json
    - lean/Golden/Decision.ast.json
    - lean/Acceptance/Refactored.ast.json
    - lean/Acceptance/Shapes.ast.json
    - docs/ast-schema.md
    - docs/diagnostics.md
tests:
  - packages/frontend/tests/diagnostics.test.ts
  - packages/frontend/tests/types.test.ts
  - packages/frontend/tests/subset.test.ts
  - packages/frontend/tests/compile.test.ts
  - packages/frontend/tests/decision.test.ts
  - packages/frontend/tests/typescript-versions.test.ts
  - packages/drt/tests/generate.test.ts
context:
  read:
    - roadmap/zodac-phase-3.ast-schema.md
    - roadmap/zodac-phase-3.diagnostics.json
    - roadmap/zodac-phase-3.semantics-names.json
    - roadmap/zodac-phase-3.stdlib.ts.txt
    - docs/ast-schema.md
    - docs/diagnostics.md
    - packages/frontend/src/ast.ts
    - packages/frontend/src/typed.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/types.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/tests/diagnostics.test.ts
    - packages/frontend/tests/types.test.ts
    - packages/frontend/tests/compile.test.ts
    - packages/frontend/tests/typescript-versions.test.ts
    - packages/frontend/tests/fixtures/subset-tour.theorem.ts
    - packages/drt/src/generate.ts
  patterns: "Phase 2's version 3 types and kinds in ast.ts and typed.ts are the shape to extend; types.ts libraryType already maps Result, NonZero and DivisionByZero."
```

### Step s6: Lean reads AST JSON version 4 ✅ COMPLETED (2026-12-17)

```yaml step
id: s6
wave: 3
complexity: complex
class: migrate
dependsOn: [s1, s5]
goal: >
  lean/Ast/Json.lean reads version 4 exactly as roadmap/zodac-phase-3.ast-schema.md specifies (decision 11). `Ty`
  gains `orderedMap (value : Ty)` and `entry (value : Ty)`; `Ast.Expr` gains the 17 new kinds with their keys;
  `Expr.erase` follows the schema's E column onto the Semantics.Expr constructors s1 added (read their exact names
  and arguments in lean/Semantics/Core.lean); `equals` carries its `type`, and the reader computes the Shape from
  it and the module's declarations by the schema's shape table (a union's tag value is `.str` or `.bool`; Result
  and DivisionByZero and orderedMap/entry as listed). `Module.fromJson?` accepts only version 4 (:288; message
  `unsupported AST version <n>`). Names: accept /^[A-Za-z][A-Za-z0-9]*(__?[A-Za-z0-9]+)*$/ where the reader
  checks names. Create lean/Golden/Ledger.ast.json as an exact copy of roadmap/zodac-phase-3.ledger.ast.json.
  lean/Ast/Tests.lean: existing checks pass on the version 4 files; add a check that every function of
  Golden/Ledger.ast.json decodes and that `toString (repr (toFunDecl f).body)` equals the `repr` of the body
  written on the `body :=` line of the same function's `<name>__ast` in roadmap/zodac-phase-3.lean/Golden/Ledger.lean.txt
  (the scratch build proved those are the erasure of this JSON); and decode errors for version 3, an unknown type
  kind and an unknown expression kind. Keep the rest of lean/ compiling: lean/Translate/Render.lean,
  lean/StatementCheck/Check.lean and lean/Drt/Check.lean match on `Ast.Ty` and `Ast.Expr`; give each new
  constructor a placeholder there that fails closed (Render: the existing `unrenderable` text; Check: the
  existing undeclared `noLeanType` constant for leanType and a thrown "collection type not checked yet" in
  encoder; Drt/Check: reject with "collection type not checked yet"). The translator, DRT and checker steps
  replace them. Every existing Lean test that reads AST JSON passes again.
files:
  create:
    - lean/Golden/Ledger.ast.json
  modify:
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
    - lean/Translate/Render.lean
    - lean/StatementCheck/Check.lean
    - lean/Drt/Check.lean
tests:
  - lean/Ast/Tests.lean
  - lean/Translate/Tests.lean
  - lean/StatementCheck/Tests.lean
  - lean/Acceptance/Tests.lean
  - lean/Drt/Tests.lean
context:
  read:
    - roadmap/zodac-phase-3.ast-schema.md
    - roadmap/zodac-phase-3.ledger.ast.json
    - roadmap/zodac-phase-3.lean/Golden/Ledger.lean.txt
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
    - lean/Semantics/Core.lean
    - lean/Translate/Render.lean
    - lean/StatementCheck/Check.lean
    - lean/Drt/Check.lean
  patterns: "Ast/Json.lean decodes version 3 with exact error texts and erases its typed Expr (divide, ifNull and coalesce erase onto core forms); extend both the same way."
```

### Step s7: Frontend: collection expressions ✅ COMPLETED (2026-12-17)

```yaml step
id: s7
wave: 3
complexity: complex
class: migrate
dependsOn: [s5]
goal: >
  Compile the collection expressions to the version 4 nodes s5 declared (roadmap/zodac-phase-3.ast-schema.md;
  decisions 1–5, 8 and 11). Methods: src/constructs/call.ts:22 dispatches `.reduce` by name today; make it a
  method table keyed by name for `reduce`, `map`, `filter` and `concat`, where the receiver must be an array (else
  S108, as fold.ts:15 does). `map` and `filter` take exactly one inline arrow with one plain parameter (reuse
  `foldCallback`/`plainName`, src/constructs/fold.ts:31–41, generalised to one parameter); `filter`'s body must be
  bool (S106 otherwise); `concat` takes one array of the same element type. Standard library calls, registered in
  the arity table s2 made (each only when imported, as today): length(xs) int; elementAt(xs, i) nullable element,
  S112 when the element type is nullable; slice(xs, s, e) and range(s, e) with int bounds; sortBy(xs, (x) => key)
  with an int key and an inline arrow; equals(a, b) with both operands of the same type (S112 otherwise) and its
  `type` set to that type; emptyMap() whose `value` comes from the expected type (S105-style rejection if there
  is none: use S112); get(m, k) nullable value; set(m, k, v); remove(m, k); size(m) int; entries(m) array of
  entry. A field read on an `entry` of `key` or `value` is a plain `field` node. S127 at the node for `xs.length`
  on an array and for any `xs[i]` element access (src/expressions.ts:36–49 has no ElementAccessExpression entry;
  `.length` goes through the member path s2 made). `===`/`!==` on records and arrays stay S107. Callbacks may call
  earlier functions; a callback that is not an inline arrow is S108. tests/subset.test.ts: one accepted case per
  construct checking its AST node and key order, and the rejections (S108 non-array receiver and non-arrow
  callback, S106 non-bool filter, S112 mismatched equals and nullable elementAt, S127 at the right line and
  column for `.length` and `xs[i]`). The S103 test at tests/subset.test.ts:50–52 still passes (loops are a later step).
files:
  create:
    - packages/frontend/src/constructs/collections.ts
    - packages/frontend/src/constructs/ordered-map.ts
  modify:
    - packages/frontend/src/constructs/call.ts
    - packages/frontend/src/constructs/fold.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/tests/subset.test.ts
tests:
  - packages/frontend/tests/subset.test.ts
  - packages/frontend/tests/compile.test.ts
  - packages/frontend/tests/decision.test.ts
context:
  read:
    - roadmap/zodac-phase-3.ast-schema.md
    - roadmap/zodac-phase-3.stdlib.ts.txt
    - packages/stdlib/src/index.ts
    - packages/frontend/src/ast.ts
    - packages/frontend/src/typed.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/src/constructs/call.ts
    - packages/frontend/src/constructs/fold.ts
    - packages/frontend/src/constructs/division.ts
    - packages/frontend/tests/subset.test.ts
  patterns: "constructs/fold.ts (callback shape, binder declaration, element type, expected type into the body) is the template for map, filter and sortBy; division.ts shows a stdlib call handler."
```

### Step s8: The lint plugin follows the collections subset ✅ COMPLETED (2026-12-17)

```yaml step
id: s8
wave: 3
complexity: standard
class: repair
dependsOn: [s5]
goal: >
  packages/lint/src/plugin.mjs follows the phase 3 subset (decisions 11 and 14). The DIAGNOSTICS copy (:1–26)
  takes the S102, S103, S109, S112 and S116 texts and the new S127 from packages/frontend/src/diagnostics.ts (the
  test at tests/plugin.test.ts:9,48 compares them). New rule `no-length-index` (S127): a `.length` member read and
  any computed member access `x[i]`. `no-let` (:50–54), `no-loops` (:55–61) and `no-assignment` (:80) accept the
  loop accumulator pattern, which needs no types: a `let` declared directly in a function body and assigned only
  inside the bodies of `for (const x of …)` loops of that same function, with `=`, `+=`, `-=` or `*=`; a
  `for…of` whose body contains no `return`, `break`, `continue` or nested loop. Everything else they reported
  still reports. Update src/plugin.d.mts if an export changes. tests/plugin.test.ts: the sample theorem file and
  its expected list change to match (oxlint and ESLint must report the same list), plus a sample with a
  two-accumulator loop over range(), `xs.map(...)`, `filter`, `concat`, `length(xs)` and `elementAt(xs, i)` that
  both accept with no report, and one with `xs.length`, `xs[0]`, a `return` inside a loop and a `let` assigned
  outside a loop that report S127, S127, S103 and S109/S102.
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
  patterns: "Each rule is built with the existing rule(code, visitors) helper."
```

### Step s9: The translator renders version 4, and the ledger module's Lean ✅ COMPLETED (2026-12-17)

```yaml step
id: s9
wave: 4
complexity: complex
class: repair
dependsOn: [s6]
goal: >
  Implement roadmap/zodac-phase-3.render-rules.md in lean/Translate/Render.lean, replacing s6's placeholders: the
  `orderedMap` and `entry` types, every new inline form (map, filter, concat, length/size, elementAt, slice, range,
  sortBy, equals as `decide (l = r)`, emptyMap, get/set/remove, entries, entry field reads as `.1`/`.2`), the
  AST terms, the `calls` traversal of every new node, and the equivalence file's additions (the hints the rules
  list, such as `Semantics.encode_emptyMap (V := v)` and `← T.encode__mk` for a loop record). Merge
  roadmap/zodac-phase-3.render-rules.md into docs/render-rules.md as it instructs, including the Generated names
  table and the known proof limit with its workaround. Create lean/Golden/Ledger.lean,
  lean/Golden/Ledger/Equiv.lean and lean/Golden/Ledger/Properties.lean as exact copies of
  roadmap/zodac-phase-3.lean/Golden/Ledger.lean.txt, Golden/Ledger/Equiv.lean.txt and
  Golden/Ledger/Properties.lean.txt (built and proven at plan time; the four properties are approved, decision 7:
  never change a statement). lean/Translate/Tests.lean: `renderDefs` and `renderEquiv` of Golden/Ledger.ast.json
  with module name `Golden.Ledger` equal the two committed files byte for byte, like the existing Purchase and
  Decision round trips (lean/Translate/Tests.lean:25–37); plus a unit test per new form. The Purchase, Decision,
  Refactored and Shapes round trips keep passing unchanged. If the rendering cannot reproduce a committed file
  exactly, return blocked with the first differing line rather than editing the committed file.
files:
  create:
    - lean/Golden/Ledger.lean
    - lean/Golden/Ledger/Equiv.lean
    - lean/Golden/Ledger/Properties.lean
  modify:
    - lean/Translate/Render.lean
    - lean/Translate/Tests.lean
    - docs/render-rules.md
tests:
  - lean/Translate/Tests.lean
  - lean/Golden/Ledger/Equiv.lean
  - lean/Golden/Ledger/Properties.lean
  - lean/Acceptance/Tests.lean
context:
  read:
    - roadmap/zodac-phase-3.render-rules.md
    - roadmap/zodac-phase-3.ledger.ast.json
    - roadmap/zodac-phase-3.lean/Golden/Ledger.lean.txt
    - roadmap/zodac-phase-3.lean/Golden/Ledger/Equiv.lean.txt
    - roadmap/zodac-phase-3.lean/Golden/Ledger/Properties.lean.txt
    - docs/render-rules.md
    - lean/Translate/Render.lean
    - lean/Translate/Tests.lean
    - lean/Ast/Json.lean
    - lean/Semantics/Core.lean
    - lean/Golden/Decision.lean
  patterns: "Render.lean already types every expression (typeOf, anchored, wrap) and renders folds, type blocks and theorems; the new forms extend those same functions."
```

### Step s10: Lean's DRT argument check for maps and entries ✅ COMPLETED (2026-12-17)

```yaml step
id: s10
wave: 4
complexity: complex
class: migrate
dependsOn: [s6]
goal: >
  lean/Drt/Check.lean `conforms` (:50–98), replacing s6's placeholder (decision 5): an `orderedMap v` argument is
  an array of records each with exactly the keys `key` (an int) and `value` (conforming to `v`), with keys
  strictly increasing (a repeated or out-of-order key is rejected with a message naming the index); an `entry v`
  is one such record. lean/Drt/Tests.lean: accepted shapes for every ledger function's parameters from
  Golden/Ledger.ast.json (requests arrays, counts, an empty map is not a parameter there, so also accept the
  empty array and a three-entry map for a module built in the test with an orderedMap parameter), and rejections
  for an unsorted map, a repeated key, a missing `value`, an extra key, a non-int key and a value of the wrong
  type, each with its exact message, in the style of the existing rejection tests.
files:
  modify:
    - lean/Drt/Check.lean
    - lean/Drt/Tests.lean
tests:
  - lean/Drt/Tests.lean
context:
  read:
    - lean/Drt/Check.lean
    - lean/Drt/Tests.lean
    - lean/Drt/Eval.lean
    - lean/Ast/Json.lean
    - lean/Golden/Ledger.ast.json
  patterns: "conforms already checks arrays element by element and records by key set (fieldsConform); the map case is an array case with a key order check."
```

### Step s11: Frontend: `for…of` loops, and the ledger AST ✅ COMPLETED (2026-12-17)

```yaml step
id: s11
wave: 4
complexity: complex
class: migrate
dependsOn: [s7]
goal: >
  Compile `for (const x of xs)` loops exactly as roadmap/zodac-phase-3.ast-schema.md's Loops section specifies
  (decisions 3, 4, 8 and 12). src/statements.ts: STATEMENTS (:19–24) gains a ForOf handler and STATEMENT_CODES
  (:26–34) stops mapping ForOf to S103 (while, do, C-style for and for…in stay S103). `let` (S102 at :65 today)
  is allowed only when a later `for…of` in the same function assigns it; the loop body may assign only that
  loop's accumulators (S109 otherwise) with =, +=, -=, *=; `return`, `break`, `continue` and a nested loop inside
  a loop are S103; a name shadowing an accumulator is S116. One accumulator: `let a = fold(...)` of its own type.
  Several: append a record declaration `<function>__loop<N>` with fields `<a>__loop<N>` to the module's `types`
  after the source's types, in function then loop order (src/compile.ts builds `types`), the fold over it with
  state `loop<N>__state`, then one `let` per accumulator reading its field. The body follows the schema's rules
  for assignments, `const`, `if` (the rest of the body written into both branches) and nullable narrowing.
  tests/subset.test.ts: the S103 test at :50–52 becomes "return inside a loop is S103"; add cases for one and two
  accumulators (exact AST including the generated record), a loop over range(), each rejection with its position.
  Create tests/fixtures/ledger.theorem.ts as an exact copy of roadmap/zodac-phase-3.ledger.theorem.ts.txt and
  tests/ledger.test.ts: compileFile of it (source root: the fixture's directory, so `source` is
  `ledger.theorem.ts`) equals roadmap/zodac-phase-3.ledger.ast.json parsed, except for `source`. If it differs,
  fix the frontend, never the JSON; if the JSON itself looks wrong, return blocked with the diff.
files:
  create:
    - packages/frontend/src/constructs/loop.ts
    - packages/frontend/tests/fixtures/ledger.theorem.ts
    - packages/frontend/tests/ledger.test.ts
  modify:
    - packages/frontend/src/statements.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/tests/subset.test.ts
    - packages/frontend/tests/compile.test.ts
tests:
  - packages/frontend/tests/subset.test.ts
  - packages/frontend/tests/ledger.test.ts
  - packages/frontend/tests/decision.test.ts
  - packages/frontend/tests/compile.test.ts
context:
  read:
    - roadmap/zodac-phase-3.ast-schema.md
    - roadmap/zodac-phase-3.ledger.theorem.ts.txt
    - roadmap/zodac-phase-3.ledger.ast.json
    - packages/frontend/src/statements.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/context.ts
    - packages/frontend/src/typed.ts
    - packages/frontend/src/constructs/fold.ts
    - packages/frontend/src/constructs/collections.ts
    - packages/frontend/tests/subset.test.ts
    - packages/frontend/tests/decision.test.ts
  patterns: "compileConst (statements.ts:61–79) already declares let bindings; decision.test.ts is the shape of ledger.test.ts."
```

### Step s12: DRT generators, printer and inputs for collections ✅ COMPLETED (2026-12-17)

```yaml step
id: s12
wave: 4
complexity: complex
class: migrate
dependsOn: [s3, s6]
goal: >
  packages/drt covers the version 4 subset. src/arbitrary.ts: `orderedMap v` generates an array of 0–8
  `{ key, value }` records with strictly increasing distinct bigint keys; `entry v` one such record. src/generate.ts:
  the program generator produces every new kind (map, filter, concat, length, elementAt, slice, range, sortBy,
  equals on int, bool, record and array types, emptyMap, get, set, remove, size, entries) under its feasible/choices
  discipline; the new array producers are the generator's first, so `feasible` and `choices` gain array cases and
  a fold may now produce an array; `KINDS` (:37–62), `coverage()` keys (:84–105) and `children()` (:107–151) gain
  each kind. Loops do not exist in the AST, so nothing loop-specific is generated. src/print-js.ts prints each new
  kind as plain JavaScript with eval's meaning and no import (generated programs are written without imports,
  src/semantics.ts:35–38): `map`/`filter`/`concat` as array methods; `length` as `BigInt(xs.length)`; `elementAt`,
  `slice`, `range`, `sortBy`, `equals` and the map functions as inline expressions with exactly the semantics of
  roadmap/zodac-phase-3.stdlib.ts.txt (bounds clamped, no negative-from-end, stable sort, key-sorted maps).
  Tests: tests/arbitrary.test.ts (maps have sorted unique keys), tests/generate.test.ts (key lists :29, :50–51
  and every new kind appears in 200 programs), tests/print-js.test.ts (each new kind prints to exact text and
  computes what eval computes), and tests/semantics.test.ts (200 programs, 20 runs, seed 1, both Node binaries
  against Lean) finds no disagreement with every coverage key non-zero (:24–35). A disagreement is a real
  difference between eval and Node: return blocked with the program and arguments, never change lean/.
files:
  modify:
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/generate.ts
    - packages/drt/src/print-js.ts
    - packages/drt/tests/arbitrary.test.ts
    - packages/drt/tests/generate.test.ts
    - packages/drt/tests/print-js.test.ts
    - packages/drt/tests/semantics.test.ts
tests:
  - packages/drt/tests/arbitrary.test.ts
  - packages/drt/tests/generate.test.ts
  - packages/drt/tests/print-js.test.ts
  - packages/drt/tests/semantics.test.ts
  - packages/drt/tests/e2e.test.ts
context:
  read:
    - roadmap/zodac-phase-3.ast-schema.md
    - roadmap/zodac-phase-3.stdlib.ts.txt
    - lean/Semantics/Core.lean
    - packages/frontend/src/ast.ts
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/generate.ts
    - packages/drt/src/print-js.ts
    - packages/drt/src/semantics.ts
    - packages/drt/tests/arbitrary.test.ts
    - packages/drt/tests/generate.test.ts
    - packages/drt/tests/print-js.test.ts
    - packages/drt/tests/semantics.test.ts
  patterns: "print-js.ts prints divide inline (:279–282) because generated programs have no imports; every stdlib form follows it."
```

### Step s13: The statement checker checks collections, and the reserved Semantics names stay in step ✅ COMPLETED (2026-12-17)

```yaml step
id: s13
wave: 5
complexity: complex
class: migrate
dependsOn: [s9, s5]
goal: >
  lean/StatementCheck/Check.lean, replacing s6's placeholders (decision 5): `leanType` maps `orderedMap v` to
  `Semantics.IntMap (leanType v)` and `entry v` to `Int × leanType v`; `encoder` builds, from the AST alone, the
  array encoder over `Prod` for an orderedMap (each entry as `.record [("key", int encoder of .1), ("value",
  encoder of .2)]`) and the same record for an entry, through the trusted instances the way the List case
  (:166–169) and the existing library cases do. lean/StatementCheck/Tests.lean: Golden/Ledger.ast.json against
  Golden.Ledger reports all nine functions proven; a module built in the test whose orderedMap parameter is
  declared in Lean as `List (Int × Bool)` where the AST says `orderedMap int` is rejected with a reason naming the
  statement. Create lean/Semantics/NamesTests.lean: it lists every non-internal, non-private constant whose
  defining module is under `Semantics` after `import Semantics`, reduces each to the identifier a user
  declaration would clash with (the first component after `Semantics.`, or the root name for a root-level
  constant), and checks the sorted set equals the JSON array in ../packages/frontend/src/semantics-names.json
  (read it the way lean/Codec/Tests.lean reads ../packages/codec/tests/vectors.json), failing the build with the
  names missing on either side.
files:
  create:
    - lean/Semantics/NamesTests.lean
  modify:
    - lean/StatementCheck/Check.lean
    - lean/StatementCheck/Tests.lean
tests:
  - lean/StatementCheck/Tests.lean
  - lean/Semantics/NamesTests.lean
context:
  read:
    - lean/StatementCheck/Check.lean
    - lean/StatementCheck/Tests.lean
    - lean/Semantics/Core.lean
    - lean/Ast/Json.lean
    - lean/Golden/Ledger.lean
    - lean/Golden/Ledger/Equiv.lean
    - lean/Golden/Ledger.ast.json
    - lean/Codec/Tests.lean
    - packages/frontend/src/semantics-names.json
    - roadmap/zodac-phase-3.semantics-names.json
  patterns: "encoder and leanType already build List and the library types from the AST alone; the orderedMap case composes them. roadmap/zodac-phase-3.semantics-names.json's note describes how the plan-time list was computed."
```

### Step s14: The ledger golden module end to end ✅ COMPLETED (2026-12-17)

```yaml step
id: s14
wave: 5
complexity: standard
class: undo
dependsOn: [s9, s11, s12]
goal: >
  Create examples/golden/src/ledger.theorem.ts as an exact copy of roadmap/zodac-phase-3.ledger.theorem.ts.txt.
  examples/golden/tests/ledger.test.ts, on the pattern of examples/golden/tests/decision.test.ts: compileFile of it
  with the repository root as source root serialises exactly to lean/Golden/Ledger.ast.json; Node behaviour on
  saved examples for the month [ {id 1, requester 7, amount 300}, {id 2, requester 9, amount 120}, {id 3,
  requester 7, amount 50, refund}, {id 4, requester 9, amount 120}, {id 5, requester 4, amount 80} ] (refund
  false unless stated): purchaseTotal 620n; kindTotals { purchases 620n, refunds 50n }; spendByRequester keys
  4n, 7n, 9n with values 80n, 350n, 240n; largestOtherSpend(month, 7n) 240n and of a single request by 7, null;
  byAmount ids 3, 5, 2, 4, 1; largestRequests(month, 2n) ids 4, 1 and (month, 9n) all five; isSortedByAmount
  false on the month and true on byAmount(month); spendOfFirst(month, 3n) 470n, (month, 99n) 670n, (month, -1n)
  0n; combinedPurchases(month, [one purchase of 10n]) 630n; and runEndToEnd on it with lean/Golden/Ledger.ast.json,
  runs 200, seed 1, nodes ['node', 'node22'], finds no disagreement (vitest timeout 600000 ms). scripts/drt-ci.mjs
  adds the ledger module (`examples/golden/src/ledger.theorem.ts`, `Golden.Ledger`) to DRT_TARGETS (:9–13), and
  scripts/drt-ci.test.mjs expects it.
files:
  create:
    - examples/golden/src/ledger.theorem.ts
    - examples/golden/tests/ledger.test.ts
  modify:
    - scripts/drt-ci.mjs
    - scripts/drt-ci.test.mjs
tests:
  - examples/golden/tests/ledger.test.ts
  - scripts/drt-ci.test.mjs
context:
  read:
    - roadmap/zodac-phase-3.ledger.theorem.ts.txt
    - examples/golden/tests/decision.test.ts
    - lean/Golden/Ledger.ast.json
    - scripts/drt-ci.mjs
    - scripts/drt-ci.test.mjs
  patterns: "examples/golden/tests/decision.test.ts is the whole shape: byte-for-byte AST, saved Node examples, runEndToEnd."
```

## Success Criteria

- `pnpm lean:build`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm check:words` and `pnpm decision verify` pass.
- `lake exe check-statements Golden/Ledger.ast.json Golden.Ledger` reports all nine functions proven; Purchase and Decision still report all proven.
- `node packages/cli/src/main.ts drt examples/golden/src/ledger.theorem.ts --module Golden.Ledger --runs 1000` agrees on both Node binaries.
- The semantics loop agrees with every coverage key, the new kinds included, non-zero.
- Every new `eval` lemma and every ledger theorem and property uses only propext, Classical.choice and Quot.sound.
- The four approved ledger property statements are byte-identical to `roadmap/zodac-phase-3.lean/Golden/Ledger/Properties.lean.txt`.

## Out of scope

- Recursion, generics beyond the stdlib's own types, imports across files, functions as values (phase 4).
- The tactic fix for callbacks that case-split on a computed value (phase 4, prototyped there).
- `push`, in-place `sort`, mutable `Map` and `Set`; maps keyed by anything but bigint; sets.
- `while`, C-style `for`, and `break`, `continue` or `return` inside a loop.
- Editor diagnostics, mutation testing, property governance (phase 5).
- Changes to the existing golden sources or their frozen property statements.

## Key Design Decisions

Settled with the developer in `/feature-prep` and planning; each above Undo is logged before the run.

1. **Call style** (B13): `map`, `filter`, `reduce`, `concat` are methods; `length`, `elementAt`, `slice`, `range` are bigint stdlib functions.
2. **Index access** (B13): `elementAt(xs, i)` returns `T | null`, with no negative-from-end; `slice` clamps both bounds to `[0, length]`.
3. **Callbacks** (B13): inline arrows only.
4. **Loops** (B13): `for…of` over arrays and `range(a, b)`, body only updates `let` accumulators, no `break`/`continue`/`return`, written as one fold.
5. **Ordered map** (B21): `OrderedMap<V>` as a key-sorted array of `{ key, value }`; `IntMap V := List (Int × V)` in Lean, kept sorted by its operations; unchanged codec format; drt-eval checks sorted unique keys.
6. **No C-style `for`** (B13): `range()` with `for…of` replaces the spec's bounded `for`.
7. **Ledger properties approved** (B15): the four statements in `roadmap/zodac-phase-3.lean/Golden/Ledger/Properties.lean.txt`, frozen.
8. **Several accumulators** (B13): a generated record `<function>__loop<N>` with fields `<a>__loop<N>`, an ordinary record declaration in the AST.
9. **Structural `equals`** (B12, B17): by type in `eval`; generated structures and inductives derive `DecidableEq`; renders as `decide (a = b)`.
10. **`eval` forms** (B12): one `Expr` constructor and one `*_encode` lemma per combinator; `map` and `filter` through `foldlM`.
11. **AST JSON version 4** (B2): new kinds and types as in `roadmap/zodac-phase-3.ast-schema.md`.
12. **Names** (B13, B17): user names may contain single `_` between letters or digits; every generated name contains `__`, the existing ones renamed.
13. **Reserved names** (B13): every `@zodac/stdlib` export and every public `Semantics` name is S116, imported or not; a Lean test keeps the list in step.
14. **Diagnostics** (B2): S127 for `.length` and `xs[i]`; S102, S103, S109, S112, S116 reworded, codes kept; lint recognises the accumulator pattern.
15. **Proof limit accepted** (B14): case-splitting callbacks prove only as the whole result; documented and pinned by a test, fixed in phase 4.

## Open risks for the end-of-run review

- **Byte-exact outputs.** s9 must render the ledger's Lean exactly, and s11 must compile the ledger to the committed AST exactly. A mismatch blocks with a diff rather than passing.
- **Trusted code.** `eval`'s new forms and the checker's orderedMap encoder are the new trusted code; s1's tests, the ledger proofs and s13's rejection test are their checks.
- **Semantics loop.** It now generates arrays and maps; a disagreement blocks s12 rather than touching `eval`.

## Wave Plan

| Wave | Steps | Why they are independent |
| --- | --- | --- |
| 1 | s1, s2, s3, s4 | Lean, frontend, drt and stdlib files only; disjoint. |
| 2 | s5 | The version 4 contract; the frontend, the four AST JSON files and the generator's version line move together. |
| 3 | s6, s7, s8 | The Lean reader, frontend expressions and lint each read the s5 contract and own disjoint files. |
| 4 | s9, s10, s11, s12 | Translator, Lean DRT check, frontend loops and drt generators, each on the reader or the frontend; disjoint. |
| 5 | s13, s14 | The checker needs the ledger Lean (s9); the golden module needs s9, s11 and s12. |

A wave check runs after waves 3 and 4. Between s5 and s6 the Lean tests that read AST JSON are red (the files are at version 4 before the reader is), and the lint test is red until s8; no check runs there.

## Affected Files Summary

| Area | Files |
| --- | --- |
| Lean semantics (trusted) | `lean/Semantics/{Attr,Core,Tactic}.lean`, new `Semantics/{Collection,Equals,Tactic,Names}Tests.lean` |
| Lean reader, translator, checker, DRT | `lean/Ast/Json.lean`, `lean/Translate/Render.lean`, `lean/StatementCheck/Check.lean`, `lean/Drt/Check.lean` and their tests |
| Generated Lean | every `lean/Golden`, `lean/Acceptance`, `lean/CheckFixtures` module (renames, `deriving`); new `lean/Golden/Ledger*` |
| Frontend | `packages/frontend/src/{ast,typed,compile,types,context,diagnostics,expressions,statements}.ts`, `constructs/*`, new `constructs/{collections,ordered-map,loop}.ts`, `semantics-names.json` |
| Stdlib, lint, drt | `packages/stdlib/src/index.ts`, `packages/lint/src/plugin.mjs`, `packages/drt/src/{arbitrary,generate,print-js}.ts` |
| Golden example, CI | `examples/golden/src/ledger.theorem.ts`, `examples/golden/tests/ledger.test.ts`, `scripts/drt-ci.mjs` |
| Docs | `docs/ast-schema.md`, `docs/diagnostics.md`, `docs/render-rules.md` |

## Runbook

### Before the run (main session, reviewed with this plan)

1. Commit or set aside the working tree; the plan's data files (`roadmap/zodac-phase-3.*`) are part of the plan commit.
2. Done at plan time: decisions 1–15 logged with `pnpm decision add` (`roadmap/decision-log.csv`, plan `roadmap/zodac-phase-3.md`).
3. Move phase 2's plan and its data files to `roadmap/archive/` and delete `roadmap/workflows/zodac-phase-2.mjs` (approved by the developer).

No new dependency is needed.

### Running the plan

1. The developer asks to run it: Workflow with `scriptPath: roadmap/workflows/zodac-phase-3.mjs`.
2. On green, the scribe has written the Progress section; spot-check it against `results`. Read `acceptance` even on green.
3. If `status` is `blocked`: fix the plan for the blocked steps, regenerate the script, and rerun with `args: { completed: <the returned results> }` and no `resumeFromRunId`. On `red`, fix it in the main session.
4. On green, run `/simplify`, then the two review passes of `.claude/REVIEW-RISKS.md`: Pass 1 `/code-review` at medium in a `model: sonnet` agent; Pass 2 one agent per category with files ("The trusted base", "JavaScript and Lean disagreeing", "The value boundary", "Generated and locked output").
5. Run `lake exe check-statements Golden/Ledger.ast.json Golden.Ledger`, the 1000-run ledger DRT, and `node scripts/drt-ci.mjs --runs 100 --programs 50 --semantics-runs 5`.
6. Record every decision an agent reports with `pnpm decision add`.
7. Emit the Final report. Never `git add` or `git commit`.

## Progress

---
**Progress Update - Step s1** (2026-12-17)

✅ Completed
- The 31 listed Lean files (3 created, 28 modified under `lean/Semantics`, `lean/Ast`, `lean/Translate`, `lean/StatementCheck`, `lean/Golden`, `lean/Acceptance`, `lean/CheckFixtures`) are byte-identical to `roadmap/zodac-phase-3.lean/<path>.txt`.
- Tests: step-test PASS for Semantics.Tests, Semantics.CollectionTests, Semantics.EqualsTests, Semantics.TacticTests, Golden.Purchase.Properties, Golden.Decision.Properties, Acceptance.Refactored.Properties, Acceptance.Shapes.Equiv, Ast.Tests, Translate.Tests, StatementCheck.Tests, Drt.Tests, Codec.Tests. step-check: PASS lean build (31 modules), PASS lean sorry, PASS words (31 files).

📝 Important notes:
- No deviations in content. Two unused-variable warnings come from the approved copies (`h` in CheckFixtures/ExtraHypothesis.lean, `i` in Acceptance/Shapes.lean).
- Main session after run 1: the initializer test in `packages/cli/tests/cli.test.ts` renamed its hand-written module to the `__` names.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s2** (2026-12-17)

✅ Completed
- Frontend carry-in refactors (narrowings on `Site`, one member-access helper, arity table) across 20 files in `packages/frontend/src` and `packages/frontend/tests/subset.test.ts`.
- Tests: step-test PASS, 219 tests (subset, compile, decision, types, expected-types, diagnostics). step-check: PASS format, PASS lint (20 files), PASS types packages/frontend, PASS words.

📝 Important notes (the implementer's report was truncated in the record handed to the scribe; these are the items it carried):
1. `declareName` keeps its `(ctx, scope, name)` signature because `types.ts` calls it that way; added `declareLocal(site, name)`, which also checks the fields narrowed variables bind, used for `const` and reduce acc/item.
2. Added `bind(site, name, type)` in `context.ts`; rebinding a name drops its old narrowing; two tests pin it.
3. Arity tests use spread tuples, because TypeScript rejects a wrong written argument count with S100 first.
4. `compileField` keeps (report truncated here).

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s3** (2026-12-17)

✅ Completed
- Memoised `feasible` and first-match checked-brand generation in `packages/drt/src/generate.ts` and `packages/drt/src/arbitrary.ts`; tests added in `packages/drt/tests/generate.test.ts`.
- Tests: step-test PASS, 46 tests (generate, arbitrary, semantics). step-check: PASS format, lint, types packages/drt, words.

📝 Important notes:
- `arbitrary.test.ts` is unchanged; its tests cover the brand change. A temporary hash test confirmed generated output is unchanged for the same seed, then was removed.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s4** (2026-12-17)

✅ Completed
- `packages/stdlib/src/index.ts` carries the collection functions; `packages/stdlib/package.json` description updated; `packages/stdlib/tests/index.test.ts` extended.
- Tests: step-test PASS, 18 tests. step-check: PASS format (reformatted `index.ts`), lint, types, words.

📝 Important notes:
- `packages/stdlib/src/index.ts` differs from `roadmap/zodac-phase-3.stdlib.ts.txt` only in whitespace (the formatter joined the return at the end of `equals`). Behaviour is identical.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s5** (2026-12-17)

✅ Completed
- AST version 4 types and kinds, names, diagnostics (S127 and the reworded rows), `semantics-names.json`, `docs/ast-schema.md`, `docs/diagnostics.md`, the four committed AST JSON files moved to version 4, and the DRT generator's version line, across 21 files.
- Tests: first run had one failure, `decision.test.ts` comparing against `roadmap/zodac-phase-2.decision.ast.json` (version 3). The main session pointed `decision.test.ts` at `lean/Golden/Decision.ast.json` and the golden source; rerun of s5's tests plus drt arbitrary and print-js tests: 297 passed. `pnpm typecheck` clean. step-check: PASS format, lint (14 files), types packages/frontend and packages/drt, words (21 files).

📝 Important notes (the implementer's report was truncated in the record handed to the scribe; these are the items it carried):
1. `STDLIB_NAMES` moved to `src/diagnostics.ts` (exported, imported by `compile.ts`) to avoid an import cycle.
2. `RESERVED_NAMES` is built from `LEAN_KEYWORDS` (exported; the keyword part the stdlib test checks), `STDLIB_NAMES`, `semantics-names.json`, and the remaining Lean, translator and inductive names; `encode` kept explicitly.
3. `semantics-names.json` is read once at load and validated; a malformed file throws.
4. The `equals` Typed node keeps the operands' type (report truncated here).

🔍 Considerations for next steps:
- The Lean tests that read AST JSON were red between s5 and s6, and the lint test until s8, as the plan said.
---

---
**Progress Update - Step s6** (2026-12-17)

✅ Completed
- Lean reads AST version 4 in `lean/Ast/Json.lean`; `lean/Golden/Ledger.ast.json` created; checks added in `lean/Ast/Tests.lean`; placeholders in `lean/Translate/Render.lean`, `lean/StatementCheck/Check.lean`, `lean/Drt/Check.lean`.
- Tests: step-test PASS for Ast.Tests, Translate.Tests, StatementCheck.Tests, Acceptance.Tests, Drt.Tests. step-check: PASS lean build (5 modules), lean sorry, words (6 files).

📝 Important notes (truncated in the record handed to the scribe):
1. The schema's table lists 15 new kinds (the goal's 17 was a miscount); all 15 implemented.
2. `Ast.Expr` constructor names: get, set and remove are `mapGet`, `mapSet` and `mapRemove` to match Semantics; `size` and `entries` keep their JSON names; `equals` carries its type and the computed shape.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s7** (2026-12-17)

✅ Completed
- Collection expressions compiled: new `constructs/collections.ts` and `constructs/ordered-map.ts`; changes to `call.ts`, `fold.ts`, `expressions.ts`; tests in `subset.test.ts`.
- Tests: step-test PASS, 228 tests (subset, compile, decision). step-check: PASS format, lint (6 files), types packages/frontend, words.

📝 Important notes (truncated in the record handed to the scribe):
1. Read `packages/frontend/src/constructs/field.ts` (read only, outside the list) to see how `compileField` handles `.length` and entry receivers. `.length` without `?.` is caught first in `compileMember` and gives S127 whenever the receiver compiles, which is sound because `length` is a reserved name.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s8** (2026-12-17)

✅ Completed
- Lint plugin follows the collections subset: `packages/lint/src/plugin.mjs` and `packages/lint/tests/plugin.test.ts`.
- Tests: step-test PASS, 7 tests. step-check: PASS format, lint (3 files), types packages/lint, words.

📝 Important notes (truncated in the record handed to the scribe):
1. `plugin.d.mts` unchanged: no export changed.
2. The rejected sample reads `xs[i]` with a bigint `i` instead of `xs[0]`, because a number literal would also set off S101.
3. An accumulator `let` must be updated at least once inside a loop; a `let` never reassigned still reports S102.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s9** (2026-12-17)

✅ Completed
- Translator renders version 4 in `lean/Translate/Render.lean`; `docs/render-rules.md` merged; `lean/Golden/Ledger.lean`, `lean/Golden/Ledger/Equiv.lean`, `lean/Golden/Ledger/Properties.lean` created; tests in `lean/Translate/Tests.lean`.
- Tests: step-test PASS for Translate.Tests, Golden.Ledger.Equiv, Golden.Ledger.Properties, Acceptance.Tests. step-check: PASS lean build (5 modules), lean sorry, words (6 files).

📝 Important notes (truncated in the record handed to the scribe):
1. `orderedMap` and `entry` count as compound types, so they are parenthesized inside another type (`List (Int × Int)`, `Option (IntMap Int)`); `docs/render-rules.md` states it.
2. `equals` operands are each expected at the compared type, and a `bin`, `and`, `or` or `not` operand is parenthesized.

🔍 Considerations for next steps:
- See the acceptance note in the run entry: the case-splitting-callback proof limit is not written in the docs.
---

---
**Progress Update - Step s10** (2026-12-17)

✅ Completed
- `conforms` in `lean/Drt/Check.lean` checks `orderedMap` and `entry` arguments; tests in `lean/Drt/Tests.lean`.
- Tests: step-test PASS for Drt.Tests. step-check: PASS lean build (2 modules), lean sorry, words.

📝 Important notes (truncated in the record handed to the scribe):
- Edge cases covered: empty map; one entry; negative and mixed-sign keys; repeated adjacent keys; a non-adjacent out-of-order key; missing key; missing value; extra key; non-int key; wrong value type; non-record element; non-array argument; non-record entry. Not covered: a nullable map value type, which the reader already rejects.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s11** (2026-12-17)

✅ Completed
- `for…of` loops compiled: new `constructs/loop.ts`; changes to `statements.ts`, `compile.ts`; tests in `subset.test.ts`, new `tests/ledger.test.ts` and `tests/fixtures/ledger.theorem.ts`.
- Tests: step-test PASS, 253 tests (subset, ledger, decision, compile). step-check: PASS format, lint (6 files), types packages/frontend, words.

📝 Important notes (truncated in the record handed to the scribe):
1. The formatter puts the stdlib import on one line, so the fixture is not byte-identical to the plan's `.txt`; the AST golden test is exact.
2. `compile.ts` now removes repeated diagnostics, because a loop body writes the statements after an `if` into both branches.
- Main session after run 3: `ledger.test.ts` reads `lean/Golden/Ledger.ast.json` and the golden source instead of roadmap files.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s12** (2026-12-17)

✅ Completed
- DRT covers the version 4 subset: `arbitrary.ts`, `generate.ts`, `print-js.ts` and their four test files.
- Tests: step-test PASS, 68 tests (arbitrary, generate, print-js, semantics, e2e). step-check: PASS format, lint (7 files), types packages/drt, words.

📝 Important notes (truncated in the record handed to the scribe):
1. Added a size discipline (`small`) to the generator: without it, concat and array-building folds let an array grow past 8 elements under a fold that squares its accumulator, and the numbers grow exponentially and hang the test.
2. concat, set and array-building folds are weighted up so every coverage key is reached.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s13** (2026-12-17)

✅ Completed
- Statement checker handles `orderedMap` and `entry` in `lean/StatementCheck/Check.lean`; tests in `lean/StatementCheck/Tests.lean`; new `lean/Semantics/NamesTests.lean`.
- Tests: step-test PASS for StatementCheck.Tests and Semantics.NamesTests. step-check: PASS lean build (3 modules), lean sorry, words.

📝 Important notes (truncated in the record handed to the scribe):
- Two filter choices in `NamesTests.lean`: it skips reduced names that are not identifiers (the tactic syntax-kind constants), and it uses `Name.isInternalDetail` for internal names. Both match the plan's JSON note.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Step s14** (2026-12-17)

✅ Completed
- `examples/golden/src/ledger.theorem.ts` and `examples/golden/tests/ledger.test.ts` created; ledger module added to `scripts/drt-ci.mjs` and `scripts/drt-ci.test.mjs`.
- Tests: run 3 blocked, because `runEndToEnd` ran Node out of memory when `spendOfFirst` looped over `range(0n, count)` with DRT-drawn counts up to 2^70. After the main-session fix, `make step-test` on `packages/frontend/tests/ledger.test.ts`, `decision.test.ts`, `examples/golden/tests/ledger.test.ts` and `scripts/drt-ci.test.mjs`: 14 passed, including `runEndToEnd` with 200 runs, seed 1, node and node22, no disagreement. step-check: PASS format, lint, types examples/golden and packages/frontend, lean build, lean sorry, words.

📝 Important notes:
- Developer decision after run 3: `spendOfFirst` loops over `range(0n, length(requests))` with `if (index < count)` around the body, so it loops at most once per request; saved examples unchanged (470, 670, 0).
- Main session regenerated `lean/Golden/Ledger.ast.json` and `lean/Golden/Ledger.lean` with `zodac compile` (`Equiv.lean` unchanged), re-proved Golden.Ledger.Equiv and Properties, updated the pinned `spendOfFirst` erasure in `lean/Ast/Tests.lean`, copied the source to `packages/frontend/tests/fixtures/ledger.theorem.ts`, synced the roadmap data copies, and pointed `packages/frontend/tests/ledger.test.ts` at `lean/Golden/Ledger.ast.json` and the golden source instead of roadmap files.
- The formatter collapses the stdlib import in the ledger source to one line. The request test helper takes 3 parameters for the max-params rule.

🔍 Considerations for next steps:
- None recorded.
---

---
**Progress Update - Run (phase 3 as a whole)** (2026-12-17)

✅ Completed
- Gate verdict: green, no failures. Unexpected files reported by the gate: `examples/golden/tests/acceptance.test.ts`, `packages/cli/tests/cli.test.ts`, `packages/frontend/tests/decision.test.ts`, `roadmap/decision-log.csv`, `roadmap/workflows/zodac-phase-3.mjs`, `roadmap/zodac-phase-3.md`, and the `roadmap/zodac-phase-3.*` data files (ast-schema, diagnostics, lean/, ledger.ast.json, ledger.theorem.ts.txt, render-rules, semantics-names, stdlib).
- The gate's own command list was not part of the record handed to the scribe; the per-step test and check commands are listed in each step entry above.
- Repair round: none recorded in the results.
- All 14 steps finished with status done.

📝 Important notes (acceptance report: status gaps, one finding graded note, declared as a deviation):
- Step s9: the plan asked to merge `roadmap/zodac-phase-3.render-rules.md` into `docs/render-rules.md`, including the Generated names table and the known proof limit with its workaround. `docs/render-rules.md` has the Generated names table, but its only "Known proof limit" paragraph covers `emptyMap` at two value types (workaround: move each extra `emptyMap` into a helper function). Neither `docs/render-rules.md` nor `docs/ast-schema.md` mentions the case-splitting-callback limit (`elementAt`, `get`, a union `match`) or its workaround of moving the callback body into a function. `lean/Semantics/TacticTests.lean` does pin the failing shape. Graded note because the data file s9 was told to merge mentions only the `emptyMap` limit.

🔍 Considerations for next steps:
- Document the case-splitting-callback proof limit and its workaround in `docs/render-rules.md` (decision 15: "documented and pinned by a test").
- Runbook items after green remain: `/simplify`, the two review passes, `lake exe check-statements Golden/Ledger.ast.json Golden.Ledger`, the 1000-run ledger DRT, `node scripts/drt-ci.mjs --runs 100 --programs 50 --semantics-runs 5`, and `pnpm decision add` for reported decisions.
---
**Progress Update - Runbook after green** (2026-12-17)

✅ Completed
- The case-splitting-callback proof limit and its workaround are in `docs/render-rules.md`, next to the `emptyMap` limit.
- Checks: `check-statements` proves all 9 ledger functions, Purchase 2 and Decision 8; the 1000-run ledger DRT agrees on every function; `scripts/drt-ci.mjs` agrees on every golden module and 720 semantics cases.
- `/simplify`: loop-tail diagnostics deduplicated where the tail is copied (the global filter in `compile.ts` is gone); `argument` spreads the parent site; `lean/Drt/Check.lean` calls `Ast.resolve` instead of a copy.
- Review: Pass 1 `/code-review` at medium, Pass 2 over the trusted base (no soundness finding), JavaScript and Lean (no disagreement over 31 edge calls and about 125 random loop bodies), the value boundary (map checks hold) and generated output (byte-for-byte, deterministic).
- Fixes from the review, each with a test: a `const` in a loop branch no longer leaks into the copied tail (false S116); element access on a non-array is S112, S127 only on arrays; `noConfusionType`, `ctorElim`, `ctorElimType`, `ofNat`, `rfl` and `Semantics` are reserved; decision 16, `equals` renders `Decidable.decide`; decision 17, the DRT exchange times out and names the pending call (superseded after the first nightly run: the limit is per reply, 600000 ms for the first and 120000 ms for each next, because a whole-batch limit failed a healthy 294000-call batch); decision 18, at most 8 ifs along a path of a loop body (S128 since decision 20); decision 19, an array of entries where an `OrderedMap` is expected is S112 (a main-session call, logged as such).
- Gate after the fixes: `pnpm lean:build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:words` clean; `pnpm test` 1122 passed.
- Decision 20: the loop if cap is its own code, S128 ("Split the loop body: move part of it into a function and call it from the loop"), and S103 is back to loop forms only. The lint plugin now checks every rule it can from syntax: S128, S116, S111, S118, S120, S125, S126, S108 and S119, each tested to report the frontend's code at the frontend's line and column in ESLint and oxlint, with lint's reserved-name copy (`packages/lint/src/reserved-names.json`) kept equal to the frontend's by a test. Type-dependent codes stay frontend-only. `pnpm test` 1131 passed.

📝 Left for later
- Share a loop body's tail through a join value instead of copying it per branch (the cap in decision 18 bounds it meanwhile).
- `print-js.ts` re-implements the stdlib for generated programs, which have no imports; using the stdlib itself needs a `packages/drt` dependency.
- The lint plugin accepts a `let` accumulator only as a direct child of the function body, while the frontend also accepts one inside an `if` block; and lint accepts a `for…of` inside a callback inside a loop, which the frontend rejects.
- `packages/frontend/src/diagnostics.ts` reads `semantics-names.json` at import time; a bundled build must ship the file.
- `lean/Semantics/NamesTests.lean` treats only ASCII names as identifiers.
- Refactors: one dispatch table with arity and parameter kinds for methods and stdlib calls, a shared declaration head for `const` and loop locals, a structural size budget in the DRT generator, exporting `sameType` from the frontend for DRT.
---
