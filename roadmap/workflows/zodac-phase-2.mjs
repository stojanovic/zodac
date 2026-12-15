export const meta = {
  name: 'zodac-phase-2',
  description: 'Execute roadmap/zodac-phase-2.md: 4 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Wave 3' },
    { title: 'Wave 4' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/zodac-phase-2.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-phase-2.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Carry out the approved trusted-base change (decision 2 of this plan, signed off by the developer with prototype evidence; do not redesign it). lean/Semantics/Core.lean becomes an exact copy of roadmap/zodac-phase-2.core.lean.txt and lean/Semantics/Tactic.lean an exact copy of roadmap/zodac-phase-2.tactic.lean.txt: both were built and proven at plan time in a scratch copy of lean/. lean/Semantics/Tests.lean: add `example`s proved by `rfl` or `by decide` that pin the new meanings: `eval noCalls (.and (.bool false) (.var \"missing\")) []` is `.ok (.bool false)` and `.or (.bool true) (.var \"missing\")` is `.ok (.bool true)` (the right operand is never evaluated); `.not (.bool true)` is `.ok (.bool false)`; `.bin .div (.int (-7)) (.int 2)` is `.ok (.int (-3))`, `.bin .mod (.int (-7)) (.int 2)` is `.ok (.int (-1))`, `.bin .div (.int 7) (.int (-2))` is `.ok (.int (-3))`, `.bin .mod (.int 7) (.int (-2))` is `.ok (.int 1)` (JavaScript truncates toward zero; Lean's `/` would give -4), and `.bin .div (.int 5) (.int 0)` is `.error \"division by zero\"`; `.bin .eq .null .null` is `.ok (.bool true)`, `.bin .eq (.int 1) .null` is `.ok (.bool false)`, `.bin .eq (.str \"a\") (.str \"a\")` is `.ok (.bool true)`, `.bin .ne (.bool true) (.bool false)` is `.ok (.bool true)`, and `.bin .eq (.record []) (.record [])` is `.error \"type error in binop\"` (records are never compared); `.str \"x\"` evaluates to `.ok (.str \"x\")`. If one does not hold as written, return blocked with what Lean evaluates it to: never change Core.lean away from the data file. lean/Codec/Value.lean: the codec carries the new values as JavaScript holds them (decision 3). `toJson`: `.str s` is the JSON string `s`, `.null` is JSON null, `.bool b` is JSON true or false (no longer an error). `fromJson`: a JSON string, null or boolean decodes to `.str`, `.null` or `.bool`; numbers stay invalid; the object rules (a `$bigint` object alone, identifier keys) do not change. packages/codec/tests/vectors.json, the contract both codecs test against: move the entries `\"15000\"`, `true` and `null` and `{\"x\":null}` from `invalid` to `valid` (each canonical is its compact form), and add valid entries with their canonical (keys sorted): `{\"kind\":\"approved\",\"amount\":{\"$bigint\":\"500\"}}` → `{\"amount\":{\"$bigint\":\"500\"},\"kind\":\"approved\"}`; `{\"ok\":true,\"value\":{\"$bigint\":\"1\"}}` (canonical the same); `{\"ok\":false,\"error\":{\"kind\":\"divisionByZero\"}}` → `{\"error\":{\"kind\":\"divisionByZero\"},\"ok\":false}`; `[true,null,\"a\"]` (the same). Every other invalid entry stays invalid. lean/Codec/Tests.lean: replace the check that `render (.bool true)` fails with checks that `.bool true`, `.str \"a\"` and `.null` render to `true`, `\"a\"` and `null`. The TypeScript codec is updated in a later step; its test fails on the new vectors until then, which is expected. lean/Translate/Render.lean: only what the new `Semantics.Expr` and `BinOp` constructors force, so the file still compiles: `term` renders `.str s` as `.str \"s\"`, `.null` as `.null`, `.bool b` as `.bool true` or `.bool false`, `.and a b` and `.or a b` as `.and (a) (b)` and `.or (a) (b)`, `.not a` as `.not (a)`, each argument in parentheses as the other cases do; `opName` gives `.div` and `.mod`; `symbol` gives `/` and `%` (unused until the translator step); `calls` returns `[]` for the three literals and the calls of the operands for `and`, `or` and `not`. Change nothing else there. Everything that proves today must still prove unchanged; a plan-time scratch build showed it does. lean/Translate/Tests.lean, lean/StatementCheck/Tests.lean, lean/Acceptance/Tests.lean, lean/Ast/Tests.lean and lean/Drt/Tests.lean load the AST JSON files, which are at version 3 since plan time while the Lean reader still reads version 2 until a later step: they are expected to fail now, so do not list or run them.",
    "files": {
      "modify": [
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Semantics/Tests.lean",
        "lean/Codec/Value.lean",
        "lean/Codec/Tests.lean",
        "packages/codec/tests/vectors.json",
        "lean/Translate/Render.lean"
      ]
    },
    "tests": [
      "lean/Semantics/Tests.lean",
      "lean/Codec/Tests.lean",
      "lean/Golden/Purchase/Properties.lean",
      "lean/Golden/Purchase/Equiv.lean",
      "lean/Acceptance/Refactored/Properties.lean",
      "lean/Acceptance/Shapes/Equiv.lean",
      "lean/CheckFixtures/ExtraHypothesis.lean",
      "lean/CheckFixtures/SwappedStatement.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-2.core.lean.txt",
        "roadmap/zodac-phase-2.tactic.lean.txt",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Semantics/Tests.lean",
        "lean/Codec/Value.lean",
        "lean/Codec/Tests.lean",
        "packages/codec/tests/vectors.json",
        "lean/Translate/Render.lean"
      ],
      "patterns": "lean/Semantics/Tests.lean already pins eval with rfl examples; follow its style."
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [],
    "goal": "Create packages/stdlib/src/index.ts as an exact copy of roadmap/zodac-phase-2.stdlib.ts.txt (decision 5: the one import theorem files may use; it runs in production, so nothing beyond it). It type-checked under tsc --strict at plan time. packages/stdlib/package.json and tsconfig.json exist since plan time (the package is linked into examples/golden and, as a dev dependency, packages/frontend); add `\"scripts\": { \"typecheck\": \"tsc --noEmit -p tsconfig.json\" }` after `exports` in package.json. packages/stdlib/tests/index.test.ts (use test(), not it()): `ok(1n)` is `{ ok: true, value: 1n }` and `err(e)` is `{ ok: false, error: e }`; `nonZero(0n)` is `null` and `nonZero(-3n)` is `-3n`; `divide(-7n, 2n)` is `{ ok: true, value: -3n }`, `remainder(-7n, 2n)` is `{ ok: true, value: -1n }`, `divide(5n, 0n)` and `remainder(5n, 0n)` are `{ ok: false, error: { kind: 'divisionByZero' } }`; and a type-level check, written as a function that must compile, that a `Checked<bigint, 'X'>` is assignable to `bigint` but a plain `bigint` is not assignable to it (use `// @ts-expect-error` for the second line, which is allowed here because this is not a theorem file).",
    "files": {
      "create": [
        "packages/stdlib/src/index.ts",
        "packages/stdlib/tests/index.test.ts"
      ],
      "modify": [
        "packages/stdlib/package.json"
      ]
    },
    "tests": [
      "packages/stdlib/tests/index.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-2.stdlib.ts.txt",
        "packages/stdlib/package.json",
        "packages/stdlib/tsconfig.json",
        "packages/codec/package.json"
      ],
      "patterns": "packages/codec/package.json is the package.json shape to follow."
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "complex",
    "class": "repair",
    "dependsOn": [],
    "goal": "Move packages/frontend to AST JSON version 3 (decision 4) for everything except expressions, which a later step adds: types, type declarations, the standard-library import, and the diagnostics table. roadmap/zodac-phase-2.ast-schema.md is the contract; copy it to docs/ast-schema.md exactly. src/ast.ts: `AstModule.version` is `3`; `AstType` and a new `AstTypeDecl` union (record, union, brand) and the new `AstExpr` kinds exactly as the schema lists them, all readonly, keys declared in the schema's order. src/typed.ts: `Type` becomes `AstType` (bool is now an AstType kind); keep `BOOL` and `INT`; `toAst` for a `record` node and the `Typed` union are otherwise unchanged in this step. src/types.ts: compile type aliases into `AstTypeDecl`s with `kind`: a record alias as before; a union of object types whose common field has a distinct string-literal type in each variant is a `union` (field `tag` is that field's name; each variant's fields in declared order, the tag field typed `{ kind: 'literal', value }`); anything else union-shaped gets S124. `Brand<bigint, 'X'>` and `Checked<bigint, 'X'>` (type references to the names imported from @zodac/stdlib) declare a `brand` with `base` int; for `Brand`, `check` is `null`; for `Checked`, `check` is filled in by the later expressions step from the brand's constructor, so here write `check: null` for it too and record in the context that the brand is checked. In `compileType`: `boolean` is `bool`; `T | null` is `nullable` (S105 for `undefined` or a nested nullable); `Result<T, E>` from the standard library is `result`; `NonZero` and `DivisionByZero` from the standard library are `library`; a union or brand name is `union` or `brand`. src/compile.ts: version 3; an import declaration from `@zodac/stdlib` with named imports from the set Brand, Checked, Result, ok, err, NonZero, nonZero, divide, remainder, DivisionByZero (type-only or not) is accepted and remembered in the context; every other import, and any other name, stays S113. src/diagnostics.ts and docs/diagnostics.md: apply roadmap/zodac-phase-2.diagnostics.json exactly: the reworded reasons and rewrites, and the added codes S121 to S126. Keep S117 in place in this step (the later expressions step retires it, because src/expressions.ts still emits it). Tests: lean/Golden/Purchase.ast.json, lean/Acceptance/Refactored.ast.json and lean/Acceptance/Shapes.ast.json are at version 3 since plan time (version and `\"kind\": \"record\"` on each type declaration); tests/compile.test.ts's golden test must pass byte for byte against Purchase.ast.json (update only expectations that spell out version 2 or a declaration without `kind`); tests/subset.test.ts and tests/diagnostics.test.ts keep passing, updated only where they pin a reworded text; add tests/types.test.ts compiling small theorem files (written to a temp directory, importing from @zodac/stdlib, which resolves through the package's dev dependency) whose declarations give: a two-variant union, a union missing a common literal tag (S124), a Brand, a Checked brand recorded as checked, `bigint | null`, `Result<Totals, Err>`, `NonZero`, and a non-stdlib import (S113).",
    "files": {
      "create": [
        "packages/frontend/tests/types.test.ts"
      ],
      "modify": [
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/diagnostics.test.ts",
        "docs/ast-schema.md",
        "docs/diagnostics.md"
      ]
    },
    "tests": [
      "packages/frontend/tests/types.test.ts",
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/diagnostics.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-2.ast-schema.md",
        "roadmap/zodac-phase-2.diagnostics.json",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/checker.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/diagnostics.test.ts",
        "docs/ast-schema.md",
        "docs/diagnostics.md",
        "lean/Golden/Purchase.ast.json",
        "roadmap/zodac-phase-2.stdlib.ts.txt"
      ],
      "patterns": "types.ts already compiles record aliases and type references with coded rejections; extend that, keeping one dispatch table."
    }
  },
  {
    "id": "s4",
    "wave": 2,
    "complexity": "complex",
    "class": "repair",
    "dependsOn": [
      "s1",
      "s3"
    ],
    "goal": "Move lean/Ast/Json.lean to AST JSON version 3 exactly as docs/ast-schema.md specifies (decision 4). `Ast.Ty` gains bool, union, brand, nullable, result, library and literal; `Ast.TypeDecl` becomes an inductive with record, union (name, tag, variants with their fields) and brand (name, base, check as `Option (String × Expr)`); `Ast.Expr` gains every version 3 kind with its keys. `Expr.erase` follows the schema's E column exactly, including the `match` rule (each arm tested in order against `.str tag`, or `.bool tag` for a boolean tag, the default or else the last arm untested at the end), `ifNull`, `coalesce`, `cast` (erased to its value), `ok`, `err`, `divide` and `matchResult`. `Module.fromJson?` accepts only version 3 (`unsupported AST version <n>`). Create lean/Golden/Decision.ast.json as an exact copy of roadmap/zodac-phase-2.decision.ast.json. lean/Ast/Tests.lean: the existing golden checks move to version 3; add a check that every function of Golden/Decision.ast.json decodes and that `toString (repr (toFunDecl f).body)` equals the `repr` of the expected `Semantics.Expr`, written in the test as the Lean term on the `body :=` line of the same function in roadmap/zodac-phase-2.decision.lean.txt (that file is the translator's target, generated at plan time from this JSON with these erase rules); and decode-error checks for version 2, an unknown type kind and an unknown expression kind. Keep the rest of lean/ compiling with the new types, without implementing them: lean/Translate/Render.lean and lean/StatementCheck/Check.lean match on `Ast.Ty`, `Ast.TypeDecl` and `Ast.Expr`. In Render.lean, records keep their exact current rendering, and every new type, declaration and expression renders the placeholder text `(phase 2: not rendered yet)`; in Check.lean, records keep their exact current checks, and a new type or declaration makes `leanType` return `mkConst ``Unit`, `encoder` and `structureReason` throw or report `phase 2 type not checked yet`. The translator and checker steps replace these. lean/Acceptance/Tests.lean and lean/Drt/Tests.lean then pass again unchanged, because the golden, refactored and shapes modules use records only. lean/Translate/Tests.lean and lean/StatementCheck/Tests.lean build `Ast.TypeDecl` values with structure notation, which an inductive does not accept: change only those sites, `{ name := n, fields := fs }` to `.record n fs` and a `{ t with ... }` update to the equivalent `.record`, and every expectation in them stays as it is. A first attempt left the rest of this step in the tree; continue from it.",
    "files": {
      "create": [
        "lean/Golden/Decision.ast.json"
      ],
      "modify": [
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/Translate/Render.lean",
        "lean/StatementCheck/Check.lean",
        "lean/Translate/Tests.lean",
        "lean/StatementCheck/Tests.lean"
      ]
    },
    "tests": [
      "lean/Ast/Tests.lean",
      "lean/Translate/Tests.lean",
      "lean/StatementCheck/Tests.lean",
      "lean/Acceptance/Tests.lean",
      "lean/Drt/Tests.lean"
    ],
    "context": {
      "read": [
        "docs/ast-schema.md",
        "roadmap/zodac-phase-2.decision.ast.json",
        "roadmap/zodac-phase-2.decision.lean.txt",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/Translate/Render.lean",
        "lean/StatementCheck/Check.lean",
        "lean/Semantics/Core.lean",
        "lean/Golden/Purchase.ast.json"
      ],
      "patterns": "Ast/Json.lean already decodes version 2 with exact error texts and erases its typed Expr; extend both the same way."
    }
  },
  {
    "id": "s5",
    "wave": 2,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s1"
    ],
    "goal": "packages/codec/src/index.ts carries the new values as JavaScript holds them (decision 3): `Value` becomes `bigint | boolean | string | null | readonly Value[] | { readonly [field: string]: Value }`; `toJson` passes strings, booleans and null through unchanged; `fromJson` accepts JSON strings, booleans and null; numbers, `undefined` and everything else rejected before stay rejected with the same path messages, and the object rules (a `$bigint` object alone, identifier keys, keys sorted on encode) do not change. packages/codec/tests/codec.test.ts: the shared vectors (updated at the previous wave) pass in full; add round trips of a union-shaped object, a Result in both shapes, an array mixing booleans, null and strings, and a record with a null field; `encode(1 as never)` and `encode(undefined as never)` still throw.",
    "files": {
      "modify": [
        "packages/codec/src/index.ts",
        "packages/codec/tests/codec.test.ts"
      ]
    },
    "tests": [
      "packages/codec/tests/codec.test.ts"
    ],
    "context": {
      "read": [
        "packages/codec/src/index.ts",
        "packages/codec/tests/codec.test.ts",
        "packages/codec/tests/vectors.json",
        "lean/Codec/Value.lean"
      ],
      "patterns": "lean/Codec/Value.lean is the other half of the contract: mirror its rules."
    }
  },
  {
    "id": "s6",
    "wave": 2,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s2",
      "s3"
    ],
    "goal": "Compile phase 2's expressions and statements to AST JSON version 3 (docs/ast-schema.md; decision 1 lists what the subset admits). Each new construct is its own module under src/constructs/ reached through the dispatch tables in src/expressions.ts and src/statements.ts; src/typed.ts gains a `Typed` node per new kind and `toAst` writes it with the schema's key order. Booleans: `true`/`false`, `&&`, `||`, `!` and comparisons are values of type bool; `===`/`!==` compare two bigints, two booleans or a value with `null` (records still S107); a condition must be bool-typed, otherwise S106 as before. Retire S117: remove it from src/diagnostics.ts and every place that emits it. Division: `/` and `%` are `bin` `div`/`mod` only when the right operand's type is the standard library's `NonZero`, otherwise S110. Absent values: `null` literal; `if (x === null)` / `x !== null` and `?:` on them, where `x` is a variable of nullable type, become `ifNull` (narrowing `x` in the non-null branch); `a ?? b` becomes `coalesce`; truthiness, `?.`, `undefined` stay rejected. Unions: an object literal whose expected type is a union picks its variant by the tag field's literal value and is a `record` whose `type` is the union name with the variant's fields in declared order; `switch (x.tag)` over a union-typed variable becomes `match` (every case returns, else S125; a case naming no or a repeated tag, S126; without `default` every variant needs a case, else S121); an `if` or `?:` testing `x.tag === 'v'` or `!==` becomes a one-arm `match` as the schema describes; inside an arm, field reads of `x` see the narrowed variant. Result: `ok(v)`, `err(e)` become `ok`/`err` with the expected result type; `if (r.ok)` / `if (!r.ok)` on a result-typed variable becomes `matchResult`. Standard library: `divide(a, b)` and `remainder(a, b)` become `divide`; `nonZero(n)` becomes the `if`/`cast`/`null` form the schema gives. Brands: `x as B` for an unchecked brand is a `cast`; for a checked brand it is allowed only in the brand's one constructor, whose whole body is `return predicate ? (param as B) : null`, otherwise S122; a Checked brand with no or more than one such constructor gets S123; src/compile.ts fills the brand declaration's `check` with that constructor's `param` and `predicate`. Tests: tests/subset.test.ts gains a case per construct and per new diagnostic code (S106, S110, S121 to S126 with their positions); tests/fixtures/decision.theorem.ts is an exact copy of roadmap/zodac-phase-2.decision.theorem.ts.txt, and tests/decision.test.ts checks that compileFile of it (source root: the fixture's directory, so `source` is `decision.theorem.ts`) equals roadmap/zodac-phase-2.decision.ast.json parsed, except for `source`. The existing golden test in tests/compile.test.ts keeps passing byte for byte. src/types.ts: a type alias whose body is one object type with a string-literal field is a one-variant union tagged by that field (`RequestError` in the decision AST); `true`/`false` literal types follow the schema's boolean tag instead of S117, so S117 can leave src/diagnostics.ts. src/constructs/field.ts type-checks against the type declaration kinds of version 3. tests/types.test.ts: a Checked brand with no constructor is S123. tests/expected-types.test.ts: a comparison outside a condition compiles, since booleans are values; its S106 case stays. A first attempt left the rest of this step in the tree; continue from it.",
    "files": {
      "create": [
        "packages/frontend/src/constructs/logical.ts",
        "packages/frontend/src/constructs/nullable.ts",
        "packages/frontend/src/constructs/union.ts",
        "packages/frontend/src/constructs/result.ts",
        "packages/frontend/src/constructs/brand.ts",
        "packages/frontend/src/constructs/division.ts",
        "packages/frontend/tests/fixtures/decision.theorem.ts",
        "packages/frontend/tests/decision.test.ts"
      ],
      "modify": [
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/constructs/literal.ts",
        "packages/frontend/src/constructs/comparison.ts",
        "packages/frontend/src/constructs/arithmetic.ts",
        "packages/frontend/src/constructs/conditional.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/diagnostics.test.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/constructs/field.ts",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/expected-types.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/decision.test.ts",
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/diagnostics.test.ts",
      "packages/frontend/tests/types.test.ts",
      "packages/frontend/tests/expected-types.test.ts"
    ],
    "context": {
      "read": [
        "docs/ast-schema.md",
        "roadmap/zodac-phase-2.decision.theorem.ts.txt",
        "roadmap/zodac-phase-2.decision.ast.json",
        "roadmap/zodac-phase-2.diagnostics.json",
        "roadmap/zodac-phase-2.stdlib.ts.txt",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/constructs/literal.ts",
        "packages/frontend/src/constructs/comparison.ts",
        "packages/frontend/src/constructs/arithmetic.ts",
        "packages/frontend/src/constructs/conditional.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/compile.test.ts"
      ],
      "patterns": "Each existing construct module (constructs/*.ts) takes a Site and a node and returns a Typed node or a coded rejection; new constructs follow the same shape and register in the dispatch tables."
    }
  },
  {
    "id": "s7",
    "wave": 2,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [
      "s3"
    ],
    "goal": "packages/lint/src/plugin.mjs: remove `no-boolean` (S117 is retired: booleans are values); `no-absent` (S105) no longer reports a `null` literal, only `undefined`, optional chaining and optional properties or parameters; remove `no-division` (S110 now depends on the divisor's type, which a syntactic rule cannot see; the frontend reports it); `no-string` (S115) reports only template literals (a string literal may be a union tag, which needs types to tell); `no-imports` (S113) allows an import from `@zodac/stdlib`. Messages keep the `<code> <construct>: <reason> Rewrite: <rewrite>` form with texts from packages/frontend/src/diagnostics.ts, whose reworded S105, S113 and S115 entries were set in the previous wave (a sibling step removes S117 from that file in this wave; no rule here uses S117 any more). Update packages/lint/src/plugin.d.mts if an export changes. packages/lint/tests/plugin.test.ts: the sample theorem file and the expected list change to match (both oxlint and ESLint must still report the same list), and add a sample with `true && x`, `a / b`, `null`, a string tag and an @zodac/stdlib import that both linters accept without a report.",
    "files": {
      "modify": [
        "packages/lint/src/plugin.mjs",
        "packages/lint/src/plugin.d.mts",
        "packages/lint/tests/plugin.test.ts"
      ]
    },
    "tests": [
      "packages/lint/tests/plugin.test.ts"
    ],
    "context": {
      "read": [
        "packages/lint/src/plugin.mjs",
        "packages/lint/src/plugin.d.mts",
        "packages/lint/tests/plugin.test.ts",
        "packages/frontend/src/diagnostics.ts",
        "roadmap/zodac-phase-2.diagnostics.json"
      ],
      "patterns": "Each rule is built with the existing rule(code, visitors) helper."
    }
  },
  {
    "id": "s8",
    "wave": 3,
    "complexity": "complex",
    "class": "repair",
    "dependsOn": [
      "s4"
    ],
    "goal": "Implement roadmap/zodac-phase-2.render-rules.md in lean/Translate/Render.lean (decision 6), replacing the placeholders the AST step left: type blocks for checked and unchecked brands and unions, the new types, the new inline and statement forms (`.val` on checked brands, `some` into nullable, union constructors, `match` with one explicit arm per variant, `ifNull`, `coalesce`, `matchResult`, `divide`, the checked constructor's `if h :` form), the new AST terms, and the `cases p <;>` prefix in the equivalence file for union, nullable and result parameters. Merge roadmap/zodac-phase-2.render-rules.md into docs/render-rules.md, each section into the section of the same name. Create lean/Golden/Decision.lean, lean/Golden/Decision/Equiv.lean and lean/Golden/Decision/Properties.lean as exact copies of roadmap/zodac-phase-2.decision.lean.txt, roadmap/zodac-phase-2.decision-equiv.lean.txt and roadmap/zodac-phase-2.decision-properties.lean.txt (built and proven at plan time; the properties are approved, decision 7: never change a statement). lean/Translate/Tests.lean: `renderDefs` and `renderEquiv` of Golden/Decision.ast.json with module name `Golden.Decision` equal the two committed files byte for byte, like the existing Purchase round trip; plus a unit test per new construct, including a boolean-tagged union and a name clash in a match arm. The Purchase, Refactored and Shapes round trips keep passing unchanged.",
    "files": {
      "create": [
        "lean/Golden/Decision.lean",
        "lean/Golden/Decision/Equiv.lean",
        "lean/Golden/Decision/Properties.lean"
      ],
      "modify": [
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "docs/render-rules.md"
      ]
    },
    "tests": [
      "lean/Translate/Tests.lean",
      "lean/Golden/Decision/Properties.lean",
      "lean/Golden/Decision/Equiv.lean",
      "lean/Acceptance/Tests.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-2.render-rules.md",
        "roadmap/zodac-phase-2.decision.ast.json",
        "roadmap/zodac-phase-2.decision.lean.txt",
        "roadmap/zodac-phase-2.decision-equiv.lean.txt",
        "roadmap/zodac-phase-2.decision-properties.lean.txt",
        "docs/render-rules.md",
        "docs/ast-schema.md",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/Ast/Json.lean",
        "lean/Golden/Purchase.lean"
      ],
      "patterns": "Render.lean already types every expression (typeOf, anchored) and renders type blocks, bodies and theorems; the new rules extend those same functions."
    }
  },
  {
    "id": "s9",
    "wave": 3,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s4",
      "s5"
    ],
    "goal": "packages/drt/src/arbitrary.ts: generators for every version 3 type: bool; a union (one variant chosen, the record built with the tag field's literal value in declared order); a brand (unchecked: its base; checked: base values filtered by the brand's `check` predicate, evaluated by a small evaluator of `int`, `var`, `bin`, `cmp`, `and`, `or`, `not` over the parameter, and with values in [-3, 3] mixed in before filtering so a boundary value such as 1n appears); `library NonZero` (non-zero bigints, including 1n and -1n); `library DivisionByZero` (the one value); `nullable` (null a quarter of the time); `result` (ok or err, half each). `arbitraryFor` takes the module's declarations of every kind. packages/drt/src/generate.ts and print-js.ts: generated programs also use booleans (literals, `and`, `or`, `not`, comparisons as values, `eq`/`ne` on booleans), nullable parameters with `ifNull`, `coalesce` and `null`, unions (a union type per program with 2 or 3 variants and string tags, record literals of it, `match` with and without `default`), `ok`/`err`/`matchResult` on a result-typed parameter, and `divide` (both ops). The printer writes each new form as plain JavaScript with the same meaning as `eval` (no import): `match` as nested `?:` over `x.tag === 'v'`, `ifNull` as `x === null ? … : …`, `coalesce` as `??`, `ok`/`err` as object literals, `divide` as `r === 0n ? { ok: false, error: { kind: 'divisionByZero' } } : { ok: true, value: l / r }`, `cast` as its value. `coverage` gains keys for each new kind and `bin:div`, `bin:mod`. Tests: packages/drt/tests/arbitrary.test.ts (a checked brand only produces predicate-satisfying values and includes its boundary value; a union produces every variant), generate.test.ts and print-js.test.ts extended, and packages/drt/tests/semantics.test.ts (200 programs, 20 runs, seed 1, both Node binaries against Lean) finds no disagreement with every coverage key non-zero. A disagreement there is a real difference between eval and Node: return blocked with the program and the arguments, never change lean/Semantics.",
    "files": {
      "modify": [
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/print-js.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/arbitrary.test.ts",
      "packages/drt/tests/generate.test.ts",
      "packages/drt/tests/print-js.test.ts",
      "packages/drt/tests/semantics.test.ts",
      "packages/drt/tests/e2e.test.ts"
    ],
    "context": {
      "read": [
        "docs/ast-schema.md",
        "lean/Semantics/Core.lean",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/print-js.test.ts",
        "packages/drt/tests/semantics.test.ts",
        "packages/frontend/src/ast.ts",
        "packages/codec/src/index.ts"
      ],
      "patterns": "generate.ts keeps the invariant that a feasible type never leaves choices empty: every new construct registers under the same feasible/choices discipline."
    }
  },
  {
    "id": "s10",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s8"
    ],
    "goal": "lean/StatementCheck/Check.lean, replacing the placeholders the AST step left (the checker decides verdicts, decision 2): `leanType` maps bool to `Bool`, a union or brand to its constant in the defs namespace, nullable to `Option`, result `v e` to `Except e v`, and library NonZero and DivisionByZero to `Semantics.NonZero` and `Semantics.DivisionByZero`. `encoder` builds each expected encoder from the AST alone, as it does for records: bool through `Semantics.instEncodeBool`; nullable through `Option.elim o .null enc`; a checked brand or NonZero as the base encoder applied to `Subtype.val`; an unchecked brand as its base encoder; DivisionByZero through `Semantics.instEncodeDivisionByZero`; result through `Except.casesOn` with motive `fun _ => Value` and the two record shapes `[(\"ok\", .bool true), (\"value\", ...)]` and `[(\"ok\", .bool false), (\"error\", ...)]`; a union through `<U>.casesOn` with motive `fun _ => Value`, one minor premise per variant building the variant's record in declared order (the tag as `.str tag`, or `.bool tag`, the other fields through their encoders). `structureReason` covers the new declarations: a union must be an inductive whose constructors are exactly the tag values (`true_`/`false_` for boolean tags) in variant order, each with the variant's non-tag fields' Lean types in order; an unchecked brand must be definitionally `Int`; a checked brand must be definitionally `{ p : Int // P }` where `P` is built from the AST predicate (`cmp` to `<`, `≤`, `>`, `≥`, `=`, `≠` on Int, `and`/`or`/`not` to `∧`/`∨`/`¬`, the parameter, int literals). The predicate check is what keeps an equivalence theorem from quantifying over fewer inputs than TypeScript accepts. New fixtures in lean/CheckFixtures, each a small module in the layout of the existing ones and each one Lean accepts: StrongerBrand (a checked brand declared `{ n : Int // n > 100 }` where the AST predicate is `n > 0`, with a function and theorem over it), WrongVariantOrder (a union whose constructors are in a different order than the AST's variants), and WrongVariantEncoder (a union whose Encode instance writes the tag after the other fields). lean/StatementCheck/Tests.lean: Golden/Decision.ast.json against Golden.Decision reports all eight functions proven, and each new fixture is rejected with a reason naming the structure or statement; every existing expectation holds.",
    "files": {
      "create": [
        "lean/CheckFixtures/StrongerBrand.lean",
        "lean/CheckFixtures/WrongVariantOrder.lean",
        "lean/CheckFixtures/WrongVariantEncoder.lean"
      ],
      "modify": [
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Tests.lean"
      ]
    },
    "tests": [
      "lean/StatementCheck/Tests.lean"
    ],
    "context": {
      "read": [
        "docs/ast-schema.md",
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/CheckFixtures/WrongEncoder.lean",
        "lean/CheckFixtures/SwappedStatement.lean",
        "lean/Semantics/Core.lean",
        "lean/Ast/Json.lean",
        "lean/Golden/Decision.lean",
        "lean/Golden/Decision/Equiv.lean",
        "lean/Golden/Decision.ast.json"
      ],
      "patterns": "encoder and structureReason already build and check records from the AST alone; the new types follow the same principle, and the existing fixtures show the fixture layout."
    }
  },
  {
    "id": "s11",
    "wave": 4,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s6",
      "s8",
      "s9"
    ],
    "goal": "Create examples/golden/src/decision.theorem.ts as an exact copy of roadmap/zodac-phase-2.decision.theorem.ts.txt (the phase 2 sample, decision 1). examples/golden/tests/decision.test.ts: compileFile of it with the repository root as source root serialises exactly to lean/Golden/Decision.ast.json; Node behaviour on saved examples (validate accepts 4000n and rejects 0n with nonPositiveAmount; $200 committed plus $40 is approved; 90000n is rejected with excess 10000n; a waived request over the limit is approved; budget used is 2000n basis points for 20000n of 100000n; averageAmount(-7n, 2n) is ok -3n and averageAmount(5n, 0n) is the divisionByZero error); and runEndToEnd on it with lean/Golden/Decision.ast.json, runs 200, seed 1, both Node binaries, finds no disagreement (vitest timeout 600000 ms). scripts/drt-ci.mjs adds the decision module (`examples/golden/src/decision.theorem.ts`, `Golden.Decision`) to its list of DRT commands, and scripts/drt-ci.test.mjs expects it.",
    "files": {
      "create": [
        "examples/golden/src/decision.theorem.ts",
        "examples/golden/tests/decision.test.ts"
      ],
      "modify": [
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs"
      ]
    },
    "tests": [
      "examples/golden/tests/decision.test.ts",
      "scripts/drt-ci.test.mjs"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-2.decision.theorem.ts.txt",
        "lean/Golden/Decision.ast.json",
        "examples/golden/tests/refactored.test.ts",
        "examples/golden/tests/acceptance.test.ts",
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs",
        "packages/drt/src/index.ts"
      ],
      "patterns": "examples/golden/tests/refactored.test.ts compares a compiled fixture with its AST JSON; acceptance.test.ts shows the runEndToEnd call."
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