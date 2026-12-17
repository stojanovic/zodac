export const meta = {
  name: 'zodac-phase-3',
  description: 'Execute roadmap/zodac-phase-3.md: 5 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Wave 3' },
    { title: 'Wave 4' },
    { title: 'Wave 5' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/zodac-phase-3.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-phase-3.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Carry out the approved trusted-base and generated-name changes (decisions 9, 10, 12 and 13 of this plan, signed off with plan-time proofs; do not redesign anything). Each file below becomes an EXACT copy of roadmap/zodac-phase-3.lean/<same path>.txt, where <same path> is the file's path under lean/ (for example lean/Semantics/Core.lean is a copy of roadmap/zodac-phase-3.lean/Semantics/Core.lean.txt). Read each .txt in full and Write the target with exactly its contents; change nothing else and add no file beyond the list. The set was built and proven together in a scratch copy of lean/: the new eval forms and lemmas, the tactic, every generated name moved to `__` (`f__ast`, `table__f`, `f__correct`, `table__f__skip`, `T.field__x`, `T.encode__mk`, `T.encode__<ctor>`, `x__f`, `h__`, `true__`/`false__`, `on__value`/`on__error`) in the translator and in every committed generated file, one `deriving DecidableEq` line per generated structure and inductive, and three new Semantics test modules. lean/Golden/Ledger* are NOT part of this step. Then verify: every listed Lean module must build. If a module fails to build, do not edit it to make it pass: return blocked with the exact error, because the scratch build proved this exact set.",
    "files": {
      "create": [
        "lean/Semantics/CollectionTests.lean",
        "lean/Semantics/EqualsTests.lean",
        "lean/Semantics/TacticTests.lean"
      ],
      "modify": [
        "lean/Semantics/Attr.lean",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Semantics/Tests.lean",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean",
        "lean/Golden/Decision.lean",
        "lean/Golden/Decision/Equiv.lean",
        "lean/Acceptance/Refactored.lean",
        "lean/Acceptance/Refactored/Equiv.lean",
        "lean/Acceptance/Shapes.lean",
        "lean/Acceptance/Shapes/Equiv.lean",
        "lean/CheckFixtures/ExtraHypothesis.lean",
        "lean/CheckFixtures/Literal.lean",
        "lean/CheckFixtures/Missing.lean",
        "lean/CheckFixtures/StrongerBrand.lean",
        "lean/CheckFixtures/SwappedStatement.lean",
        "lean/CheckFixtures/UnapprovedAxiom.lean",
        "lean/CheckFixtures/UncheckedProof.lean",
        "lean/CheckFixtures/WrongEncoder.lean",
        "lean/CheckFixtures/WrongVariantEncoder.lean",
        "lean/CheckFixtures/WrongVariantOrder.lean"
      ]
    },
    "tests": [
      "lean/Semantics/Tests.lean",
      "lean/Semantics/CollectionTests.lean",
      "lean/Semantics/EqualsTests.lean",
      "lean/Semantics/TacticTests.lean",
      "lean/Golden/Purchase/Properties.lean",
      "lean/Golden/Decision/Properties.lean",
      "lean/Acceptance/Refactored/Properties.lean",
      "lean/Acceptance/Shapes/Equiv.lean",
      "lean/Ast/Tests.lean",
      "lean/Translate/Tests.lean",
      "lean/StatementCheck/Tests.lean",
      "lean/Drt/Tests.lean",
      "lean/Codec/Tests.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-3.lean/Semantics/Attr.lean.txt",
        "roadmap/zodac-phase-3.lean/Semantics/Core.lean.txt",
        "roadmap/zodac-phase-3.lean/Semantics/Tactic.lean.txt",
        "roadmap/zodac-phase-3.lean/Semantics/Tests.lean.txt",
        "roadmap/zodac-phase-3.lean/Semantics/CollectionTests.lean.txt",
        "roadmap/zodac-phase-3.lean/Semantics/EqualsTests.lean.txt",
        "roadmap/zodac-phase-3.lean/Semantics/TacticTests.lean.txt",
        "roadmap/zodac-phase-3.lean/Ast/Json.lean.txt",
        "roadmap/zodac-phase-3.lean/Ast/Tests.lean.txt",
        "roadmap/zodac-phase-3.lean/Translate/Render.lean.txt",
        "roadmap/zodac-phase-3.lean/Translate/Tests.lean.txt",
        "roadmap/zodac-phase-3.lean/StatementCheck/Check.lean.txt",
        "roadmap/zodac-phase-3.lean/StatementCheck/Tests.lean.txt",
        "roadmap/zodac-phase-3.lean/Golden/Purchase.lean.txt",
        "roadmap/zodac-phase-3.lean/Golden/Purchase/Equiv.lean.txt",
        "roadmap/zodac-phase-3.lean/Golden/Decision.lean.txt",
        "roadmap/zodac-phase-3.lean/Golden/Decision/Equiv.lean.txt",
        "roadmap/zodac-phase-3.lean/Acceptance/Refactored.lean.txt",
        "roadmap/zodac-phase-3.lean/Acceptance/Refactored/Equiv.lean.txt",
        "roadmap/zodac-phase-3.lean/Acceptance/Shapes.lean.txt",
        "roadmap/zodac-phase-3.lean/Acceptance/Shapes/Equiv.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/ExtraHypothesis.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/Literal.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/Missing.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/StrongerBrand.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/SwappedStatement.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/UnapprovedAxiom.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/UncheckedProof.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/WrongEncoder.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/WrongVariantEncoder.lean.txt",
        "roadmap/zodac-phase-3.lean/CheckFixtures/WrongVariantOrder.lean.txt"
      ],
      "patterns": "Each target is a byte-for-byte copy of its .txt; nothing is edited by hand."
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Three behaviour-preserving refactors of packages/frontend; every existing test keeps passing unchanged and no AST output changes (tests/compile.test.ts and tests/decision.test.ts compare it byte for byte). (1) Narrowing out of the type objects: today a narrowed union or Result is a type object with hidden `variant` / `ok` keys (src/typed.ts:53–85: `Narrowed`, `valueType`, `narrowed`, `variantOf`, `okOf`; `sameType` :96–98 compares JSON after `valueType`). Add a `narrowings: ReadonlyMap<string, { readonly variant: string | boolean } | { readonly ok: boolean }>` to `Site` (src/context.ts:10) beside `scope`, REQUIRED, so a site that forgets it fails the type check rather than silently losing a narrowing. Child sites are rebuilt as `{ ctx, scope }` or `{ ctx, scope, expected }` in several places that must now pass `narrowings` on (or spread the parent site): src/constructs/arithmetic.ts:15,16,24, logical.ts:8,9,16, conditional.ts:34–35, record.ts:63, brand.ts:46,47,60, union.ts:78–79, call.ts:17,27, fold.ts:25 and src/statements.ts:41,47,62,73; each function body's starting site is built in src/functions.ts (give it an empty map). Write narrowings where narrowing happens (src/constructs/union.ts:24, src/constructs/result.ts:37), read it where `variantOf`/`okOf` are read today (union.ts:33,84; result.ts:34,49; context.ts:55–69 `boundFields`), and make every type in `scope` a plain AstType. Then delete `Narrowed`, `narrowed`, `variantOf` and `okOf`, make `sameType` a structural comparison of plain AstTypes (no JSON), and drop the `valueType` calls that only stripped the keys (src/statements.ts:74, src/constructs/fold.ts:20, nullable.ts:42, literal.ts:24, comparison.ts:33) or keep `valueType` only if another use remains. (2) One member-access path: `compileMember` (src/expressions.ts:96–101), `subjectOf` and `compileVariantField` (union.ts:28–38, 77–93), `okTest` and `compileResultField` (result.ts:27–54) and `compileField` (src/constructs/field.ts:5–16) each re-derive \"an identifier receiver with no `?.`, looked up in scope\"; make one helper in context.ts return that variable's name, its type and its narrowing, and have every one of them use it. (3) Arity column: `LIBRARY` (src/constructs/call.ts:8–14) becomes a map from name to `{ arity, compile }`, checked once in call.ts with the same S112 at the call node the handlers report today; remove the per-handler checks (src/constructs/division.ts:22–23, 32–33; result.ts:19–20). Add tests in tests/subset.test.ts only where a refactor could change behaviour unnoticed: a narrowed variable copied into a `const` keeps the plain type; narrowings nest (a test on another variable inside a narrowed branch); a narrowing reaches field reads inside arithmetic, `&&`/`||`, record fields, casts, a nested `?:` and a reduce callback; `(s).r` still takes the plain record-field path; `s?.kind` is not a tag test; a call to `ok`, `err`, `divide`, `remainder` or `nonZero` with zero arguments or one too many is S112 at the call node.",
    "files": {
      "modify": [
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/constructs/union.ts",
        "packages/frontend/src/constructs/result.ts",
        "packages/frontend/src/constructs/field.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/division.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/constructs/nullable.ts",
        "packages/frontend/src/constructs/literal.ts",
        "packages/frontend/src/constructs/comparison.ts",
        "packages/frontend/src/constructs/arithmetic.ts",
        "packages/frontend/src/constructs/logical.ts",
        "packages/frontend/src/constructs/conditional.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/brand.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/tests/subset.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/decision.test.ts",
      "packages/frontend/tests/types.test.ts",
      "packages/frontend/tests/expected-types.test.ts",
      "packages/frontend/tests/diagnostics.test.ts"
    ],
    "context": {
      "read": [
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/constructs/union.ts",
        "packages/frontend/src/constructs/result.ts",
        "packages/frontend/src/constructs/field.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/division.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/constructs/nullable.ts",
        "packages/frontend/src/constructs/literal.ts",
        "packages/frontend/src/constructs/comparison.ts",
        "packages/frontend/src/constructs/arithmetic.ts",
        "packages/frontend/src/constructs/logical.ts",
        "packages/frontend/src/constructs/conditional.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/brand.ts",
        "packages/frontend/src/constructs/name.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/ast.ts",
        "packages/frontend/tests/subset.test.ts"
      ],
      "patterns": "Site in context.ts already carries scope and expected; narrowings sits beside them and is extended the way scope is (a new Map per narrowed branch)."
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [],
    "goal": "Two refactors in packages/drt. (1) `feasible` (src/generate.ts:253–264) recurses through `variants`, `coalescible`, `readable` and `callable` (:267–293) and is called again from `choices` (:361, 400, 414–415, 422, 441, 443, 455) with no memo. Memoise it per generated program: key on the site's scope and reads (by identity of the arrays `bind`, `narrowed` and `nonNull` (:295–309) create, or a string of their contents), the type (its JSON) and the budget. For a given seed the generated programs must stay exactly the same: add a test in tests/generate.test.ts that generates 50 programs with seed 1 twice and compares them, and run the existing tests unchanged. (2) Checked-brand generation (src/arbitrary.ts:71–83, `brandFor`) draws all 64 candidates up front (`fc.array(candidates, { minLength: 64, maxLength: 64 })` at :78, then `.find` at :79). Draw candidates one at a time with a bounded retry (at most the existing constant at :14) so a satisfying candidate stops the search; keep every candidate source (the [-3, 3] values, the base generator, each predicate literal and its neighbours) and keep the loud error when no candidate satisfies (tests/arbitrary.test.ts:215 must still pass). Values must still satisfy the predicate; the existing boundary tests must still pass.",
    "files": {
      "modify": [
        "packages/drt/src/generate.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/arbitrary.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/generate.test.ts",
      "packages/drt/tests/arbitrary.test.ts",
      "packages/drt/tests/semantics.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/src/generate.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/arbitrary.test.ts"
      ],
      "patterns": "generate.ts keeps the invariant that a feasible type never leaves choices empty; the memo must return the same answer feasible computes."
    }
  },
  {
    "id": "s4",
    "wave": 1,
    "complexity": "standard",
    "class": "migrate",
    "dependsOn": [],
    "goal": "packages/stdlib/src/index.ts becomes an exact copy of roadmap/zodac-phase-3.stdlib.ts.txt (decisions 1–6 of this plan; it passed tsc --strict at plan time and its semantics are the ones eval implements). Update the `description` in packages/stdlib/package.json to name the collection functions. packages/stdlib/tests/index.test.ts: keep every existing test and add one per new export with these exact results (each confirmed in Node 22 at plan time): length([10n,20n,30n]) is 3n; elementAt(xs, -1n) and elementAt(xs, 3n) are null, elementAt(xs, 0n) is 10n, elementAt(xs, 2n) is 30n, for xs = [10n,20n,30n]; slice(xs, -5n, 2n) is [10n,20n], slice(xs, 1n, 99n) is [20n,30n], slice(xs, 2n, 1n) is [], slice(xs, -1n, 3n) is [10n,20n,30n]; range(3n,3n) and range(5n,2n) are [], range(-2n, 2n) is [-2n,-1n,0n,1n]; sortBy of four records with keys 2n,1n,2n,1n and ids 1–4 gives ids 2,4,1,3 (stable); set into emptyMap() with keys 5n, 1n, 3n gives keys 1n,3n,5n in order; set on an existing key replaces its value; remove of a missing key leaves the map equal; get of a present key returns its value and of a missing key null; size is the entry count as bigint; entries returns the entries in key order; equals is true for two records with the same fields written in different key order, false for arrays of different length, and true for equal nested arrays of records. Add a test that every export's name is a plain identifier the subset could import: no `_` at either end and no `__`.",
    "files": {
      "modify": [
        "packages/stdlib/src/index.ts",
        "packages/stdlib/package.json",
        "packages/stdlib/tests/index.test.ts"
      ]
    },
    "tests": [
      "packages/stdlib/tests/index.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-3.stdlib.ts.txt",
        "packages/stdlib/src/index.ts",
        "packages/stdlib/package.json",
        "packages/stdlib/tests/index.test.ts"
      ],
      "patterns": "The existing tests in tests/index.test.ts (Result, nonZero, divide) are the style to follow."
    }
  },
  {
    "id": "s5",
    "wave": 2,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s2",
      "s4"
    ],
    "goal": "Move the frontend's contract to AST JSON version 4 as roadmap/zodac-phase-3.ast-schema.md specifies, without compiling any new expression yet (later steps do). (a) src/ast.ts: `version: 4` (:40); AstType gains `{ kind: 'orderedMap'; value: AstType }` and `{ kind: 'entry'; value: AstType }`; AstExpr gains the 17 kinds of the schema's table with exactly those keys (map, filter, concat, length, elementAt, slice, range, sortBy, equals, emptyMap, get, set, remove, size, entries). src/typed.ts: a `Typed` node per new kind and `toAst` writing the schema's key order. src/compile.ts: write version 4 (:73); STDLIB_NAMES (:76) gains every new roadmap/zodac-phase-3.stdlib.ts.txt export (length, elementAt, slice, range, sortBy, equals, Entry, OrderedMap, emptyMap, get, set, remove, size, entries). src/types.ts `libraryType` (:161–170): `OrderedMap<V>` is `orderedMap`, `Entry<V>` is `entry`; a nullable V in either is S112 (schema, \"value is never nullable\"). packages/drt/src/generate.ts:77 writes version 4, and packages/drt/tests/generate.test.ts:448–456 expects it. lean/Golden/Purchase.ast.json, lean/Golden/Decision.ast.json, lean/Acceptance/Refactored.ast.json and lean/Acceptance/Shapes.ast.json: change only `\"version\": 3` to `\"version\": 4`. (b) Names: src/context.ts:34 `NAME` becomes /^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/; RESERVED_NAMES (src/diagnostics.ts:108) gains every STDLIB_NAMES entry and every name in the `names` array of roadmap/zodac-phase-3.semantics-names.json. Create packages/frontend/src/semantics-names.json holding exactly that `names` array (a later Lean test compares it with the built environment) and have diagnostics.ts read it (readFileSync on a URL relative to import.meta.url) instead of inlining the list. tests/fixtures/subset-tour.theorem.ts declares a field `length` (:8, read at :38), now reserved: rename it to `distance` in both places and update whatever tests/compile.test.ts and tests/typescript-versions.test.ts pin about it. (c) Diagnostics, texts exact from roadmap/zodac-phase-3.diagnostics.json: reworded S102, S103, S109, S112, S116 and new S127 in src/diagnostics.ts; the same rows in docs/diagnostics.md (Reason and Rewrite equal DIAGNOSTICS; S127's Construct is \"array length or index access: xs.length, xs[i]\"). tests/diagnostics.test.ts: the code list (:5) gains S127; the pinned S112 reason (:55) follows; add tests that every STDLIB_NAMES entry and every semantics name is reserved, that no STDLIB_NAMES entry is in the Lean keyword part of RESERVED_NAMES, that STDLIB_NAMES equals the stdlib package's exports (read packages/stdlib/src/index.ts), and that `month_totals` and `v2_rate` are names while `_x`, `x_` and `a__b` are S116 (in tests/subset.test.ts). (d) docs/ast-schema.md: apply roadmap/zodac-phase-3.ast-schema.md section by section as it instructs. tests/types.test.ts: OrderedMap<bigint> and Entry<bigint> become the new type kinds; OrderedMap<bigint | null> is S112.",
    "files": {
      "create": [
        "packages/frontend/src/semantics-names.json"
      ],
      "modify": [
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/tests/diagnostics.test.ts",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/typescript-versions.test.ts",
        "packages/frontend/tests/fixtures/subset-tour.theorem.ts",
        "packages/drt/src/generate.ts",
        "packages/drt/tests/generate.test.ts",
        "lean/Golden/Purchase.ast.json",
        "lean/Golden/Decision.ast.json",
        "lean/Acceptance/Refactored.ast.json",
        "lean/Acceptance/Shapes.ast.json",
        "docs/ast-schema.md",
        "docs/diagnostics.md"
      ]
    },
    "tests": [
      "packages/frontend/tests/diagnostics.test.ts",
      "packages/frontend/tests/types.test.ts",
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/decision.test.ts",
      "packages/frontend/tests/typescript-versions.test.ts",
      "packages/drt/tests/generate.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-3.ast-schema.md",
        "roadmap/zodac-phase-3.diagnostics.json",
        "roadmap/zodac-phase-3.semantics-names.json",
        "roadmap/zodac-phase-3.stdlib.ts.txt",
        "docs/ast-schema.md",
        "docs/diagnostics.md",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/tests/diagnostics.test.ts",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/typescript-versions.test.ts",
        "packages/frontend/tests/fixtures/subset-tour.theorem.ts",
        "packages/drt/src/generate.ts"
      ],
      "patterns": "Phase 2's version 3 types and kinds in ast.ts and typed.ts are the shape to extend; types.ts libraryType already maps Result, NonZero and DivisionByZero."
    }
  },
  {
    "id": "s6",
    "wave": 3,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s1",
      "s5"
    ],
    "goal": "lean/Ast/Json.lean reads version 4 exactly as roadmap/zodac-phase-3.ast-schema.md specifies (decision 11). `Ty` gains `orderedMap (value : Ty)` and `entry (value : Ty)`; `Ast.Expr` gains the 17 new kinds with their keys; `Expr.erase` follows the schema's E column onto the Semantics.Expr constructors s1 added (read their exact names and arguments in lean/Semantics/Core.lean); `equals` carries its `type`, and the reader computes the Shape from it and the module's declarations by the schema's shape table (a union's tag value is `.str` or `.bool`; Result and DivisionByZero and orderedMap/entry as listed). `Module.fromJson?` accepts only version 4 (:288; message `unsupported AST version <n>`). Names: accept /^[A-Za-z][A-Za-z0-9]*(__?[A-Za-z0-9]+)*$/ where the reader checks names. Create lean/Golden/Ledger.ast.json as an exact copy of roadmap/zodac-phase-3.ledger.ast.json. lean/Ast/Tests.lean: existing checks pass on the version 4 files; add a check that every function of Golden/Ledger.ast.json decodes and that `toString (repr (toFunDecl f).body)` equals the `repr` of the body written on the `body :=` line of the same function's `<name>__ast` in roadmap/zodac-phase-3.lean/Golden/Ledger.lean.txt (the scratch build proved those are the erasure of this JSON); and decode errors for version 3, an unknown type kind and an unknown expression kind. Keep the rest of lean/ compiling: lean/Translate/Render.lean, lean/StatementCheck/Check.lean and lean/Drt/Check.lean match on `Ast.Ty` and `Ast.Expr`; give each new constructor a placeholder there that fails closed (Render: the existing `unrenderable` text; Check: the existing undeclared `noLeanType` constant for leanType and a thrown \"collection type not checked yet\" in encoder; Drt/Check: reject with \"collection type not checked yet\"). The translator, DRT and checker steps replace them. Every existing Lean test that reads AST JSON passes again.",
    "files": {
      "create": [
        "lean/Golden/Ledger.ast.json"
      ],
      "modify": [
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/Translate/Render.lean",
        "lean/StatementCheck/Check.lean",
        "lean/Drt/Check.lean"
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
        "roadmap/zodac-phase-3.ast-schema.md",
        "roadmap/zodac-phase-3.ledger.ast.json",
        "roadmap/zodac-phase-3.lean/Golden/Ledger.lean.txt",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/Semantics/Core.lean",
        "lean/Translate/Render.lean",
        "lean/StatementCheck/Check.lean",
        "lean/Drt/Check.lean"
      ],
      "patterns": "Ast/Json.lean decodes version 3 with exact error texts and erases its typed Expr (divide, ifNull and coalesce erase onto core forms); extend both the same way."
    }
  },
  {
    "id": "s7",
    "wave": 3,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s5"
    ],
    "goal": "Compile the collection expressions to the version 4 nodes s5 declared (roadmap/zodac-phase-3.ast-schema.md; decisions 1–5, 8 and 11). Methods: src/constructs/call.ts:22 dispatches `.reduce` by name today; make it a method table keyed by name for `reduce`, `map`, `filter` and `concat`, where the receiver must be an array (else S108, as fold.ts:15 does). `map` and `filter` take exactly one inline arrow with one plain parameter (reuse `foldCallback`/`plainName`, src/constructs/fold.ts:31–41, generalised to one parameter); `filter`'s body must be bool (S106 otherwise); `concat` takes one array of the same element type. Standard library calls, registered in the arity table s2 made (each only when imported, as today): length(xs) int; elementAt(xs, i) nullable element, S112 when the element type is nullable; slice(xs, s, e) and range(s, e) with int bounds; sortBy(xs, (x) => key) with an int key and an inline arrow; equals(a, b) with both operands of the same type (S112 otherwise) and its `type` set to that type; emptyMap() whose `value` comes from the expected type (S105-style rejection if there is none: use S112); get(m, k) nullable value; set(m, k, v); remove(m, k); size(m) int; entries(m) array of entry. A field read on an `entry` of `key` or `value` is a plain `field` node. S127 at the node for `xs.length` on an array and for any `xs[i]` element access (src/expressions.ts:36–49 has no ElementAccessExpression entry; `.length` goes through the member path s2 made). `===`/`!==` on records and arrays stay S107. Callbacks may call earlier functions; a callback that is not an inline arrow is S108. tests/subset.test.ts: one accepted case per construct checking its AST node and key order, and the rejections (S108 non-array receiver and non-arrow callback, S106 non-bool filter, S112 mismatched equals and nullable elementAt, S127 at the right line and column for `.length` and `xs[i]`). The S103 test at tests/subset.test.ts:50–52 still passes (loops are a later step).",
    "files": {
      "create": [
        "packages/frontend/src/constructs/collections.ts",
        "packages/frontend/src/constructs/ordered-map.ts"
      ],
      "modify": [
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/tests/subset.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/decision.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-3.ast-schema.md",
        "roadmap/zodac-phase-3.stdlib.ts.txt",
        "packages/stdlib/src/index.ts",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/constructs/division.ts",
        "packages/frontend/tests/subset.test.ts"
      ],
      "patterns": "constructs/fold.ts (callback shape, binder declaration, element type, expected type into the body) is the template for map, filter and sortBy; division.ts shows a stdlib call handler."
    }
  },
  {
    "id": "s8",
    "wave": 3,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [
      "s5"
    ],
    "goal": "packages/lint/src/plugin.mjs follows the phase 3 subset (decisions 11 and 14). The DIAGNOSTICS copy (:1–26) takes the S102, S103, S109, S112 and S116 texts and the new S127 from packages/frontend/src/diagnostics.ts (the test at tests/plugin.test.ts:9,48 compares them). New rule `no-length-index` (S127): a `.length` member read and any computed member access `x[i]`. `no-let` (:50–54), `no-loops` (:55–61) and `no-assignment` (:80) accept the loop accumulator pattern, which needs no types: a `let` declared directly in a function body and assigned only inside the bodies of `for (const x of …)` loops of that same function, with `=`, `+=`, `-=` or `*=`; a `for…of` whose body contains no `return`, `break`, `continue` or nested loop. Everything else they reported still reports. Update src/plugin.d.mts if an export changes. tests/plugin.test.ts: the sample theorem file and its expected list change to match (oxlint and ESLint must report the same list), plus a sample with a two-accumulator loop over range(), `xs.map(...)`, `filter`, `concat`, `length(xs)` and `elementAt(xs, i)` that both accept with no report, and one with `xs.length`, `xs[0]`, a `return` inside a loop and a `let` assigned outside a loop that report S127, S127, S103 and S109/S102.",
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
        "packages/frontend/src/diagnostics.ts"
      ],
      "patterns": "Each rule is built with the existing rule(code, visitors) helper."
    }
  },
  {
    "id": "s9",
    "wave": 4,
    "complexity": "complex",
    "class": "repair",
    "dependsOn": [
      "s6"
    ],
    "goal": "Implement roadmap/zodac-phase-3.render-rules.md in lean/Translate/Render.lean, replacing s6's placeholders: the `orderedMap` and `entry` types, every new inline form (map, filter, concat, length/size, elementAt, slice, range, sortBy, equals as `decide (l = r)`, emptyMap, get/set/remove, entries, entry field reads as `.1`/`.2`), the AST terms, the `calls` traversal of every new node, and the equivalence file's additions (the hints the rules list, such as `Semantics.encode_emptyMap (V := v)` and `← T.encode__mk` for a loop record). Merge roadmap/zodac-phase-3.render-rules.md into docs/render-rules.md as it instructs, including the Generated names table and the known proof limit with its workaround. Create lean/Golden/Ledger.lean, lean/Golden/Ledger/Equiv.lean and lean/Golden/Ledger/Properties.lean as exact copies of roadmap/zodac-phase-3.lean/Golden/Ledger.lean.txt, Golden/Ledger/Equiv.lean.txt and Golden/Ledger/Properties.lean.txt (built and proven at plan time; the four properties are approved, decision 7: never change a statement). lean/Translate/Tests.lean: `renderDefs` and `renderEquiv` of Golden/Ledger.ast.json with module name `Golden.Ledger` equal the two committed files byte for byte, like the existing Purchase and Decision round trips (lean/Translate/Tests.lean:25–37); plus a unit test per new form. The Purchase, Decision, Refactored and Shapes round trips keep passing unchanged. If the rendering cannot reproduce a committed file exactly, return blocked with the first differing line rather than editing the committed file.",
    "files": {
      "create": [
        "lean/Golden/Ledger.lean",
        "lean/Golden/Ledger/Equiv.lean",
        "lean/Golden/Ledger/Properties.lean"
      ],
      "modify": [
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "docs/render-rules.md"
      ]
    },
    "tests": [
      "lean/Translate/Tests.lean",
      "lean/Golden/Ledger/Equiv.lean",
      "lean/Golden/Ledger/Properties.lean",
      "lean/Acceptance/Tests.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-3.render-rules.md",
        "roadmap/zodac-phase-3.ledger.ast.json",
        "roadmap/zodac-phase-3.lean/Golden/Ledger.lean.txt",
        "roadmap/zodac-phase-3.lean/Golden/Ledger/Equiv.lean.txt",
        "roadmap/zodac-phase-3.lean/Golden/Ledger/Properties.lean.txt",
        "docs/render-rules.md",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/Ast/Json.lean",
        "lean/Semantics/Core.lean",
        "lean/Golden/Decision.lean"
      ],
      "patterns": "Render.lean already types every expression (typeOf, anchored, wrap) and renders folds, type blocks and theorems; the new forms extend those same functions."
    }
  },
  {
    "id": "s10",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s6"
    ],
    "goal": "lean/Drt/Check.lean `conforms` (:50–98), replacing s6's placeholder (decision 5): an `orderedMap v` argument is an array of records each with exactly the keys `key` (an int) and `value` (conforming to `v`), with keys strictly increasing (a repeated or out-of-order key is rejected with a message naming the index); an `entry v` is one such record. lean/Drt/Tests.lean: accepted shapes for every ledger function's parameters from Golden/Ledger.ast.json (requests arrays, counts, an empty map is not a parameter there, so also accept the empty array and a three-entry map for a module built in the test with an orderedMap parameter), and rejections for an unsorted map, a repeated key, a missing `value`, an extra key, a non-int key and a value of the wrong type, each with its exact message, in the style of the existing rejection tests.",
    "files": {
      "modify": [
        "lean/Drt/Check.lean",
        "lean/Drt/Tests.lean"
      ]
    },
    "tests": [
      "lean/Drt/Tests.lean"
    ],
    "context": {
      "read": [
        "lean/Drt/Check.lean",
        "lean/Drt/Tests.lean",
        "lean/Drt/Eval.lean",
        "lean/Ast/Json.lean",
        "lean/Golden/Ledger.ast.json"
      ],
      "patterns": "conforms already checks arrays element by element and records by key set (fieldsConform); the map case is an array case with a key order check."
    }
  },
  {
    "id": "s11",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s7"
    ],
    "goal": "Compile `for (const x of xs)` loops exactly as roadmap/zodac-phase-3.ast-schema.md's Loops section specifies (decisions 3, 4, 8 and 12). src/statements.ts: STATEMENTS (:19–24) gains a ForOf handler and STATEMENT_CODES (:26–34) stops mapping ForOf to S103 (while, do, C-style for and for…in stay S103). `let` (S102 at :65 today) is allowed only when a later `for…of` in the same function assigns it; the loop body may assign only that loop's accumulators (S109 otherwise) with =, +=, -=, *=; `return`, `break`, `continue` and a nested loop inside a loop are S103; a name shadowing an accumulator is S116. One accumulator: `let a = fold(...)` of its own type. Several: append a record declaration `<function>__loop<N>` with fields `<a>__loop<N>` to the module's `types` after the source's types, in function then loop order (src/compile.ts builds `types`), the fold over it with state `loop<N>__state`, then one `let` per accumulator reading its field. The body follows the schema's rules for assignments, `const`, `if` (the rest of the body written into both branches) and nullable narrowing. tests/subset.test.ts: the S103 test at :50–52 becomes \"return inside a loop is S103\"; add cases for one and two accumulators (exact AST including the generated record), a loop over range(), each rejection with its position. Create tests/fixtures/ledger.theorem.ts as an exact copy of roadmap/zodac-phase-3.ledger.theorem.ts.txt and tests/ledger.test.ts: compileFile of it (source root: the fixture's directory, so `source` is `ledger.theorem.ts`) equals roadmap/zodac-phase-3.ledger.ast.json parsed, except for `source`. If it differs, fix the frontend, never the JSON; if the JSON itself looks wrong, return blocked with the diff.",
    "files": {
      "create": [
        "packages/frontend/src/constructs/loop.ts",
        "packages/frontend/tests/fixtures/ledger.theorem.ts",
        "packages/frontend/tests/ledger.test.ts"
      ],
      "modify": [
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/compile.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/ledger.test.ts",
      "packages/frontend/tests/decision.test.ts",
      "packages/frontend/tests/compile.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-3.ast-schema.md",
        "roadmap/zodac-phase-3.ledger.theorem.ts.txt",
        "roadmap/zodac-phase-3.ledger.ast.json",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/constructs/collections.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/decision.test.ts"
      ],
      "patterns": "compileConst (statements.ts:61–79) already declares let bindings; decision.test.ts is the shape of ledger.test.ts."
    }
  },
  {
    "id": "s12",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s3",
      "s6"
    ],
    "goal": "packages/drt covers the version 4 subset. src/arbitrary.ts: `orderedMap v` generates an array of 0–8 `{ key, value }` records with strictly increasing distinct bigint keys; `entry v` one such record. src/generate.ts: the program generator produces every new kind (map, filter, concat, length, elementAt, slice, range, sortBy, equals on int, bool, record and array types, emptyMap, get, set, remove, size, entries) under its feasible/choices discipline; the new array producers are the generator's first, so `feasible` and `choices` gain array cases and a fold may now produce an array; `KINDS` (:37–62), `coverage()` keys (:84–105) and `children()` (:107–151) gain each kind. Loops do not exist in the AST, so nothing loop-specific is generated. src/print-js.ts prints each new kind as plain JavaScript with eval's meaning and no import (generated programs are written without imports, src/semantics.ts:35–38): `map`/`filter`/`concat` as array methods; `length` as `BigInt(xs.length)`; `elementAt`, `slice`, `range`, `sortBy`, `equals` and the map functions as inline expressions with exactly the semantics of roadmap/zodac-phase-3.stdlib.ts.txt (bounds clamped, no negative-from-end, stable sort, key-sorted maps). Tests: tests/arbitrary.test.ts (maps have sorted unique keys), tests/generate.test.ts (key lists :29, :50–51 and every new kind appears in 200 programs), tests/print-js.test.ts (each new kind prints to exact text and computes what eval computes), and tests/semantics.test.ts (200 programs, 20 runs, seed 1, both Node binaries against Lean) finds no disagreement with every coverage key non-zero (:24–35). A disagreement is a real difference between eval and Node: return blocked with the program and arguments, never change lean/.",
    "files": {
      "modify": [
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/print-js.test.ts",
        "packages/drt/tests/semantics.test.ts"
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
        "roadmap/zodac-phase-3.ast-schema.md",
        "roadmap/zodac-phase-3.stdlib.ts.txt",
        "lean/Semantics/Core.lean",
        "packages/frontend/src/ast.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/src/semantics.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/print-js.test.ts",
        "packages/drt/tests/semantics.test.ts"
      ],
      "patterns": "print-js.ts prints divide inline (:279–282) because generated programs have no imports; every stdlib form follows it."
    }
  },
  {
    "id": "s13",
    "wave": 5,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s9",
      "s5"
    ],
    "goal": "lean/StatementCheck/Check.lean, replacing s6's placeholders (decision 5): `leanType` maps `orderedMap v` to `Semantics.IntMap (leanType v)` and `entry v` to `Int × leanType v`; `encoder` builds, from the AST alone, the array encoder over `Prod` for an orderedMap (each entry as `.record [(\"key\", int encoder of .1), (\"value\", encoder of .2)]`) and the same record for an entry, through the trusted instances the way the List case (:166–169) and the existing library cases do. lean/StatementCheck/Tests.lean: Golden/Ledger.ast.json against Golden.Ledger reports all nine functions proven; a module built in the test whose orderedMap parameter is declared in Lean as `List (Int × Bool)` where the AST says `orderedMap int` is rejected with a reason naming the statement. Create lean/Semantics/NamesTests.lean: it lists every non-internal, non-private constant whose defining module is under `Semantics` after `import Semantics`, reduces each to the identifier a user declaration would clash with (the first component after `Semantics.`, or the root name for a root-level constant), and checks the sorted set equals the JSON array in ../packages/frontend/src/semantics-names.json (read it the way lean/Codec/Tests.lean reads ../packages/codec/tests/vectors.json), failing the build with the names missing on either side.",
    "files": {
      "create": [
        "lean/Semantics/NamesTests.lean"
      ],
      "modify": [
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Tests.lean"
      ]
    },
    "tests": [
      "lean/StatementCheck/Tests.lean",
      "lean/Semantics/NamesTests.lean"
    ],
    "context": {
      "read": [
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/Semantics/Core.lean",
        "lean/Ast/Json.lean",
        "lean/Golden/Ledger.lean",
        "lean/Golden/Ledger/Equiv.lean",
        "lean/Golden/Ledger.ast.json",
        "lean/Codec/Tests.lean",
        "packages/frontend/src/semantics-names.json",
        "roadmap/zodac-phase-3.semantics-names.json"
      ],
      "patterns": "encoder and leanType already build List and the library types from the AST alone; the orderedMap case composes them. roadmap/zodac-phase-3.semantics-names.json's note describes how the plan-time list was computed."
    }
  },
  {
    "id": "s14",
    "wave": 5,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s9",
      "s11",
      "s12"
    ],
    "goal": "Create examples/golden/src/ledger.theorem.ts as an exact copy of roadmap/zodac-phase-3.ledger.theorem.ts.txt. examples/golden/tests/ledger.test.ts, on the pattern of examples/golden/tests/decision.test.ts: compileFile of it with the repository root as source root serialises exactly to lean/Golden/Ledger.ast.json; Node behaviour on saved examples for the month [ {id 1, requester 7, amount 300}, {id 2, requester 9, amount 120}, {id 3, requester 7, amount 50, refund}, {id 4, requester 9, amount 120}, {id 5, requester 4, amount 80} ] (refund false unless stated): purchaseTotal 620n; kindTotals { purchases 620n, refunds 50n }; spendByRequester keys 4n, 7n, 9n with values 80n, 350n, 240n; largestOtherSpend(month, 7n) 240n and of a single request by 7, null; byAmount ids 3, 5, 2, 4, 1; largestRequests(month, 2n) ids 4, 1 and (month, 9n) all five; isSortedByAmount false on the month and true on byAmount(month); spendOfFirst(month, 3n) 470n, (month, 99n) 670n, (month, -1n) 0n; combinedPurchases(month, [one purchase of 10n]) 630n; and runEndToEnd on it with lean/Golden/Ledger.ast.json, runs 200, seed 1, nodes ['node', 'node22'], finds no disagreement (vitest timeout 600000 ms). scripts/drt-ci.mjs adds the ledger module (`examples/golden/src/ledger.theorem.ts`, `Golden.Ledger`) to DRT_TARGETS (:9–13), and scripts/drt-ci.test.mjs expects it.",
    "files": {
      "create": [
        "examples/golden/src/ledger.theorem.ts",
        "examples/golden/tests/ledger.test.ts"
      ],
      "modify": [
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs"
      ]
    },
    "tests": [
      "examples/golden/tests/ledger.test.ts",
      "scripts/drt-ci.test.mjs"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-3.ledger.theorem.ts.txt",
        "examples/golden/tests/decision.test.ts",
        "lean/Golden/Ledger.ast.json",
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs"
      ],
      "patterns": "examples/golden/tests/decision.test.ts is the whole shape: byte-for-byte AST, saved Node examples, runEndToEnd."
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