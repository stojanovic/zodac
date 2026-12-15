# Zodac 1a: the trust chain, end to end

Plan 1 of 2 for phase 1 of `roadmap/feature-prep-provable-typescript→lean-compiler.md` (the tracer bullet). Plan 1b adds both DRT loops, the value codec, the lint rules, the acceptance-check fixtures and the cost report.

## Summary

**Highest decision class: Migrate.** Four decisions in this plan are Migrate class: the semantics and its approved axioms (decision 4), the phase 1 subset boundary (decision 5), how the statement checker decides (decision 8), and the property statements (decision 9). The developer approved all of them in the plan review on 2026-12-14, with decision 8 changed to a kernel re-check. Every step is Undo class: it carries out decisions already settled here.

### Current State

- The repository has tooling and the dev container, and no product code.
- **The riskiest idea in the spec has been tested at plan time:** a prototype showed that one fixed tactic proves the equivalence theorems of the golden example's two functions (a per-request decision with branches, and a monthly fold that calls it). It also handled a refactor that extracts a helper called outside the fold. Conservation and exact tiers proved against the generated definitions. Every proof depends only on `propext`, `Classical.choice` and `Quot.sound`.
- **Written at plan time and validated by building them** (see the runbook):
  - `lean/Semantics/{Attr,Core,Tactic}.lean`: the trusted semantics.
  - `lean/lakefile.toml` and the library roots.
  - The golden example's source, `examples/golden/src/purchase.theorem.ts`.
  - The target shape of its AST JSON and generated Lean: `lean/Golden/Purchase.ast.json`, `lean/Golden/Purchase.lean` and `lean/Golden/Purchase/Equiv.lean`. `lake build Golden.Purchase.Equiv` proves both equivalence theorems.
  - The scaffolds of `packages/frontend`, `packages/cli` and `examples/golden`, installed with typescript 6.0.3.
  - `packages/frontend/tests/fixtures/subset-tour.theorem.ts`, a file that uses every construct the phase 1 subset accepts.
  - The TypeScript checkers adopting projects use, installed as root dev dependencies under version-named aliases: typescript 7.0.2, and @typescript/native-preview 7.0.0-dev.20260222.1 and 7.0.0-dev.20260707.2. Each of the four checkers passes `--strict` on the golden example and the tour file, and rejects a bigint plus number mix with TS2365.

### Target State

- `zodac compile examples/golden/src/purchase.theorem.ts --module Golden.Purchase` reproduces the committed AST JSON and both generated Lean files exactly, from the TypeScript source.
- `zodac verify --module Golden.Purchase` builds the equivalence theorems and reports both functions' translation from AST proven, after the statement checker confirms each statement.
- The statement checker rejects an added hypothesis, another function's statement, a different AST, a wrong encoder, a structure that differs from the AST, an unapproved axiom and a missing theorem, while Lean accepts every one of those proofs. The Lean kernel makes the decision: it checks each proof against a statement built from the AST JSON alone.
- Conservation and exact tiers are proven for the generated definitions.
- The frontend rejects every construct outside the phase 1 subset with a coded diagnostic that names the rewrite.
- Every theorem file the subset accepts also passes `--strict` under each TypeScript checker an adopting project uses today: typescript 6.0.3, typescript 7.0.2, and the tsgo builds 7.0.0-dev.20260222.1 and 7.0.0-dev.20260707.2. A test enforces this.

## Architecture Overview

```
examples/golden/src/purchase.theorem.ts          TypeScript, runs in production unchanged
        │  packages/frontend: compileFile        (TypeScript 6.0.3 compiler API behind src/checker.ts; untrusted, DRT in 1b)
        ▼
lean/Golden/Purchase.ast.json                    AST JSON v1 (roadmap/zodac-1a-trust-chain.ast-schema.md)
        │  lake exe translate                    (lean/Translate; untrusted, its output is checked)
        ▼
lean/Golden/Purchase.lean                        structures, encoders, definitions, AST constants, call tables
lean/Golden/Purchase/Equiv.lean                  one theorem per function, proved by `translation_equiv`
        │  lake build, then lake exe check-statements   (lean/StatementCheck)
        ▼
verdict per function: translation from AST proven | Node comparison: not run (1b) | properties: not tracked (phase 5)

lean/Golden/Purchase/Properties.lean             conservation, exact tiers, the saved example; imports the definitions only
packages/cli (`zodac`)                           compile and verify; the only entry point people run
```

- **Semantics** (`lean/Semantics/Core.lean`, trusted): `Value` (int, bool, record, array), `Expr` (int, var, bin, ite, let, record, field, call, foldl) and a total `eval`.
  - Functions are added one at a time with `extend`, and a call reaches only functions added earlier. Recursion cannot be expressed, so every evaluation terminates without fuel.
  - The equivalence statement for `f` is `table_f "f" [encode p1, ...] = .ok (encode (f p1 ...))`.
- **The fixed tactic** (`lean/Semantics/Tactic.lean`): `translation_equiv [table_f, f_ast, f, callees' _correct theorems]`.
  - It keeps values in `encode x` form, using the lemmas tagged `translation_simp`. That is what lets a callee's theorem rewrite a call directly.
  - It handles folds through `foldlM_encode`.
- **Generated output** is two modules per theorem file. Definitions go in `Golden.Purchase`, equivalence theorems in `Golden.Purchase.Equiv`. Properties import only the definitions, so an equivalence proof that fails does not stop them building.
- **Lean libraries** build every module through `globs` in `lean/lakefile.toml`. Test modules run in `lake build` without any root importing them, and no step edits a root file.
- **Two separate TypeScript questions.**
  - Which compiler the frontend runs on: always its own typescript 6.0.3, whatever the adopting project has installed. Only `src/checker.ts` talks to it, so a backend on the TypeScript 7.1 API can be added later as one more file.
  - Which checkers a project may use on its theorem files: all four of the matrix, enforced by `packages/frontend/tests/typescript-versions.test.ts`.

## Implementation Plan

### Step s1: Pin the trusted semantics with tests ✅ COMPLETED (2026-12-14)

```yaml step
id: s1
wave: 1
complexity: standard
class: undo
dependsOn: []
goal: >
  Create lean/Semantics/Tests.lean, a module whose checks fail `lake build` if the trusted semantics in
  lean/Semantics/Core.lean and lean/Semantics/Tactic.lean change meaning. Do not modify Core.lean, Tactic.lean,
  Attr.lean or lean/Semantics.lean: they are the reviewed trusted base, and lakefile.toml `globs` already builds
  every Semantics module, so nothing needs to import Tests. Tests.lean starts with `import Semantics` and `open
  Semantics`, and states each check as an `example` proved by `rfl`, `by decide` or `by simp [...]`, covering:
  (1) `eval noCalls (.bin .add (.int 2) (.int 3)) []` is `.ok (.int 5)`, and `.sub` and `.mul` likewise,
  including `2 - 5 = -3`; (2) each of `.lt .le .gt .ge .eq .ne` on two `.int` values gives `.ok (.bool b)` with
  the right `b`, including equal operands for `.lt` and `.le`; (3) `.var "x"` in `[]` is `.error "unbound x"`;
  (4) `.field (.int 1) "a"` is `.error "type error in field access"`; (5) `.ite (.int 1) (.int 2) (.int 3)` is
  `.error "type error in if"`; (6) an `.ite` whose condition is a true comparison evaluates only its
  then-branch: then `.int 7`, else `.var "missing"`, result `.ok (.int 7)`; (7) `.let_ "x" (.int 4) (.bin .mul
  (.var "x") (.var "x"))` is `.ok (.int 16)`, and an inner `let_` of the same name shadows the outer one; (8) a
  `.record` literal evaluates to `.record` with its fields in order, and `.field` reads one of them back; (9)
  `.foldl (.var "xs") (.int 0) "a" "x" (.bin .add (.var "a") (.var "x"))` with `xs` bound to `.array [.int 1,
  .int 2, .int 3]` is `.ok (.int 6)`, and with `xs` bound to `.int 5` is `.error "type error in fold"`; (10) for
  `d : FunDecl := ⟨"d", ["p"], .var "p"⟩`, `extend noCalls d "other" []` is `.error "unknown function other"`,
  `extend noCalls d "d" []` is `.error "arity"`, and a body that calls itself, `⟨"d", [], .call "d" []⟩`,
  evaluates to `.error "unknown function d"`, which is why recursion cannot be expressed; (11) inside `namespace
  SemanticsTests`, a tiny module in the exact layout of lean/Golden/Purchase.lean: `structure Pair where left :
  Int, right : Int`, its `Encode` instance, `@[translation_simp]` lemmas `Pair.encode_mk`, `Pair.field_left` and
  `Pair.field_right` proved by `rfl`, `def swapSum (p : Pair) (k : Int) : Pair := if p.left < k then { left :=
  p.right, right := p.left } else { left := p.left + k, right := p.right }`, its `swapSum_ast : FunDecl`,
  `table_swapSum : Calls := extend noCalls swapSum_ast`, and `theorem swapSum_correct (p : Pair) (k : Int) :
  table_swapSum "swapSum" [encode p, encode k] = .ok (encode (swapSum p k)) := by translation_equiv
  [table_swapSum, swapSum_ast, swapSum]`, which must prove: it shows the fixed tactic handles an `Int` parameter
  and a strict comparison. If a check in (1) to (10) does not hold as written, the semantics are not what this
  plan says: return blocked with the failing check and what Lean evaluates it to. Never change Core.lean or
  Tactic.lean to make a check pass.
files:
  create:
    - lean/Semantics/Tests.lean
tests:
  - lean/Semantics/Tests.lean
context:
  read:
    - lean/Semantics/Core.lean
    - lean/Semantics/Tactic.lean
    - lean/Semantics.lean
    - lean/lakefile.toml
    - lean/Golden/Purchase.lean
    - lean/Golden/Purchase/Equiv.lean
  patterns: "lean/Golden/Purchase.lean is the layout to copy for check (11); its Equiv.lean shows the tactic call."
```

### Step s2: Decode the AST JSON in Lean ✅ COMPLETED (2026-12-14)

```yaml step
id: s2
wave: 1
complexity: standard
class: undo
dependsOn: []
goal: >
  Create lean/Ast/Json.lean and lean/Ast/Tests.lean, the reader both Lean executables use for the frontend's AST
  JSON, version 1, exactly as roadmap/zodac-1a-trust-chain.ast-schema.md specifies. lakefile.toml already
  declares the Ast library with `globs = ["Ast.+"]`, and lean/Ast.lean is an existing root that imports nothing;
  do not modify either. Ast/Json.lean imports `Lean` and `Semantics.Core` and, in `namespace Ast`, defines:
  `inductive Ty | int | record (name : String) | array (element : Ty)` deriving `Repr, BEq`; structures `Field`
  (`name : String`, `type : Ty`), `TypeDecl` (`name : String`, `fields : List Field`), `Param` (`name : String`,
  `type : Ty`), `Function` (`name : String`, `params : List Param`, `result : Ty`, `body : Semantics.Expr`) and
  `Module` (`version : Nat`, `source : String`, `types : List TypeDecl`, `functions : List Function`), each
  deriving `Repr`; `def Module.fromJson? : Lean.Json → Except String Module`; `def Module.load (path :
  System.FilePath) : IO Module`, which reads the file with `IO.FS.readFile`, parses it with `Lean.Json.parse`,
  decodes it, and throws `IO.userError s!"{path}: {message}"` on any failure; and `def Function.toFunDecl (f :
  Function) : Semantics.FunDecl := ⟨f.name, f.params.map (·.name), f.body⟩`. Decoding: `int` gives `.int` of the
  value parsed from its decimal string, accepting only `/^-?(0|[1-9][0-9]*)$/` and not `"-0"`; `var` gives
  `.var`; `bin` with `add`, `sub`, `mul` and `cmp` with `lt`, `le`, `gt`, `ge`, `eq`, `ne` give `.bin` with the
  matching `Semantics.BinOp`; `if` gives `.ite`; `let` gives `.let_`; `record` gives `.record` keeping the order
  of its `fields` array; `field` gives `.field`; `call` gives `.call`; `fold` gives `.foldl array init acc item
  body`. Arrays keep their order everywhere. Error texts, exactly: a version other than 1 gives `unsupported AST
  version <n>`; an unknown expression kind gives `unknown expression kind "<k>"`; an unknown type kind gives
  `unknown type kind "<k>"`; an op that does not belong to its kind (for example `lt` under `bin`) gives
  `unknown operator "<op>" for <kind>`; a non-canonical integer gives `non-canonical integer "<s>"`; a missing
  or mistyped key gives the message `Lean.Json.getObjVal?`, `getStr?`, `getArr?` or `getNat?` returns.
  Ast/Tests.lean imports `Ast.Json` and `Golden.Purchase` and fails the build unless every check holds, written
  as `#eval` IO actions that `throw (IO.userError ...)` on a mismatch (`lake build` runs with the working
  directory lean/): loading `Golden/Purchase.ast.json` gives version 1, source
  `examples/golden/src/purchase.theorem.ts`, types `Limits`, `Totals`, `Request` with their fields in the file's
  order, and two functions whose `toFunDecl` has the same `toString (repr ...)` as
  `Golden.Purchase.decideRequest_ast` and `Golden.Purchase.decideMonth_ast`; and `Module.fromJson?` on small
  inline JSON strings gives exactly the error texts above for version 2, kind `while`, value `007`, value `-0`,
  and op `lt` under kind `bin`.
files:
  create:
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
tests:
  - lean/Ast/Tests.lean
context:
  read:
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - lean/Golden/Purchase.ast.json
    - lean/Golden/Purchase.lean
    - lean/Semantics/Core.lean
    - lean/lakefile.toml
    - lean/Ast.lean
```

### Step s3: Write the frontend contracts: AST types and diagnostics ✅ COMPLETED (2026-12-14)

```yaml step
id: s3
wave: 1
complexity: standard
class: undo
dependsOn: []
goal: >
  In packages/frontend, write the two contract modules every other frontend file imports. src/ast.ts exports
  TypeScript types that mirror roadmap/zodac-1a-trust-chain.ast-schema.md exactly, every property `readonly` and
  every array `readonly T[]`: `AstType` (the union of `{ kind: 'int' }`, `{ kind: 'record'; name: string }` and
  `{ kind: 'array'; element: AstType }`), `AstField` (`name`, `type`), `AstTypeDecl` (`name`, `fields`),
  `AstParam` (`name`, `type`), `AstFunction` (`name`, `params`, `result`, `body`), `AstModule` (`version: 1`,
  `source`, `types`, `functions`), `BinOp` (`'add' | 'sub' | 'mul'`), `CmpOp` (`'lt' | 'le' | 'gt' | 'ge' | 'eq'
  | 'ne'`) and `AstExpr`, the discriminated union on `kind` of the ten expression kinds with the schema's
  property names. ast.ts exports types only, no runtime code. src/diagnostics.ts exports `DiagnosticCode`, the
  union of the codes S100 to S120 in roadmap/zodac-1a-trust-chain.diagnostics.md; `DIAGNOSTICS:
  Readonly<Record<DiagnosticCode, { readonly reason: string; readonly rewrite: string }>>` holding each row's
  Reason and Rewrite text verbatim; `type Diagnostic = { readonly code: DiagnosticCode; readonly file: string;
  readonly line: number; readonly column: number; readonly construct: string; readonly reason: string; readonly
  rewrite: string }` with 1-based line and column; `function diagnostic(code: DiagnosticCode, at: { readonly
  file: string; readonly line: number; readonly column: number }, construct: string): Diagnostic`, which fills
  reason and rewrite from the table; `RESERVED_NAMES: ReadonlySet<string>` holding exactly the reserved words
  listed in that file; and `function formatDiagnostic(d: Diagnostic): string` returning exactly
  `<file>:<line>:<column> <code> <construct>: <reason> Rewrite: <rewrite>`. tests/diagnostics.test.ts (vitest,
  `test()`, never `it()`) checks: the table has exactly the 21 codes S100 to S120, each with non-empty reason
  and rewrite; `diagnostic` copies the table's text; `formatDiagnostic` gives the exact line for one sample;
  `RESERVED_NAMES` contains `decide`, `encode` and `mk` and not `amount`; and the top-level keys of
  lean/Golden/Purchase.ast.json, read with node:fs and `JSON.parse`, are exactly `version`, `source`, `types`,
  `functions` in that order. Do not create src/index.ts: step s6 owns it.
files:
  create:
    - packages/frontend/src/ast.ts
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/tests/diagnostics.test.ts
tests:
  - packages/frontend/tests/diagnostics.test.ts
context:
  read:
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - roadmap/zodac-1a-trust-chain.diagnostics.md
    - lean/Golden/Purchase.ast.json
    - packages/frontend/package.json
    - packages/frontend/tsconfig.json
    - tsconfig.base.json
    - CONTRIBUTING.md
```

### Step s4: Test the golden example's behaviour in Node ✅ COMPLETED (2026-12-14)

```yaml step
id: s4
wave: 1
complexity: trivial
class: undo
dependsOn: []
goal: >
  Create examples/golden/tests/purchase.test.ts, vitest tests (`test()`, never `it()`) that run the golden
  example in Node by importing `decideRequest` and `decideMonth` from `../src/purchase.theorem.ts`. Do not
  modify the theorem file. Use `const limits = { autoApprove: 25000n, hard: 100000n }` ($250 and $1,000 in
  cents) and `const none = { approved: 0n, escalated: 0n, rejected: 0n }`. Assert with `toEqual` on whole
  records: (1) the saved example: `decideRequest(limits, { approved: 20000n, escalated: 0n, rejected: 0n }, {
  id: 1n, amount: 4000n })` is `{ approved: 24000n, escalated: 0n, rejected: 0n }`; (2) the boundary is
  inclusive: committed 20000n plus 5000n is approved, plus 5001n is escalated; (3) escalated spend counts as
  committed: totals `{ approved: 0n, escalated: 30000n, rejected: 0n }` with a 1n request escalate it; (4) the
  hard limit is inclusive: committed 90000n plus 10000n is escalated, plus 10001n is rejected, and a rejected
  amount commits nothing, so a later 1n request against the same totals is still escalated; (5)
  `decideMonth(limits, { approved: 20000n, escalated: 0n, rejected: 0n }, [{ id: 1n, amount: 4000n }, { id: 2n,
  amount: 4000n }])` is `{ approved: 24000n, escalated: 4000n, rejected: 0n }` (order matters by design); (6)
  `decideMonth(limits, none, [])` is `none`; (7) conservation on a mixed month of at least six requests that
  reach all three tiers: approved + escalated + rejected equals the sum of the amounts.
files:
  create:
    - examples/golden/tests/purchase.test.ts
tests:
  - examples/golden/tests/purchase.test.ts
context:
  read:
    - examples/golden/src/purchase.theorem.ts
    - examples/golden/package.json
    - examples/golden/tsconfig.json
    - CONTRIBUTING.md
```

### Step s5: Prove the golden example's business properties ✅ COMPLETED (2026-12-14)

```yaml step
id: s5
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: >
  Prove the golden example's phase 1 business properties against its generated definitions. Create
  lean/Golden/Purchase/Properties.lean containing `import Golden.Purchase`, `namespace Golden.Purchase`, the
  three theorems of roadmap/zodac-1a-trust-chain.properties.lean (`conservation`, `exact_tiers`,
  `saved_example_200_plus_40`) with their doc comments and statements copied character for character, each
  `sorry` replaced by your proof, and `end Golden.Purchase`. The statements were approved by the developer:
  changing one, adding a hypothesis or weakening a conclusion is not allowed. If a statement cannot be proved as
  written, return blocked with the goal Lean shows. Use only core Lean: `induction`, `simp`, `omega`,
  `by_cases`, `decide`, `rfl`, `unfold`. No Mathlib, no `native_decide`, no new axiom, no `sorry`. Do not modify
  lean/Golden/Purchase.lean or lean/Golden/Purchase/Equiv.lean: they are generated. lakefile.toml `globs` builds
  the new module; nothing needs to import it. As the invariant for your report: the three proofs must depend
  only on the axioms `propext`, `Classical.choice` and `Quot.sound`; check with a temporary `#print axioms` and
  remove it before reporting.
files:
  create:
    - lean/Golden/Purchase/Properties.lean
tests:
  - lean/Golden/Purchase/Properties.lean
context:
  read:
    - roadmap/zodac-1a-trust-chain.properties.lean
    - lean/Golden/Purchase.lean
    - lean/Semantics/Core.lean
    - lean/lakefile.toml
```

### Step s10: Check accepted theorem files with every supported TypeScript checker ✅ COMPLETED (2026-12-14)

```yaml step
id: s10
wave: 1
complexity: standard
class: undo
dependsOn: []
goal: >
  Create packages/frontend/tests/typescript-versions.test.ts, a vitest test (`test()`, never `it()`, timeout
  120_000 per test) proving that theorem files the subset accepts also pass `--strict` under every TypeScript
  checker an adopting project uses. The frontend itself always runs on its own typescript 6.0.3; this test
  protects the projects that type-check the same files with another checker. The four checkers, all installed at
  plan time; resolve each package directory with `createRequire` and read its `bin` field from its package.json
  rather than hard-coding the bin path: `typescript` 6.0.3 resolved from packages/frontend/package.json (bin
  `tsc`); and, resolved from the repo root package.json, `typescript-7.0.2` (alias of typescript 7.0.2, bin
  `tsc`), `tsgo-20260222` (alias of @typescript/native-preview 7.0.0-dev.20260222.1, bin `tsgo`) and
  `tsgo-20260707` (alias of @typescript/native-preview 7.0.0-dev.20260707.2, bin `tsgo`). Assert each
  package.json `version` is exactly 6.0.3, 7.0.2, 7.0.0-dev.20260222.1 and 7.0.0-dev.20260707.2, so a silent
  upgrade fails the test. Run each checker as `node <bin> -p <tsconfig>` (`node:child_process` `spawnSync`,
  capturing output) against a tsconfig.json written into a fresh `fs.mkdtempSync` directory: `{
  "compilerOptions": { "strict": true, "noEmit": true, "target": "es2022", "lib": ["es2022"], "types": [],
  "skipLibCheck": true }, "files": [<absolute paths>] }`. Test 1, one `test.each` row per checker: with files
  examples/golden/src/purchase.theorem.ts and packages/frontend/tests/fixtures/subset-tour.theorem.ts (absolute
  paths from `import.meta.dirname`), the exit status is 0; on failure, the test message includes the checker
  name and its output. Test 2, the negative control, one row per checker: a temp file `bad.theorem.ts` holding
  one exported function `f(a: bigint): bigint` whose body is `return a + 1` (a bigint plus a number) gives a
  non-zero exit status (the checkers use 1 or 2, so assert only that it is not 0) and output containing
  `TS2365`. Without this control a checker that never runs would pass test 1. Do not modify the tour file or the
  golden example: both were checked against all four checkers at plan time.
files:
  create:
    - packages/frontend/tests/typescript-versions.test.ts
tests:
  - packages/frontend/tests/typescript-versions.test.ts
context:
  read:
    - package.json
    - packages/frontend/package.json
    - packages/frontend/tests/fixtures/subset-tour.theorem.ts
    - examples/golden/src/purchase.theorem.ts
    - CONTRIBUTING.md
```

### Step s6: Build the frontend: check the subset and emit the AST ✅ COMPLETED (2026-12-14)

```yaml step
id: s6
wave: 2
complexity: complex
class: undo
dependsOn: [s3]
goal: >
  In packages/frontend, implement `compileFile`, which reads one theorem file with the TypeScript 6.0.3 compiler
  API (the package's own `typescript` dependency, imported as `import ts from 'typescript'`), rejects everything
  outside the phase 1 subset with a coded diagnostic, and otherwise returns the AST of the schema. Public API,
  re-exported from a new src/index.ts together with every export of src/ast.ts and src/diagnostics.ts: `type
  CompileResult = { readonly ok: true; readonly module: AstModule } | { readonly ok: false; readonly
  diagnostics: readonly Diagnostic[] }` and `function compileFile(file: string, options: { readonly sourceRoot:
  string }): CompileResult`. `source` in the module is `file` relative to `options.sourceRoot`, with `/`
  separators. Files: src/checker.ts (the only module that imports `typescript`, see below), src/types.ts (record
  declarations and type nodes to AstType), src/expressions.ts (expressions to AstExpr), src/functions.ts
  (function bodies to one expression), src/compile.ts (top-level walk, assembly). Use one typed object parameter
  wherever a function needs more than three. src/checker.ts keeps every call into the TypeScript compiler API in
  one place, so a backend on the TypeScript 7.1 API can later be added as one more file: it exports `function
  openFile(file: string): Checked`, where `Checked` exposes the parsed `ts.SourceFile`, `diagnostics(): readonly
  { line: number; column: number; message: string }[]` (the file's tsc diagnostics, 1-based positions, flattened
  messages), `isBigInt(node: ts.Node): boolean` (the node's type has `ts.TypeFlags.BigInt` or
  `ts.TypeFlags.BigIntLiteral`) and `recordAlias(node: ts.Expression): string | undefined`
  (`checker.getContextualType(node)?.aliasSymbol?.name`). The other modules walk `ts` syntax nodes but never
  call the program or the type checker directly. Program: `ts.createProgram([file], { strict: true, target:
  ts.ScriptTarget.ES2023, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext,
  noEmit: true, lib: ['lib.es2023.d.ts'], types: [] })`. If `ts.getPreEmitDiagnostics` reports anything for the
  file, return one S100 per tsc diagnostic (construct = the flattened tsc message) and stop. Top level: `type T
  = { readonly f: ... }` (exported or not) becomes an AstTypeDecl in source order; `function f(...): R { ... }`
  (exported or not) becomes an AstFunction in source order; anything else is S112, except imports and
  re-exports, which are S113. Types (syntactic, from the type nodes): `bigint` is int; a reference to a record
  alias declared above is record (declared below, or not a record alias: S119); `readonly T[]` and
  `ReadonlyArray<T>` are array; `T[]` and a property without `readonly` are S111; `number` is S101; `string` is
  S115; `boolean` is S117; `any`, `unknown`, `null`, `undefined`, a union, or an optional property is S105; a
  parameter or return type that is not written out is S118. Bodies: a block becomes one expression. `const x =
  e;` followed by the rest becomes let, and so does `const x: T = e;`, where T must be a type the subset accepts
  (it gives an object literal its declared record type and is otherwise not emitted); a `let` or `var`
  declaration is S102. `if (c) { A }` followed by the rest becomes if with else = the rest; `if (c) { A } else {
  B }` becomes if; each branch must end in a return, and a statement after a full if/else or after a return is
  S120, as is a block that ends without a return. `return e` gives e. Loops are S103; throw and try are S104;
  any other statement is S112. Conditions (in `if` and `?:`): a `<`, `<=`, `>`, `>=`, `===` or `!==` comparison
  whose operands are both typed bigint (check `checker.getTypeAtLocation(...).flags` against
  `ts.TypeFlags.BigInt | ts.TypeFlags.BigIntLiteral`) becomes cmp lt, le, gt, ge, eq, ne. Any other condition is
  S106. `==` and `!=` are S107, and so is `===` or `!==` on non-bigint operands. Expressions: a bigint literal
  becomes int, its value `BigInt(text.slice(0, -1)).toString()`; a numeric literal is S101; a string or template
  literal is S115; `true`, `false`, `&&`, `||`, `!` and a comparison outside a condition are S117; `null` and
  `undefined` are S105; an identifier in scope (parameter, const, fold acc or item) becomes var, any other
  identifier S108; parentheses are dropped; `+ - *` on bigint become bin add, sub, mul; `/` and `%` are S110;
  `**`, the bitwise and shift operators and unary `+` are S112; unary `-x` becomes bin sub with left int "0";
  assignment, compound assignment, `++` and `--` are S109; `c ? a : b` becomes if. Object literals become
  record: take the declared record type from `recordAlias(node)`, which reports it in a return, a `?:` branch, a
  call argument and an annotated `const`; with no declared record alias, or with a missing, extra, repeated,
  spread, method or computed property, the literal is S114. Emit the fields in the type's declared order
  whatever order the literal uses; shorthand `{ amount }` is `amount: amount`. Property reads `r.x` on a
  record-typed value become field; optional chaining is S105; any other property read, including `.length`, is
  S112. Calls: `f(a, b)` where f is a function declared above in the same file becomes call; a call to a
  function declared below, to itself, or to anything else is S108. `xs.reduce((acc, item) => body, init)` with
  exactly those two arguments, on a readonly array, with an arrow of exactly two plain identifier parameters and
  an expression or block body, becomes fold, with acc and item in scope in the body; any other method call is
  S108. An arrow function anywhere else, `as`, `satisfies` and the non-null `!` are S112. Names: every declared
  name (type, field, function, parameter, const, fold acc and item) must match `/^[A-Za-z][A-Za-z0-9]*$/`, must
  not be in `RESERVED_NAMES`, and must not shadow a function, a type or a name already in scope; otherwise S116.
  Collect every diagnostic in the file rather than stopping at the first (S100 aside), in source order, each
  with its 1-based line and column and the construct's source text as `construct`. tests/compile.test.ts:
  `compileFile` on examples/golden/src/purchase.theorem.ts with `sourceRoot` set to the repo root (resolved from
  `import.meta.dirname`) returns ok, and its module deep-equals `JSON.parse` of lean/Golden/Purchase.ast.json;
  `JSON.stringify(module, null, 2) + '\n'` equals that file's text, which pins key order; and `compileFile` on
  tests/fixtures/subset-tour.theorem.ts (written at plan time; it uses every construct the phase 1 subset
  accepts and passes all four TypeScript checkers of step s10) returns ok with five functions (negate, larger,
  clamp, sum, pathTotal) and a `Path` record whose `points` field is `{ kind: 'array', element: { kind:
  'record', name: 'Point' } }`. Do not modify the tour file: if the frontend rejects it, the frontend is wrong.
  tests/subset.test.ts: a helper writes a source string to a file in a fresh
  `fs.mkdtempSync(path.join(os.tmpdir(), 'subset-'))` directory and compiles it; one test per code S100 to S120
  asserts that a minimal source hitting it gives a diagnostic with that code and the right line; and positive
  tests compile `?:` in a return, a field shorthand, fields written out of declared order (emitted in declared
  order), unary minus, a `const` inside a reduce block body, and a call to a function declared above, each to
  the expected AST.
files:
  create:
    - packages/frontend/src/checker.ts
    - packages/frontend/src/types.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/src/functions.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/index.ts
    - packages/frontend/tests/compile.test.ts
    - packages/frontend/tests/subset.test.ts
tests:
  - packages/frontend/tests/compile.test.ts
  - packages/frontend/tests/subset.test.ts
context:
  read:
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - roadmap/zodac-1a-trust-chain.diagnostics.md
    - packages/frontend/src/ast.ts
    - packages/frontend/src/diagnostics.ts
    - examples/golden/src/purchase.theorem.ts
    - packages/frontend/tests/fixtures/subset-tour.theorem.ts
    - lean/Golden/Purchase.ast.json
    - packages/frontend/package.json
    - packages/frontend/tsconfig.json
    - tsconfig.base.json
    - CONTRIBUTING.md
```

### Step s7: Build the translator: AST JSON to generated Lean ✅ COMPLETED (2026-12-14)

```yaml step
id: s7
wave: 2
complexity: complex
class: undo
dependsOn: [s2]
goal: >
  Create the Translate library, which renders the definitions file and the equivalence file for one theorem
  module exactly as roadmap/zodac-1a-trust-chain.render-rules.md specifies; lean/Golden/Purchase.lean and
  lean/Golden/Purchase/Equiv.lean are the byte-exact targets for module `Golden.Purchase`, and where the rules
  and those files disagree, the files win. lean/Translate/Render.lean imports `Ast.Json` and defines `def
  Translate.renderDefs (m : Ast.Module) (moduleName : String) : String` and `def Translate.renderEquiv (m :
  Ast.Module) (moduleName : String) : String`, pure functions over the decoded AST. lean/Translate/Main.lean is
  the root of the existing `translate` executable in lean/lakefile.toml: `def main (args : List String) : IO
  UInt32` that takes exactly `<ast.json> <Module.Name> <outDir>`, loads the AST with `Ast.Module.load`, creates
  the directories it needs with `IO.FS.createDirAll`, writes `<outDir>/P.lean` and `<outDir>/P/Equiv.lean` (P is
  the module name with `.` replaced by `/`), and returns 0; a load or decode error prints the message to stderr
  and returns 1; wrong arguments print `usage: translate <ast.json> <Module.Name> <outDir>` to stderr and return
  2. lean/Translate/Tests.lean imports `Translate.Render` and `Ast.Json` and fails the build unless (as `#eval`
  IO actions that throw on a mismatch; the working directory is lean/) rendering `Golden/Purchase.ast.json` as
  `Golden.Purchase` equals the text of `Golden/Purchase.lean` and of `Golden/Purchase/Equiv.lean` exactly; on a
  mismatch, report the first differing line of each. Add unit checks on small modules built in Lean for the
  rules the golden example does not reach: nested arithmetic gets parentheses (`(a + b) * c`), an inline `?:` in
  a record field renders `(if c then a else b)`, a call argument that is a call is parenthesized, a negative
  literal renders `(-5)` inline and `.int (-5)` in the AST term, a zero-parameter function renders `def f : Int
  :=` and `table_f "f" [] = .ok (encode f)`, a `List (List Int)` field, and the callee list of a function
  calling g twice and h once is `g_correct, h_correct`. Do not modify lean/lakefile.toml, lean/Translate.lean or
  any Golden file. As the invariant for your report: rendering is deterministic and a pure function of the AST
  and the module name; nothing in the output depends on the paths given on the command line.
files:
  create:
    - lean/Translate/Render.lean
    - lean/Translate/Main.lean
    - lean/Translate/Tests.lean
tests:
  - lean/Translate/Tests.lean
context:
  read:
    - roadmap/zodac-1a-trust-chain.render-rules.md
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - lean/Golden/Purchase.ast.json
    - lean/Golden/Purchase.lean
    - lean/Golden/Purchase/Equiv.lean
    - lean/Ast/Json.lean
    - lean/Semantics/Core.lean
    - lean/Semantics/Tactic.lean
    - lean/lakefile.toml
```

### Step s8: Build the statement checker and its fixtures ✅ COMPLETED (2026-12-14)

```yaml step
id: s8
wave: 2
complexity: complex
class: undo
dependsOn: [s2]
goal: >
  Build the statement checker. It decides whether a function's translation is reported proven, and the Lean
  kernel is its only judge: the checker builds the complete expected equivalence statement from the frontend's
  AST JSON alone (the call chain from the JSON ASTs, encoders from the JSON record types, binder types from the
  JSON parameter types), then asks the kernel whether the theorem's proof proves that statement.
  roadmap/zodac-1a-trust-chain.kernel-recheck.lean is a validated plan-time probe of exactly this; follow its
  construction. lean/StatementCheck/Check.lean imports `Lean`, `Semantics` and `Ast.Json`. Open `Lean` and
  `Lean.Meta` but not `Semantics` (both define `Expr`; write `Semantics.` names qualified or open them
  selectively, as the probe does). Derive `ToExpr` for `Semantics.BinOp`, `Semantics.Expr` and
  `Semantics.FunDecl` with `deriving instance Lean.ToExpr for ...`. Define `structure Verdict where name :
  String, status : String, reasons : List String` (status `"proven"` or `"rejected"`), `def approvedAxioms :
  List Lean.Name := [``propext, ``Classical.choice, ``Quot.sound]`, and `def checkModule (ast : Ast.Module)
  (defs theorems : Lean.Name) : Lean.Meta.MetaM (List Verdict)`, one verdict per AST function, in order.
  Encoders, built from the AST and never from the generated `Encode` instances: an `int` is
  `Semantics.Encode.encode` at `Int` (the trusted instance in Semantics); a record `T` is `fun r =>
  Semantics.Value.record [("f1", enc1 r.f1), ...]` over the AST's fields in order, with `r.f` built by `mkAppM
  (defs ++ T ++ f) #[r]` and each field's encoder built the same way recursively; an array of t is `fun xs =>
  Semantics.Value.array (List.map enc_t xs)`. Structures first: every AST record type T must be a structure
  `defs ++ T` (`Lean.isStructure`) whose fields (`Lean.getStructureFields`) are exactly the AST field names in
  order, each projection having the Lean type of the AST field (int is `Int`, record n is `defs ++ n`, array t
  is `List t`; compare with `Lean.Kernel.isDefEq`). Otherwise every function is rejected with `structure <name>
  differs from the AST: fields <actual, comma-separated>, expected <AST, comma-separated>` or `structure <name>
  differs from the AST: field <f> has a different type`, and no other check runs. Then, for function `f` at
  position i, with `F := defs ++ f` and `C := theorems ++ (f ++ "_correct")`: (a) F or C missing from the
  environment adds `missing constant <name>` and skips the rest; (b) C not a theorem (`ConstantInfo.thmInfo`)
  adds `not a theorem`; (c) the expected statement is `∀ params, chain_i (mkStrLit f) [enc p, ...] = @Except.ok
  String Semantics.Value (encResult (F params))`, built with `withLocalDeclsD`, `mkListLit`, `mkAppOptM`, `mkEq`
  and `mkForallFVars` as in the probe, where `chain_0 := mkConst ``Semantics.noCalls` and `chain_i := mkApp2
  (mkConst ``Semantics.extend) chain_(i-1) (toExpr fn_i.toFunDecl)` over the AST functions up to and including
  f; (d) the kernel decides: `Lean.Kernel.Environment.addDecl (← getEnv).toKernelEnv {} (.thmDecl { name := <a
  fresh name such as `statementCheck` ++ f>, levelParams := [], type := expected, value := mkConst C })`; an
  `.error` adds `statement differs from the expected statement`. Do not use `Lean.addDecl` or any
  `MetaM`/`CoreM` declaration command for this: in Lean 4.36 they defer kernel checking, and a plan-time probe
  saw them report success for a theorem the kernel rejects. Never add the declaration to the environment either;
  the call only answers the question. (e) only to explain a kernel rejection, never to decide: if `defs ++ (f ++
  "_ast")` exists and its value is not `Lean.Kernel.isDefEq` to `toExpr f.toFunDecl`, also add `AST differs from
  the frontend's AST`; (f) `Lean.collectAxioms C` must contain only `approvedAxioms`, else `unapproved axioms:
  <comma-separated names>`. Status is proven when there are no reasons. lean/StatementCheck/Main.lean is the
  root of the existing `check-statements` executable (lakefile.toml already sets `supportInterpreter = true`):
  `unsafe def main (args : List String) : IO UInt32` taking exactly `<ast.json> <Module.Name>`; it loads the
  AST, calls `Lean.initSearchPath (← Lean.findSysroot)` and `Lean.enableInitializersExecution`, imports
  `<Module.Name>.Equiv` with `Lean.importModules`, runs `checkModule` with both namespaces set to the module
  name through `Lean.Meta.MetaM.toIO`, prints one line of JSON
  `{"module":"<M>","functions":[{"name":...,"status":...,"reasons":[...]}]}` to stdout, and returns 0 when every
  function is proven and 1 otherwise; usage, load and import errors go to stderr and return 2. Fixtures, each a
  module of lean/CheckFixtures/ with no `sorry` anywhere. ExtraHypothesis, SwappedStatement, UnapprovedAxiom and
  Missing import `Golden.Purchase.Equiv` and `Semantics` and state theorems about the `Golden.Purchase`
  definitions in their own namespace, proved with `translation_equiv` like lean/Golden/Purchase/Equiv.lean (a
  fixture's `decideMonth_correct` passes `Golden.Purchase.decideRequest_correct` to the tactic):
  ExtraHypothesis.lean (`decideRequest_correct` with an added hypothesis `(h : request.amount = 0)`, plus a
  correct `decideMonth_correct`); SwappedStatement.lean (a correct `decideRequest_correct`, and
  `decideMonth_correct` whose statement and proof are those of decideRequest); UnapprovedAxiom.lean (`axiom
  cheat : False`, `decideRequest_correct` proved by `cheat.elim`, plus a correct `decideMonth_correct`);
  Missing.lean (only `decideRequest_correct`). Two self-contained fixtures in the layout of
  lean/Golden/Purchase.lean: Literal.lean (`def addHundred (x : Int) : Int := x + 100`, its `_ast` with body
  `.bin .add (.var "x") (.int 100)`, `table_addHundred`, and a correct `addHundred_correct`); and
  WrongEncoder.lean (`structure Box where value : Int`, an `Encode Box` instance that ignores its argument, `fun
  _ => .record [("value", encode (0 : Int))]`, `def keep (b : Box) : Int := 0`, `keep_ast` with body `.field
  (.var "b") "value"`, `table_keep`, and `keep_correct` in the usual form, proved with `rfl` or `simp`: it is
  provable only because the wrong encoder hides the field, which is what the checker must catch).
  lean/StatementCheck/Tests.lean imports `StatementCheck.Check`, `Golden.Purchase.Equiv` and every fixture, and
  fails the build (a `#eval` in `MetaM` that throws on a mismatch; the working directory is lean/) unless: the
  golden AST from `Golden/Purchase.ast.json` against `Golden.Purchase` for both namespaces gives both functions
  proven; against theorems `CheckFixtures.ExtraHypothesis`, decideRequest is rejected with exactly [`statement
  differs from the expected statement`] and decideMonth proven; against `CheckFixtures.SwappedStatement`,
  decideMonth is rejected with that reason; against `CheckFixtures.UnapprovedAxiom`, decideRequest is rejected
  with exactly [`unapproved axioms: CheckFixtures.UnapprovedAxiom.cheat`]; against `CheckFixtures.Missing`,
  decideMonth is rejected with `missing constant CheckFixtures.Missing.decideMonth_correct`; the golden AST with
  the first `add` in decideRequest's body changed to `sub` (built in Lean) against `Golden.Purchase` rejects
  decideRequest with both `statement differs from the expected statement` and `AST differs from the frontend's
  AST`, and rejects decideMonth with `statement differs from the expected statement` (its call chain contains
  the changed AST); the golden AST with Totals' fields reordered rejects both functions with a `structure
  Golden.Purchase.Totals differs from the AST` reason; an AST built in Lean for addHundred against
  `CheckFixtures.Literal` is proven; and an AST built in Lean for keep (record Box with field value of kind int,
  result int) against `CheckFixtures.WrongEncoder` is rejected with `statement differs from the expected
  statement`, although Lean accepted `keep_correct`. Do not modify lean/lakefile.toml, the root files
  lean/StatementCheck.lean and lean/CheckFixtures.lean, or any Golden file. As the invariant for your report: a
  theorem is proven only if the kernel accepts its proof for the statement built from the AST JSON alone and its
  axioms are approved; name the test that fails if the kernel call were swapped for `Lean.addDecl`
  (ExtraHypothesis would turn proven) and the one that fails if encoders came from the generated instances
  (WrongEncoder).
files:
  create:
    - lean/StatementCheck/Check.lean
    - lean/StatementCheck/Main.lean
    - lean/StatementCheck/Tests.lean
    - lean/CheckFixtures/ExtraHypothesis.lean
    - lean/CheckFixtures/SwappedStatement.lean
    - lean/CheckFixtures/UnapprovedAxiom.lean
    - lean/CheckFixtures/Missing.lean
    - lean/CheckFixtures/Literal.lean
    - lean/CheckFixtures/WrongEncoder.lean
tests:
  - lean/StatementCheck/Tests.lean
context:
  read:
    - lean/Ast/Json.lean
    - lean/Semantics/Core.lean
    - lean/Semantics/Tactic.lean
    - lean/Golden/Purchase.lean
    - lean/Golden/Purchase/Equiv.lean
    - lean/Golden/Purchase.ast.json
    - lean/lakefile.toml
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - roadmap/zodac-1a-trust-chain.kernel-recheck.lean
  patterns: "lean/Golden/Purchase/Equiv.lean is the shape of a correct equivalence theorem; fixtures differ from it only where the goal says."
```

### Step s9: Build the zodac CLI: compile and verify ✅ COMPLETED (2026-12-14)

```yaml step
id: s9
wave: 3
complexity: standard
class: undo
dependsOn: [s6, s7, s8]
goal: >
  In packages/cli, build the `zodac` command (package.json already declares `"bin": { "zodac": "./src/main.ts"
  }` and depends on `@zodac/frontend`; Node runs the TypeScript directly). src/args.ts: `type Command = {
  readonly command: 'compile'; readonly file: string; readonly module: string; readonly leanProject: string;
  readonly out: string } | { readonly command: 'verify'; readonly module: string; readonly leanProject: string;
  readonly json: boolean } | { readonly command: 'help' }`, `class UsageError extends Error`, and `function
  parseArgs(argv: readonly string[]): Command` built on `node:util` `parseArgs`: `compile <file> --module <M>
  [--lean-project <dir>] [--out <dir>]` with `--lean-project` defaulting to `lean` and `--out` defaulting to the
  lean project; `verify --module <M> [--lean-project <dir>] [--json]`; `help`, `--help` or no arguments give
  help; anything else throws UsageError with a one-line message. A module name must match
  `/^[A-Z][A-Za-z0-9]*(\.[A-Z][A-Za-z0-9]*)*$/`. src/compile.ts: `async function compile(command):
  Promise<number>` runs `compileFile(file, { sourceRoot: process.cwd() })`, which returns `CompileResult = {
  readonly ok: true; readonly module: AstModule } | { readonly ok: false; readonly diagnostics: readonly
  Diagnostic[] }` (defined in packages/frontend/src/compile.ts); narrow on `result.ok`. When `ok` is false it
  prints each diagnostic with `formatDiagnostic` to stderr and returns 1; otherwise it writes
  `JSON.stringify(module, null, 2) + '\n'` to `<out>/<P>.ast.json` (P = module with `.` replaced by `/`,
  creating directories), then runs `lake exe translate <absolute json path> <M> <absolute out>` with the lean
  project as working directory, passing its stderr through, and returns 0 when it exits 0 and 1 otherwise.
  src/verify.ts: `async function verify(command): Promise<number>` reads `<leanProject>/<P>.ast.json` for the
  function names; runs `lake build <M>.Equiv` in the lean project; if that fails, every function is unproven
  with reason `equivalence module did not build`, and the last 20 lines of lake's output go to stderr; otherwise
  it runs `lake exe check-statements <P>.ast.json <M>` in the lean project and reads its JSON line (exit 0 or 1;
  exit 2 is an error: print its stderr and return 2). The report is `{ module, functions: [{ name, translation:
  { status: 'proven' | 'unproven', reasons }, nodeComparison: { status: 'not-run' }, properties: { status:
  'not-tracked' } }] }`; with `--json` print it as one line of JSON, otherwise one line per function: `<name>:
  translation from AST proven | Node comparison: not run | properties: not tracked`, with `unproven (<reasons
  joined by '; '>)` in place of `proven` when it is not. Return 0 when every function is proven and 1 otherwise.
  src/main.ts starts with `#!/usr/bin/env node`, parses `process.argv.slice(2)`, prints help text listing both
  commands, runs the command, sets `process.exitCode`, and turns a UsageError into its message on stderr and
  exit code 2. tests/cli.test.ts (vitest, `test()`, timeout 600_000 for the tests that run lake): parseArgs
  accepts each form and rejects an unknown command, a missing `--module` and a lower-case module name; running
  `node packages/cli/src/main.ts compile examples/golden/src/purchase.theorem.ts --module Golden.Purchase --out
  <fresh temp dir>` from the repo root exits 0 and writes Golden/Purchase.ast.json, Golden/Purchase.lean and
  Golden/Purchase/Equiv.lean identical to the committed files under lean/ (this is the regenerate-without-diff
  check); compiling a temp file containing `export function f(a: bigint): bigint { const x = 1; return a }`
  exits 1 with `S101` on stderr; and `node packages/cli/src/main.ts verify --module Golden.Purchase --json` from
  the repo root exits 0 with both decideRequest and decideMonth `proven`. Do not modify
  packages/cli/package.json. A first attempt at this step already wrote args.ts, verify.ts, main.ts and the
  test, which type-check and whose other tests pass; review them against this goal and change only what it
  requires, chiefly compile.ts. Print through `process.stdout.write` and `process.stderr.write`, not `console`,
  so lint stays clean.
files:
  create:
    - packages/cli/src/args.ts
    - packages/cli/src/compile.ts
    - packages/cli/src/verify.ts
    - packages/cli/src/main.ts
    - packages/cli/tests/cli.test.ts
tests:
  - packages/cli/tests/cli.test.ts
context:
  read:
    - packages/cli/package.json
    - packages/cli/tsconfig.json
    - packages/frontend/src/index.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/src/diagnostics.ts
    - lean/Translate/Main.lean
    - lean/StatementCheck/Main.lean
    - lean/lakefile.toml
    - lean/Golden/Purchase.ast.json
    - tsconfig.base.json
    - CONTRIBUTING.md
```

## Success Criteria

1. `pnpm lean:build` builds every Lean library and both executables, with no `sorry` anywhere.
2. `pnpm test` passes. That includes these tests:
   - `packages/cli/tests/cli.test.ts`: `zodac compile` reproduces `lean/Golden/Purchase.ast.json`, `lean/Golden/Purchase.lean` and `lean/Golden/Purchase/Equiv.lean` with no difference, and `zodac verify --module Golden.Purchase` reports both functions proven.
   - `packages/frontend/tests/subset.test.ts`: covers every diagnostic code S100 to S120.
   - `examples/golden/tests/purchase.test.ts`: the golden example's behaviour in Node.
   - `packages/frontend/tests/typescript-versions.test.ts`: the golden example and the tour file pass all four TypeScript checkers, and each checker rejects a type error.
3. `lean/StatementCheck/Tests.lean` builds. It asserts that the checker rejects:
   - an added hypothesis;
   - a swapped statement;
   - an unapproved axiom;
   - a different AST, which also rejects the function that calls it;
   - a wrong encoder;
   - reordered structure fields;
   - a missing theorem;

   and that it accepts the golden module and an Int-literal fixture.
4. `lean/Golden/Purchase/Properties.lean` proves `conservation`, `exact_tiers` and `saved_example_200_plus_40` as approved, depending only on `propext`, `Classical.choice` and `Quot.sound`.
5. The full gate is green: lint, typecheck, test, format check, banned words, the Lean build and the decision-log check.

## Out of scope

Plan 1b (the rest of phase 1):
- the value codec, in TypeScript and Lean;
- both DRT loops, with fast-check installed then;
- the old-style implementation in floating-point dollars, its recorded cases and the replay against it;
- the subset lint rules for oxlint and ESLint;
- the six acceptance checks as automated fixtures (this plan's checker fixtures already cover check 3);
- the phase 1 cost report.

A frontend backend on the TypeScript 7.1 API (`typescript/sync`), with a test that both backends emit identical AST JSON. Trigger: TypeScript 7.1 released as stable. 7.0.2 has no API at all, and 7.1 is a release candidate whose API is a client to a separate native process with its own syntax-tree types.

Type-aware subset lint through oxlint-tsgolint, which the first adopter runs: plan 1b, with the other lint rules.

Later phases: everything in phases 2 to 6. That includes the lock file, governance tooling (`zodac approve`), mutation testing, CI wiring and a publishable build of the packages.

## Key Design Decisions

1. **Golden example: AI API token purchase approval.** [Repair] Closed by the developer.
   - Chose an invented approval policy (auto-approve to $250 a month, escalate to $1,000, reject beyond), over the leave balance in the original spec.
   - Because it relates to software factories, carries the same hard cases, and keeps adopter material out of the public repository.
   - Commits us to: requests decided whole, escalated spend counting as committed, and processing by time with the id breaking ties. The spec's phase 1 sections were rewritten to match.
2. **The translator is a Lean executable writing committed `.lean` files, behind a `zodac` CLI.** [Repair] Closed by the developer.
   - Chose `lake exe translate` and `lake exe check-statements`, wrapped by `zodac compile` and `zodac verify`.
   - Over a Lean command elaborating in place, and over a generator written in TypeScript.
   - Because committed files show diffs in review, and the generator stays next to the semantics it must match.
   - Commits us to: the CLI as the only public entry point, and the `bin` name as the one place the tool name appears.
3. **typescript 6.0.3 is the frontend's runtime dependency, behind one adapter module.** [Repair] Closed by the developer.
   - TypeScript 7.0.2 ships no JavaScript compiler API. 7.1, still a release candidate, ships a different one: a client to a separate native process. The frontend's checks ported to it in a plan-time probe, but a record literal's type alias comes back as a handle that needs a further call to resolve.
   - Commits us to: every compiler API call in `packages/frontend/src/checker.ts`, and a 7.1 backend once 7.1 is stable.
4. **Semantics design and approved axioms.** [Migrate] Closed by the developer: option (a).
   - **Options:**
     - (a) As prototyped: values stay in `encode` form in proofs, call tables are built by `extend`, `if` goes through `choose`, and one macro proves every equivalence.
     - (b) Unfolded encodings with a proof step shaped for each call site. The first prototype needed this, and a fixed tactic cannot emit it.
   - **Forced by:** the spec requires one fixed tactic, and only (a) proved calls both inside and outside folds with one macro.
   - **Approved axioms:** `propext`, `Classical.choice`, `Quot.sound`. The kernel reports exactly these for the prototype's proofs. `native_decide` shows up as the axiom `Lean.ofReduceBool`, so it is rejected too.
   - **Pulls in:** the developer, who owns the trusted base.
5. **Phase 1 subset: no boolean values, no division, plain names.** [Migrate] Closed by the developer: option (a), on the condition that phase 2 adds booleans and division. The spec's phase 2 row now lists both.
   - **Options:**
     - (a) Comparisons appear only as `if` and `?:` conditions; division and modulo are rejected; names are letters and digits, not reserved words.
     - (b) Booleans as values, with `&&`, `||` and `!` modelled in `eval`, and the translator escaping identifiers.
   - **Forced by:** nothing in the golden example needs (b). Each boolean operator adds a short-circuit rule to the trusted `eval` and a case to the tactic, and escaping adds a rule to the untrusted translator that nothing tests.
   - **Pulls in:** the developer. Booleans return with unions in phase 2, and division with `Result`.
6. **The target shape of the generated Lean is agreed before the translator exists.** [Repair] Closed by the developer. The spec requires this.
   - `lean/Golden/Purchase.lean` and `Equiv.lean` were written at plan time and build. Step s7's test requires the translator to reproduce them exactly.
   - Only this repository's property files depend on the shape today (decision map row B17).
7. **AST JSON v1** (`roadmap/zodac-1a-trust-chain.ast-schema.md`). [Repair] Closed by the developer.
   - Integers travel as decimal strings. Record fields come in declared order. A comparison is its own kind (`cmp`), so a boolean can appear only as a condition.
   - Nothing outside the repository reads it yet (decision map row B2).
8. **The statement checker: a kernel re-check against a statement built from the AST JSON.** [Migrate] Closed by the developer, changed from the first proposal.
   - **Options:**
     - (a) Per-part comparisons, the first proposal: the AST constant by definitional equality, the call table textually, the statement by definitional equality limited to abbreviations, axioms against a list. It never checked the generated `Encode` instances, so an encoder that hides a field could make a meaningless theorem pass. It also relies on the elaborator's equality checks, which sit outside the kernel.
     - (b) Everything textual. Integer literals turned out to compare fine (the first proposal said otherwise, from a plan-time reading of one side only). But the form Lean gives an elaborated statement can change between releases, and it would still need its own encoder rule.
     - (c) Build the whole expected statement from the AST JSON: the call chain from the JSON ASTs, encoders from the JSON record types, binder types from the JSON. Then ask the kernel, through `Lean.Kernel.Environment.addDecl`, whether the theorem's proof proves it. Plus two checks: structures match the JSON's fields exactly, and axioms are approved.
   - **Chose (c).** The kernel is already the trusted base, so the checker adds no comparison logic of its own that has to be trusted. Encoders are bound by construction, and added hypotheses, substituted ASTs and wrong encoders all fail for one reason.
   - **Checked at plan time** (`roadmap/zodac-1a-trust-chain.kernel-recheck.lean` holds the probe; the wrong-encoder case was a second probe with the same construction):
     - The golden theorem is accepted, in under half a second.
     - An added hypothesis, a changed AST and a wrong encoder are each rejected, although Lean accepts all three proofs.
     - Literals compare correctly.
   - **Commits us to:**
     - Per-part checks only explain a rejection; they never decide.
     - The synchronous kernel call: in Lean 4.36, `Lean.addDecl` defers kernel checking, and in the probe it reported success for theorems the kernel rejects.
   - **Pulls in:** the developer, because this code decides the "proven" verdict (decision map row B21).
9. **The golden example's property statements** (`roadmap/zodac-1a-trust-chain.properties.lean`). [Migrate] Closed by the developer.
   - Approved in plain words in the plan review, which is phase 1's by-hand governance step.
   - Step s5 may only prove them, never change them. All three were checked to be provable at plan time.
10. **The value codec moves to plan 1b.** [Undo] Nothing in 1a reads or writes values, so building it here would give it no user.
11. **The tool's name stays out of generated identifiers.** [Undo] The simp set is `translation_simp`, the tactic `translation_equiv` and the executables `translate` and `check-statements`, as the spec's "cheap to rename" constraint requires.
12. **The TypeScript checkers Zodac supports for theorem files.** [Repair] Closed by the developer.
    - The four checkers: typescript 6.0.3; typescript 7.0.2; and @typescript/native-preview 7.0.0-dev.20260222.1 (the first adopter) and 7.0.0-dev.20260707.2 (a second project). All are installed as root dev dependencies under version-named aliases, and each is pinned by an exact version check in step s10's test.
    - Chose to test the exact checkers adopting projects run, over supporting "the two latest versions" in the abstract. The two adopters' checkers are development builds that "latest" does not name.
    - Commits us to: adding a project's checker to the matrix when it adopts Zodac or upgrades its checker, and removing one when no adopter uses it. Every construct added to the subset goes into the tour file.

## Open risks for the end-of-run review

- **The tactic is proven only on the shapes tried so far.** Those are the golden functions, the helper-extraction refactor, and the fixtures in steps s1 and s8.
  - Never tried: a `?:` inside a record field or a call argument, a `let` inside a fold body, and nested folds.
  - Options: add those shapes as fixtures in 1b, or let the first real module find them. The spec's verdict ladder keeps a failure non-blocking.
- **Parallel `lake build` runs.** Waves 1 and 2 each have Lean steps building at the same time. Their new modules are disjoint, and the shared modules were built at plan time, so they should not contend. A spurious failure would show up as a blocked step and a rerun.
- **The CLI's tests run `lake` and are slow.** `pnpm test` will take minutes. Options: tag them and run them only at the gate, or accept it.
- **The `zodac` bin points at a `.ts` file.** That works in the workspace on Node 22.18 and later, but the package can't be published like that. A build step is needed before any release.
- **The checker matrix covers the tour file and the golden example only.** A construct the frontend accepts but the tour does not use could still type differently under tsgo. Options: a rule that every new accepted construct joins the tour (decision 12), or also running the matrix on every theorem file a project compiles, from `zodac verify`.
- **Two matrix entries are development builds of @typescript/native-preview.** npm keeps them, but they will not get fixes. They stay only while an adopter pins them.
- **The kernel re-check's cost on large modules is unmeasured.** It took under half a second for the golden example. The kernel unfolds call tables and encoders to compare them, and a module with many functions repeats the call chain in every statement. It is measured in plan 1b's cost report.
- **`Classical.choice` is in the approved axioms.** It enters through `simp` and `split`. It is standard, but it means the equivalence proofs are not constructive.

## Wave Plan

| Wave | Steps | Why they are independent |
| --- | --- | --- |
| 1 | s1, s2, s3, s4, s5, s10 | Each creates its own files. The three Lean steps build disjoint new modules on top of modules built at plan time, and no step edits a root file or `lakefile.toml`. s10 needs only the checkers and files written at plan time. |
| 2 | s6, s7, s8 | s6 needs s3's contracts, and s7 and s8 need s2's AST reader. Their files are disjoint, and s7 and s8 build different Lean libraries. |
| 3 | s9 | The CLI calls the frontend (s6), `translate` (s7) and `check-statements` (s8). |

Agents by tier:
- **trivial (sonnet, medium):** one (s4).
- **standard (inherited model, medium):** five (s1, s2, s3, s9, s10).
- **complex (inherited model, high):** four (s5, s6, s7, s8).

With ten steps, the gate checks the tree after wave 2.

## Affected Files Summary

| Area | Created by the run | Written at plan time |
| --- | --- | --- |
| Lean semantics | `lean/Semantics/Tests.lean` | `lean/Semantics.lean`, `lean/Semantics/{Attr,Core,Tactic}.lean` |
| AST reader | `lean/Ast/{Json,Tests}.lean` | `lean/Ast.lean` |
| Translator | `lean/Translate/{Render,Main,Tests}.lean` | `lean/Translate.lean` |
| Statement checker | `lean/StatementCheck/{Check,Main,Tests}.lean`, `lean/CheckFixtures/{ExtraHypothesis,SwappedStatement,UnapprovedAxiom,Missing,Literal,WrongEncoder}.lean` | `lean/StatementCheck.lean`, `lean/CheckFixtures.lean` |
| Golden example | `lean/Golden/Purchase/Properties.lean`, `examples/golden/tests/purchase.test.ts` | `lean/Golden.lean`, `lean/Golden/Purchase.ast.json`, `lean/Golden/Purchase.lean`, `lean/Golden/Purchase/Equiv.lean`, `examples/golden/{package.json,tsconfig.json,src/purchase.theorem.ts}` |
| Frontend | `packages/frontend/src/{ast,diagnostics,checker,types,expressions,functions,compile,index}.ts`, `packages/frontend/tests/{diagnostics,compile,subset,typescript-versions}.test.ts` | `packages/frontend/{package.json,tsconfig.json}`, `packages/frontend/tests/fixtures/subset-tour.theorem.ts` |
| CLI | `packages/cli/src/{args,compile,verify,main}.ts`, `packages/cli/tests/cli.test.ts` | `packages/cli/{package.json,tsconfig.json}` |
| Repo | | `package.json` (the three aliased checkers), `lean/lakefile.toml`, `tsconfig.base.json`, `pnpm-workspace.yaml` (adds `examples/*`), `vitest.config.mts` (adds `examples/*`), `pnpm-lock.yaml` |
| Plan references | | `roadmap/zodac-1a-trust-chain.{ast-schema.md,diagnostics.md,render-rules.md,properties.lean,kernel-recheck.lean}` |

## Runbook

### Before the run (done at plan time, reviewed with this plan)

1. The main session wrote the files in the right-hand column above and checked them:
   - `lake build Semantics Golden.Purchase.Equiv` succeeds.
   - The property statements prove.
   - `pnpm install` added typescript 6.0.3 to `@zodac/frontend` and linked `@zodac/cli` to it.
   - `pnpm add -D -w` installed the three aliased checkers. All four checkers pass the golden example and the tour file, and reject a type error.
2. Done on 2026-12-14: the developer reviewed this plan and approved decisions 4, 5, 6, 7 and 9 as proposed, and decision 8 changed to the kernel re-check. The main session recorded them as `closed` rows superseding the `proposed` ones, and added booleans and division to the spec's phase 2 row, which was the condition on decision 5.
3. Accept the workspace trust dialog, so the agents' frontmatter hooks restrict their Bash.

### Running the plan

1. The developer asks to run it: Workflow with `scriptPath: roadmap/workflows/zodac-1a-trust-chain.mjs`. The run goes from the first wave to the result without stopping; the developer's review comes after it, on the Final report.
2. On green, the workflow's own scribe has already written the Progress section; the main session spot-checks it against `results` instead of writing it.
3. If `status` is `blocked`:
   - The run finished every step that did not wait on a stopped one. It returns:
     - `blocked`: the steps that failed or were lost;
     - `red`: steps whose files still failed a wave check after repair;
     - `skipped`: the steps behind either;
     - the final gate's `verdict` for the tree as it stands.
   - Fix the plan for the blocked steps and the code for the red ones, then regenerate the script.
   - Run it again with `args: { completed: <the returned results> }` and no `resumeFromRunId`. Finished steps are skipped, so only the fixed and skipped steps run.

   If `status` is `red`: fix what remains in the main session or re-plan; the recording falls back to the main session. Read the returned `acceptance` report even on green, because its `note` findings are real deviations that were never repaired.
4. On green, run `/simplify`, then review in the two passes of `.claude/REVIEW-RISKS.md`:
   - Pass 1 is `/code-review` at **medium** effort over the whole diff, delegated to a `model: sonnet` general-purpose agent.
   - Pass 2 is one agent per risk category that has changed files. Most of this plan's files fall under "The trusted base" and "JavaScript and Lean disagreeing".

   Verify each finding against the code, then triage: fix what matters, and list what was skipped and why. Re-run the touched checks, then run Pass 2 again over the files the fixes changed.
5. Record every decision an agent reports in its results with `pnpm decision add`.
6. Emit the **Final report** as the turn's closing message. Never `git add` or `git commit`; staging is the developer's.
7. Then plan 1b.

## Progress

---
**Progress Update - Step s1** (2026-12-14)

✅ Completed
- Created `lean/Semantics/Tests.lean`, pinning the trusted semantics. Core.lean and Tactic.lean were not touched.
- step-test: PASS lean [Semantics.Tests]. step-check: PASS lean build [1 module(s)]; PASS lean sorry; PASS words.

📝 Important notes:
- Checks (1)-(10) are proved by `rfl`, because `Value` has no `DecidableEq`.
- Check (10)'s `FunDecl` is written inline.
- Chose `2 * 3 = 6` for mul. The shadowing case `let x = 4 in let x = 9 in x` gives 9.

🔍 Considerations for next steps:
- Any change to `Value` that adds `DecidableEq` could let these checks move to `decide`. Not required.
---

---
**Progress Update - Step s2** (2026-12-14)

✅ Completed
- Created `lean/Ast/Json.lean` (the AST JSON v1 reader) and `lean/Ast/Tests.lean`.
- step-test: PASS lean [Ast.Tests], red before Json.lean existed. step-check: PASS lean build [2 module(s)]; PASS lean sorry; PASS words.

📝 Important notes:
- `FunDecl` has no `Repr`, so Tests compares the repr of `(name, params, body)`.
- Two extra checks were added beyond the goal.
- `Ty.fromJson?` and `exprFromJson?` are `partial def`.
- `Module.load` wraps `readFile` errors with the path.

🔍 Considerations for next steps:
- Steps s7 and s8 read the AST through `Ast.Module.load` and `Function.toFunDecl`.
---

---
**Progress Update - Step s3** (2026-12-14)

✅ Completed
- Created `packages/frontend/src/ast.ts`, `packages/frontend/src/diagnostics.ts` and `packages/frontend/tests/diagnostics.test.ts`.
- step-test: PASS vitest [diagnostics.test.ts] (5 passed). step-check: PASS format; PASS lint; PASS types packages/frontend; PASS words.

📝 Important notes:
- The `if` expression's `cond` is typed `AstExpr` rather than narrowed to `cmp` (the schema says "a `cmp`"). Property names match the schema. Declared by the implementer and noted by acceptance.

🔍 Considerations for next steps:
- If the schema's `cmp` restriction should show in the type, narrow `cond` in `ast.ts` and adjust step s6's emitter.
---

---
**Progress Update - Step s4** (2026-12-14)

✅ Completed
- Created `examples/golden/tests/purchase.test.ts`, covering the seven behaviours of the goal.
- step-test: PASS vitest [purchase.test.ts] (7 tests passed). step-check: PASS format; PASS lint; PASS types examples/golden; PASS words.

📝 Important notes:
- None.

🔍 Considerations for next steps:
- None.
---

---
**Progress Update - Step s5** (2026-12-14)

✅ Completed
- Created `lean/Golden/Purchase/Properties.lean` with `conservation`, `exact_tiers` and `saved_example_200_plus_40`.
- step-test: PASS lean [Golden.Purchase.Properties]. step-check: PASS lean build [1 module(s)]; PASS lean sorry; PASS words.

📝 Important notes:
- Statements were copied unchanged.
- Proofs use `ite_true` and `ite_false`, because `if_true` and `if_false` are deprecated.
- Axioms were checked with a temporary `#print axioms`, then removed: `conservation` and `exact_tiers` use `propext` and `Quot.sound`; the saved example uses none.

🔍 Considerations for next steps:
- The `#print axioms` check is not saved in the file. Re-run it if the proofs change.
---

---
**Progress Update - Step s10** (2026-12-14)

✅ Completed
- Created `packages/frontend/tests/typescript-versions.test.ts`.
- step-test: PASS vitest [typescript-versions.test.ts] (8 passed). step-check: PASS format; PASS lint; PASS types packages/frontend; PASS words.

📝 Important notes:
- No red phase, because this step adds only a test.
- Added a guard for a missing `bin` entry, which TS2345 required.

🔍 Considerations for next steps:
- Per decision 12, every construct added to the subset goes into the tour file.
---

---
**Progress Update - Step s6** (2026-12-14)

✅ Completed
- Created `packages/frontend/src/{checker,types,expressions,functions,compile,index}.ts` and `packages/frontend/tests/{compile,subset}.test.ts`.
- step-test: PASS vitest [compile.test.ts, subset.test.ts] (44 passed). step-check: PASS lint [8 file(s)]; PASS types packages/frontend; PASS words.

📝 Important notes:
- The diagnostic `file` field is the module source path.
- `checker.ts` is the only module importing `typescript`. It re-exports `ts`, and `types.ts`, `expressions.ts`, `functions.ts` and `compile.ts` use that re-export for syntax kinds and node guards. Type questions go only through `Checked.isBigInt` and `Checked.recordAlias`. Noted by acceptance: the goal is met, but a TS 7.1 backend would also have to replace these syntax-level uses.

🔍 Considerations for next steps:
- A TS 7.1 backend is more than one added file while other modules use `ts` syntax kinds and guards. See decision 3.
---

---
**Progress Update - Step s7** (2026-12-14)

✅ Completed
- Created `lean/Translate/Render.lean`, `lean/Translate/Main.lean` and `lean/Translate/Tests.lean`.
- step-test: PASS lean [Translate.Tests]. step-check: PASS lean build [3 module(s)]; PASS lean sorry; PASS words.

📝 Important notes:
- Order of first call is a left-to-right pre-order walk of the AST.

🔍 Considerations for next steps:
- Step s9's `zodac compile` runs `lake exe translate` and is checked against the committed Golden files.
---

---
**Progress Update - Step s8** (2026-12-14)

✅ Completed
- Created `lean/StatementCheck/{Check,Main,Tests}.lean` and the six fixtures in `lean/CheckFixtures/` (ExtraHypothesis, SwappedStatement, UnapprovedAxiom, Missing, Literal, WrongEncoder).
- step-test: PASS lean [StatementCheck.Tests]. step-check: PASS lean build [9 module(s)]; PASS lean sorry; PASS words.

📝 Important notes:
- Two extra tests: a Prop-typed def gives "not a theorem", and an undeclared record type throws.
- The record encoder only uses types declared before the record.
- Wave-2 repair: `Check.lean` now imports `Semantics.Attr`, `Semantics.Core` and `Semantics.Tactic` instead of the `Semantics` root, to fix a link error in the `check-statements` exe (the `Semantics.+` glob leaves the root module out of the linked objects). `WrongEncoder.lean`'s unused binder in `keep` was renamed to `_`. The imported content is the same; acceptance noted it as a deviation from the goal's import list.
- `keep_correct` in `WrongEncoder.lean` is proved by `translation_equiv [table_keep, keep_ast, keep, getField, Box.encode_any]`, using an extra lemma `Box.encode_any` that the goal does not list, instead of `rfl` or `simp`. Lean accepts it (Tests.lean checks it is a `thmInfo`) and the checker rejects it with `statement differs from the expected statement`. The implementer's report did not mention this; acceptance noted it.

🔍 Considerations for next steps:
- Any new module that links `check-statements` should import the specific `Semantics.*` modules, not the root.
---

---
**Progress Update - Step s9** (2026-12-14)

✅ Completed
- Created `packages/cli/src/{args,compile,verify,main}.ts` and `packages/cli/tests/cli.test.ts`. `args.ts` and the test from the first attempt already matched the goal.
- Fixed `compile.ts`: it read `result.diagnostics.length` before narrowing the `CompileResult` union. It now checks `!result.ok` first, writes each `formatDiagnostic` line to stderr and returns 1. The `await` on the synchronous `compileFile` was removed, and the lake spawn moved into a `translate` helper.
- `verify.ts` and `main.ts` now use `process.stdout.write` and `process.stderr.write` instead of `console`.
- Gap closure (`gap-s9`): report building moved out of `verify()` into the exported pure function `toReport(module, found)`, which maps any check-statements status other than `proven` (for example `rejected`) to `unproven`. The local `Verdict.status` type is now `string`. Text output and exit code are unchanged. Added the test "report maps a rejected check-statements verdict to unproven", which failed before the fix (`toReport is not a function`) and does not need Lean.
- step-test: PASS vitest [cli.test.ts] (9 passed after the first fix, 10 passed after gap-s9). step-check: PASS format; PASS lint; PASS types packages/cli; PASS words.

📝 Important notes:
- No deviations from the plan.

🔍 Considerations for next steps:
- The 9-test run took 1.44s including the two tests that run lake, so lake had already built everything. This run did not time a cold Lean build.
---

---
**Progress Update - Run summary** (2026-12-14)

✅ Completed
- All ten plan steps (s1 to s10) are done, plus the gap step `gap-s9`.
- Gate verdict: green, no failures. The verdict lists these as unexpected files, which are plan and workflow artifacts and the root manifests: `package.json`, `pnpm-lock.yaml`, `roadmap/decision-log.csv`, `roadmap/feature-prep-provable-typescript→lean-compiler.md`, `roadmap/workflows/`, `roadmap/zodac-1a-trust-chain.kernel-recheck.lean`, `roadmap/zodac-1a-trust-chain.md`. The gate commands themselves were not listed in the verdict I received.
- Repair: one repair round in wave 2 for s8 (the link error and the unused binder described above). s9's first attempt was reviewed and its `compile.ts` fixed.
- Acceptance report: status `gaps`, four findings, all grade `note`. One gap step (`gap-s9`) was run for s9, described in its entry. The notes are recorded as declared deviations:
  - s8: `Check.lean` imports `Semantics.Attr`, `Semantics.Core` and `Semantics.Tactic` instead of `Semantics`. Same content; nothing missing.
  - s8: `WrongEncoder.lean`'s `keep_correct` uses `translation_equiv` with the extra lemma `Box.encode_any`, not `rfl` or `simp`. The checker still rejects it.
  - s3: the `if` variant's `cond` is typed `AstExpr`, not narrowed to `cmp`.
  - s6: `typescript` is imported only in `checker.ts`, but other modules use its re-export for syntax kinds and node guards.

📝 Important notes:
- Nothing here was deployed or observed live. Everything recorded comes from the step results, the gate verdict and the acceptance report.

🔍 Considerations for next steps:
- The review in the Runbook still applies: `/simplify`, then the two passes of `.claude/REVIEW-RISKS.md`, and `pnpm decision add` for any decision agents reported.
- Plan 1b follows.
---

---
**Progress Update - Main session after the run** (2026-12-14)

✅ Completed
- **Root cause of the wave-2 link error:** `globs = ["X.+"]` in `lean/lakefile.toml` matches only a library's submodules. It drops the root module from what executables link. `globs = ["X.*"]` matches the root and every submodule.
  - This was reproduced in a scratch Lake project: the same executable failed to link with `Semantics.+` and linked with `Semantics.*`, and `Semantics.*` still built a submodule nothing imports.
  - All six libraries now use `.*`.
  - `lean/StatementCheck/Check.lean` is back to a single `import Semantics`, with the repair's workaround comment removed.
- **Full gate after the fix:** green. `pnpm lean:build` (no `sorry`), lint, typecheck, test (531 passed in 22 files), format check, banned words, build and the decision-log check all pass.
- **End to end:**
  - `node packages/cli/src/main.ts verify --module Golden.Purchase` reports both functions' translation from AST proven, and exits 0.
  - `compile` into a temporary directory reproduces `Purchase.ast.json`, `Purchase.lean` and `Purchase/Equiv.lean` identical to the committed files.

📝 Important notes:
- The plan-time choice of `.+` came from a misread test: `Golden.*` had failed only because `Golden.lean` did not exist yet.
- The acceptance note on s6 qualifies key design decision 3. A TypeScript 7.1 backend replaces `checker.ts` and also the syntax-kind and node-guard uses in the other frontend modules, because the 7.1 API has its own syntax-tree types.
---

---
**Progress Update - Review** (2026-12-14)

✅ Completed
- **`/simplify`** (four angles). Applied:
  - one CLI module for the module-to-path rule and the `lake` runner;
  - a lazy frontend import in `compile`;
  - one `modulePath` helper in the translator;
  - `DiagnosticCode` derived from its table;
  - `skipLibCheck` in the frontend;
  - an unreachable branch and a forwarding helper removed.
- **Pass 1 and Pass 2 of `.claude/REVIEW-RISKS.md`.** Five reviewers ran, then three re-reviews of the fixes. "The value boundary" was skipped because it has no files yet: there is no codec or generator. Material that must not leave the adopter was checked by search, and none was found.
- **Fixed after verification:**
  - **The checker trusted unchecked proofs.** A theorem added with `debug.skipKernelTC` was reported proven with no axioms; a staged false theorem confirmed it. The checker now replays the theorem and every non-toolchain dependency through the kernel (`Lean.Kernel.Environment.replay`), with a toolchain set read from the replay base itself. The new fixture is `CheckFixtures/UncheckedProof.lean`.
  - **Calls to a non-adjacent earlier function could not prove.** Generated skip lemmas now handle them, listed in source order. This was proved end to end on three-, four- and five-function modules. The golden files are unchanged.
  - **`zodac` exit codes:** 0 when everything is proven, 1 for unproven or rejected, 2 for any tooling failure. Verdicts are cross-checked against the AST's functions and the checker's exit code. An AST with no functions is an error, `translate` output is checked to exist, and a fake `lake` in the tests covers each case.
  - **Frontend:** more Lean keywords are reserved as names, and `@ts-ignore`, `@ts-expect-error` and `@ts-nocheck` are rejected with S100.
  - **Checker:** a record with no fields must still be a structure.
- **Decision log:** decisions 13 to 15 are `proposed` (replay check, subset narrowing, exit codes). Decision 16 is closed (skip lemmas).
- **Gate after the review:** green. That covers the Lean build, typecheck, 549 tests, lint (one existing warning in `scripts/decision-log.mjs`), format, banned words, build and the decision-log check. `zodac verify --module Golden.Purchase` reports both functions proven.

📝 Important notes, carried to plan 1b (each fails closed, never a wrong "proven"):
- **The AST should carry the types of `let` and record values.** Without them:
  - A `const` holding only integer literals is computed in natural numbers: `3n - 5n` renders as Lean `3 - 5`, which is 0.
  - Record literals with no type context do not compile.
  - `reduce` with a record accumulator needs `reduce<T>`.
- **Tactic shapes that do not prove yet:**
  - an `if` used as a value;
  - a record literal as a call argument or fold start;
  - nested folds;
  - a fold inside an `if` branch.
- **Frontend structure:** a syntax layer owned by `checker.ts`, and one table from syntax kind to code instead of seven `switch` statements.
- **Statement checker:**
  - the call chain grows quadratically with the number of functions (for the cost report);
  - a proof needing a toolchain module that `Lean` does not import is falsely rejected.
- **Other findings:**
  - record subtyping passes the frontend;
  - Node's bigint size limit has no `eval` counterpart;
  - the AST reader ignores unknown JSON keys;
  - the S106/S117 choice depends on the position of `&&`.
- **Known limitation:** `verify` checks the AST JSON, not the TypeScript, so an edit not followed by `compile` keeps reporting the old result. This is the lock file's job, in a later phase.
---

