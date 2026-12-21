export const meta = {
  name: 'zodac-phase-4',
  description: 'Execute roadmap/zodac-phase-4.md: 9 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Wave 3' },
    { title: 'Wave 4' },
    { title: 'Wave 5' },
    { title: 'Wave 6' },
    { title: 'Wave 7' },
    { title: 'Wave 8' },
    { title: 'Wave 9' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/zodac-phase-4.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-phase-4.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Carry out the approved trusted-base change (decisions 1 and 2 of this plan, signed off with plan-time proofs; do not redesign anything). Each file below becomes an EXACT copy of roadmap/zodac-phase-4.lean/<same path>.txt, where <same path> is the file's path under lean/ (lean/Semantics/Core.lean is a copy of roadmap/zodac-phase-4.lean/Semantics/Core.lean.txt). Read each .txt in full and Write the target with exactly its contents; change nothing else and add no file beyond the list. The set replaces `extend` chains with `run : Nat → Table → Calls` over `Table := List FunDecl`, adds Value.closure, Expr.closure/apply/every/any/uncons/array, BinOp.min/max, the fuel lemmas (Semantics/Fuel.lean: eval_approx, run_mono, limit, limit_call, limit_ok, Returns, Applies, Table.Extends), the tactic (translation_call with `steps [...]` and `calls [...]` hints, translation_finish, translation_close), and re-renders the Purchase, Decision, Ledger, Refactored and Shapes generated Lean and equivalence files in the new form. lean/Golden/CreditWallet is NOT part of this step. Other Lean modules (Translate, StatementCheck, CheckFixtures, Codec, Drt, Ast.Tests) stop building after this step; step s6 migrates them, so do not touch or test them. Verify that every listed test module builds; if one fails, do not edit it to make it pass: return blocked with the exact error, because the scratch build proved this exact set.",
    "files": {
      "create": [
        "lean/Semantics/Fuel.lean",
        "lean/Semantics/FunctionTests.lean",
        "lean/Semantics/ImportTests.lean",
        "lean/Semantics/RecursionTests.lean"
      ],
      "modify": [
        "lean/Semantics.lean",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Semantics/Tests.lean",
        "lean/Semantics/TacticTests.lean",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean",
        "lean/Golden/Decision.lean",
        "lean/Golden/Decision/Equiv.lean",
        "lean/Golden/Ledger.lean",
        "lean/Golden/Ledger/Equiv.lean",
        "lean/Acceptance/Refactored.lean",
        "lean/Acceptance/Refactored/Equiv.lean",
        "lean/Acceptance/Shapes.lean",
        "lean/Acceptance/Shapes/Equiv.lean"
      ]
    },
    "tests": [
      "lean/Semantics/Tests.lean",
      "lean/Semantics/TacticTests.lean",
      "lean/Semantics/FunctionTests.lean",
      "lean/Semantics/ImportTests.lean",
      "lean/Semantics/RecursionTests.lean",
      "lean/Golden/Purchase/Properties.lean",
      "lean/Golden/Decision/Properties.lean",
      "lean/Golden/Ledger/Properties.lean",
      "lean/Golden/Ledger/Equiv.lean",
      "lean/Acceptance/Refactored/Properties.lean",
      "lean/Acceptance/Shapes/Equiv.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.lean/Semantics.lean.txt",
        "roadmap/zodac-phase-4.lean/Semantics/Core.lean.txt",
        "roadmap/zodac-phase-4.lean/Semantics/Fuel.lean.txt",
        "roadmap/zodac-phase-4.lean/Semantics/Tactic.lean.txt",
        "roadmap/zodac-phase-4.lean/Semantics/Tests.lean.txt",
        "roadmap/zodac-phase-4.lean/Semantics/TacticTests.lean.txt",
        "roadmap/zodac-phase-4.lean/Semantics/FunctionTests.lean.txt",
        "roadmap/zodac-phase-4.lean/Semantics/ImportTests.lean.txt",
        "roadmap/zodac-phase-4.lean/Semantics/RecursionTests.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/Purchase.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/Purchase/Equiv.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/Decision.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/Decision/Equiv.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/Ledger.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/Ledger/Equiv.lean.txt",
        "roadmap/zodac-phase-4.lean/Acceptance/Refactored.lean.txt",
        "roadmap/zodac-phase-4.lean/Acceptance/Refactored/Equiv.lean.txt",
        "roadmap/zodac-phase-4.lean/Acceptance/Shapes.lean.txt",
        "roadmap/zodac-phase-4.lean/Acceptance/Shapes/Equiv.lean.txt"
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
    "goal": "Behaviour-preserving refactors of packages/frontend; every existing test must pass unchanged, and no AST output changes. (1) One dispatch table: replace LIBRARY (constructs/call.ts:24-42) and METHODS (:45-50) with one exported table keyed by name, each entry giving kind ('library' | 'method'), arity, parameter kinds ('value' or 'callback' with its parameter count: reduce takes a 2-parameter callback and an init, map/filter one 1-parameter callback, sortBy a value and a 1-parameter callback) and the compile handler. compileCall (:52-69) checks arity and callback shape once from the table; remove the repeated checks in collections.ts (concat :30-39, compileItemMethod :109-118, methodReceiver :120-124) and fold.ts (compileFold :10-32, itemCallback/inlineArrow :40-52) so each handler receives already-checked arguments. Diagnostics, their codes, texts and positions must stay exactly as today (the subset tests pin them). (2) One declaration head: compileConst (statements.ts:65-86) and compileLocal (constructs/loop.ts:217-236) repeat flag check, single identifier, declareLocal, annotated compileType, compile with expected type, bind; extract it once (a function in statements.ts that loop.ts imports) and use it from both. (3) Export sameType (typed.ts:80-102) from src/index.ts; add a test in tests/types.test.ts that imports it from the package entry. (4) diagnostics.ts:151-157 reads semantics-names.json with readFileSync at import time; replace it with a static JSON import (`import names from './semantics-names.json' with { type: 'json' }`), keeping the same validation and the same RESERVED_NAMES set, and drop the readFileSync import; enable resolveJsonModule in packages/frontend/tsconfig.json if the typecheck needs it. Add a test in tests/diagnostics.test.ts that RESERVED_NAMES contains a name from the JSON. Do not change semantics-names.json.",
    "files": {
      "create": [],
      "modify": [
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/collections.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/constructs/loop.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/tsconfig.json",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/diagnostics.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/types.test.ts",
      "packages/frontend/tests/expected-types.test.ts",
      "packages/frontend/tests/diagnostics.test.ts",
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/ledger.test.ts",
      "packages/frontend/tests/decision.test.ts"
    ],
    "context": {
      "read": [
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/collections.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/constructs/loop.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/tsconfig.json",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/diagnostics.test.ts"
      ],
      "patterns": "The LIBRARY table in call.ts is the shape to extend; keep handler signatures close to today's."
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Three changes in packages/drt (decision 10; the @zodac/stdlib dependency is added to packages/drt/package.json by the main session before the run). (1) Size budget: generate.ts counts depth (MAX_DEPTH = 4 at :44, decremented in expression/choices :528-733). Replace it with a structural size budget: every generated expression node costs 1, a node's children share what is left of the budget (split so the sum of the children's sizes never exceeds it), and a function body has budget BODY_SIZE = 24 (export the constant). Keep a depth cap only as a consequence of the budget. The `small` flag (:23-26, :294-301) stays. Generated programs must still be valid (the existing validity checks in tests/generate.test.ts) and reach every coverage key they reach today: keep the coverage test green. Replace the depth ≤ 4 assertion (tests/generate.test.ts:736) with \"every generated body has at most BODY_SIZE nodes\". (2) feasible (:344-353) is memoised in a Map created per function (:234 `feasible: new Map()`): create one per program, keyed by its current key plus the remaining size budget. (3) print-js.ts reimplements the stdlib (EQUALS :22-27, the inline arrows for elementAt/slice/range/sortBy/get/set/remove :135-155). Printed programs instead start with one `import { ... } from '<url>'` line naming exactly the @zodac/stdlib functions the program uses, where <url> is `import.meta.resolve('@zodac/stdlib')` computed in print-js.ts (the printed module is written to a temp directory, so a bare specifier would not resolve). Calls print as plain calls (`elementAt(xs, i)`, `equals(a, b)`). Update the exact-text expectations in tests/print-js.test.ts (:421, :438, :466 and any other) to the new output. Do not run or list tests that start Lean (semantics, e2e, run-lean): Lean is mid-migration in this wave.",
    "files": {
      "create": [],
      "modify": [
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/print-js.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/generate.test.ts",
      "packages/drt/tests/print-js.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/print-js.test.ts",
        "packages/stdlib/src/index.ts",
        "packages/drt/package.json"
      ],
      "patterns": "Keep generate.ts's existing structure (choices per type); thread `budget` where `depth` is threaded today."
    }
  },
  {
    "id": "s4",
    "wave": 1,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [],
    "goal": "Two mismatches in packages/lint/src/plugin.mjs. (1) letFunction (:124-130) accepts a `let` accumulator only as a direct child of the function body. The frontend accepts a `let` anywhere in a function's statement list tail, including inside an `if` block, when a later for...of loop in the same block or an enclosing block of the same function updates it (packages/frontend/src/statements.ts:71-73 and constructs/loop.ts). Make letFunction and loopFunction (:114-122) accept exactly that: the declaration's enclosing block belongs to the function (walking up through BlockStatement and IfStatement only, never through another function), and S102 is still reported for a `let` no later loop updates. (2) loopVisitors (:165-189) stop at function boundaries (:169), so a for...of inside a callback inside a loop is never reported; the frontend rejects it with S103 (insideLoop, constructs/loop.ts:403-408, which walks across functions). Report S103 at the inner loop's position in that case, as the frontend does. Add tests to tests/plugin.test.ts for both, each also checked against the frontend's code, line and column the way the existing cross-check (:458) does.",
    "files": {
      "create": [],
      "modify": [
        "packages/lint/src/plugin.mjs",
        "packages/lint/tests/plugin.test.ts"
      ]
    },
    "tests": [
      "packages/lint/tests/plugin.test.ts"
    ],
    "context": {
      "read": [
        "packages/lint/src/plugin.mjs",
        "packages/lint/tests/plugin.test.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/constructs/loop.ts"
      ],
      "patterns": "Mirror the frontend's rule; the existing tests that compare lint with compileFile are the pattern."
    }
  },
  {
    "id": "s5",
    "wave": 1,
    "complexity": "trivial",
    "class": "repair",
    "dependsOn": [],
    "goal": "Add to packages/stdlib/src/index.ts, after `equals`, exactly the four declarations that roadmap/zodac-phase-4.wallet/stdlib-index.ts.txt adds there (lines 83-97 of that file): the type `Uncons<T> = { readonly head: T; readonly tail: readonly T[] }`, `uncons<T>(xs)` returning `Uncons<T> | null` (null for an empty array), `min(a, b)` and `max(a, b)` on bigint. Copy their comment line too. In tests/index.test.ts add `uncons`, `min`, `max` to the export-name check (:130) and test: uncons([]) is null; uncons([1n, 2n]) is { head: 1n, tail: [2n] }; the tail is a new array; min/max on equal, smaller, larger and negative values.",
    "files": {
      "create": [],
      "modify": [
        "packages/stdlib/src/index.ts",
        "packages/stdlib/tests/index.test.ts"
      ]
    },
    "tests": [
      "packages/stdlib/tests/index.test.ts"
    ],
    "context": {
      "read": [
        "packages/stdlib/src/index.ts",
        "packages/stdlib/tests/index.test.ts",
        "roadmap/zodac-phase-4.wallet/stdlib-index.ts.txt"
      ],
      "patterns": "The existing collection functions in index.ts."
    }
  },
  {
    "id": "s6",
    "wave": 2,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s1"
    ],
    "goal": "Migrate every Lean module that used `extend` or the old statement to the table and fuel form of lean/Semantics/Core.lean and Fuel.lean (landed by s1; decisions 1 and 2), for the version 4 subset only. (1) Translate/Render.lean: render exactly the definitions and equivalence files s1 committed for Purchase, Decision, Ledger, Refactored and Shapes (lean/Golden/*.lean, lean/Golden/*/Equiv.lean, lean/Acceptance/*.lean and */Equiv.lean are the byte targets): `def table : Table := [f__ast, …]` at the end of the definitions file instead of `table__f` chains, no `__skip` lemmas, and per function `f__limit` proven by `translation_call f__ast [f__ast, f, <callee>__limit…]` (with `steps [...]` hints where those files have them) and `f__correct … := limit_ok.mp (f__limit …)`. Translate/Tests.lean compares rendered bytes with those files; update its other expectations to the new form. (2) StatementCheck/Check.lean: expectedStatement builds `Returns table \"f\" [encode p…] (encode (f p…))` with `table` the module's `table` constant, as roadmap/zodac-phase-4.statements.md's \"Data-only\" section states; checkModule checks every `f__correct`. approvedAxioms (:28) does not change. Update StatementCheck/Main.lean if it names the chain. Rewrite each lean/CheckFixtures/*.lean into the new form while keeping the one defect its name says (a swapped statement, an extra hypothesis, an unapproved axiom, …) and its expected rejection in StatementCheck/Tests.lean; Tests must still reject every fixture and accept the goldens. (3) Codec/Value.lean and Drt/Check.lean: add the Value.closure case (encode a closure as an error \"function values cross only by name\" for now; step s15 replaces it); Drt/Eval.lean: build the module's Table from its functions and evaluate with `run 10000 table` (10000 = the call depth DRT allows, a named constant) instead of the extend chain. (4) Ast/Tests.lean: replace its uses of extend with the table form. Acceptance/Tests.lean must still pass (its Shapes verdict check). Do not change lean/Semantics/* or any golden Properties file. Do not touch docs/render-rules.md (step s20 owns it).",
    "files": {
      "create": [],
      "modify": [
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Main.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/CheckFixtures/ExtraHypothesis.lean",
        "lean/CheckFixtures/Literal.lean",
        "lean/CheckFixtures/Missing.lean",
        "lean/CheckFixtures/StrongerBrand.lean",
        "lean/CheckFixtures/SwappedStatement.lean",
        "lean/CheckFixtures/UnapprovedAxiom.lean",
        "lean/CheckFixtures/UncheckedProof.lean",
        "lean/CheckFixtures/WrongEncoder.lean",
        "lean/CheckFixtures/WrongVariantEncoder.lean",
        "lean/CheckFixtures/WrongVariantOrder.lean",
        "lean/Codec/Value.lean",
        "lean/Drt/Check.lean",
        "lean/Drt/Eval.lean",
        "lean/Drt/Tests.lean",
        "lean/Ast/Tests.lean"
      ]
    },
    "tests": [
      "lean/Translate/Tests.lean",
      "lean/StatementCheck/Tests.lean",
      "lean/Codec/Tests.lean",
      "lean/Drt/Tests.lean",
      "lean/Ast/Tests.lean",
      "lean/Acceptance/Tests.lean"
    ],
    "context": {
      "read": [
        "lean/Semantics/Core.lean",
        "lean/Semantics/Fuel.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean",
        "lean/Golden/Decision.lean",
        "lean/Golden/Decision/Equiv.lean",
        "lean/Golden/Ledger.lean",
        "lean/Golden/Ledger/Equiv.lean",
        "lean/Acceptance/Refactored.lean",
        "lean/Acceptance/Refactored/Equiv.lean",
        "lean/Acceptance/Shapes.lean",
        "lean/Acceptance/Shapes/Equiv.lean",
        "lean/Acceptance/Tests.lean",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/Translate/Main.lean",
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Main.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/CheckFixtures/ExtraHypothesis.lean",
        "lean/CheckFixtures/Literal.lean",
        "lean/CheckFixtures/Missing.lean",
        "lean/CheckFixtures/StrongerBrand.lean",
        "lean/CheckFixtures/SwappedStatement.lean",
        "lean/CheckFixtures/UnapprovedAxiom.lean",
        "lean/CheckFixtures/UncheckedProof.lean",
        "lean/CheckFixtures/WrongEncoder.lean",
        "lean/CheckFixtures/WrongVariantEncoder.lean",
        "lean/CheckFixtures/WrongVariantOrder.lean",
        "lean/Codec/Value.lean",
        "lean/Codec/Tests.lean",
        "lean/Drt/Check.lean",
        "lean/Drt/Eval.lean",
        "lean/Drt/Tests.lean",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "roadmap/zodac-phase-4.statements.md"
      ],
      "patterns": "s1's committed golden .lean and Equiv files are the exact render output; Render.lean's existing structure (Scope, definition, hints, equivalence, file) is kept and its chain parts replaced."
    }
  },
  {
    "id": "s7",
    "wave": 2,
    "complexity": "standard",
    "class": "migrate",
    "dependsOn": [
      "s1",
      "s2"
    ],
    "goal": "Apply roadmap/zodac-phase-4.diagnostics.json to packages/frontend/src/diagnostics.ts (DIAGNOSTICS) and docs/diagnostics.md: the \"reworded\" entries replace S108, S112, S113, S114 (construct, reason, rewrite exact); the \"added\" entries S129-S133 are new; S128 keeps its phase 3 text in this step (step s18 retires it). Update the doc's title line to phase 4. Add `uncons`, `min`, `max` and `Uncons` to STDLIB_NAMES (:143-148). s1 added public Semantics names (run, Table, Returns, Applies, Eventually, limit, resultOf, Uncons, uncons, applyValue, everyValues, anyValues and others): build lean/Semantics/NamesTests.lean (make step-test), which reports the public names missing from packages/frontend/src/semantics-names.json and packages/lint/src/reserved-names.json; add exactly what it reports to both files, in the files' existing order, and re-run until it passes. packages/lint/src/reserved-names.json must equal the frontend's reserved list as packages/lint/tests/plugin.test.ts (:492-497) checks. Update tests/diagnostics.test.ts (:47-110 exact texts, :138-171 reserved names) to the new texts and names. No code emits S129-S133 yet; later steps do. Three places outside the frontend copy what this step changes, and move with it: (a) packages/lint/src/plugin.mjs keeps its own S108/S112/S113/S114 message texts and its STDLIB_FUNCTIONS set (:222): give them the new texts and add uncons, min, max (lint behaviour, which calls and imports it accepts, does not change here; step s9 does that), and update packages/lint/tests/plugin.test.ts expectations so it passes, including the reserved and stdlib names equality test (:492-497); (b) packages/frontend/tests/fixtures/subset-tour.theorem.ts names a parameter `limit` (:19-22), now a reserved Semantics name: rename it to `cap` (the compile test accepts the tour); (c) packages/cli/tests/cli.test.ts (the \"check-statements does not run initialize blocks\" test, about :200-238) writes a Lean module that uses `extend`, which s1 removed: rewrite that hand-written module in the table form (`def table : Table := [...]`, a `one__limit`/`one__correct` pair as in lean/Golden/Purchase/Equiv.lean) so the test passes again.",
    "files": {
      "create": [],
      "modify": [
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/semantics-names.json",
        "packages/lint/src/reserved-names.json",
        "docs/diagnostics.md",
        "packages/frontend/tests/diagnostics.test.ts",
        "packages/lint/src/plugin.mjs",
        "packages/lint/tests/plugin.test.ts",
        "packages/frontend/tests/fixtures/subset-tour.theorem.ts",
        "packages/cli/tests/cli.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/diagnostics.test.ts",
      "lean/Semantics/NamesTests.lean",
      "packages/lint/tests/plugin.test.ts",
      "packages/frontend/tests/compile.test.ts",
      "packages/cli/tests/cli.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.diagnostics.json",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/semantics-names.json",
        "packages/lint/src/reserved-names.json",
        "docs/diagnostics.md",
        "packages/frontend/tests/diagnostics.test.ts",
        "lean/Semantics/NamesTests.lean",
        "packages/lint/src/plugin.mjs",
        "packages/lint/tests/plugin.test.ts",
        "packages/frontend/tests/fixtures/subset-tour.theorem.ts",
        "packages/cli/tests/cli.test.ts",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean"
      ],
      "patterns": "Each DIAGNOSTICS entry keeps the existing { construct?, reason, rewrite } shape; docs/diagnostics.md's table repeats the strings exactly."
    }
  },
  {
    "id": "s8",
    "wave": 3,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s6",
      "s7"
    ],
    "goal": "Move the AST to version 5 as roadmap/zodac-phase-4.ast-schema.md defines it (decision 3 and this plan's decision 12). (1) packages/frontend/src/ast.ts: version 5; the new optional keys (Module.imports, Import, Signature, TypeDecl.typeParams, record/union Type.args, typeVar, function and uncons types, FunctionDecl.typeParams/recursion/lifted) and expression kinds (closure, apply, array, update, uncons, every, some; bin ops min and max). compile.ts writes `version: 5`, accepts a new option `modules?: Readonly<Record<string, string>>` (source-root-relative path → Lean module; used by step s9) and still produces nothing new: no current construct produces the new keys, which are omitted when empty, so every existing AST changes only in its version line. (2) Bump `\"version\": 4` to 5 in lean/Golden/{Purchase,Decision, Ledger}.ast.json and lean/Acceptance/{Refactored,Shapes}.ast.json (one line each), in packages/drt/src/generate.ts (:104), and in the tests that pin it: packages/cli/tests/cli.test.ts, packages/drt/tests/{print-js,generate, arbitrary}.test.ts. (3) lean/Ast/Json.lean: accept only version 5 (:392); decode every new key and kind (a missing key is its empty value); Module gains imports; FunctionDecl gains typeParams, recursion, lifted; resolve names in the module's own declarations, then imports in order; let a union's variant fields name the union itself (resolve and shapeOf, :256-299: shapeOf on a recursive union returns an error, since equals on it is rejected); erase the new kinds exactly as the schema's E column says (`array` with two or more items to nested concat of singletons; `update` to a full record in declared field order with `.field (.var r) f` for fields not overridden; min/max to `.bin .min/.max`). toFunDecl is unchanged in shape. lean/Ast/Tests.lean: version 5 literals (:19, :40, :76), and one decoding test per new key and kind, with erase results matching the forms in roadmap/zodac-phase-4.lean/Golden/CreditWallet/Wallet.lean.txt (for example withSpend__ast, sumAmounts__ast, spentThrough__ast, unspentCarry__ast). (4) docs/ast-schema.md becomes the version 5 contract: merge the schema delta into it (the version 4 text stays where the delta does not change it); the `call` row and \"Callbacks are inline arrows\" (:95, :139) follow the delta.",
    "files": {
      "create": [],
      "modify": [
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/tests/compile.test.ts",
        "lean/Golden/Purchase.ast.json",
        "lean/Golden/Decision.ast.json",
        "lean/Golden/Ledger.ast.json",
        "lean/Acceptance/Refactored.ast.json",
        "lean/Acceptance/Shapes.ast.json",
        "packages/drt/src/generate.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/drt/tests/print-js.test.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "docs/ast-schema.md"
      ]
    },
    "tests": [
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/ledger.test.ts",
      "packages/frontend/tests/decision.test.ts",
      "packages/drt/tests/print-js.test.ts",
      "packages/drt/tests/generate.test.ts",
      "packages/drt/tests/arbitrary.test.ts",
      "packages/cli/tests/cli.test.ts",
      "lean/Ast/Tests.lean",
      "lean/Translate/Tests.lean",
      "lean/StatementCheck/Tests.lean",
      "examples/golden/tests/ledger.test.ts",
      "examples/golden/tests/decision.test.ts",
      "examples/golden/tests/refactored.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.ast-schema.md",
        "docs/ast-schema.md",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/tests/compile.test.ts",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/Semantics/Core.lean",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Wallet.lean.txt",
        "packages/drt/src/generate.ts"
      ],
      "patterns": "Json.lean's existing decoders (getObjValAs per key) and erase cases; a missing key reads as its empty value."
    }
  },
  {
    "id": "s9",
    "wave": 3,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s4",
      "s7"
    ],
    "goal": "Bring packages/lint/src/plugin.mjs to the phase 4 subset, each change reporting the frontend's code (from roadmap/zodac-phase-4.diagnostics.json) at the frontend's position. (1) Theorem files: the three suffixes .theorem.ts, .zodac.ts, .lean.ts (export a THEOREM_SUFFIXES list; the test config at tests/plugin.test.ts:127 covers all three). (2) S113 mirror (checkImport :378-384, no-imports :712-720): accept named imports (with or without `type` modifiers) from '@zodac/stdlib' or from a relative path ending in one of the suffixes; reject default, namespace and side-effect imports, re-exports, and relative paths without such a suffix. (3) S108 mirror (isUnknownCall :559-569): imported names, the function itself (self call), and calls of a parameter, const or field are known; a method other than reduce, map, filter, concat, every, some is S108. (4) A new S114 mirror: an object literal whose properties include a spread that is not the single first property is S114 (types are frontend-only). (5) S132: an arrow function or function expression that reads a `let` declared outside it is S132 at the read. (6) S133: a type parameter with `extends` or a default is S133. (7) Generics: isCallback (:293-299) and checkReference (:314-321) accept type parameters and type arguments. (8) STDLIB_FUNCTIONS (:218-236) gains uncons, min, max; METHODS (:242) and CALLBACKS (:251-256) gain every and some; FRONTEND_CODES (:259) gains S129-S133. S128 stays until step s18. Add tests for each to tests/plugin.test.ts, checked against the frontend where the frontend already reports the code (S108, S113, S114 for non-spread cases); for codes the frontend does not emit yet (S131-S133), test lint alone.",
    "files": {
      "create": [],
      "modify": [
        "packages/lint/src/plugin.mjs",
        "packages/lint/tests/plugin.test.ts"
      ]
    },
    "tests": [
      "packages/lint/tests/plugin.test.ts"
    ],
    "context": {
      "read": [
        "packages/lint/src/plugin.mjs",
        "packages/lint/tests/plugin.test.ts",
        "roadmap/zodac-phase-4.diagnostics.json",
        "packages/frontend/src/diagnostics.ts"
      ],
      "patterns": "The existing per-code rules and their frontend cross-check tests."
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
    "goal": "Imports in packages/frontend (decisions 3 and 7). (1) compileFile (compile.ts:16-79) rejects a file whose name does not end in .theorem.ts, .zodac.ts or .lean.ts (throw, as for a missing file today: it is a usage error, not a subset diagnostic) and reports S130 when another file in the same directory has the same name apart from the suffix. (2) compileImport (:81-100) accepts, besides @zodac/stdlib, named imports (type modifiers allowed, `as` renaming not allowed: S113) from a relative specifier that ends in one of the suffixes and names an existing file; anything else stays S113 with the reworded text. (3) For each imported file, compile it (recursively, once per file per compileFile call) and collect its types and function signatures; an import cycle is S129 at the import declaration that closes it. The emitted Module.imports lists the transitive closure in dependency order (schema), each with `source` (source-root relative), `module` from options.modules (a missing entry throws \"no Lean module configured for <source>\"), all its types and all its function signatures. (4) checker.ts (openFile :16-36): createProgram over the file and its imports so imported types resolve, with allowImportingTsExtensions and noEmit set in its compiler options (without them a './x.lean.ts' specifier is a TypeScript error, S100). (5) context.ts: imported types and functions are in scope (calls to them compile to `call`); a top-level name of the file that equals any top-level name in its import closure (exported or not) is S116, and so is an imported name equal to another module's. Tests in tests/compile.test.ts using sibling files (the compileSource helper pattern of tests/subset.test.ts:6-17): a two-file and a three-file chain produce the expected imports; a cycle gives S129; a stem collision gives S130; default/namespace/renamed imports and './x.ts' give S113; a shadowing name gives S116; a call to an imported function compiles. Also update the S113 rows the existing tests pin (tests/subset.test.ts:71, tests/types.test.ts:288-309) to the reworded text.",
    "files": {
      "create": [],
      "modify": [
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/checker.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/types.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/types.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.ast-schema.md",
        "roadmap/zodac-phase-4.diagnostics.json",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/checker.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/types.test.ts"
      ],
      "patterns": "compileImport and topLevelCode in compile.ts; withFile/siblings in tests/types.test.ts:27."
    }
  },
  {
    "id": "s11",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s8"
    ],
    "goal": "Decision 8. (1) New packages/cli/src/config.ts: read and validate zodac.config.json: `{ \"sourceRoot\": string, \"lean\": string, \"modules\": [{ \"file\": string, \"module\": string, \"mustProve\": boolean }] }` (paths relative to the config's directory; unknown keys, duplicate files or modules, and a file without one of the three suffixes are errors naming the key). Export the type, a loader, and `modulesMap(config)` (file relative to sourceRoot → module) for compileFile's `modules` option. Write docs/config.md describing the format with an example. (2) args.ts/main.ts: `zodac compile|verify|drt --config <path>` runs every module of the config in order (dependency order is the config's order; a module listed before one it imports is an error), besides the existing single-file form, which keeps working. compile.ts and drt.ts pass `modules` to compileFile. (3) verify.ts (:29-77): per module, run check-statements as today, then write `<lean>/<Module/Path>.report.json`: `{ \"module\", \"mustProve\", \"proven\", \"total\", \"functions\": [{ \"name\", \"verdict\", \"reasons\", \"constructs\" }] }`, where constructs lists, from the module's AST, which of these the function uses: \"recursion:union\", \"recursion:uncons\", \"recursion:countdown\", \"closure\", \"apply\", \"lambda\" (lifted), \"generic\", \"import\" (a call to an imported function), \"update\", \"array\", \"uncons\", \"every\", \"some\", \"minmax\". In config mode, print a summary table per module (proven/total) and per construct (functions using it, proven, share), mark constructs below 90%, and exit 1 only if a mustProve module has an unproven function; otherwise unproven functions are warnings (exit 0). Single-file mode keeps its current exit codes. (4) Root zodac.config.json lists the five current targets of scripts/drt-ci.mjs (:9-14) with sourceRoot \".\", lean \"lean\", mustProve true for Golden.Purchase, Golden.Decision, Golden.Ledger and false for Acceptance.Refactored. scripts/drt-ci.mjs reads its targets from zodac.config.json instead of DRT_TARGETS (update scripts/drt-ci.test.mjs :6-9). Tests: new packages/cli/tests/config.test.ts (validation errors, modulesMap, constructs extraction on a hand-written AST with each construct), and cli.test.ts cases for config mode (warn vs fail, report file contents) using a stub check-statements the way the existing verify tests do.",
    "files": {
      "create": [
        "packages/cli/src/config.ts",
        "packages/cli/tests/config.test.ts",
        "zodac.config.json",
        "docs/config.md"
      ],
      "modify": [
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/verify.ts",
        "packages/cli/src/compile.ts",
        "packages/cli/src/drt.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/drt.test.ts",
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs"
      ]
    },
    "tests": [
      "packages/cli/tests/config.test.ts",
      "packages/cli/tests/cli.test.ts",
      "packages/cli/tests/drt.test.ts",
      "scripts/drt-ci.test.mjs"
    ],
    "context": {
      "read": [
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/verify.ts",
        "packages/cli/src/compile.ts",
        "packages/cli/src/drt.ts",
        "packages/cli/src/lake.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/drt.test.ts",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/index.ts",
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs",
        "roadmap/zodac-phase-4.ast-schema.md"
      ],
      "patterns": "verify.ts's toReport and the existing args.ts command parsing. compileFile's `modules` option exists since s8 (do not read compile.ts: s10 edits it in this wave)."
    }
  },
  {
    "id": "s12",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s6",
      "s8"
    ],
    "goal": "Extend lean/StatementCheck/Check.lean (trusted; decisions 1 and 2) to build, for every function of a version 5 module, exactly the statement roadmap/zodac-phase-4.statements.md gives for its shape: data-only (unchanged from s6); generic (`{T : Type} [Encode T]` per type parameter, leanType renders typeVar as the bound variable); function-typed parameter (binders `(fv : Value) (f : A → B)`, hypothesis `∀ x, Applies table fv [encode x] (encode (f x))`, curried for several parameters, `fv` in the argument list); function result (`∃ v, Returns table \"f\" [args] v ∧ ∀ x, Applies table v [encode x] (encode (f params x))`); a record, array or union holding functions (a per-type `Rep` relation as the statements file describes: binder `(rv : Value)` plus `T.Rep table rv r`; generate the Rep definitions' expected form and check the module defines it); recursive types (the encoder resolves the type's own name; `declared` :156-158 no longer rejects it); imported types (leanType and encoder use the declaring module's namespace from the AST's imports). Lifted lambdas are stated like any function. approvedAxioms (:28) does not change. Add CheckFixtures for the new forms, each with one defect and its expected rejection in StatementCheck/Tests.lean: MissingApplies (function parameter without its hypothesis), WeakResult (function result stated without the Applies conjunct), GenericNoEncode (type parameter without [Encode T]). Add acceptance tests in StatementCheck/Tests.lean that check modules written in the new form: use roadmap/zodac-phase-4.lean/Semantics/FunctionTests.lean.txt, RecursionTests.lean.txt and ImportTests.lean.txt (built in lean/Semantics/ by s1) as the shapes, writing small AST JSON values inline as Ast/Tests.lean does. The wallet modules are checked end to end by step s21.",
    "files": {
      "create": [
        "lean/CheckFixtures/MissingApplies.lean",
        "lean/CheckFixtures/WeakResult.lean",
        "lean/CheckFixtures/GenericNoEncode.lean"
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
        "roadmap/zodac-phase-4.statements.md",
        "lean/StatementCheck/Check.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Fuel.lean",
        "lean/Semantics/FunctionTests.lean",
        "lean/Semantics/RecursionTests.lean",
        "lean/Semantics/ImportTests.lean",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/CheckFixtures/ExtraHypothesis.lean"
      ],
      "patterns": "expectedStatement and encoder in Check.lean; CheckFixtures/ExtraHypothesis.lean for a fixture's shape."
    }
  },
  {
    "id": "s13",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s6",
      "s8"
    ],
    "goal": "Decision 9, the Lean and codec half. (1) packages/codec/src/index.ts: a new tagged form `{\"$fn\": \"<name>\"}` next to TAG (:9) in encodeAt/decodeAt (:59-88), for a JavaScript function value carrying its name in a `zodacName` property (encode throws for a function without it); decode yields a marker object `{ fn: name }` exported as FunctionRef. Add vectors to tests/vectors.json and tests in tests/codec.test.ts. (2) lean/Codec/Value.lean: `{\"$fn\": name}` ↔ `Value.closure name []` (a closure with captures is not encodable: an error); replaces s6's placeholder; lean/Codec/Tests.lean covers both ways and shares tests/vectors.json as it does today. (3) lean/Drt/Eval.lean: drt-eval takes one or more AST files (the module last, its imports in dependency order before it) and builds the table as their functions concatenated in that order; requests may carry `\"then\": [[args]…]`: when the result is a closure, apply it (`applyValue (run 10000 table)`) to each argument list in order and return the list of results. (4) lean/Drt/Check.lean (conforms): a typeVar parameter accepts any value; a function-typed parameter accepts only `.closure name []` naming a function in the table whose parameter count matches. lean/Drt/Tests.lean: multi-file tables, `then` application, closure argument checks. Update lean/Drt/Main.lean for the argument list.",
    "files": {
      "create": [],
      "modify": [
        "packages/codec/src/index.ts",
        "packages/codec/tests/codec.test.ts",
        "packages/codec/tests/vectors.json",
        "lean/Codec/Value.lean",
        "lean/Codec/Tests.lean",
        "lean/Drt/Eval.lean",
        "lean/Drt/Check.lean",
        "lean/Drt/Main.lean",
        "lean/Drt/Tests.lean"
      ]
    },
    "tests": [
      "packages/codec/tests/codec.test.ts",
      "lean/Codec/Tests.lean",
      "lean/Drt/Tests.lean"
    ],
    "context": {
      "read": [
        "packages/codec/src/index.ts",
        "packages/codec/tests/codec.test.ts",
        "packages/codec/tests/vectors.json",
        "lean/Codec/Value.lean",
        "lean/Codec/Tests.lean",
        "lean/Drt/Eval.lean",
        "lean/Drt/Check.lean",
        "lean/Drt/Main.lean",
        "lean/Drt/Tests.lean",
        "lean/Semantics/Core.lean",
        "lean/Ast/Json.lean"
      ],
      "patterns": "The $bigint tag in both codecs."
    }
  },
  {
    "id": "s14",
    "wave": 5,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s10",
      "s2",
      "s7"
    ],
    "goal": "Decisions 2 and 3, AST forms exactly as roadmap/zodac-phase-4.ast-schema.md and the AST constants in roadmap/zodac-phase-4.lean/Golden/CreditWallet/{Money,Wallet}.lean.txt (sumBy__ast, sumAmounts__ast, onOrBefore__lambda1__ast, onOrBefore__ast, spentThrough__ast) show. (1) Type parameters on functions and on record/union aliases (functions.ts:14, types.ts:35 stop rejecting them; a constraint or default is S133); a reference with type arguments becomes record/union with `args`; a use of a type parameter becomes typeVar. Type arguments of a call to a generic function are inferred (from the TypeScript checker's resolved signature, or by unifying parameter types with argument types) and checked like any call. (2) Function types `(x: A) => B` in parameters, results, fields and aliases become `function` types (types.ts:129-140). (3) A function name (local or imported, non-generic) used as a value is `closure fn []` (constructs/name.ts:5-9); a generic function used as a value is S133. Calling a parameter, const or field of function type is `apply` (constructs/call.ts: a callee that is not a known function name). (4) An arrow (or function expression) not passed inline to a combinator is lifted: a FunctionDecl `<parent>__lambda<N>` with `lifted { parent, captures }`, params = captures (with their types) then its own, listed immediately before its parent; the use becomes `closure`. Captures are the parent's parameters and consts it reads, in first-use order. A lambda reading a `let` is S132. (5) A combinator callback that is not an inline arrow (`xs.filter(isSmall)`, `xs.filter(onOrBefore(d))`) binds `let callback__<N>` and applies it in the body with `item__<N>` (schema). (6) Records may hold function fields; field reads of them are `apply`-able. (7) typed.ts: sameType, join and toAst handle typeVar, function, uncons and args. context.ts: scope entries of function type. Expected-type inference (expected-types tests) covers arrows bound to function-typed consts and fields. (8) compile.ts: `serialise` (about :218-220) builds each AstFunction from name, params, result and body only; make it copy typeParams, lifted and recursion when present (omitted when empty or null, so every existing AST stays byte-identical), push the functions lifted while compiling a parent immediately before the parent (about :84-90), and initialise any new Context field in the ctx literal (about :59-69). (9) constructs/union.ts: compileVariantField reads a variant's declared field types; for a generic union used with `args`, instantiate those field types with the receiver's args (as field.ts does for records). Tests: tests/subset.test.ts (each form compiles to the schema's AST; S132, S133), tests/types.test.ts (generic aliases, function types), tests/expected-types.test.ts; a test compiling the money.lean.ts and the onOrBefore/spentThrough part of wallet.lean.ts from roadmap/zodac-phase-4.wallet/src (as sibling files) whose erased bodies match the AST constants above.",
    "files": {
      "create": [],
      "modify": [
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/constructs/name.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/constructs/collections.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/field.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/constructs/union.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/expected-types.test.ts",
        "packages/frontend/tests/compile.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/types.test.ts",
      "packages/frontend/tests/expected-types.test.ts",
      "packages/frontend/tests/compile.test.ts"
    ],
    "context": {
      "read": [
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/constructs/union.ts",
        "roadmap/zodac-phase-4.ast-schema.md",
        "roadmap/zodac-phase-4.diagnostics.json",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Money.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Wallet.lean.txt",
        "roadmap/zodac-phase-4.wallet/src/money.lean.ts.txt",
        "roadmap/zodac-phase-4.wallet/src/wallet.lean.ts.txt",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/checker.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/constructs/name.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/src/constructs/collections.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/field.ts",
        "packages/frontend/src/constructs/result.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/expected-types.test.ts"
      ],
      "patterns": "libraryType (types.ts:161-176) instantiates the stdlib's generics; result.ts infers type arguments from the expected type."
    }
  },
  {
    "id": "s15",
    "wave": 5,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s8",
      "s11",
      "s13",
      "s2"
    ],
    "goal": "Decision 9, the TypeScript half, in packages/drt. (1) Multi-module: e2e.ts readModule (:20-34) reads the module's AST and the AST of each entry of its `imports` (at `<lean>/<Module/Path>.ast.json`, the layout the CLI writes), and run-lean.ts passes them to drt-eval in dependency order, module last (s13's argument list). Requests keep bare function names (the module's own functions). (2) The function pool, new src/pool.ts: for a `function` type (A1…An) → R it builds candidate FunctionDecls named `pool__<N>` with no captures: a constant returning a small value of R (literal AST); for int parameters and int R, `x + k` and `x * k`; for an int parameter and bool R, `x > k`; for a record parameter with an int field f and int R, `x.f`. A function-typed argument is drawn from the candidates; the call sends `{\"$fn\": \"pool__<N>\"}` (codec FunctionRef). The pool's FunctionDecls are appended to the module's AST before it goes to drt-eval, and printed to JavaScript with print-js for the Node side, where node-runner.ts (:4-16) turns a FunctionRef argument into the printed function. (3) Generics: arbitrary.ts (arbitraryFor :27-70) instantiates each type parameter once at int and once at the record `{ n: bigint }` (sampling both instantiations for every generic function). (4) Function-typed results: for such a function the request carries `then` with generated argument lists; both sides apply the returned function to each, and compare.ts (agree :11-14) compares the lists. (5) Delete the sameType copy (generate.ts:318-339) and import sameType from @zodac/frontend. Tests: new tests/pool.test.ts; arbitrary, e2e, run-lean, run-node, compare and protocol tests for the new paths (e2e on a two-module fixture written to a temp dir with a sumBy-style higher-order function).",
    "files": {
      "create": [
        "packages/drt/src/pool.ts",
        "packages/drt/tests/pool.test.ts"
      ],
      "modify": [
        "packages/drt/src/e2e.ts",
        "packages/drt/src/run-lean.ts",
        "packages/drt/src/node-runner.ts",
        "packages/drt/src/run-node.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/compare.ts",
        "packages/drt/src/protocol.ts",
        "packages/drt/src/generate.ts",
        "packages/drt/src/index.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/e2e.test.ts",
        "packages/drt/tests/run-lean.test.ts",
        "packages/drt/tests/run-node.test.ts",
        "packages/drt/tests/compare.test.ts",
        "packages/drt/tests/protocol.test.ts",
        "packages/drt/tests/generate.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/pool.test.ts",
      "packages/drt/tests/arbitrary.test.ts",
      "packages/drt/tests/e2e.test.ts",
      "packages/drt/tests/run-lean.test.ts",
      "packages/drt/tests/run-node.test.ts",
      "packages/drt/tests/compare.test.ts",
      "packages/drt/tests/protocol.test.ts",
      "packages/drt/tests/generate.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.ast-schema.md",
        "packages/drt/src/e2e.ts",
        "packages/drt/src/run-lean.ts",
        "packages/drt/src/node-runner.ts",
        "packages/drt/src/run-node.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/compare.ts",
        "packages/drt/src/protocol.ts",
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/src/index.ts",
        "packages/codec/src/index.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/ast.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/e2e.test.ts",
        "packages/drt/tests/run-lean.test.ts",
        "packages/drt/tests/run-node.test.ts",
        "packages/drt/tests/compare.test.ts",
        "packages/drt/tests/protocol.test.ts",
        "packages/drt/tests/generate.test.ts",
        "lean/Drt/Eval.lean"
      ],
      "patterns": "arbitraryFor's switch on AstType.kind; e2e.ts's request loop."
    }
  },
  {
    "id": "s16",
    "wave": 6,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s14",
      "s5"
    ],
    "goal": "Decision 3, AST forms exactly as roadmap/zodac-phase-4.ast-schema.md and the AST constants in roadmap/zodac-phase-4.lean/Golden/CreditWallet/{Rules,Wallet,Cycles}.lean.txt (ruleGrant__ast, withGrantRule__ast, unspentCarry__ast, withSpend__ast, nextCycle__ast, closeCycles__ast, carriedOver__ast, isValid__ast). (1) Recursion: register a function's own signature before compiling its body (functions.ts:23-26) so a self call compiles; calls to later functions stay S108. Classify every self-calling function per the schema's `recursion` rules (union: the argument is a field of a variant of the parameter's recursive union read inside the arm that narrows to it; uncons: the argument is `next.tail` of `const next = uncons(param)` where next is non-null; countdown: `param - 1n` in the else branch of `if (param <= c)` with integer literal c ≥ 0) and write `recursion { kind, param }`; anything else is S131 at the call. (2) Recursive unions: register a type's name before compiling its body (types.ts:24-32) so a union variant's field may name the union (directly, in an array or nullable); a record that reaches itself is S131; `equals` on a recursive union is S112. (3) `{ ...r, f: v }`: one leading spread of a value of the literal's declared record type, then overrides (constructs/record.ts:53-69) → `update` (bind a non-variable source as `let update__<N>`); other spreads stay S114. (4) Array literals and spread → `array` and `concat` (expressions.ts: add ArrayLiteralExpression). (5) `every`, `some` methods (1-parameter boolean callbacks) and `uncons`, `min`, `max` stdlib calls, via the dispatch table (constructs/call.ts, collections.ts); `uncons(xs)` has type nullable uncons, narrowed like any nullable, with `head`/`tail` field reads (constructs/field.ts). Tests: flip the pinned limits in tests/subset.test.ts (self call :402-404 now compiles when structural and is S131 otherwise; spread :458-463 compiles as update; the self-referencing record :487-489 is S131) and add cases for each recursion kind and each S131 reason, spreads, every/some, uncons narrowing, min/max; tests/types.test.ts for recursive unions; a test compiling rules.lean.ts and cycles.lean.ts from roadmap/zodac-phase-4.wallet/src (with money and wallet as siblings) whose erased bodies match the AST constants above.",
    "files": {
      "create": [],
      "modify": [
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/collections.ts",
        "packages/frontend/src/constructs/field.ts",
        "packages/frontend/src/constructs/nullable.ts",
        "packages/frontend/src/constructs/union.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/expected-types.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/types.test.ts",
      "packages/frontend/tests/expected-types.test.ts",
      "packages/frontend/tests/compile.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.ast-schema.md",
        "roadmap/zodac-phase-4.diagnostics.json",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Rules.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Wallet.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Cycles.lean.txt",
        "roadmap/zodac-phase-4.wallet/src/money.lean.ts.txt",
        "roadmap/zodac-phase-4.wallet/src/rules.lean.ts.txt",
        "roadmap/zodac-phase-4.wallet/src/wallet.lean.ts.txt",
        "roadmap/zodac-phase-4.wallet/src/cycles.lean.ts.txt",
        "packages/stdlib/src/index.ts",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/context.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/collections.ts",
        "packages/frontend/src/constructs/field.ts",
        "packages/frontend/src/constructs/nullable.ts",
        "packages/frontend/src/constructs/union.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/types.test.ts",
        "packages/frontend/tests/expected-types.test.ts"
      ],
      "patterns": "The dispatch table from s2; union.ts's narrowing for the recursion check."
    }
  },
  {
    "id": "s17",
    "wave": 6,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s15",
      "s3",
      "s13"
    ],
    "goal": "The semantics loop (random programs, packages/drt/src/generate.ts and print-js.ts) covers the phase 4 forms that terminate by construction: named functions as values (`closure f []` of an earlier generated function) passed to a generated function with a function-typed parameter that `apply`s it; every and some; min and max; array literals and spread (`array`, `concat`); record update; uncons with a null test (no recursion). Each new form gets a coverage key, and the coverage test requires every key non-zero. print-js prints each form as the JavaScript the frontend would accept (closure → the function's name; apply → call; update → spread literal; array → literal; uncons/min/max → stdlib calls through s3's import line). Recursion is not generated (the e2e loop on the wallet covers it). Programs stay within s3's size budget. Tests in tests/generate.test.ts (validity and coverage) and tests/print-js.test.ts (exact output per form); tests/semantics.test.ts runs a short semantics loop (the existing small run) and must agree. Generated functions with function-typed parameters need the pool (packages/drt/src/pool.ts, from s15) in the semantics loop as e2e.ts uses it: in semantics.ts create the pool, sample with it, write the AST with the pool's functions appended (withPool) and the printed pool module (printPool), and pass the pool module to run-sides.ts, whose Sides gains `pool?: string` forwarded to runNode. Only offer a function-typed parameter whose signature the pool can serve (pool.ts's poolServes). The tree already holds a partial version of this step from an earlier attempt (generate.ts, print-js.ts, pool.ts, the two test files): read it and finish it rather than starting over.",
    "files": {
      "create": [],
      "modify": [
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/src/pool.ts",
        "packages/drt/src/semantics.ts",
        "packages/drt/src/run-sides.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/print-js.test.ts",
        "packages/drt/tests/pool.test.ts",
        "packages/drt/tests/semantics.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/generate.test.ts",
      "packages/drt/tests/print-js.test.ts",
      "packages/drt/tests/semantics.test.ts",
      "packages/drt/tests/pool.test.ts",
      "packages/cli/tests/semantics.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/src/pool.ts",
        "packages/drt/src/run-sides.ts",
        "packages/drt/src/e2e.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/run-node.ts",
        "roadmap/zodac-phase-4.ast-schema.md",
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/src/semantics.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/print-js.test.ts",
        "packages/drt/tests/semantics.test.ts",
        "packages/frontend/src/ast.ts"
      ],
      "patterns": "The existing choices per type in generate.ts and their coverage keys."
    }
  },
  {
    "id": "s18",
    "wave": 7,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s7",
      "s9",
      "s16"
    ],
    "goal": "constructs/loop.ts compileBranch (:241-263) copies the rest of a loop body into both branches of an `if` (:250-253), capped by MAX_BRANCHES = 8 (:37, S128). Share it instead: when statements follow an `if` in a loop body, write the `if` as a join value and the rest once. One accumulator `a`: `let a = if c then <a after the then branch> else <a after the else branch>`, then the rest. Several: `let loop<N>__join<K> = if c then record <function>__loop<N> {…} else record <function>__loop<N> {…}`, then `let ai = field(var loop<N>__join<K>, \"<ai>__loop<N>\")` per accumulator, then the rest (K counts the loop's joins from 1). Consts declared inside a branch stay inside it; a narrowing made inside a branch does not hold after the join. When nothing follows the `if`, the output is exactly today's, so lean/Golden/Ledger.ast.json does not change (its ledger test must stay green). Remove MAX_BRANCHES and S128 emission; dropRepeats (:266-270) goes if nothing else needs it. Update docs/ast-schema.md's Loops section (the `if (c) { S1 } else { S2 }` rule) to the join form. Retire S128 in diagnostics.ts and docs/diagnostics.md with the texts under \"retiredAfterSharedTail\" in roadmap/zodac-phase-4.diagnostics.json; remove lint's S128 rule (packages/lint/src/plugin.mjs :191-211) and its FRONTEND_CODES entry and tests. Tests: tests/subset.test.ts (:422-429: nine and more ifs now compile; the AST of a loop with an if followed by statements is the join form, for one and several accumulators; a const in a branch is not visible after it); packages/lint/tests/plugin.test.ts.",
    "files": {
      "create": [],
      "modify": [
        "packages/frontend/src/constructs/loop.ts",
        "packages/frontend/src/diagnostics.ts",
        "docs/diagnostics.md",
        "docs/ast-schema.md",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/diagnostics.test.ts",
        "packages/lint/src/plugin.mjs",
        "packages/lint/tests/plugin.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/diagnostics.test.ts",
      "packages/frontend/tests/ledger.test.ts",
      "packages/lint/tests/plugin.test.ts",
      "examples/golden/tests/ledger.test.ts"
    ],
    "context": {
      "read": [
        "packages/frontend/src/constructs/loop.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/diagnostics.ts",
        "docs/diagnostics.md",
        "docs/ast-schema.md",
        "roadmap/zodac-phase-4.diagnostics.json",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/diagnostics.test.ts",
        "packages/lint/src/plugin.mjs",
        "packages/lint/tests/plugin.test.ts"
      ],
      "patterns": "compileBranch and compileBody's resume list; the several-accumulator record the loop already generates."
    }
  },
  {
    "id": "s19",
    "wave": 7,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s16",
      "s14",
      "s10",
      "s11",
      "s5"
    ],
    "goal": "Decisions 5 and 6. Create examples/golden/src/credit-wallet/{money,rules,wallet,cycles}.lean.ts as exact copies of roadmap/zodac-phase-4.wallet/src/<name>.lean.ts.txt (imports stay './x.lean.ts'). Compile each with compileFile(file, { sourceRoot: repoRoot, modules }) where modules maps them to Golden.CreditWallet.Money, .Rules, .Wallet, .Cycles, and commit the output as lean/Golden/CreditWallet/{Money,Rules,Wallet,Cycles}.ast.json (JSON.stringify(module, null, 2) + \"\\n\"). The AST must erase to exactly the `__ast` constants in roadmap/zodac-phase-4.lean/Golden/CreditWallet/<Module>.lean.txt: write the JSON by following the schema and those constants, and fix the frontend only if it disagrees (return blocked with the diff if the fix would need a file outside this step). New examples/golden/tests/credit-wallet.test.ts (vitest, test()): (1) each file compiles to its committed AST; (2) the examples, properties (fewer runs: 200, seeded) and golden cases of roadmap/zodac-phase-4.wallet/test/*.ts.txt ported to vitest against the src files, with the golden cases read from examples/golden/tests/credit-wallet.golden.json (a copy of roadmap/zodac-phase-4.wallet/test/golden.json). Add the four modules to zodac.config.json (file, module, mustProve true), after the existing entries, in the order money, rules, wallet, cycles.",
    "files": {
      "create": [
        "examples/golden/src/credit-wallet/money.lean.ts",
        "examples/golden/src/credit-wallet/rules.lean.ts",
        "examples/golden/src/credit-wallet/wallet.lean.ts",
        "examples/golden/src/credit-wallet/cycles.lean.ts",
        "lean/Golden/CreditWallet/Money.ast.json",
        "lean/Golden/CreditWallet/Rules.ast.json",
        "lean/Golden/CreditWallet/Wallet.ast.json",
        "lean/Golden/CreditWallet/Cycles.ast.json",
        "examples/golden/tests/credit-wallet.test.ts",
        "examples/golden/tests/credit-wallet.golden.json"
      ],
      "modify": [
        "zodac.config.json"
      ]
    },
    "tests": [
      "examples/golden/tests/credit-wallet.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.ast-schema.md",
        "roadmap/zodac-phase-4.wallet/src/money.lean.ts.txt",
        "roadmap/zodac-phase-4.wallet/src/rules.lean.ts.txt",
        "roadmap/zodac-phase-4.wallet/src/wallet.lean.ts.txt",
        "roadmap/zodac-phase-4.wallet/src/cycles.lean.ts.txt",
        "roadmap/zodac-phase-4.wallet/test/examples.test.ts.txt",
        "roadmap/zodac-phase-4.wallet/test/properties.test.ts.txt",
        "roadmap/zodac-phase-4.wallet/test/golden.test.ts.txt",
        "roadmap/zodac-phase-4.wallet/test/impl.ts.txt",
        "roadmap/zodac-phase-4.wallet/test/golden.json",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Money.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Rules.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Wallet.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Cycles.lean.txt",
        "lean/Golden/Ledger.ast.json",
        "examples/golden/tests/ledger.test.ts",
        "zodac.config.json"
      ],
      "patterns": "examples/golden/tests/ledger.test.ts (compile to the committed AST, then behaviour on saved examples)."
    }
  },
  {
    "id": "s20",
    "wave": 8,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s19",
      "s6",
      "s8"
    ],
    "goal": "lean/Translate/Render.lean renders every version 5 module so that the four credit-wallet modules render byte-for-byte to roadmap/zodac-phase-4.lean/Golden/CreditWallet/{Money,Rules,Wallet,Cycles}.lean.txt and their {Money,Rules,Wallet,Cycles}/Equiv.lean.txt from lean/Golden/CreditWallet/*.ast.json (s19), and the existing goldens still render to their committed files. Commit those eight files as lean/Golden/CreditWallet/<M>.lean and <M>/Equiv.lean (exact copies of the .txt). What the renderer must emit (all visible in those files): `import`/`open` per import after `import Semantics`/`open Semantics`; `def table : Table := <last import>.table ++ [...]` (or the closure's tables when imports branch; prove the needed Table.Extends with a lemma in the rendered file or a generic lemma you add to the Equiv preamble); `table__extends__<M>` and `<f>__imported` lemmas for imported callees; `{T : Type}` binders for generics; `A → B` for function types; a named function value bare; a lifted lambda's def plus the parent's inline `fun` (as Wallet.lean shows); `{ r with f := v }` for update; `xs ++ [x]` and `[...]` for arrays; `xs.all`/`xs.any`; `min`/`max`; uncons as a list `match`; countdown with `termination_by <p>.toNat` and `decreasing_by omega`; a recursive union's encoder as a named recursive def with one translation_simp lemma per constructor; in Equiv, per shape, the recipe the files use (`translation_call`, `induction … <;> translation_call`, `induction … using f.induct <;> rw [f] <;> …`, `calls [...]` hints with `__within` for higher-order callees, `steps [...]` for case-splitting callbacks, `__returns`/`__applies` for function results). Update lean/Translate/Main.lean if needed and lean/Translate/Tests.lean (byte comparisons for the four wallet modules and Equiv files). Rewrite docs/render-rules.md for version 5: generated names (the new `__` names), types (arrows, typeVar, Uncons), definitions header (imports, table), recursion, closures and lifted lambdas, update, arrays, the equivalence file (recipes, hints, `__limit`/`__correct`), the fixed callback limit (:303 goes), and two documented mismatches: deep recursion (JavaScript throws RangeError past its stack, Lean returns; DRT's size budget keeps generated depth far below it) and truncating vs flooring division and `%` vs `emod` (from the brief).",
    "files": {
      "create": [
        "lean/Golden/CreditWallet/Money.lean",
        "lean/Golden/CreditWallet/Rules.lean",
        "lean/Golden/CreditWallet/Wallet.lean",
        "lean/Golden/CreditWallet/Cycles.lean",
        "lean/Golden/CreditWallet/Money/Equiv.lean",
        "lean/Golden/CreditWallet/Rules/Equiv.lean",
        "lean/Golden/CreditWallet/Wallet/Equiv.lean",
        "lean/Golden/CreditWallet/Cycles/Equiv.lean"
      ],
      "modify": [
        "lean/Translate/Render.lean",
        "lean/Translate/Main.lean",
        "lean/Translate/Tests.lean",
        "docs/render-rules.md"
      ]
    },
    "tests": [
      "lean/Translate/Tests.lean",
      "lean/Golden/CreditWallet/Wallet/Equiv.lean",
      "lean/Golden/CreditWallet/Cycles/Equiv.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Money.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Rules.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Wallet.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Cycles.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Money/Equiv.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Rules/Equiv.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Wallet/Equiv.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Cycles/Equiv.lean.txt",
        "lean/Golden/CreditWallet/Money.ast.json",
        "lean/Golden/CreditWallet/Rules.ast.json",
        "lean/Golden/CreditWallet/Wallet.ast.json",
        "lean/Golden/CreditWallet/Cycles.ast.json",
        "roadmap/zodac-phase-4.ast-schema.md",
        "lean/Translate/Render.lean",
        "lean/Translate/Main.lean",
        "lean/Translate/Tests.lean",
        "lean/Ast/Json.lean",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Fuel.lean",
        "lean/Semantics/Tactic.lean",
        "docs/render-rules.md"
      ],
      "patterns": "Render.lean after s6; the committed wallet files are the exact output."
    }
  },
  {
    "id": "s21",
    "wave": 9,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s20",
      "s12",
      "s15",
      "s11",
      "s13"
    ],
    "goal": "Decisions 5, 6 and 8. (1) Create lean/Golden/CreditWallet/Properties.lean and lean/Golden/CreditWallet/Golden.lean as exact copies of roadmap/zodac-phase-4.lean/Golden/CreditWallet/{Properties,Golden}.lean.txt (approved, frozen statements: never edit them; if one fails to build, return blocked with the error). (2) lean/StatementCheck/Tests.lean gains a check that check-statements reports every function of the four wallet modules proven (31 functions: 3 Money, 5 Rules, 18 Wallet incl. onOrBefore__lambda1, 2 Cycles — take the exact list from the committed AST), in the style of the Shapes verdict check in lean/Acceptance/Tests.lean. (3) The variants: examples/golden/fixtures/credit-wallet-variants.json holds the six variants of roadmap/zodac-phase-4.wallet/variants.mjs.txt (name, bug, ts replacement, lean replacement, caughtBy). New examples/golden/tests/credit-wallet-variants.test.ts: for each variant, (a) apply the ts replacement to a temp copy of examples/golden/src/credit-wallet and show the named property check fails on it (import the property checks from a helper the step writes, examples/golden/tests/credit-wallet-properties.ts, shared with credit-wallet.test.ts by moving them there) — last-day-not-counted is caught only by a golden case; (b) in Lean, write one temp file that imports Semantics, Golden.CreditWallet.Money and .Rules and contains the mutated Wallet definitions, the Cycles definitions and the Properties and Golden theorems (imports and namespace lines adjusted), elaborate it with `lake env lean` from lean/, and assert the named theorem (or, for last-day-not-counted, a golden case) is among the reported failures. (4) examples/golden/tests/credit-wallet.test.ts gains a DRT test: runEndToEnd over each wallet module (with its imports) at 300 runs agrees, in the style of examples/golden/tests/ledger.test.ts; and a CLI test that `zodac verify --config zodac.config.json` exits 0 and writes reports with proven == total for the four wallet modules.",
    "files": {
      "create": [
        "lean/Golden/CreditWallet/Properties.lean",
        "lean/Golden/CreditWallet/Golden.lean",
        "examples/golden/fixtures/credit-wallet-variants.json",
        "examples/golden/tests/credit-wallet-variants.test.ts",
        "examples/golden/tests/credit-wallet-properties.ts"
      ],
      "modify": [
        "lean/StatementCheck/Tests.lean",
        "examples/golden/tests/credit-wallet.test.ts"
      ]
    },
    "tests": [
      "lean/Golden/CreditWallet/Properties.lean",
      "lean/Golden/CreditWallet/Golden.lean",
      "lean/StatementCheck/Tests.lean",
      "examples/golden/tests/credit-wallet.test.ts",
      "examples/golden/tests/credit-wallet-variants.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Properties.lean.txt",
        "roadmap/zodac-phase-4.lean/Golden/CreditWallet/Golden.lean.txt",
        "roadmap/zodac-phase-4.wallet/variants.mjs.txt",
        "lean/Golden/CreditWallet/Money.ast.json",
        "lean/Golden/CreditWallet/Rules.ast.json",
        "lean/Golden/CreditWallet/Wallet.ast.json",
        "lean/Golden/CreditWallet/Cycles.ast.json",
        "lean/Golden/CreditWallet/Wallet.lean",
        "lean/Golden/CreditWallet/Cycles.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/Acceptance/Tests.lean",
        "examples/golden/tests/credit-wallet.test.ts",
        "examples/golden/tests/ledger.test.ts",
        "examples/golden/tests/acceptance.test.ts",
        "packages/cli/src/main.ts",
        "zodac.config.json"
      ],
      "patterns": "acceptance.test.ts (lakeBuild/lakeElaborate helpers, temp dirs); ledger.test.ts's runEndToEnd test."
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
