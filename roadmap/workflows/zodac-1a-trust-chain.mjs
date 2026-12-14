export const meta = {
  name: 'zodac-1a-trust-chain',
  description: 'Execute roadmap/zodac-1a-trust-chain.md: 3 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Wave 3' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/zodac-1a-trust-chain.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-1a-trust-chain.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [],
    "goal": "Create lean/Semantics/Tests.lean, a module whose checks fail `lake build` if the trusted semantics in lean/Semantics/Core.lean and lean/Semantics/Tactic.lean change meaning. Do not modify Core.lean, Tactic.lean, Attr.lean or lean/Semantics.lean: they are the reviewed trusted base, and lakefile.toml `globs` already builds every Semantics module, so nothing needs to import Tests. Tests.lean starts with `import Semantics` and `open Semantics`, and states each check as an `example` proved by `rfl`, `by decide` or `by simp [...]`, covering: (1) `eval noCalls (.bin .add (.int 2) (.int 3)) []` is `.ok (.int 5)`, and `.sub` and `.mul` likewise, including `2 - 5 = -3`; (2) each of `.lt .le .gt .ge .eq .ne` on two `.int` values gives `.ok (.bool b)` with the right `b`, including equal operands for `.lt` and `.le`; (3) `.var \"x\"` in `[]` is `.error \"unbound x\"`; (4) `.field (.int 1) \"a\"` is `.error \"type error in field access\"`; (5) `.ite (.int 1) (.int 2) (.int 3)` is `.error \"type error in if\"`; (6) an `.ite` whose condition is a true comparison evaluates only its then-branch: then `.int 7`, else `.var \"missing\"`, result `.ok (.int 7)`; (7) `.let_ \"x\" (.int 4) (.bin .mul (.var \"x\") (.var \"x\"))` is `.ok (.int 16)`, and an inner `let_` of the same name shadows the outer one; (8) a `.record` literal evaluates to `.record` with its fields in order, and `.field` reads one of them back; (9) `.foldl (.var \"xs\") (.int 0) \"a\" \"x\" (.bin .add (.var \"a\") (.var \"x\"))` with `xs` bound to `.array [.int 1, .int 2, .int 3]` is `.ok (.int 6)`, and with `xs` bound to `.int 5` is `.error \"type error in fold\"`; (10) for `d : FunDecl := ⟨\"d\", [\"p\"], .var \"p\"⟩`, `extend noCalls d \"other\" []` is `.error \"unknown function other\"`, `extend noCalls d \"d\" []` is `.error \"arity\"`, and a body that calls itself, `⟨\"d\", [], .call \"d\" []⟩`, evaluates to `.error \"unknown function d\"`, which is why recursion cannot be expressed; (11) inside `namespace SemanticsTests`, a tiny module in the exact layout of lean/Golden/Purchase.lean: `structure Pair where left : Int, right : Int`, its `Encode` instance, `@[translation_simp]` lemmas `Pair.encode_mk`, `Pair.field_left` and `Pair.field_right` proved by `rfl`, `def swapSum (p : Pair) (k : Int) : Pair := if p.left < k then { left := p.right, right := p.left } else { left := p.left + k, right := p.right }`, its `swapSum_ast : FunDecl`, `table_swapSum : Calls := extend noCalls swapSum_ast`, and `theorem swapSum_correct (p : Pair) (k : Int) : table_swapSum \"swapSum\" [encode p, encode k] = .ok (encode (swapSum p k)) := by translation_equiv [table_swapSum, swapSum_ast, swapSum]`, which must prove: it shows the fixed tactic handles an `Int` parameter and a strict comparison. If a check in (1) to (10) does not hold as written, the semantics are not what this plan says: return blocked with the failing check and what Lean evaluates it to. Never change Core.lean or Tactic.lean to make a check pass.",
    "files": {
      "create": [
        "lean/Semantics/Tests.lean"
      ]
    },
    "tests": [
      "lean/Semantics/Tests.lean"
    ],
    "context": {
      "read": [
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Semantics.lean",
        "lean/lakefile.toml",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean"
      ],
      "patterns": "lean/Golden/Purchase.lean is the layout to copy for check (11); its Equiv.lean shows the tactic call."
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [],
    "goal": "Create lean/Ast/Json.lean and lean/Ast/Tests.lean, the reader both Lean executables use for the frontend's AST JSON, version 1, exactly as roadmap/zodac-1a-trust-chain.ast-schema.md specifies. lakefile.toml already declares the Ast library with `globs = [\"Ast.+\"]`, and lean/Ast.lean is an existing root that imports nothing; do not modify either. Ast/Json.lean imports `Lean` and `Semantics.Core` and, in `namespace Ast`, defines: `inductive Ty | int | record (name : String) | array (element : Ty)` deriving `Repr, BEq`; structures `Field` (`name : String`, `type : Ty`), `TypeDecl` (`name : String`, `fields : List Field`), `Param` (`name : String`, `type : Ty`), `Function` (`name : String`, `params : List Param`, `result : Ty`, `body : Semantics.Expr`) and `Module` (`version : Nat`, `source : String`, `types : List TypeDecl`, `functions : List Function`), each deriving `Repr`; `def Module.fromJson? : Lean.Json → Except String Module`; `def Module.load (path : System.FilePath) : IO Module`, which reads the file with `IO.FS.readFile`, parses it with `Lean.Json.parse`, decodes it, and throws `IO.userError s!\"{path}: {message}\"` on any failure; and `def Function.toFunDecl (f : Function) : Semantics.FunDecl := ⟨f.name, f.params.map (·.name), f.body⟩`. Decoding: `int` gives `.int` of the value parsed from its decimal string, accepting only `/^-?(0|[1-9][0-9]*)$/` and not `\"-0\"`; `var` gives `.var`; `bin` with `add`, `sub`, `mul` and `cmp` with `lt`, `le`, `gt`, `ge`, `eq`, `ne` give `.bin` with the matching `Semantics.BinOp`; `if` gives `.ite`; `let` gives `.let_`; `record` gives `.record` keeping the order of its `fields` array; `field` gives `.field`; `call` gives `.call`; `fold` gives `.foldl array init acc item body`. Arrays keep their order everywhere. Error texts, exactly: a version other than 1 gives `unsupported AST version <n>`; an unknown expression kind gives `unknown expression kind \"<k>\"`; an unknown type kind gives `unknown type kind \"<k>\"`; an op that does not belong to its kind (for example `lt` under `bin`) gives `unknown operator \"<op>\" for <kind>`; a non-canonical integer gives `non-canonical integer \"<s>\"`; a missing or mistyped key gives the message `Lean.Json.getObjVal?`, `getStr?`, `getArr?` or `getNat?` returns. Ast/Tests.lean imports `Ast.Json` and `Golden.Purchase` and fails the build unless every check holds, written as `#eval` IO actions that `throw (IO.userError ...)` on a mismatch (`lake build` runs with the working directory lean/): loading `Golden/Purchase.ast.json` gives version 1, source `examples/golden/src/purchase.theorem.ts`, types `Limits`, `Totals`, `Request` with their fields in the file's order, and two functions whose `toFunDecl` has the same `toString (repr ...)` as `Golden.Purchase.decideRequest_ast` and `Golden.Purchase.decideMonth_ast`; and `Module.fromJson?` on small inline JSON strings gives exactly the error texts above for version 2, kind `while`, value `007`, value `-0`, and op `lt` under kind `bin`.",
    "files": {
      "create": [
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean"
      ]
    },
    "tests": [
      "lean/Ast/Tests.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "lean/Golden/Purchase.ast.json",
        "lean/Golden/Purchase.lean",
        "lean/Semantics/Core.lean",
        "lean/lakefile.toml",
        "lean/Ast.lean"
      ]
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [],
    "goal": "In packages/frontend, write the two contract modules every other frontend file imports. src/ast.ts exports TypeScript types that mirror roadmap/zodac-1a-trust-chain.ast-schema.md exactly, every property `readonly` and every array `readonly T[]`: `AstType` (the union of `{ kind: 'int' }`, `{ kind: 'record'; name: string }` and `{ kind: 'array'; element: AstType }`), `AstField` (`name`, `type`), `AstTypeDecl` (`name`, `fields`), `AstParam` (`name`, `type`), `AstFunction` (`name`, `params`, `result`, `body`), `AstModule` (`version: 1`, `source`, `types`, `functions`), `BinOp` (`'add' | 'sub' | 'mul'`), `CmpOp` (`'lt' | 'le' | 'gt' | 'ge' | 'eq' | 'ne'`) and `AstExpr`, the discriminated union on `kind` of the ten expression kinds with the schema's property names. ast.ts exports types only, no runtime code. src/diagnostics.ts exports `DiagnosticCode`, the union of the codes S100 to S120 in roadmap/zodac-1a-trust-chain.diagnostics.md; `DIAGNOSTICS: Readonly<Record<DiagnosticCode, { readonly reason: string; readonly rewrite: string }>>` holding each row's Reason and Rewrite text verbatim; `type Diagnostic = { readonly code: DiagnosticCode; readonly file: string; readonly line: number; readonly column: number; readonly construct: string; readonly reason: string; readonly rewrite: string }` with 1-based line and column; `function diagnostic(code: DiagnosticCode, at: { readonly file: string; readonly line: number; readonly column: number }, construct: string): Diagnostic`, which fills reason and rewrite from the table; `RESERVED_NAMES: ReadonlySet<string>` holding exactly the reserved words listed in that file; and `function formatDiagnostic(d: Diagnostic): string` returning exactly `<file>:<line>:<column> <code> <construct>: <reason> Rewrite: <rewrite>`. tests/diagnostics.test.ts (vitest, `test()`, never `it()`) checks: the table has exactly the 21 codes S100 to S120, each with non-empty reason and rewrite; `diagnostic` copies the table's text; `formatDiagnostic` gives the exact line for one sample; `RESERVED_NAMES` contains `decide`, `encode` and `mk` and not `amount`; and the top-level keys of lean/Golden/Purchase.ast.json, read with node:fs and `JSON.parse`, are exactly `version`, `source`, `types`, `functions` in that order. Do not create src/index.ts: step s6 owns it.",
    "files": {
      "create": [
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/tests/diagnostics.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/diagnostics.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "roadmap/zodac-1a-trust-chain.diagnostics.md",
        "lean/Golden/Purchase.ast.json",
        "packages/frontend/package.json",
        "packages/frontend/tsconfig.json",
        "tsconfig.base.json",
        "CONTRIBUTING.md"
      ]
    }
  },
  {
    "id": "s4",
    "wave": 1,
    "complexity": "trivial",
    "class": "undo",
    "dependsOn": [],
    "goal": "Create examples/golden/tests/purchase.test.ts, vitest tests (`test()`, never `it()`) that run the golden example in Node by importing `decideRequest` and `decideMonth` from `../src/purchase.theorem.ts`. Do not modify the theorem file. Use `const limits = { autoApprove: 25000n, hard: 100000n }` ($250 and $1,000 in cents) and `const none = { approved: 0n, escalated: 0n, rejected: 0n }`. Assert with `toEqual` on whole records: (1) the saved example: `decideRequest(limits, { approved: 20000n, escalated: 0n, rejected: 0n }, { id: 1n, amount: 4000n })` is `{ approved: 24000n, escalated: 0n, rejected: 0n }`; (2) the boundary is inclusive: committed 20000n plus 5000n is approved, plus 5001n is escalated; (3) escalated spend counts as committed: totals `{ approved: 0n, escalated: 30000n, rejected: 0n }` with a 1n request escalate it; (4) the hard limit is inclusive: committed 90000n plus 10000n is escalated, plus 10001n is rejected, and a rejected amount commits nothing, so a later 1n request against the same totals is still escalated; (5) `decideMonth(limits, { approved: 20000n, escalated: 0n, rejected: 0n }, [{ id: 1n, amount: 4000n }, { id: 2n, amount: 4000n }])` is `{ approved: 24000n, escalated: 4000n, rejected: 0n }` (order matters by design); (6) `decideMonth(limits, none, [])` is `none`; (7) conservation on a mixed month of at least six requests that reach all three tiers: approved + escalated + rejected equals the sum of the amounts.",
    "files": {
      "create": [
        "examples/golden/tests/purchase.test.ts"
      ]
    },
    "tests": [
      "examples/golden/tests/purchase.test.ts"
    ],
    "context": {
      "read": [
        "examples/golden/src/purchase.theorem.ts",
        "examples/golden/package.json",
        "examples/golden/tsconfig.json",
        "CONTRIBUTING.md"
      ]
    }
  },
  {
    "id": "s5",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Prove the golden example's phase 1 business properties against its generated definitions. Create lean/Golden/Purchase/Properties.lean containing `import Golden.Purchase`, `namespace Golden.Purchase`, the three theorems of roadmap/zodac-1a-trust-chain.properties.lean (`conservation`, `exact_tiers`, `saved_example_200_plus_40`) with their doc comments and statements copied character for character, each `sorry` replaced by your proof, and `end Golden.Purchase`. The statements were approved by the developer: changing one, adding a hypothesis or weakening a conclusion is not allowed. If a statement cannot be proved as written, return blocked with the goal Lean shows. Use only core Lean: `induction`, `simp`, `omega`, `by_cases`, `decide`, `rfl`, `unfold`. No Mathlib, no `native_decide`, no new axiom, no `sorry`. Do not modify lean/Golden/Purchase.lean or lean/Golden/Purchase/Equiv.lean: they are generated. lakefile.toml `globs` builds the new module; nothing needs to import it. As the invariant for your report: the three proofs must depend only on the axioms `propext`, `Classical.choice` and `Quot.sound`; check with a temporary `#print axioms` and remove it before reporting.",
    "files": {
      "create": [
        "lean/Golden/Purchase/Properties.lean"
      ]
    },
    "tests": [
      "lean/Golden/Purchase/Properties.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-1a-trust-chain.properties.lean",
        "lean/Golden/Purchase.lean",
        "lean/Semantics/Core.lean",
        "lean/lakefile.toml"
      ]
    }
  },
  {
    "id": "s10",
    "wave": 1,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [],
    "goal": "Create packages/frontend/tests/typescript-versions.test.ts, a vitest test (`test()`, never `it()`, timeout 120_000 per test) proving that theorem files the subset accepts also pass `--strict` under every TypeScript checker an adopting project uses. The frontend itself always runs on its own typescript 6.0.3; this test protects the projects that type-check the same files with another checker. The four checkers, all installed at plan time; resolve each package directory with `createRequire` and read its `bin` field from its package.json rather than hard-coding the bin path: `typescript` 6.0.3 resolved from packages/frontend/package.json (bin `tsc`); and, resolved from the repo root package.json, `typescript-7.0.2` (alias of typescript 7.0.2, bin `tsc`), `tsgo-20260222` (alias of @typescript/native-preview 7.0.0-dev.20260222.1, bin `tsgo`) and `tsgo-20260707` (alias of @typescript/native-preview 7.0.0-dev.20260707.2, bin `tsgo`). Assert each package.json `version` is exactly 6.0.3, 7.0.2, 7.0.0-dev.20260222.1 and 7.0.0-dev.20260707.2, so a silent upgrade fails the test. Run each checker as `node <bin> -p <tsconfig>` (`node:child_process` `spawnSync`, capturing output) against a tsconfig.json written into a fresh `fs.mkdtempSync` directory: `{ \"compilerOptions\": { \"strict\": true, \"noEmit\": true, \"target\": \"es2022\", \"lib\": [\"es2022\"], \"types\": [], \"skipLibCheck\": true }, \"files\": [<absolute paths>] }`. Test 1, one `test.each` row per checker: with files examples/golden/src/purchase.theorem.ts and packages/frontend/tests/fixtures/subset-tour.theorem.ts (absolute paths from `import.meta.dirname`), the exit status is 0; on failure, the test message includes the checker name and its output. Test 2, the negative control, one row per checker: a temp file `bad.theorem.ts` holding one exported function `f(a: bigint): bigint` whose body is `return a + 1` (a bigint plus a number) gives a non-zero exit status (the checkers use 1 or 2, so assert only that it is not 0) and output containing `TS2365`. Without this control a checker that never runs would pass test 1. Do not modify the tour file or the golden example: both were checked against all four checkers at plan time.",
    "files": {
      "create": [
        "packages/frontend/tests/typescript-versions.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/typescript-versions.test.ts"
    ],
    "context": {
      "read": [
        "package.json",
        "packages/frontend/package.json",
        "packages/frontend/tests/fixtures/subset-tour.theorem.ts",
        "examples/golden/src/purchase.theorem.ts",
        "CONTRIBUTING.md"
      ]
    }
  },
  {
    "id": "s6",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s3"
    ],
    "goal": "In packages/frontend, implement `compileFile`, which reads one theorem file with the TypeScript 6.0.3 compiler API (the package's own `typescript` dependency, imported as `import ts from 'typescript'`), rejects everything outside the phase 1 subset with a coded diagnostic, and otherwise returns the AST of the schema. Public API, re-exported from a new src/index.ts together with every export of src/ast.ts and src/diagnostics.ts: `type CompileResult = { readonly ok: true; readonly module: AstModule } | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] }` and `function compileFile(file: string, options: { readonly sourceRoot: string }): CompileResult`. `source` in the module is `file` relative to `options.sourceRoot`, with `/` separators. Files: src/checker.ts (the only module that imports `typescript`, see below), src/types.ts (record declarations and type nodes to AstType), src/expressions.ts (expressions to AstExpr), src/functions.ts (function bodies to one expression), src/compile.ts (top-level walk, assembly). Use one typed object parameter wherever a function needs more than three. src/checker.ts keeps every call into the TypeScript compiler API in one place, so a backend on the TypeScript 7.1 API can later be added as one more file: it exports `function openFile(file: string): Checked`, where `Checked` exposes the parsed `ts.SourceFile`, `diagnostics(): readonly { line: number; column: number; message: string }[]` (the file's tsc diagnostics, 1-based positions, flattened messages), `isBigInt(node: ts.Node): boolean` (the node's type has `ts.TypeFlags.BigInt` or `ts.TypeFlags.BigIntLiteral`) and `recordAlias(node: ts.Expression): string | undefined` (`checker.getContextualType(node)?.aliasSymbol?.name`). The other modules walk `ts` syntax nodes but never call the program or the type checker directly. Program: `ts.createProgram([file], { strict: true, target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, noEmit: true, lib: ['lib.es2023.d.ts'], types: [] })`. If `ts.getPreEmitDiagnostics` reports anything for the file, return one S100 per tsc diagnostic (construct = the flattened tsc message) and stop. Top level: `type T = { readonly f: ... }` (exported or not) becomes an AstTypeDecl in source order; `function f(...): R { ... }` (exported or not) becomes an AstFunction in source order; anything else is S112, except imports and re-exports, which are S113. Types (syntactic, from the type nodes): `bigint` is int; a reference to a record alias declared above is record (declared below, or not a record alias: S119); `readonly T[]` and `ReadonlyArray<T>` are array; `T[]` and a property without `readonly` are S111; `number` is S101; `string` is S115; `boolean` is S117; `any`, `unknown`, `null`, `undefined`, a union, or an optional property is S105; a parameter or return type that is not written out is S118. Bodies: a block becomes one expression. `const x = e;` followed by the rest becomes let, and so does `const x: T = e;`, where T must be a type the subset accepts (it gives an object literal its declared record type and is otherwise not emitted); a `let` or `var` declaration is S102. `if (c) { A }` followed by the rest becomes if with else = the rest; `if (c) { A } else { B }` becomes if; each branch must end in a return, and a statement after a full if/else or after a return is S120, as is a block that ends without a return. `return e` gives e. Loops are S103; throw and try are S104; any other statement is S112. Conditions (in `if` and `?:`): a `<`, `<=`, `>`, `>=`, `===` or `!==` comparison whose operands are both typed bigint (check `checker.getTypeAtLocation(...).flags` against `ts.TypeFlags.BigInt | ts.TypeFlags.BigIntLiteral`) becomes cmp lt, le, gt, ge, eq, ne. Any other condition is S106. `==` and `!=` are S107, and so is `===` or `!==` on non-bigint operands. Expressions: a bigint literal becomes int, its value `BigInt(text.slice(0, -1)).toString()`; a numeric literal is S101; a string or template literal is S115; `true`, `false`, `&&`, `||`, `!` and a comparison outside a condition are S117; `null` and `undefined` are S105; an identifier in scope (parameter, const, fold acc or item) becomes var, any other identifier S108; parentheses are dropped; `+ - *` on bigint become bin add, sub, mul; `/` and `%` are S110; `**`, the bitwise and shift operators and unary `+` are S112; unary `-x` becomes bin sub with left int \"0\"; assignment, compound assignment, `++` and `--` are S109; `c ? a : b` becomes if. Object literals become record: take the declared record type from `recordAlias(node)`, which reports it in a return, a `?:` branch, a call argument and an annotated `const`; with no declared record alias, or with a missing, extra, repeated, spread, method or computed property, the literal is S114. Emit the fields in the type's declared order whatever order the literal uses; shorthand `{ amount }` is `amount: amount`. Property reads `r.x` on a record-typed value become field; optional chaining is S105; any other property read, including `.length`, is S112. Calls: `f(a, b)` where f is a function declared above in the same file becomes call; a call to a function declared below, to itself, or to anything else is S108. `xs.reduce((acc, item) => body, init)` with exactly those two arguments, on a readonly array, with an arrow of exactly two plain identifier parameters and an expression or block body, becomes fold, with acc and item in scope in the body; any other method call is S108. An arrow function anywhere else, `as`, `satisfies` and the non-null `!` are S112. Names: every declared name (type, field, function, parameter, const, fold acc and item) must match `/^[A-Za-z][A-Za-z0-9]*$/`, must not be in `RESERVED_NAMES`, and must not shadow a function, a type or a name already in scope; otherwise S116. Collect every diagnostic in the file rather than stopping at the first (S100 aside), in source order, each with its 1-based line and column and the construct's source text as `construct`. tests/compile.test.ts: `compileFile` on examples/golden/src/purchase.theorem.ts with `sourceRoot` set to the repo root (resolved from `import.meta.dirname`) returns ok, and its module deep-equals `JSON.parse` of lean/Golden/Purchase.ast.json; `JSON.stringify(module, null, 2) + '\\n'` equals that file's text, which pins key order; and `compileFile` on tests/fixtures/subset-tour.theorem.ts (written at plan time; it uses every construct the phase 1 subset accepts and passes all four TypeScript checkers of step s10) returns ok with five functions (negate, larger, clamp, sum, pathTotal) and a `Path` record whose `points` field is `{ kind: 'array', element: { kind: 'record', name: 'Point' } }`. Do not modify the tour file: if the frontend rejects it, the frontend is wrong. tests/subset.test.ts: a helper writes a source string to a file in a fresh `fs.mkdtempSync(path.join(os.tmpdir(), 'subset-'))` directory and compiles it; one test per code S100 to S120 asserts that a minimal source hitting it gives a diagnostic with that code and the right line; and positive tests compile `?:` in a return, a field shorthand, fields written out of declared order (emitted in declared order), unary minus, a `const` inside a reduce block body, and a call to a function declared above, each to the expected AST.",
    "files": {
      "create": [
        "packages/frontend/src/checker.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/subset.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/subset.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "roadmap/zodac-1a-trust-chain.diagnostics.md",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/diagnostics.ts",
        "examples/golden/src/purchase.theorem.ts",
        "packages/frontend/tests/fixtures/subset-tour.theorem.ts",
        "lean/Golden/Purchase.ast.json",
        "packages/frontend/package.json",
        "packages/frontend/tsconfig.json",
        "tsconfig.base.json",
        "CONTRIBUTING.md"
      ]
    }
  },
  {
    "id": "s7",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s2"
    ],
    "goal": "Create the Translate library, which renders the definitions file and the equivalence file for one theorem module exactly as roadmap/zodac-1a-trust-chain.render-rules.md specifies; lean/Golden/Purchase.lean and lean/Golden/Purchase/Equiv.lean are the byte-exact targets for module `Golden.Purchase`, and where the rules and those files disagree, the files win. lean/Translate/Render.lean imports `Ast.Json` and defines `def Translate.renderDefs (m : Ast.Module) (moduleName : String) : String` and `def Translate.renderEquiv (m : Ast.Module) (moduleName : String) : String`, pure functions over the decoded AST. lean/Translate/Main.lean is the root of the existing `translate` executable in lean/lakefile.toml: `def main (args : List String) : IO UInt32` that takes exactly `<ast.json> <Module.Name> <outDir>`, loads the AST with `Ast.Module.load`, creates the directories it needs with `IO.FS.createDirAll`, writes `<outDir>/P.lean` and `<outDir>/P/Equiv.lean` (P is the module name with `.` replaced by `/`), and returns 0; a load or decode error prints the message to stderr and returns 1; wrong arguments print `usage: translate <ast.json> <Module.Name> <outDir>` to stderr and return 2. lean/Translate/Tests.lean imports `Translate.Render` and `Ast.Json` and fails the build unless (as `#eval` IO actions that throw on a mismatch; the working directory is lean/) rendering `Golden/Purchase.ast.json` as `Golden.Purchase` equals the text of `Golden/Purchase.lean` and of `Golden/Purchase/Equiv.lean` exactly; on a mismatch, report the first differing line of each. Add unit checks on small modules built in Lean for the rules the golden example does not reach: nested arithmetic gets parentheses (`(a + b) * c`), an inline `?:` in a record field renders `(if c then a else b)`, a call argument that is a call is parenthesized, a negative literal renders `(-5)` inline and `.int (-5)` in the AST term, a zero-parameter function renders `def f : Int :=` and `table_f \"f\" [] = .ok (encode f)`, a `List (List Int)` field, and the callee list of a function calling g twice and h once is `g_correct, h_correct`. Do not modify lean/lakefile.toml, lean/Translate.lean or any Golden file. As the invariant for your report: rendering is deterministic and a pure function of the AST and the module name; nothing in the output depends on the paths given on the command line.",
    "files": {
      "create": [
        "lean/Translate/Render.lean",
        "lean/Translate/Main.lean",
        "lean/Translate/Tests.lean"
      ]
    },
    "tests": [
      "lean/Translate/Tests.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-1a-trust-chain.render-rules.md",
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "lean/Golden/Purchase.ast.json",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean",
        "lean/Ast/Json.lean",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/lakefile.toml"
      ]
    }
  },
  {
    "id": "s8",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s2"
    ],
    "goal": "Build the statement checker. It decides whether a function's translation is reported proven, and the Lean kernel is its only judge: the checker builds the complete expected equivalence statement from the frontend's AST JSON alone (the call chain from the JSON ASTs, encoders from the JSON record types, binder types from the JSON parameter types), then asks the kernel whether the theorem's proof proves that statement. roadmap/zodac-1a-trust-chain.kernel-recheck.lean is a validated plan-time probe of exactly this; follow its construction. lean/StatementCheck/Check.lean imports `Lean`, `Semantics` and `Ast.Json`. Open `Lean` and `Lean.Meta` but not `Semantics` (both define `Expr`; write `Semantics.` names qualified or open them selectively, as the probe does). Derive `ToExpr` for `Semantics.BinOp`, `Semantics.Expr` and `Semantics.FunDecl` with `deriving instance Lean.ToExpr for ...`. Define `structure Verdict where name : String, status : String, reasons : List String` (status `\"proven\"` or `\"rejected\"`), `def approvedAxioms : List Lean.Name := [``propext, ``Classical.choice, ``Quot.sound]`, and `def checkModule (ast : Ast.Module) (defs theorems : Lean.Name) : Lean.Meta.MetaM (List Verdict)`, one verdict per AST function, in order. Encoders, built from the AST and never from the generated `Encode` instances: an `int` is `Semantics.Encode.encode` at `Int` (the trusted instance in Semantics); a record `T` is `fun r => Semantics.Value.record [(\"f1\", enc1 r.f1), ...]` over the AST's fields in order, with `r.f` built by `mkAppM (defs ++ T ++ f) #[r]` and each field's encoder built the same way recursively; an array of t is `fun xs => Semantics.Value.array (List.map enc_t xs)`. Structures first: every AST record type T must be a structure `defs ++ T` (`Lean.isStructure`) whose fields (`Lean.getStructureFields`) are exactly the AST field names in order, each projection having the Lean type of the AST field (int is `Int`, record n is `defs ++ n`, array t is `List t`; compare with `Lean.Kernel.isDefEq`). Otherwise every function is rejected with `structure <name> differs from the AST: fields <actual, comma-separated>, expected <AST, comma-separated>` or `structure <name> differs from the AST: field <f> has a different type`, and no other check runs. Then, for function `f` at position i, with `F := defs ++ f` and `C := theorems ++ (f ++ \"_correct\")`: (a) F or C missing from the environment adds `missing constant <name>` and skips the rest; (b) C not a theorem (`ConstantInfo.thmInfo`) adds `not a theorem`; (c) the expected statement is `∀ params, chain_i (mkStrLit f) [enc p, ...] = @Except.ok String Semantics.Value (encResult (F params))`, built with `withLocalDeclsD`, `mkListLit`, `mkAppOptM`, `mkEq` and `mkForallFVars` as in the probe, where `chain_0 := mkConst ``Semantics.noCalls` and `chain_i := mkApp2 (mkConst ``Semantics.extend) chain_(i-1) (toExpr fn_i.toFunDecl)` over the AST functions up to and including f; (d) the kernel decides: `Lean.Kernel.Environment.addDecl (← getEnv).toKernelEnv {} (.thmDecl { name := <a fresh name such as `statementCheck` ++ f>, levelParams := [], type := expected, value := mkConst C })`; an `.error` adds `statement differs from the expected statement`. Do not use `Lean.addDecl` or any `MetaM`/`CoreM` declaration command for this: in Lean 4.36 they defer kernel checking, and a plan-time probe saw them report success for a theorem the kernel rejects. Never add the declaration to the environment either; the call only answers the question. (e) only to explain a kernel rejection, never to decide: if `defs ++ (f ++ \"_ast\")` exists and its value is not `Lean.Kernel.isDefEq` to `toExpr f.toFunDecl`, also add `AST differs from the frontend's AST`; (f) `Lean.collectAxioms C` must contain only `approvedAxioms`, else `unapproved axioms: <comma-separated names>`. Status is proven when there are no reasons. lean/StatementCheck/Main.lean is the root of the existing `check-statements` executable (lakefile.toml already sets `supportInterpreter = true`): `unsafe def main (args : List String) : IO UInt32` taking exactly `<ast.json> <Module.Name>`; it loads the AST, calls `Lean.initSearchPath (← Lean.findSysroot)` and `Lean.enableInitializersExecution`, imports `<Module.Name>.Equiv` with `Lean.importModules`, runs `checkModule` with both namespaces set to the module name through `Lean.Meta.MetaM.toIO`, prints one line of JSON `{\"module\":\"<M>\",\"functions\":[{\"name\":...,\"status\":...,\"reasons\":[...]}]}` to stdout, and returns 0 when every function is proven and 1 otherwise; usage, load and import errors go to stderr and return 2. Fixtures, each a module of lean/CheckFixtures/ with no `sorry` anywhere. ExtraHypothesis, SwappedStatement, UnapprovedAxiom and Missing import `Golden.Purchase.Equiv` and `Semantics` and state theorems about the `Golden.Purchase` definitions in their own namespace, proved with `translation_equiv` like lean/Golden/Purchase/Equiv.lean (a fixture's `decideMonth_correct` passes `Golden.Purchase.decideRequest_correct` to the tactic): ExtraHypothesis.lean (`decideRequest_correct` with an added hypothesis `(h : request.amount = 0)`, plus a correct `decideMonth_correct`); SwappedStatement.lean (a correct `decideRequest_correct`, and `decideMonth_correct` whose statement and proof are those of decideRequest); UnapprovedAxiom.lean (`axiom cheat : False`, `decideRequest_correct` proved by `cheat.elim`, plus a correct `decideMonth_correct`); Missing.lean (only `decideRequest_correct`). Two self-contained fixtures in the layout of lean/Golden/Purchase.lean: Literal.lean (`def addHundred (x : Int) : Int := x + 100`, its `_ast` with body `.bin .add (.var \"x\") (.int 100)`, `table_addHundred`, and a correct `addHundred_correct`); and WrongEncoder.lean (`structure Box where value : Int`, an `Encode Box` instance that ignores its argument, `fun _ => .record [(\"value\", encode (0 : Int))]`, `def keep (b : Box) : Int := 0`, `keep_ast` with body `.field (.var \"b\") \"value\"`, `table_keep`, and `keep_correct` in the usual form, proved with `rfl` or `simp`: it is provable only because the wrong encoder hides the field, which is what the checker must catch). lean/StatementCheck/Tests.lean imports `StatementCheck.Check`, `Golden.Purchase.Equiv` and every fixture, and fails the build (a `#eval` in `MetaM` that throws on a mismatch; the working directory is lean/) unless: the golden AST from `Golden/Purchase.ast.json` against `Golden.Purchase` for both namespaces gives both functions proven; against theorems `CheckFixtures.ExtraHypothesis`, decideRequest is rejected with exactly [`statement differs from the expected statement`] and decideMonth proven; against `CheckFixtures.SwappedStatement`, decideMonth is rejected with that reason; against `CheckFixtures.UnapprovedAxiom`, decideRequest is rejected with exactly [`unapproved axioms: CheckFixtures.UnapprovedAxiom.cheat`]; against `CheckFixtures.Missing`, decideMonth is rejected with `missing constant CheckFixtures.Missing.decideMonth_correct`; the golden AST with the first `add` in decideRequest's body changed to `sub` (built in Lean) against `Golden.Purchase` rejects decideRequest with both `statement differs from the expected statement` and `AST differs from the frontend's AST`, and rejects decideMonth with `statement differs from the expected statement` (its call chain contains the changed AST); the golden AST with Totals' fields reordered rejects both functions with a `structure Golden.Purchase.Totals differs from the AST` reason; an AST built in Lean for addHundred against `CheckFixtures.Literal` is proven; and an AST built in Lean for keep (record Box with field value of kind int, result int) against `CheckFixtures.WrongEncoder` is rejected with `statement differs from the expected statement`, although Lean accepted `keep_correct`. Do not modify lean/lakefile.toml, the root files lean/StatementCheck.lean and lean/CheckFixtures.lean, or any Golden file. As the invariant for your report: a theorem is proven only if the kernel accepts its proof for the statement built from the AST JSON alone and its axioms are approved; name the test that fails if the kernel call were swapped for `Lean.addDecl` (ExtraHypothesis would turn proven) and the one that fails if encoders came from the generated instances (WrongEncoder).",
    "files": {
      "create": [
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Main.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/CheckFixtures/ExtraHypothesis.lean",
        "lean/CheckFixtures/SwappedStatement.lean",
        "lean/CheckFixtures/UnapprovedAxiom.lean",
        "lean/CheckFixtures/Missing.lean",
        "lean/CheckFixtures/Literal.lean",
        "lean/CheckFixtures/WrongEncoder.lean"
      ]
    },
    "tests": [
      "lean/StatementCheck/Tests.lean"
    ],
    "context": {
      "read": [
        "lean/Ast/Json.lean",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean",
        "lean/Golden/Purchase.ast.json",
        "lean/lakefile.toml",
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "roadmap/zodac-1a-trust-chain.kernel-recheck.lean"
      ],
      "patterns": "lean/Golden/Purchase/Equiv.lean is the shape of a correct equivalence theorem; fixtures differ from it only where the goal says."
    }
  },
  {
    "id": "s9",
    "wave": 3,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s6",
      "s7",
      "s8"
    ],
    "goal": "In packages/cli, build the `zodac` command (package.json already declares `\"bin\": { \"zodac\": \"./src/main.ts\" }` and depends on `@zodac/frontend`; Node runs the TypeScript directly). src/args.ts: `type Command = { readonly command: 'compile'; readonly file: string; readonly module: string; readonly leanProject: string; readonly out: string } | { readonly command: 'verify'; readonly module: string; readonly leanProject: string; readonly json: boolean } | { readonly command: 'help' }`, `class UsageError extends Error`, and `function parseArgs(argv: readonly string[]): Command` built on `node:util` `parseArgs`: `compile <file> --module <M> [--lean-project <dir>] [--out <dir>]` with `--lean-project` defaulting to `lean` and `--out` defaulting to the lean project; `verify --module <M> [--lean-project <dir>] [--json]`; `help`, `--help` or no arguments give help; anything else throws UsageError with a one-line message. A module name must match `/^[A-Z][A-Za-z0-9]*(\\.[A-Z][A-Za-z0-9]*)*$/`. src/compile.ts: `async function compile(command): Promise<number>` runs `compileFile(file, { sourceRoot: process.cwd() })`, which returns `CompileResult = { readonly ok: true; readonly module: AstModule } | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] }` (defined in packages/frontend/src/compile.ts); narrow on `result.ok`. When `ok` is false it prints each diagnostic with `formatDiagnostic` to stderr and returns 1; otherwise it writes `JSON.stringify(module, null, 2) + '\\n'` to `<out>/<P>.ast.json` (P = module with `.` replaced by `/`, creating directories), then runs `lake exe translate <absolute json path> <M> <absolute out>` with the lean project as working directory, passing its stderr through, and returns 0 when it exits 0 and 1 otherwise. src/verify.ts: `async function verify(command): Promise<number>` reads `<leanProject>/<P>.ast.json` for the function names; runs `lake build <M>.Equiv` in the lean project; if that fails, every function is unproven with reason `equivalence module did not build`, and the last 20 lines of lake's output go to stderr; otherwise it runs `lake exe check-statements <P>.ast.json <M>` in the lean project and reads its JSON line (exit 0 or 1; exit 2 is an error: print its stderr and return 2). The report is `{ module, functions: [{ name, translation: { status: 'proven' | 'unproven', reasons }, nodeComparison: { status: 'not-run' }, properties: { status: 'not-tracked' } }] }`; with `--json` print it as one line of JSON, otherwise one line per function: `<name>: translation from AST proven | Node comparison: not run | properties: not tracked`, with `unproven (<reasons joined by '; '>)` in place of `proven` when it is not. Return 0 when every function is proven and 1 otherwise. src/main.ts starts with `#!/usr/bin/env node`, parses `process.argv.slice(2)`, prints help text listing both commands, runs the command, sets `process.exitCode`, and turns a UsageError into its message on stderr and exit code 2. tests/cli.test.ts (vitest, `test()`, timeout 600_000 for the tests that run lake): parseArgs accepts each form and rejects an unknown command, a missing `--module` and a lower-case module name; running `node packages/cli/src/main.ts compile examples/golden/src/purchase.theorem.ts --module Golden.Purchase --out <fresh temp dir>` from the repo root exits 0 and writes Golden/Purchase.ast.json, Golden/Purchase.lean and Golden/Purchase/Equiv.lean identical to the committed files under lean/ (this is the regenerate-without-diff check); compiling a temp file containing `export function f(a: bigint): bigint { const x = 1; return a }` exits 1 with `S101` on stderr; and `node packages/cli/src/main.ts verify --module Golden.Purchase --json` from the repo root exits 0 with both decideRequest and decideMonth `proven`. Do not modify packages/cli/package.json. A first attempt at this step already wrote args.ts, verify.ts, main.ts and the test, which type-check and whose other tests pass; review them against this goal and change only what it requires, chiefly compile.ts. Print through `process.stdout.write` and `process.stderr.write`, not `console`, so lint stays clean.",
    "files": {
      "create": [
        "packages/cli/src/args.ts",
        "packages/cli/src/compile.ts",
        "packages/cli/src/verify.ts",
        "packages/cli/src/main.ts",
        "packages/cli/tests/cli.test.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/cli.test.ts"
    ],
    "context": {
      "read": [
        "packages/cli/package.json",
        "packages/cli/tsconfig.json",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/diagnostics.ts",
        "lean/Translate/Main.lean",
        "lean/StatementCheck/Main.lean",
        "lean/lakefile.toml",
        "lean/Golden/Purchase.ast.json",
        "tsconfig.base.json",
        "CONTRIBUTING.md"
      ]
    }
  }
]

// A rerun passes the previous run's returned `results` as args.completed; steps
// that finished `done` are skipped. Resume caching is no substitute: it
// re-runs every call after the first changed one, finished steps included.
const completed = new Map(
  ((typeof args !== 'undefined' && args?.completed) || []).filter((r) => r?.status === 'done').map((r) => [r.stepId, r])
)

// The tiers of .claude/STEP-COMPLEXITY.md. `complex` never names a model:
// inheriting is "current or better", pinning one could downgrade it.
const TIERS = {
  trivial: { model: 'sonnet', effort: 'medium' },
  standard: { effort: 'medium' },
  complex: { effort: 'high' },
}

const STEP_RESULT = {
  type: 'object',
  properties: {
    stepId: { type: 'string' },
    status: { enum: ['done', 'blocked'] },
    filesChanged: { type: 'array', items: { type: 'string' } },
    testsAddedOrUpdated: { type: 'number' },
    verifySummary: { type: 'string', description: 'make step-test summary lines verbatim' },
    checkSummary: { type: 'string', description: 'make step-check summary lines verbatim' },
    invariant: { type: 'string', description: 'complex steps only: the invariant preserved and the test that proves it' },
    deviations: { type: 'string' },
  },
  required: ['stepId', 'status', 'filesChanged', 'verifySummary', 'checkSummary'],
}

const GATE_VERDICT = {
  type: 'object',
  properties: {
    status: { enum: ['green', 'red'] },
    failures: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          check: { type: 'string' },
          error: { type: 'string' },
          suspectFiles: { type: 'array', items: { type: 'string' } },
        },
        required: ['check', 'error'],
      },
    },
    unexpectedFiles: { type: 'array', items: { type: 'string' } },
  },
  required: ['status', 'failures'],
}

const ACCEPTANCE_REPORT = {
  type: 'object',
  properties: {
    status: { enum: ['complete', 'gaps'] },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stepId: { type: 'string' },
          asked: { type: 'string' },
          found: { type: 'string' },
          files: { type: 'array', items: { type: 'string' } },
          grade: { enum: ['blocking', 'note'] },
        },
        required: ['stepId', 'asked', 'found', 'grade'],
      },
    },
  },
  required: ['status', 'findings'],
}

const SCRIBE_RESULT = {
  type: 'object',
  properties: {
    status: { enum: ['done', 'blocked'] },
    filesChanged: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' },
  },
  required: ['status', 'filesChanged', 'summary'],
}

const ownedFiles = (step) => [...(step.files.create ?? []), ...(step.files.modify ?? [])]
// step-test fails when nothing resolves, so a step without tests must not run it.
const verifyLine = (tests) =>
  tests?.length > 0
    ? `Verify with exactly: make step-test FILES="${tests.join(' ')}"`
    : 'This step has no scoped test: do not run make step-test; report "no scoped test, gate verifies" as your verifySummary.'
// Runs for every step, tests or not: step-test never sees the source files.
const checkLine = (step) =>
  `Before reporting, format and lint exactly your files and fix every error it reports: make step-check FILES="${ownedFiles(step).join(' ')}"`

// Unknown complexity is a typo, not a default: a silent fallback to standard
// would strip high effort off a risky step. Overlapping files within a wave
// would let two parallel implementers write the same file.
for (const step of STEPS) {
  if (step.complexity != null && !(step.complexity in TIERS)) {
    throw new Error(`step ${step.id}: unknown complexity "${step.complexity}"`)
  }
  const clash = STEPS.find(
    (other) => other !== step && other.wave === step.wave &&
      [...ownedFiles(other), ...(other.files.delete ?? [])].some((f) => [...ownedFiles(step), ...(step.files.delete ?? [])].includes(f))
  )
  if (clash) throw new Error(`wave ${step.wave}: steps ${step.id} and ${clash.id} share a file`)
}
// The tier is decided at plan time so it can be inspected: say what each step resolved to.
for (const step of STEPS) {
  const tier = step.complexity ?? 'standard'
  log(`${step.id} (wave ${step.wave}): ${tier}, model ${step.model ?? TIERS[tier].model ?? 'inherited'}, effort ${TIERS[tier].effort}`)
}

const implementerOpts = ({ step, label, phaseTitle }) => {
  const tier = step?.complexity ?? 'standard'
  const opts = {
    label,
    phase: phaseTitle,
    agentType: tier === 'complex' ? 'implementer-complex' : 'implementer',
    schema: STEP_RESULT,
    ...TIERS[tier],
  }
  if (step?.model) opts.model = step.model
  return opts
}

const implementPrompt = (step) =>
  [
    `Implement step ${step.id} of the agent plan ${PLAN}.`,
    `Goal: ${step.goal}`,
    `Files you may create: ${JSON.stringify(step.files.create ?? [])}`,
    `Files you may modify: ${JSON.stringify(step.files.modify ?? [])}`,
    `Read first, and nothing beyond it: ${JSON.stringify(step.context.read)}.`,
    step.context.patterns ? `Pattern to follow: ${step.context.patterns}` : '',
    verifyLine(step.tests),
    checkLine(step),
    'Your agent definition carries the standing rules: TDD, file discipline, step-test and step-check only, 3 attempts, blocked over improvising.',
  ]
    .filter(Boolean)
    .join('\n')

// The gate always checks the whole repo: the Lean library and the packages import
// each other's output (the AST JSON, the codec), so a change in one can break another
// no step touched.
const expectedFiles = STEPS.flatMap((s) => [...ownedFiles(s), ...(s.files.delete ?? [])])

const gatePrompt = [
  `All implementation waves of ${PLAN} have finished. This is the final gate.`,
  `Expected changed files: ${JSON.stringify(expectedFiles)}`,
  'Run the full gate per your agent definition, pnpm build included, and return the structured verdict.',
].join('\n')

// The run is one unattended pass, so it checks the tree at wave boundaries rather
// than only at the end: a slip in an early wave would otherwise surface after
// every later step had built on it. Small plans skip it; the final gate is enough.
const WAVE_CHECK_MIN_STEPS = 8
const filesThroughWave = (wave) => STEPS.filter((s) => s.wave <= wave).flatMap((s) => [...ownedFiles(s), ...(s.files.delete ?? [])])
const waveCheckPrompt = (wave) => {
  const files = filesThroughWave(wave)
  return [
    `Wave ${wave} of ${PLAN} has finished and later waves build on it. This is a wave-boundary check, not the final gate.`,
    `Expected changed files so far: ${JSON.stringify(files)}`,
    'Run every check in your agent definition except pnpm build, which the final gate runs; that is planned, so do not report it as skipped.',
    'Return the structured verdict.',
  ].join('\n')
}

// A changed output can break a test no step lists. Repair agents may edit those
// when the gate names them; any other file outside the plan stays off limits.
// Lean files are not in this set: a theorem that stops proving is not a test to update.
const TEST_FILE = /\.(test|spec)\.[cm]?[tj]sx?$/
const repairableFile = (p) => expectedFiles.includes(p) || TEST_FILE.test(p)

// The gate proves the tree is healthy and says nothing about whether a step
// delivered its whole goal. Acceptance runs AFTER the gate so its findings join
// the same repair round rather than buying a second one. It reads the steps from
// the plan itself, in groups: one agent cannot read a hundred goals against the tree.
const ACCEPTANCE_GROUP_SIZE = 15
const acceptanceGroups = []
for (let i = 0; i < STEPS.length; i += ACCEPTANCE_GROUP_SIZE) acceptanceGroups.push(STEPS.slice(i, i + ACCEPTANCE_GROUP_SIZE).map((s) => s.id))
const acceptancePrompt = ({ ids, first, stepResults, verdict }) =>
  [
    `All implementation waves of ${PLAN} have finished and the gate has run.`,
    'Check step coverage per your agent definition: which planned obligations the tree does not contain.',
    `Check ONLY these steps; other agents cover the rest: ${JSON.stringify(ids)}.`,
    `Read each of those steps' goal and file lists from its yaml step block in ${PLAN} (find it with "id: <step id>"), and the plan's out-of-scope section.`,
    first ? 'You also own the plan-level check: read the Success Criteria section and report a criterion no step delivers.' : 'Skip the Success Criteria section; another agent owns it.',
    `What each implementer reported: ${JSON.stringify(
      stepResults
        .filter((r) => ids.includes(r.stepId))
        .map(({ stepId, status, filesChanged, deviations }) => ({ stepId, status, filesChanged, deviations }))
    )}`,
    `Gate verdict: ${verdict ? verdict.status : 'lost'}; failures: ${JSON.stringify(verdict?.failures ?? [])}`,
  ].join('\n')
// A lost group makes the whole report lost: half a coverage check is not clean.
const runAcceptance = async (stepResults, verdict, phaseTitle, tag) => {
  const reports = await parallel(
    acceptanceGroups.map((ids, i) => () =>
      agent(acceptancePrompt({ ids, first: i === 0, stepResults, verdict }), {
        label: `${tag}-${i + 1}`,
        phase: phaseTitle,
        agentType: 'acceptance',
        schema: ACCEPTANCE_REPORT,
      })
    )
  )
  if (reports.some((r) => !r)) return null
  const findings = reports.flatMap((r) => r.findings)
  return { status: findings.length > 0 ? 'gaps' : 'complete', findings }
}

// One repair round for a set of gate failures. Failures sharing a file merge into
// one agent, because one file often fails several checks and parallel agents must
// own disjoint files. A failure pinned on nothing repairable is left for the main session.
const repairGateFailures = async ({ failures, phaseTitle, tag }) => {
  const repairable = failures
    .map((f) => ({ ...f, files: (f.suspectFiles ?? []).filter(repairableFile) }))
    .filter((f) => f.files.length > 0)
  if (repairable.length < failures.length) {
    log(`${tag}: ${failures.length - repairable.length} failure(s) not attributable to plan or test files, left for the main session`)
  }
  const groups = []
  for (const f of repairable) {
    const overlapping = groups.filter((g) => g.files.some((p) => f.files.includes(p)))
    const merged = {
      failures: [f, ...overlapping.flatMap((g) => g.failures)],
      files: [...new Set([...f.files, ...overlapping.flatMap((g) => g.files)])],
    }
    for (const g of overlapping) groups.splice(groups.indexOf(g), 1)
    groups.push(merged)
  }
  if (groups.length === 0) return
  const repairs = await parallel(
    groups.map((group, i) => () => {
      const owner = STEPS.find((s) => ownedFiles(s).some((p) => group.files.includes(p)))
      const verify = [...new Set([...group.files.filter((p) => TEST_FILE.test(p)), ...(owner?.tests ?? [])])]
      return agent(
        [
          `Repair these gate failures from ${PLAN}; they share files, so fix them together.`,
          ...group.failures.map((f) => `Failed check: ${f.check}\nError: ${f.error}`),
          `Files you may modify: ${JSON.stringify(group.files)}`,
          'A test in that list that no step of the plan owns broke because output it pins changed on purpose: update its expectations to the new output, do not revert the source.',
          verifyLine(verify),
          `Before reporting, format and lint exactly your files: make step-check FILES="${group.files.join(' ')}"`,
          'Fix ONLY these failures.',
        ].join('\n'),
        implementerOpts({ step: owner, label: `${tag}-${i + 1}`, phaseTitle })
        // Its own id, so a rerun's args.completed never mistakes a repair for the step.
      ).then((r) => (r ? { ...r, stepId: `${tag}-${i + 1}` } : r))
    })
  )
  results.push(...repairs.filter(Boolean))
}

// A blocked step stops only what waits on it: steps depending on it, or reading or
// modifying a file it owns, are skipped; independent steps keep running.
const results = [...completed.values()]
const stopped = new Set()
const skipped = []
// Steps that reported done but whose files still failed a wave check after repair.
const red = []
const waitsOnStopped = (step) =>
  (step.dependsOn ?? []).some((id) => stopped.has(id)) ||
  [...(step.files.modify ?? []), ...(step.context.read ?? [])].some((f) =>
    STEPS.some((other) => stopped.has(other.id) && ownedFiles(other).includes(f))
  )
const waves = [...new Set(STEPS.map((s) => s.wave))].sort((a, b) => a - b)
for (const wave of waves) {
  const title = `Wave ${wave}`
  phase(title)
  const runnable = []
  for (const s of STEPS.filter((s) => s.wave === wave && !completed.has(s.id))) {
    if (waitsOnStopped(s)) {
      stopped.add(s.id)
      skipped.push(s.id)
    } else {
      runnable.push(s)
    }
  }
  const waveResults = await parallel(
    runnable.map((s) => () => agent(implementPrompt(s), implementerOpts({ step: s, label: s.id, phaseTitle: title })))
  )
  waveResults.forEach((r, i) => {
    if (!r || r.status === 'blocked') stopped.add(runnable[i].id)
    if (r) results.push(r)
  })

  // The last wave runs straight into the final gate, and a few steps with their
  // own scoped tests are not worth a repo-wide run yet.
  const stepsSoFar = STEPS.filter((s) => s.wave <= wave).length
  if (runnable.length === 0 || wave === waves[waves.length - 1] || stepsSoFar < WAVE_CHECK_MIN_STEPS) continue
  const checkOpts = (label) => ({ label, phase: title, agentType: 'gate', schema: GATE_VERDICT })
  let check = await agent(waveCheckPrompt(wave), checkOpts(`check-w${wave}`))
  if (check && check.status === 'red' && check.failures.length > 0) {
    await repairGateFailures({ failures: check.failures, phaseTitle: title, tag: `repair-w${wave}` })
    check = await agent(`${waveCheckPrompt(wave)}\nThis is the recheck after one repair round.`, checkOpts(`recheck-w${wave}`))
  }
  if (!check) {
    log(`wave ${wave} check was lost; later waves run on an unverified tree`)
  } else if (check.status === 'red') {
    // Still red after repair: stop only what builds on the failing files.
    const suspects = check.failures.flatMap((f) => f.suspectFiles ?? [])
    const owners = STEPS.filter((s) => s.wave <= wave && !stopped.has(s.id) && ownedFiles(s).some((f) => suspects.includes(f)))
    for (const s of owners) {
      stopped.add(s.id)
      red.push(s.id)
    }
    log(`wave ${wave} check still red after repair; steps marked red: ${owners.map((s) => s.id).join(', ') || 'none (failures not pinned on plan files)'}`)
  }
}

// The gate runs even when steps were blocked: the developer reviews once, at the
// end, and needs to know how healthy the tree is, not only which steps stopped.
phase('Gate')
let verdict = await agent(gatePrompt, { label: 'gate', phase: 'Gate', agentType: 'gate', schema: GATE_VERDICT })

if (stopped.size > 0) {
  const blocked = [...stopped].filter((id) => !skipped.includes(id) && !red.includes(id))
  log(`blocked or lost: ${blocked.join(', ') || 'none'}; red after a wave check: ${red.join(', ') || 'none'}; skipped behind them: ${skipped.join(', ') || 'none'}`)
  return { status: 'blocked', blocked, red, skipped, results, verdict }
}

phase('Acceptance')
let acceptance = await runAcceptance(results, verdict, 'Acceptance', 'acceptance')

// A lost report is NOT clean. Notes are for the developer and never repaired
// automatically, or one bounded round turns into three chasing judgment.
const blockingGaps = (report) => (report ? report.findings.filter((f) => f.grade === 'blocking') : [])
const acceptanceClean = (report) => Boolean(report) && blockingGaps(report).length === 0

const gateFailures = verdict && verdict.status === 'red' ? verdict.failures : []
const gaps = blockingGaps(acceptance)

if (gateFailures.length > 0 || gaps.length > 0) {
  phase('Repair')
  // Gate failures and coverage gaps can name the same file, so the two groups
  // run one after the other rather than in one fan-out.
  if (gateFailures.length > 0) await repairGateFailures({ failures: gateFailures, phaseTitle: 'Repair', tag: 'repair' })
  // Gaps in the same step share that step's files, so each step gets one agent.
  const gapsByStep = [...new Set(gaps.map((g) => g.stepId))].map((stepId) => ({
    step: STEPS.find((s) => s.id === stepId),
    stepId,
    gaps: gaps.filter((g) => g.stepId === stepId),
  }))
  if (gapsByStep.length > 0) {
    const closures = await parallel(
      gapsByStep.map(({ step, stepId, gaps: stepGaps }, i) => () =>
        agent(
          [
            `Close the coverage gaps the acceptance check found in ${PLAN}, step ${stepId}.`,
            ...stepGaps.map((g) => `What the plan asked for: ${g.asked}\nWhat the tree actually has: ${g.found}`),
            `Files you may modify: ${JSON.stringify(step ? ownedFiles(step) : [])}`,
            verifyLine(step?.tests),
            'Deliver ONLY these obligations. Do not redesign the step and do not touch a file outside the list.',
          ].join('\n'),
          implementerOpts({ step, label: `gap-${i}`, phaseTitle: 'Repair' })
        ).then((r) => (r ? { ...r, stepId: `gap-${stepId}` } : r))
      )
    )
    results.push(...closures.filter(Boolean))
  }
  verdict = await agent(gatePrompt, { label: 'gate-recheck', phase: 'Repair', agentType: 'gate', schema: GATE_VERDICT })
  acceptance = await runAcceptance(results, verdict, 'Repair', 'acceptance-recheck')
}

const green = Boolean(verdict) && verdict.status === 'green' && acceptanceClean(acceptance)

let record = null
if (green) {
  phase('Record')
  record = await agent(
    [
      `The agent-plan run for ${PLAN} finished GREEN. Record it per your agent definition.`,
      `Step results: ${JSON.stringify(results)}`,
      `Gate verdict: ${JSON.stringify(verdict)}`,
      `Acceptance report: ${JSON.stringify(acceptance)}. Record its notes as deviations; they are declared, not failures.`,
    ].join('\n'),
    { label: 'scribe', phase: 'Record', agentType: 'scribe', schema: SCRIBE_RESULT }
  )
  if (!record || record.status !== 'done') log('scribe did not record the run; the main session must write the Progress section')
}

const recorded = Boolean(record) && record.status === 'done'
return { status: green ? 'green' : 'red', recorded, results, verdict, acceptance, record }