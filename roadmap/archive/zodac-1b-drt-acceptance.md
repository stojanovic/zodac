# Zodac 1b: the DRT loops, the codec, lint and the acceptance checks

Plan 2 of 2 for phase 1 of `roadmap/feature-prep-provable-typescript→lean-compiler.md` (the tracer bullet). It builds on `roadmap/zodac-1a-trust-chain.md`. After it, phase 1's exit gate can be judged: the six acceptance checks run as tests, and the cost report is written from measured numbers.

## Summary

**Highest decision class: Migrate.** The plan carries three Migrate decisions: what the end-to-end loop compares (decision 3), how the semantics loop builds its programs (decision 4), and the replay approval rule (decision 5). All three change what decides "passed" (decision map row B21). The developer settled them while this plan was prepared on 2026-12-14. Every step carries out a decision already closed here.

### Current State

- Plan 1a is committed: the frontend, the trusted semantics, the translator, the statement checker with its kernel replay, and `zodac compile` / `zodac verify`. Both equivalence theorems of the golden example prove, and so do conservation and exact tiers.
- Nothing compares Node with Lean yet: there is no value codec, no DRT loop, no replay and no lint rule. `zodac verify` reports `nodeComparison: not-run`.
- **Changed at plan time and validated** (see the runbook):
  - **AST JSON version 2.** `roadmap/zodac-1a-trust-chain.ast-schema.md` describes it: a `let` carries its type, and a `record` carries its type name. `lean/Golden/Purchase.ast.json` was regenerated at version 2.
  - **Generated Lean version 2.** `roadmap/zodac-1a-trust-chain.render-rules.md` describes it: typed lets, record ascription only where Lean cannot infer the type, and `@[translation_def]` on every translated definition. `lean/Golden/Purchase.lean` matches, and it builds.
  - **`translation_def`.** The attribute is registered in `lean/Semantics/Attr.lean`. The property proofs in `lean/Golden/Purchase/Properties.lean` unfold the program with `simp only [translation_def]` instead of naming `decideRequest`; their statements are unchanged.
  - **The shared codec contract:** `packages/codec/tests/vectors.json`, with 9 valid and 15 invalid encodings. Lean's `Json.compress` and Node's sorted `JSON.stringify` agree on every valid one.
  - **The replay targets:** `examples/golden/replay/legacy.ts` is the old floating-point implementation. `examples/golden/replay/recorded.json` holds 204 cases recorded from it.
  - **Package scaffolds:** `packages/codec`, `packages/drt` and `packages/lint`, with fast-check 4.11.0, eslint 10.17.0 and @typescript-eslint/parser 8.75.0 installed.
  - **Comment-only library roots:** `lean/Codec.lean`, `lean/Drt.lean` and `lean/Acceptance.lean`.
- **Red until wave 1:** the frontend's golden test and the Lean tests that load the golden AST all fail, because they still expect version 1. Steps s1 and s2 own them.

### Target State

- `zodac drt examples/golden/src/purchase.theorem.ts --module Golden.Purchase` runs 1,000 generated cases per function on Node 24 and Node 22 and through `eval` on the AST, reports agreement, records its seed, and saves any disagreement as a regression case.
- The semantics loop runs generated well-typed programs in Node and through `eval`, and reports what the generator covered.
- The replay reports where the port differs from the recorded old outputs. It lists one difference, `c204`, which waits for the developer's approval.
- The subset lint plugin gives the frontend's codes, reasons and rewrites in oxlint and in ESLint.
- The six acceptance checks pass as tests.
- `examples/golden/cost/measure.ts` produces the numbers for the cost report.

## Architecture Overview

```
examples/golden/src/purchase.theorem.ts ──frontend──▶ AST JSON v2 ──translate──▶ Lean defs + Equiv (1a)
        │                                                   │
        │  node / node22: src/node-runner.ts                │  lake exe drt-eval (lean/Drt): eval through
        │  (imports the .theorem.ts directly)               │  extend-built call table, the one the proofs use
        ▼                                                   ▼
   {"ok": codec value} lines ─────── compare (canonical text, errors never agree) ─────── {"ok": ...} lines
                     ▲                                                     ▲
          fast-check arbitraries from the AST's types (e2e loop) / generated ASTs printed as JavaScript (semantics loop)
```

- **The codec** (`packages/codec`, `lean/Codec`) is the only encoding either loop compares through. `vectors.json` is its contract, and both sides test against it.
- **The line protocol:** one JSON request per line, `{"function", "args"}`, and one reply per line, `{"ok"}` or `{"error"}`. It is the same for Node and Lean, so each process starts once per run, not once per case.
- **The two loops differ only in where programs come from.** In the end-to-end loop, the programs are the user's TypeScript and its frontend AST. In the semantics loop, generated ASTs are printed as JavaScript, so the loop tests `eval` against Node without depending on the frontend.
- **Replay is the golden package's own code**, not a Zodac feature. It shows the converter pattern from the spec: dollars in, cents through the port, and excess precision rejected.
- **The lint plugin is one `.mjs` file** that oxlint and ESLint both load. It uses only syntax, and the frontend stays the authority.

## Implementation Plan

### Step s1: The frontend writes AST JSON version 2 ✅ COMPLETED (2026-12-14)

```yaml step
id: s1
wave: 1
complexity: standard
class: repair
dependsOn: []
goal: >
  Make packages/frontend emit AST JSON version 2 exactly as roadmap/zodac-1a-trust-chain.ast-schema.md
  specifies: a `let` carries `type`, the type of its value, and a `record` carries `type`, the record type's
  name. lean/Golden/Purchase.ast.json is the agreed target, already at version 2: do not edit it. In src/ast.ts:
  `AstModule.version` becomes the literal type `2`; the `let` variant becomes `{ kind: 'let'; name: string;
  type: AstType; value: AstExpr; body: AstExpr }` and the `record` variant `{ kind: 'record'; type: string;
  fields: ... }`, all readonly, with the keys declared in exactly that order because the JSON is written with
  `JSON.stringify` and the golden test compares text. In src/functions.ts `compileConst` returns `{ kind: 'let',
  name, type, value: value.expr, body }`, where `type` is the variable it already computes (the annotation when
  there is one, otherwise the value's type). In src/expressions.ts `compileRecord` returns `{ kind: 'record',
  type: decl.name, fields }`; the record's name already comes from `ctx.checked.recordAlias(node)`, so no new
  type query is needed. In src/compile.ts the module is written with `version: 2`. Tests:
  tests/compile.test.ts's golden test must pass unchanged, byte for byte; update the subset-tour expectation
  there (the record body of `negate` gains `type: 'Point'`) and the expectations in tests/subset.test.ts that
  spell out a `record` or `let` node (around lines 182, 193 and 238). Add to tests/compile.test.ts: a `const x:
  Totals = ...` keeps the annotated record type on its let, and an unannotated `const n = a + b` gets `{ kind:
  'int' }`.
files:
  modify:
    - packages/frontend/src/ast.ts
    - packages/frontend/src/functions.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/tests/compile.test.ts
    - packages/frontend/tests/subset.test.ts
tests:
  - packages/frontend/tests/compile.test.ts
  - packages/frontend/tests/subset.test.ts
context:
  read:
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - lean/Golden/Purchase.ast.json
    - packages/frontend/src/ast.ts
    - packages/frontend/src/functions.ts
    - packages/frontend/src/expressions.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/tests/compile.test.ts
    - packages/frontend/tests/subset.test.ts
  patterns: "The golden test in tests/compile.test.ts is the reference: the emitted text must equal the checked-in AST JSON."
```

### Step s2: Lean reads AST version 2 and renders typed lets, ascription and translation_def ✅ COMPLETED (2026-12-14)

```yaml step
id: s2
wave: 1
complexity: complex
class: repair
dependsOn: []
goal: >
  Move the Lean side to AST JSON version 2 (roadmap/zodac-1a-trust-chain.ast-schema.md) and the version 2 render
  rules (roadmap/zodac-1a-trust-chain.render-rules.md): typed lets, record ascription exactly where the rules
  say, and `@[translation_def]` on every generated definition. The agreed targets are
  lean/Golden/Purchase.ast.json, lean/Golden/Purchase.lean and lean/Golden/Purchase/Equiv.lean: they build, and
  the translator must reproduce the two Lean files byte for byte from the AST. Do not edit them,
  lean/Semantics/*, or lean/StatementCheck/Check.lean. In lean/Ast/Json.lean, namespace Ast: add `inductive
  Expr` with the constructors of `Semantics.Expr` in the same order and with the same names and argument order,
  except `let_ (x : String) (type : Ty) (v body : Expr)` and `record (type : String) (fields : List (String ×
  Expr))`, deriving `Repr, Inhabited`; add `Expr.erase : Expr → Semantics.Expr`, which drops the two type
  annotations and keeps everything else; `Function.body` becomes `Expr`; `Function.toFunDecl` becomes `⟨f.name,
  f.params.map (·.name), f.body.erase⟩`, so the statement checker, which reads only `toFunDecl`, is unchanged.
  Decoding: `let` reads `type` with `Ty.fromJson?`, `record` reads `type` as a string; `Module.fromJson?`
  accepts only version 2 and gives `unsupported AST version <n>` otherwise. Update the module doc comment to say
  version 2. lean/Ast/Tests.lean: the golden checks keep comparing `toFunDecl` with
  `Golden.Purchase.decideRequest_ast` and `decideMonth_ast`; the version error check now feeds version 1; add
  checks that the golden decideRequest body starts with `.let_ "committed" .int` and that its record literals
  carry `"Totals"`. lean/Translate/Render.lean renders from `Ast.Expr`: statement-position and inline lets with
  their type as the render rules write them (`let x : T := v`, `(let x : T := v; b)`), a record literal ascribed
  `({ ... } : T)` exactly when it is a fold's `init`, a fold's `body` or a field's record and bare everywhere
  else, and each translated definition prefixed `@[translation_def] ` (never `f_ast`, `table_f` or an encoder).
  The AST term inside `f_ast` is rendered from `body.erase`, so its text does not change.
  lean/Translate/Tests.lean: keep the golden round trip against both target files; move the inline test bodies
  to `Ast.Expr` (lets need a `Ty`, records a type name); update the expected strings for typed lets (for example
  `(let z : Int := y; z)`); add tests for an ascribed record as a fold init, as a fold body and as a field's
  record, a bare record as an `if` branch and as a call argument, and a definition line starting
  `@[translation_def] def`. lean/StatementCheck/Tests.lean: only the patterns that match a three-argument
  `.let_` change (the `withSub` helper and the check near line 98) to the four-argument form; every verdict
  expectation stays as it is.
files:
  modify:
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
    - lean/Translate/Render.lean
    - lean/Translate/Tests.lean
    - lean/StatementCheck/Tests.lean
tests:
  - lean/Ast/Tests.lean
  - lean/Translate/Tests.lean
  - lean/StatementCheck/Tests.lean
context:
  read:
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - roadmap/zodac-1a-trust-chain.render-rules.md
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
    - lean/Translate/Render.lean
    - lean/Translate/Tests.lean
    - lean/StatementCheck/Tests.lean
    - lean/StatementCheck/Check.lean
    - lean/Semantics/Core.lean
    - lean/Semantics/Attr.lean
    - lean/Golden/Purchase.ast.json
    - lean/Golden/Purchase.lean
    - lean/Golden/Purchase/Equiv.lean
  patterns: "lean/Golden/Purchase.lean shows typed lets and the attribute as the translator must write them; the render rules give the exact text for every construct."
```

### Step s3: The value codec in TypeScript ✅ COMPLETED (2026-12-14)

```yaml step
id: s3
wave: 1
complexity: complex
class: migrate
dependsOn: []
goal: >
  Create packages/codec/src/index.ts, the one canonical JSON encoding of runtime values that both DRT loops
  compare through, and packages/codec/tests/codec.test.ts. Exports: `type Value = bigint | readonly Value[] | {
  readonly [field: string]: Value }`; `class CodecError extends Error`; `toJson(value: Value): unknown`;
  `fromJson(json: unknown): Value`; `encode(value: Value): string`, which is `JSON.stringify(toJson(value))`;
  `decode(text: string): Value`, which parses and calls `fromJson`, turning a JSON syntax error into a
  `CodecError`. toJson: a bigint becomes `{ "$bigint": "<decimal>" }`; an array keeps its order; a plain object
  (prototype `Object.prototype` or `null`) becomes an object whose keys are sorted with the default
  `Array.prototype.sort` and each match `/^[A-Za-z_][A-Za-z0-9_]*$/`. Anything else (number, string, boolean,
  null, undefined, function, symbol, a class instance, an invalid key) throws `CodecError` with a message
  `<path>: <what was found>`, where the path is `$` for the root, `$.field` for a field and `$[i]` for an
  element. fromJson accepts exactly: an object whose only key is `$bigint` with a string matching
  `/^-?(0|[1-9][0-9]*)$/` other than `-0`, giving a bigint; an array, decoding each element; any other object
  whose keys all match the identifier pattern above, giving a plain object with its keys in sorted order.
  Everything else throws `CodecError` with the same path form. Tests: read packages/codec/tests/vectors.json
  (the contract shared with the Lean codec; do not edit it): for every `valid` entry `encode(decode(input))`
  equals `canonical` and `encode(decode(canonical))` equals `canonical`; for every `invalid` entry `decode`
  throws `CodecError`. Also: `encode({ b: 1n, a: [2n] })` is `{"a":[{"$bigint":"2"}],"b":{"$bigint":"1"}}`;
  `encode(1 as never)` throws a message starting `$:`; `encode({ x: undefined } as never)` throws a message
  starting `$.x:`; and a hand-written list of nested values round-trips through `decode(encode(v))` with
  `toStrictEqual`. The package has no fast-check dependency, so write no property test here.
files:
  create:
    - packages/codec/src/index.ts
    - packages/codec/tests/codec.test.ts
tests:
  - packages/codec/tests/codec.test.ts
context:
  read:
    - packages/codec/tests/vectors.json
    - packages/codec/package.json
    - packages/codec/tsconfig.json
  patterns: "The vectors file is the contract: the Lean codec in a sibling step reads the same file."
```

### Step s4: The value codec in Lean ✅ COMPLETED (2026-12-14)

```yaml step
id: s4
wave: 1
complexity: complex
class: migrate
dependsOn: []
goal: >
  Create lean/Codec/Value.lean and lean/Codec/Tests.lean, the Lean half of the canonical value encoding, and
  register the library. lean/lakefile.toml: add a `[[lean_lib]]` named `Codec` with `globs = ["Codec.*"]` and
  the comment `# Runtime values to and from the canonical JSON the DRT loops compare: {"$bigint": "..."}.`,
  placed after the Golden library, and add `"Codec"` to `defaultTargets` after `"Golden"`. lean/Codec.lean
  already exists as a comment-only root: leave it. Codec/Value.lean imports `Lean` and `Semantics.Core` and, in
  `namespace Codec`, defines `toJson : Semantics.Value → Except String Lean.Json`, `fromJson : Lean.Json →
  Except String Semantics.Value`, `render (v : Semantics.Value) : Except String String := (toJson v).map
  Lean.Json.compress` and `parse (s : String) : Except String Semantics.Value`, which is `Lean.Json.parse` then
  `fromJson`. toJson: `.int n` becomes the object with the single key `$bigint` and the decimal string of `n`;
  `.array` keeps its order; `.record` becomes an object (`Json.compress` sorts the keys, which a plan-time check
  confirmed matches the TypeScript codec on every vector); a field name that does not match the identifier rule
  `[A-Za-z_][A-Za-z0-9_]*` or appears twice is an error; `.bool` is an error, because booleans are not runtime
  values in phase 1. fromJson mirrors the TypeScript codec exactly: an object with only `$bigint` whose string
  is a canonical integer (no leading zeros, no `-0`, at least one digit) becomes `.int`; an array becomes
  `.array`; any other object whose keys all match the identifier rule becomes `.record` with its fields in the
  object's key order; numbers, strings, booleans, null and a `$bigint` object with other keys are errors.
  Codec/Tests.lean imports `Codec.Value` and fails the build unless every check holds, as `#eval` IO actions
  that throw `IO.userError` on a mismatch (`lake build` runs in lean/, so the shared file is
  `../packages/codec/tests/vectors.json`; do not edit it): every `valid` input parses and renders to its
  `canonical` text, every `invalid` input fails to parse, `render (.bool true)` fails, and `render (.record
  [("b", .int 1), ("a", .int 2)])` is `{"a":{"$bigint":"2"},"b":{"$bigint":"1"}}`.
files:
  create:
    - lean/Codec/Value.lean
    - lean/Codec/Tests.lean
  modify:
    - lean/lakefile.toml
tests:
  - lean/Codec/Tests.lean
context:
  read:
    - packages/codec/tests/vectors.json
    - lean/lakefile.toml
    - lean/Codec.lean
    - lean/Semantics/Core.lean
    - lean/Ast/Json.lean
    - lean/Ast/Tests.lean
  patterns: "lean/Ast/Json.lean parses canonical integers the same way (its parseInt is private: write your own); lean/Ast/Tests.lean shows the #eval check style and reading a file relative to lean/."
```

### Step s5: Subset lint rules for oxlint and ESLint ✅ COMPLETED (2026-12-14)

```yaml step
id: s5
wave: 1
complexity: standard
class: undo
dependsOn: []
goal: >
  Create the subset lint plugin in packages/lint: one plain ES module that oxlint loads as a JS plugin and
  ESLint loads as a plugin, giving fast feedback in theorem files with the same codes, reasons and rewrites as
  the frontend. packages/lint/src/plugin.mjs default-exports `{ meta: { name: 'subset' }, rules }` and also
  exports `recommended`, an object mapping every rule id (`subset/<rule>`) to `'error'`. Each rule uses only
  syntax (custom oxlint rules cannot use TypeScript types) and reports `<code> <construct>: <reason> Rewrite:
  <rewrite>`, the `formatDiagnostic` text without the location, with the reason and rewrite copied from
  `DIAGNOSTICS` in packages/frontend/src/diagnostics.ts. Rules: `no-let` S102 (a `let` or `var` declaration);
  `no-loops` S103 (for, for-in, for-of, while, do-while); `no-throw` S104 (throw, try); `no-absent` S105 (a
  `null` literal, the identifier `undefined` read as a value, optional chaining, an optional property or
  parameter); `no-loose-equality` S107 (`==`, `!=`); `no-assignment` S109 (assignment expressions and
  `++`/`--`); `no-division` S110 (binary `/` and `%`); `no-number` S101 (a numeric literal); `no-string` S115 (a
  string or template literal, except an import or export source); `no-boolean` S117 (`true`, `false`, `&&`,
  `||`, `!`); `no-imports` S113 (import declarations and re-exports from a module). The construct text is the
  node's source text cut to 40 characters. packages/lint/src/plugin.d.mts declares the module's two exports so
  the TypeScript tests import it under strict mode. packages/lint/tests/plugin.test.ts writes a sample theorem
  file with one violation of each rule into a temporary directory and lints it twice: with ESLint 10 through its
  `ESLint` class (`overrideConfigFile: true`, `overrideConfig: [{ files: ['**/*.theorem.ts'], languageOptions: {
  parser }, plugins: { subset: plugin }, rules: recommended }]`, the parser from `@typescript-eslint/parser`),
  and with oxlint by spawning `<repo>/node_modules/.bin/oxlint -c <temp .oxlintrc.json> --format json <file>`,
  where the config is `{ "plugins": [], "categories": { "correctness": "off" }, "jsPlugins": [<absolute path of
  plugin.mjs>], "rules": recommended }`. oxlint prints `{ "diagnostics": [{ "message", "code": "subset(no-let)",
  "labels": [{ "span": { "line", "column" } }] }] }` and exits 1 when it reports anything (checked at plan
  time). Assert both linters report the same list of `line:column rule message` in source order, equal to the
  list the test expects; that examples/golden/src/purchase.theorem.ts gives no report in either; and that every
  rule's reason and rewrite equal `DIAGNOSTICS` (import it by relative path from
  `../../frontend/src/diagnostics.ts`, since the lint package does not depend on the frontend).
files:
  create:
    - packages/lint/src/plugin.mjs
    - packages/lint/src/plugin.d.mts
    - packages/lint/tests/plugin.test.ts
tests:
  - packages/lint/tests/plugin.test.ts
context:
  read:
    - packages/lint/package.json
    - packages/lint/tsconfig.json
    - packages/frontend/src/diagnostics.ts
    - examples/golden/src/purchase.theorem.ts
    - roadmap/zodac-1a-trust-chain.diagnostics.md
  patterns: "diagnostics.ts holds the reason and rewrite for every code; the diagnostics doc says which constructs each code covers."
```

### Step s6: Replay against the old implementation ✅ COMPLETED (2026-12-14)

```yaml step
id: s6
wave: 1
complexity: standard
class: migrate
dependsOn: []
goal: >
  Create the replay that compares the port (examples/golden/src/purchase.theorem.ts) with the outputs the old
  floating-point implementation recorded, and the report the developer reads to approve differences.
  examples/golden/replay/legacy.ts and recorded.json were written at plan time: legacy.ts is the old
  implementation in dollars, and recorded.json holds 204 cases `{ id, limits, start, requests, output }` in
  dollars from it. Do not edit either. examples/golden/replay/convert.ts exports `toCents(dollars: number):
  bigint`, which throws `Error('<dollars> has more than 2 decimals')` when `Math.abs(dollars * 100 -
  Math.round(dollars * 100)) > 1e-6` (excess precision is rejected, never truncated) and otherwise returns
  `BigInt(Math.round(dollars * 100))`; `fromCents(cents: bigint): number`, which is `Number(cents) / 100`; and
  `recordedCents(dollars: number): bigint`, which rounds to the nearest cent without the check, because a
  recorded output carries floating-point error the inputs do not. examples/golden/replay/replay.ts exports `type
  Port = { readonly decideMonth: typeof decideMonth; readonly toCents: (dollars: number) => bigint }`, `PORT:
  Port` (the real `decideMonth` with `toCents`), `type RecordedCase`, `type Difference = { readonly id: string;
  readonly expected: Totals; readonly actual: Totals }`, `loadRecorded(): readonly RecordedCase[]` (reads
  recorded.json beside it), `replay(cases, port): readonly Difference[]` (converts limits, start and each
  request amount with `port.toCents` and each request id with `BigInt`, runs `port.decideMonth`, and compares
  with the output through `recordedCents`), `loadApproved(): ReadonlyMap<string, string>` (id to reason, from
  approved.json beside it) and `unapproved(differences, approved)`. examples/golden/replay/approved.json is `{
  "approved": [] }`, with entries `{ "id", "reason" }` the developer adds after reading the report.
  examples/golden/replay/report.ts exports `renderReport(input: { cases; differences; approved }): string`, a
  markdown table with one row per difference (id, the inputs in dollars, the recorded output, the port's output,
  and the approval reason or `not approved`), and when run as a script (`node examples/golden/replay/report.ts
  [--out <file>]`) writes that report to `examples/golden/replay/report.md` or `--out`, prints `<n> differences,
  <m> not approved`, and exits 1 when any difference is not approved. examples/golden/tests/replay.test.ts:
  replaying `PORT` over the recorded cases gives exactly the ids `['c204']` (checked at plan time: the old
  implementation's float sum reaches 1000.0000000000001 and rejects $0.20 that the cents port escalates); a port
  whose `toCents` rounds to whole dollars (`BigInt(Math.round(d)) * 100n`) gives at least one difference;
  `unapproved` drops an approved id; `toCents(1.005)` throws, `toCents(55.13)` is `5513n` and `toCents(0.1)` is
  `10n`; and `renderReport` contains a row for c204 marked `not approved`.
files:
  create:
    - examples/golden/replay/convert.ts
    - examples/golden/replay/replay.ts
    - examples/golden/replay/report.ts
    - examples/golden/replay/approved.json
    - examples/golden/tests/replay.test.ts
tests:
  - examples/golden/tests/replay.test.ts
context:
  read:
    - examples/golden/replay/legacy.ts
    - examples/golden/src/purchase.theorem.ts
    - examples/golden/tests/purchase.test.ts
    - examples/golden/tsconfig.json
    - examples/golden/package.json
  patterns: "recorded.json is large: read only its first case to see the shape. tests/purchase.test.ts shows the test style."
```

### Step s7: drt-eval: run eval on AST JSON for the DRT loops ✅ COMPLETED (2026-12-14)

```yaml step
id: s7
wave: 2
complexity: complex
class: migrate
dependsOn: [s2, s4]
goal: >
  Create the Lean executable both DRT loops use as the Lean side: it loads an AST module and answers one call
  per input line by running `eval` through the same call table the equivalence theorems use. lean/lakefile.toml:
  add a `[[lean_lib]]` named `Drt` with `globs = ["Drt.*"]` and the comment `# Runs `eval` on AST JSON for the
  DRT loops.`, after the Codec library; add a `[[lean_exe]]` named `drt-eval` with `root = "Drt.Main"`; add
  `"Drt"` after `"Codec"` and `"drt-eval"` at the end of `defaultTargets`. lean/Drt.lean already exists as a
  comment-only root: leave it. lean/Drt/Eval.lean imports `Ast.Json` and `Codec.Value` and, in `namespace Drt`,
  defines `table (m : Ast.Module) : Semantics.Calls`, which folds `Semantics.extend` over `m.functions` in order
  starting from `Semantics.noCalls`, and `answer (m : Ast.Module) (line : String) : String`. A request line is a
  JSON object `{"function": <string>, "args": [<codec values>]}`; the reply is one line of `Json.compress`:
  `{"ok":<canonical value>}` when `table m` returns `.ok v` and `Codec.toJson v` succeeds, and
  `{"error":"<message>"}` otherwise, with eval's own message (for example `unknown function nope` or `arity`),
  the codec's message, or `bad request: <reason>` for a line that is not such an object. lean/Drt/Main.lean:
  `drt-eval <ast.json>` loads the module with `Ast.Module.load` (a load failure prints `drt-eval: <message>` to
  stderr and exits 2, and so does a wrong argument count, with a usage line), then reads stdin line by line
  until end of input, skips empty lines, writes one reply per request, flushes stdout after each, and exits 0.
  lean/Drt/Tests.lean checks `answer` on lean/Golden/Purchase.ast.json as `#eval` IO actions that throw on a
  mismatch: decideRequest with limits {autoApprove 25000, hard 100000}, totals {20000, 0, 0} and request {id 1,
  amount 4000} replies exactly
  `{"ok":{"approved":{"$bigint":"24000"},"escalated":{"$bigint":"0"},"rejected":{"$bigint":"0"}}}`; decideMonth
  from {20000, 0, 0} with two requests of 4000 replies approved 24000 and escalated 4000; function `nope`
  replies `{"error":"unknown function nope"}`; decideRequest with two arguments replies `{"error":"arity"}`; and
  the line `{"function": 3}` gives a reply starting `{"error":"bad request:`.
files:
  create:
    - lean/Drt/Eval.lean
    - lean/Drt/Main.lean
    - lean/Drt/Tests.lean
  modify:
    - lean/lakefile.toml
tests:
  - lean/Drt/Tests.lean
context:
  read:
    - lean/lakefile.toml
    - lean/Drt.lean
    - lean/Ast/Json.lean
    - lean/Codec/Value.lean
    - lean/Semantics/Core.lean
    - lean/StatementCheck/Main.lean
    - lean/Ast/Tests.lean
    - lean/Golden/Purchase.ast.json
  patterns: "lean/StatementCheck/Main.lean is the executable shape to copy (argument handling, exit codes, stderr); lean/Ast/Tests.lean is the test style."
```

### Step s8: DRT building blocks: the Node runner, comparison, arbitraries and regression cases ✅ COMPLETED (2026-12-14)

```yaml step
id: s8
wave: 2
complexity: complex
class: migrate
dependsOn: [s3]
goal: >
  Create the Node half of the DRT loops in packages/drt, everything that does not need Lean.
  packages/drt/package.json: add `"scripts": { "typecheck": "tsc --noEmit -p tsconfig.json" }` after
  `"exports"`; it was removed at plan time because the package had no sources. src/protocol.ts: `type Call = {
  readonly function: string; readonly args: readonly Value[] }` (Value from `@zodac/codec`); `type Outcome = {
  readonly kind: 'ok'; readonly value: string } | { readonly kind: 'error'; readonly message: string }`, where
  `value` is the canonical encoding; `requestLine(call): string`, the JSON line `{"function":...,"args":[...]}`
  with args through `toJson`; and `parseReply(line: string): Outcome`, which accepts exactly `{"ok": <codec
  JSON>}` (re-encoded canonically) or `{"error": <string>}` and throws otherwise. The Lean runner `drt-eval`
  speaks the same protocol. src/node-runner.ts, run as `node <node-runner.ts> <module file>`: imports the module
  by file URL, reads stdin lines, and for each request calls the named export with the decoded args and writes
  `{"ok":<toJson(result)>}`, or `{"error":"unknown function <name>"}` when there is no such export, or
  `{"error":"<error name>: <message>"}` when the call throws or the result does not encode. src/run-node.ts:
  `runNode(options: { readonly node: 'node' | 'node22'; readonly module: string; readonly calls: readonly Call[]
  }): Promise<readonly Outcome[]>` spawns that binary with the runner, writes every request line, closes stdin,
  and resolves with one outcome per call; it rejects when the process exits non-zero or the number of replies
  differs. Both binaries strip TypeScript types by default (Node 24.24 and 22.24 on this machine), so a
  `.theorem.ts` module imports directly. src/compare.ts: `type Disagreement = { readonly function: string;
  readonly args: string; readonly outcomes: Readonly<Record<string, Outcome>> }`, with `args` the canonical
  encoding of the argument array; `compare(calls, sides: Readonly<Record<string, readonly Outcome[]>>): readonly
  Disagreement[]`. Outcomes agree only when every side is `ok` with the same canonical text: an error on any
  side is a disagreement, because a subset function never fails on a well-typed input. src/arbitrary.ts:
  `arbitraryFor(type: AstType, types: ReadonlyMap<string, AstTypeDecl>): fc.Arbitrary<Value>` (int is
  `fc.oneof(fc.bigInt({ min: -1000n, max: 1000n }), fc.bigInt({ min: -(2n ** 70n), max: 2n ** 70n }))`, a record
  is `fc.record` over its fields, an array is `fc.array(element, { maxLength: 8 })`, and an unknown record name
  throws); `argumentsFor(fn: AstFunction, types)`; and `sampleCalls(module: AstModule, options: { readonly runs:
  number; readonly seed: number }): readonly Call[]`, which takes `fc.sample(argumentsFor(fn, types), { numRuns:
  runs, seed })` for each function in order. The same seed gives the same calls. src/regressions.ts: a
  regression file is `{ "cases": [{ "function", "args": [<codec JSON>] }] }`; `loadRegressions(file): readonly
  Call[]` returns `[]` for a missing file; `saveRegressions(file, calls)` merges with what is there, drops
  duplicates by function and canonical args, and writes 2-space JSON with a trailing newline. src/index.ts
  re-exports the public API of these modules. Tests, one file per source: tests/protocol.test.ts,
  tests/run-node.test.ts (decideRequest on the saved example through both `node` and `node22` gives the
  canonical Totals encoding; an unknown function and a throwing export in a temporary `.mjs` module give error
  outcomes), tests/compare.test.ts, tests/arbitrary.test.ts (types are respected and a seed is reproducible) and
  tests/regressions.test.ts. node-runner.ts has no test of its own: run-node.test.ts covers it.
files:
  create:
    - packages/drt/src/protocol.ts
    - packages/drt/src/node-runner.ts
    - packages/drt/src/run-node.ts
    - packages/drt/src/compare.ts
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/regressions.ts
    - packages/drt/src/index.ts
    - packages/drt/tests/protocol.test.ts
    - packages/drt/tests/run-node.test.ts
    - packages/drt/tests/compare.test.ts
    - packages/drt/tests/arbitrary.test.ts
    - packages/drt/tests/regressions.test.ts
  modify:
    - packages/drt/package.json
tests:
  - packages/drt/tests/protocol.test.ts
  - packages/drt/tests/run-node.test.ts
  - packages/drt/tests/compare.test.ts
  - packages/drt/tests/arbitrary.test.ts
  - packages/drt/tests/regressions.test.ts
context:
  read:
    - packages/drt/package.json
    - packages/drt/tsconfig.json
    - packages/codec/src/index.ts
    - packages/frontend/src/ast.ts
    - examples/golden/src/purchase.theorem.ts
    - packages/cli/src/lake.ts
  patterns: "packages/cli/src/lake.ts shows the spawn-and-collect style used in this repo."
```

### Step s9: The end-to-end DRT loop ✅ COMPLETED (2026-12-14)

```yaml step
id: s9
wave: 3
complexity: complex
class: migrate
dependsOn: [s7, s8]
goal: >
  Create the end-to-end loop: generated inputs, derived from each function's types, run through the original
  TypeScript in Node and through `eval` on its AST in Lean, compared in the canonical encoding.
  packages/drt/src/run-lean.ts: `runLean(options: { readonly leanProject: string; readonly ast: string; readonly
  calls: readonly Call[] }): Promise<readonly Outcome[]>` spawns `lake exe drt-eval <absolute AST path>` with
  `cwd` the Lean project, speaks the protocol of src/protocol.ts, and rejects with the tail of stderr when the
  process exits non-zero or the reply count differs. `lake exe` builds the executable when it is stale.
  packages/drt/src/e2e.ts: `runEndToEnd(options: E2eOptions): Promise<E2eResult>` with `E2eOptions = { readonly
  source: string; readonly astFile: string; readonly leanProject: string; readonly runs: number; readonly seed:
  number; readonly nodes: readonly ('node' | 'node22')[]; readonly regressions?: string }` and `E2eResult = {
  readonly seed: number; readonly cases: number; readonly perFunction: Readonly<Record<string, number>>;
  readonly disagreements: readonly Disagreement[] }`. It reads the AST JSON, takes the saved regression cases
  first and then `sampleCalls(module, { runs, seed })`, runs them once in Lean and once per Node binary (sides
  named `lean`, `node`, `node22`), compares, and saves every disagreeing call to the regression file when one is
  given. packages/drt/src/index.ts: also export these. Tests (vitest timeout 600000 ms, since the first `lake
  exe` may build): tests/run-lean.test.ts checks that the saved example on lean/Golden/Purchase.ast.json (limits
  {25000, 100000}, totals {20000, 0, 0}, request {1, 4000}) gives an ok outcome whose value is
  `{"approved":{"$bigint":"24000"},"escalated":{"$bigint":"0"},"rejected":{"$bigint":"0"}}`, and an unknown
  function an error outcome; tests/e2e.test.ts runs the golden example (examples/golden/src/purchase.theorem.ts
  with lean/Golden/Purchase.ast.json) with runs 100 and seed 1 on both Node binaries and expects 200 cases and
  no disagreement, then copies the AST to a temporary file with the first `add` in decideRequest changed to
  `sub` and expects disagreements that are written to a temporary regression file, and a second run with runs 0
  that reads that file back still disagrees.
files:
  create:
    - packages/drt/src/run-lean.ts
    - packages/drt/src/e2e.ts
    - packages/drt/tests/run-lean.test.ts
    - packages/drt/tests/e2e.test.ts
  modify:
    - packages/drt/src/index.ts
tests:
  - packages/drt/tests/run-lean.test.ts
  - packages/drt/tests/e2e.test.ts
context:
  read:
    - packages/drt/src/protocol.ts
    - packages/drt/src/run-node.ts
    - packages/drt/src/compare.ts
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/regressions.ts
    - packages/drt/src/index.ts
    - packages/drt/tests/run-node.test.ts
    - lean/Drt/Main.lean
    - lean/Golden/Purchase.ast.json
  patterns: "run-node.ts is the shape to mirror for run-lean.ts."
```

### Step s10: The semantics loop: program generator and JavaScript printer ✅ COMPLETED (2026-12-14)

```yaml step
id: s10
wave: 3
complexity: complex
class: migrate
dependsOn: [s8]
goal: >
  Create the generator of well-typed subset programs as AST JSON version 2
  (roadmap/zodac-1a-trust-chain.ast-schema.md) and the printer that turns the same AST into JavaScript for Node,
  so the semantics loop tests `eval` against the JavaScript engine without going through the frontend.
  packages/drt/src/generate.ts: `sampleProgramModule(options: { readonly programs: number; readonly seed: number
  }): AstModule`, a version 2 module with `source: 'generated'` holding every generated program, where program
  i's types are named `p<i>_T<j>` and its functions `p<i>_f<j>`, so all programs share one module and one Lean
  process. A program has 1 or 2 record types of 1 to 3 int fields named `f0`, `f1`, `f2`, and 1 to 3 functions
  whose parameters (1 to 3) are int, one of the program's records, or an array of int or of a record, and whose
  result is int or a record. Bodies are well-typed expressions of the result type with depth at most 4, using
  every construct: int literals including negative ones, variables in scope, `bin` add, sub and mul, `if` with a
  `cmp` condition over all six operators, `let` with its type (int or record), record literals with their type
  name and fields in declared order, field reads, calls to earlier functions of the same program, and folds over
  an array parameter with an int or record accumulator. Generation is deterministic for a seed (use fast-check's
  `fc.sample` with the seed). `coverage(module: AstModule): Readonly<Record<string, number>>` counts every
  expression kind (`int`, `var`, `bin`, `cmp`, `if`, `let`, `record`, `field`, `call`, `fold`) and every
  operator as `bin:add`, `cmp:lt` and so on. packages/drt/src/print-js.ts: `printModule(module: AstModule):
  string`, an ES module with one `export function <name>(<params>) { return <expr>; }` per function in order.
  Expressions: int `<value>n`, negative ones in parentheses as `(-5n)`; var as its name; bin `(<l> + <r>)`, `-`,
  `*`; cmp `(<l> < <r>)` with `<`, `<=`, `>`, `>=`, `===`, `!==`; if `(<c> ? <t> : <e>)`; let `((<name>) =>
  <body>)(<value>)`; record `({ f0: <e>, f1: <e> })`; field `(<r>).<name>`; call `<fn>(<args>)`; fold
  `(<array>).reduce((<acc>, <item>) => <body>, <init>)`. Each form evaluates in the order `eval` does: the let
  value before its body, only the chosen branch, and the fold from the left from `init`. Tests:
  tests/print-js.test.ts checks the exact text for a hand-built module that uses every construct, and that a
  printed sampled module, written to a temporary `.mjs` file and imported, exports every function;
  tests/generate.test.ts checks that the same seed gives the same module, that names are unique, that every call
  targets an earlier function of the same program, and that the coverage of 200 programs is non-zero for every
  kind and operator. Do not modify packages/drt/src/index.ts: a sibling step owns it in this wave, and the
  semantics loop exports these through `@zodac/drt/semantics` in a later step.
files:
  create:
    - packages/drt/src/generate.ts
    - packages/drt/src/print-js.ts
    - packages/drt/tests/generate.test.ts
    - packages/drt/tests/print-js.test.ts
tests:
  - packages/drt/tests/generate.test.ts
  - packages/drt/tests/print-js.test.ts
context:
  read:
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - packages/frontend/src/ast.ts
    - packages/drt/src/arbitrary.ts
    - lean/Semantics/Core.lean
    - lean/Golden/Purchase.ast.json
  patterns: "lean/Semantics/Core.lean is the meaning the printed JavaScript must match: read eval, choose and the fold case."
```

### Step s11: The semantics loop ✅ COMPLETED (2026-12-14)

```yaml step
id: s11
wave: 4
complexity: complex
class: migrate
dependsOn: [s9, s10]
goal: >
  Create packages/drt/src/semantics.ts, the module behind the package's existing `"./semantics"` export:
  generated programs run in Node and through `eval`, which tests that `eval` matches the JavaScript engine. It
  re-exports `sampleProgramModule` and `coverage` from ./generate.ts and `printModule` from ./print-js.ts, and
  exports `runSemantics(options: { readonly leanProject: string; readonly programs: number; readonly runs:
  number; readonly seed: number; readonly nodes: readonly ('node' | 'node22')[] }): Promise<SemanticsResult>`,
  where `SemanticsResult = { readonly seed: number; readonly programs: number; readonly cases: number; readonly
  coverage: Readonly<Record<string, number>>; readonly disagreements: readonly Disagreement[] }`. runSemantics
  writes the generated module's AST JSON and its printed JavaScript (`programs.mjs`) to a fresh temporary
  directory, samples `runs` calls per function with `sampleCalls` and the same seed, runs them through `runLean`
  and `runNode` for each binary, and compares with `compare`. tests/semantics.test.ts (vitest timeout 600000
  ms): 200 programs with runs 20 and seed 1 on both Node binaries give no disagreement, and the result's
  coverage is non-zero for every expression kind and operator. If a disagreement shows up, it is a real
  difference between `eval` and Node: return blocked with the program, the arguments and both outcomes. Never
  change lean/Semantics to make the loop pass; that is the trusted base.
files:
  create:
    - packages/drt/src/semantics.ts
    - packages/drt/tests/semantics.test.ts
tests:
  - packages/drt/tests/semantics.test.ts
context:
  read:
    - packages/drt/package.json
    - packages/drt/src/index.ts
    - packages/drt/src/generate.ts
    - packages/drt/src/print-js.ts
    - packages/drt/src/run-lean.ts
    - packages/drt/src/run-node.ts
    - packages/drt/src/compare.ts
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/e2e.ts
  patterns: "e2e.ts is the loop to mirror; the only differences are where the programs come from and that the JavaScript is printed, not written by a person."
```

### Step s12: zodac drt ✅ COMPLETED (2026-12-14)

```yaml step
id: s12
wave: 4
complexity: standard
class: repair
dependsOn: [s1, s9]
goal: >
  Add `zodac drt <file> --module <Module.Name> [--lean-project <dir>] [--runs <n>] [--seed <n>]`, which runs the
  end-to-end loop for one theorem file on both Node binaries. packages/cli/src/args.ts: a `drt` command `{
  command: 'drt'; file; module; leanProject; runs: number; seed: number | undefined }`; `--runs` defaults to
  1000 and must be a positive integer, `--seed` a non-negative integer, each otherwise a `UsageError` naming the
  option; `--out` and `--json` are rejected for drt like the other commands reject options that are not theirs;
  the unknown-command message lists compile, verify, drt and help. packages/cli/src/drt.ts: `drt(command):
  Promise<number>` loads the frontend lazily like compile.ts, compiles the file (diagnostics to stderr, exit 1),
  writes the AST JSON to a temporary directory, picks a seed when none is given and prints `seed <n>` first so a
  run can be repeated, and calls `runEndToEnd` with nodes `node` and `node22` and the regression file
  `<lean-project>/<Module/Path>.regressions.json` (path from `modulePath` in lake.ts). It prints `<function>:
  <n> cases agree` per function when nothing disagrees and returns 0; otherwise prints one line per disagreement
  with the function, the canonical args and each side's outcome, then `saved <k> cases to <file>`, and returns
  1. A tooling failure (lake missing, drt-eval failing) prints `zodac drt: <message>` and returns 2.
  packages/cli/src/main.ts: dispatch the command and add it to HELP in the same style as the others. Tests:
  argument parsing cases in tests/cli.test.ts beside the existing ones; tests/drt.test.ts runs `drt` on
  examples/golden/src/purchase.theorem.ts with module Golden.Purchase, the real lean/ project, runs 20 and seed
  1, and expects exit 0 and both function lines (vitest timeout 600000 ms). The golden example agrees, so no
  regression file is written: assert that lean/Golden/Purchase.regressions.json does not exist afterwards.
files:
  create:
    - packages/cli/src/drt.ts
    - packages/cli/tests/drt.test.ts
  modify:
    - packages/cli/src/args.ts
    - packages/cli/src/main.ts
    - packages/cli/tests/cli.test.ts
tests:
  - packages/cli/tests/cli.test.ts
  - packages/cli/tests/drt.test.ts
context:
  read:
    - packages/cli/src/args.ts
    - packages/cli/src/main.ts
    - packages/cli/src/compile.ts
    - packages/cli/src/lake.ts
    - packages/cli/tests/cli.test.ts
    - packages/drt/src/e2e.ts
    - packages/drt/src/index.ts
  patterns: "compile.ts is the command shape to mirror, including the lazy frontend import."
```

### Step s13: Acceptance check 6: the golden example refactored with an extracted helper ✅ COMPLETED (2026-12-14)

```yaml step
id: s13
wave: 3
complexity: standard
class: undo
dependsOn: [s1, s2]
goal: >
  Create the refactored golden example and its Lean files, so the sixth acceptance check can show that a
  behaviour-preserving refactor regenerates the translation proofs and leaves the business property proofs
  unchanged. examples/golden/fixtures/refactored.theorem.ts: a copy of examples/golden/src/purchase.theorem.ts
  with `export function committedSpend(totals: Totals): bigint { return totals.approved + totals.escalated }`
  declared before decideRequest, and decideRequest's first two lines replaced by `const after =
  committedSpend(totals) + request.amount`; nothing else changes. examples/golden/tsconfig.json: add
  `"fixtures"` to `include`. lean/Acceptance/Refactored.ast.json: exactly what the version 2 frontend writes for
  that file (roadmap/zodac-1a-trust-chain.ast-schema.md), with `source`
  `examples/golden/fixtures/refactored.theorem.ts`, written as `JSON.stringify(module, null, 2)` plus a newline;
  a test below checks it against the frontend. lean/Acceptance/Refactored.lean and
  lean/Acceptance/Refactored/Equiv.lean: exactly what `renderDefs` and `renderEquiv` in
  lean/Translate/Render.lean produce for that AST with module name `Acceptance.Refactored`, following
  roadmap/zodac-1a-trust-chain.render-rules.md; lean/Golden/Purchase.lean and Equiv.lean show every part of the
  layout. lean/Acceptance/Refactored/Properties.lean: lean/Golden/Purchase/Properties.lean with only `import
  Golden.Purchase`, `namespace Golden.Purchase` and `end Golden.Purchase` changed to `Acceptance.Refactored`;
  every other line, statements and proofs, is identical. The proofs unfold the program with `simp only
  [translation_def]`, which a plan-time probe showed proves this refactor unchanged. lean/lakefile.toml: add a
  `[[lean_lib]]` named `Acceptance` with `globs = ["Acceptance.*"]` and the comment `# Phase 1 acceptance checks
  that need Lean: the golden example refactored with an extracted helper.`, after the Golden library, and add
  `"Acceptance"` to `defaultTargets` after `"Golden"`. lean/Acceptance.lean already exists as a comment-only
  root: leave it. lean/Acceptance/Tests.lean fails the build unless: `renderDefs` and `renderEquiv` of the
  loaded AST equal the two committed files; `StatementCheck.checkModule` reports all three functions proven; and
  Properties.lean equals Golden's Properties.lean after the three replaced lines.
  examples/golden/tests/refactored.test.ts checks that `compileFile` of the fixture (with the repository root as
  `sourceRoot`) serialises exactly to lean/Acceptance/Refactored.ast.json.
files:
  create:
    - examples/golden/fixtures/refactored.theorem.ts
    - lean/Acceptance/Refactored.ast.json
    - lean/Acceptance/Refactored.lean
    - lean/Acceptance/Refactored/Equiv.lean
    - lean/Acceptance/Refactored/Properties.lean
    - lean/Acceptance/Tests.lean
    - examples/golden/tests/refactored.test.ts
  modify:
    - lean/lakefile.toml
    - examples/golden/tsconfig.json
tests:
  - lean/Acceptance/Tests.lean
  - examples/golden/tests/refactored.test.ts
context:
  read:
    - roadmap/zodac-1a-trust-chain.ast-schema.md
    - roadmap/zodac-1a-trust-chain.render-rules.md
    - examples/golden/src/purchase.theorem.ts
    - lean/Golden/Purchase.ast.json
    - lean/Golden/Purchase.lean
    - lean/Golden/Purchase/Equiv.lean
    - lean/Golden/Purchase/Properties.lean
    - lean/Translate/Render.lean
    - lean/Translate/Tests.lean
    - lean/StatementCheck/Tests.lean
    - lean/lakefile.toml
    - lean/Acceptance.lean
    - packages/frontend/tests/compile.test.ts
  patterns: "lean/Translate/Tests.lean shows the render round trip and lean/StatementCheck/Tests.lean the checkModule call; packages/frontend/tests/compile.test.ts shows the compileFile comparison."
```

### Step s14: The six acceptance checks as tests ✅ COMPLETED (2026-12-14)

```yaml step
id: s14
wave: 4
complexity: standard
class: undo
dependsOn: [s1, s6, s9, s13]
goal: >
  Write examples/golden/tests/acceptance.test.ts, one `test()` per acceptance check of the spec's "Phase 1
  acceptance checks" table, each named after the deliberate change it makes, and the fixtures they use. Vitest
  timeout 600000 ms for the tests that call Lean. Saved examples are in cents with limits `{ autoApprove:
  25000n, hard: 100000n }`. examples/golden/tests/properties.ts: the business properties stated independently in
  TypeScript, as fast-check properties over a function under test: `exactTiers(decideRequest)` (approved when
  committed plus amount is at most autoApprove, escalated when above it and at most hard, rejected otherwise,
  each changing exactly one total by exactly the amount) and `conservation(decideMonth)` (the three totals grow
  by exactly the sum of the amounts); with arbitraries for limits, totals and requests over non-negative bigints
  up to 200000n. Fixtures in examples/golden/fixtures: subtraction.theorem.ts is the golden policy written with
  room left: `const committed = totals.approved + totals.escalated`, `const autoRoom = limits.autoApprove -
  committed`, `const hardRoom = limits.hard - committed`, approve when `request.amount <= autoRoom`, escalate
  when `request.amount <= hardRoom`, reject otherwise, plus decideMonth as in the golden file;
  subtraction-mutant.theorem.ts is the same with `limits.autoApprove - committed` changed to `limits.autoApprove
  + committed`; wrong-tier.theorem.ts is the golden file with the approve condition changed to `after <
  limits.autoApprove - 1000n`, so $200 committed and a $40 request is escalated. (1) Subtraction changed to
  addition in the frontend: compile subtraction.theorem.ts with `compileFile`, change the first `sub` in
  decideRequest's AST to `add` (simulating the frontend bug), and run `runEndToEnd` against the original
  TypeScript with a regression file holding the saved example totals {20000n, 0n, 0n} and request {1n, 10000n}:
  the disagreements include that example (Node escalates it, the mutated AST approves it). (2) The same change
  in the business logic: `runEndToEnd` on subtraction-mutant.theorem.ts with its own AST finds no disagreement
  in 100 runs, and `fc.check` of `exactTiers` on the mutant's decideRequest fails with a counterexample. (3)
  Another function's AST substituted, or a hypothesis added: `lake build CheckFixtures.SwappedStatement
  CheckFixtures.ExtraHypothesis` exits 0 (Lean accepts both proofs), `lake build StatementCheck.Tests` exits 0
  (its checks require the statement checker to reject both fixtures), and `runEndToEnd` on the golden example
  finds no disagreement in 50 runs. (4) A wrong tier policy that still balances: `conservation` holds for
  wrong-tier's decideMonth over 500 runs, `exactTiers` is false on the saved example totals {20000n, 0n, 0n} and
  request {1n, 4000n}, and the golden decideRequest satisfies `exactTiers` on that example. (5) The port rounds
  amounts differently: `replay(loadRecorded(), { decideMonth, toCents: (d) => BigInt(Math.round(d)) * 100n })`
  gives at least one difference, while replaying `PORT` gives only `c204`. (6) A behaviour-preserving refactor:
  `lake build Acceptance` exits 0 (its Tests module re-renders the translation, checks every statement proven,
  and requires the property file to equal the golden one), and `runEndToEnd` on
  examples/golden/fixtures/refactored.theorem.ts with lean/Acceptance/Refactored.ast.json finds no disagreement
  in 50 runs. Spawn lake with `node:child_process` and `cwd` the lean/ directory; the golden package does not
  depend on the CLI. examples/golden/tests/properties.ts is a helper module, not a test file.
files:
  create:
    - examples/golden/fixtures/subtraction.theorem.ts
    - examples/golden/fixtures/subtraction-mutant.theorem.ts
    - examples/golden/fixtures/wrong-tier.theorem.ts
    - examples/golden/tests/properties.ts
    - examples/golden/tests/acceptance.test.ts
tests:
  - examples/golden/tests/acceptance.test.ts
context:
  read:
    - roadmap/feature-prep-provable-typescript→lean-compiler.md
    - examples/golden/src/purchase.theorem.ts
    - examples/golden/tests/purchase.test.ts
    - examples/golden/replay/replay.ts
    - examples/golden/fixtures/refactored.theorem.ts
    - packages/drt/src/e2e.ts
    - packages/drt/src/index.ts
    - packages/frontend/src/index.ts
    - lean/StatementCheck/Tests.lean
    - lean/Acceptance/Tests.lean
    - lean/Golden/Purchase/Properties.lean
  patterns: "Read only the \"Phase 1 acceptance checks\" and \"First properties\" sections of the spec. Golden/Purchase/Properties.lean states the two properties the TypeScript predicates restate."
```

### Step s15: The cost measurement script ✅ COMPLETED (2026-12-14)

```yaml step
id: s15
wave: 5
complexity: standard
class: undo
dependsOn: [s6, s9, s11]
goal: >
  Create examples/golden/cost/measure.ts, the script the main session runs after the plan to gather the numbers
  for the phase 1 cost report, and examples/golden/tests/measure.test.ts. Run as `node
  examples/golden/cost/measure.ts`, it prints one JSON object: `proofSize` (lines, bytes and theorem count of
  lean/Golden/Purchase/Equiv.lean, lean/Golden/Purchase/Properties.lean and
  lean/Acceptance/Refactored/Equiv.lean); `proofTime` (the median wall-clock milliseconds of three runs of `lake
  env lean <file>` in lean/ for Golden/Purchase/Equiv.lean and Golden/Purchase/Properties.lean); `drt` (cases,
  wall-clock milliseconds and cases per second of `runEndToEnd` on the golden example with runs 1000 and seed 1
  on both Node binaries, and its disagreement count); `semantics` (`runSemantics` with 200 programs, runs 20 and
  seed 1: cases, milliseconds, disagreement count and the full coverage table, so the report says what the
  generators actually produced); and `replay` (the number of recorded cases, differences and differences not
  approved). examples/golden/tsconfig.json: add `"cost"` to `include`. Export the pure helpers
  `countTheorems(text: string): number` (lines starting with `theorem `, after optional attributes such as
  `@[simp] `) and `median(values: readonly number[]): number`, and test only those in tests/measure.test.ts: the
  script itself runs Lean for minutes and is run by the main session.
files:
  create:
    - examples/golden/cost/measure.ts
    - examples/golden/tests/measure.test.ts
  modify:
    - examples/golden/tsconfig.json
tests:
  - examples/golden/tests/measure.test.ts
context:
  read:
    - examples/golden/tsconfig.json
    - examples/golden/replay/report.ts
    - examples/golden/replay/replay.ts
    - packages/drt/src/index.ts
    - packages/drt/src/semantics.ts
    - packages/drt/src/e2e.ts
  patterns: "examples/golden/replay/report.ts is a script in the same package with the same run-as-script shape."
```

## Success Criteria

- The gate is green: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format:check`, `pnpm check:words`, `pnpm lean:build` and `pnpm decision verify`.
- `examples/golden/tests/acceptance.test.ts` passes all six checks.
- The end-to-end loop agrees on the golden example on both Node binaries. The semantics loop agrees on 200 generated programs, and every construct and operator appears in its coverage.
- `lean/Golden/Purchase/Properties.lean` and `lean/Acceptance/Refactored/Properties.lean` differ only in their namespace lines, and both prove.
- The translator reproduces `lean/Golden/Purchase.lean` and `Equiv.lean` byte for byte from the version 2 AST.

## Out of scope

- **`zodac verify` filling `nodeComparison`.** The spec puts the verdict report in phase 5, and changing what a verdict claims is a B14 decision of its own. `zodac drt` is a separate command until then.
- **CI wiring:** the 1,000-case push run and the 100,000-case nightly run. Case counts are options already.
- **Shrinking failing cases.** The loops sample a batch and save every failing case whole.
- **The ordering variant of acceptance check 5** ("orders same-time requests differently"). Golden requests carry no time yet, so the rounding variant stands in for it.
- **Lint rules that need type information** (truthiness, bigint-only comparison). The frontend reports those.
- **A suppression-comment lint rule.** The frontend's S100 covers it, and oxlint's alpha JS plugin API for comments was not checked at plan time.
- **The hardening plan** (frontend restructure, tactic shapes) and phase 2.

## Key Design Decisions

Logged in `roadmap/decision-log.csv` under this plan unless marked Undo.

1. **AST JSON version 2.** [Repair, B2] Closed by the developer.
   - Chose typed lets and named record literals, over deferring AST types to phase 2.
   - Because nothing outside this repository reads the AST yet, and the translator needs both to write readable Lean.
   - The frontend already resolves a record literal's alias through the contextual type, so it needs no new inference.
   - Version 1 is no longer read.
2. **Generated definitions: typed lets, minimal ascription, `translation_def`.** [Repair, B17] Closed by the developer.
   - Chose the attribute on generated definitions, over a per-module unfold tactic or accepting proof edits on refactor.
   - A plan-time probe confirms it: extracting `committedSpend` proves with the golden property proofs unchanged except their namespace.
   - Commits us to: property proofs unfold by the attribute, never by name.
3. **The end-to-end loop compares Node against `eval` on the AST.** [Migrate, B21] Closed by the developer.
   - Chose `eval` on the AST, over running the translated definitions.
   - Because the equivalence theorems already tie the definitions to `eval`, and `eval` needs no per-module compilation.
   - Commits us to: `drt-eval` with the line protocol.
4. **The semantics loop generates ASTs and prints them as JavaScript.** [Migrate, B21] Closed by the developer.
   - Chose that over generating TypeScript and running the frontend, so the loop tests `eval` against Node and nothing else.
   - The printer's output is part of what decides a semantics verdict.
5. **Replay writes a report, and the developer approves differences.** [Migrate, B21] Closed by the developer.
   - Chose that over failing on any difference or accepting all of them.
   - Because an intended fix and a regression look the same to the tool.
   - `approved.json` holds the approvals.
6. **New dependencies.** [Repair, B10] Closed by the developer, and installed before the run:
   - fast-check 4.11.0 (drt, golden);
   - eslint 10.17.0 and @typescript-eslint/parser 8.75.0 (lint, with typescript 6.0.3 because the parser's peer range stops below 6.1).
7. **Errors never agree.** [Undo]
   - A subset function never fails on a well-typed input, so an error on either side counts as a disagreement, even when both sides fail.
   - The messages could not match anyway: `eval`'s `type error in fold` against Node's `TypeError`.
8. **Acceptance checks run as tests, mapped to existing mechanisms.** [Undo]
   - Check 3 relies on the statement checker's own Lean tests, which already require it to reject `CheckFixtures.SwappedStatement` and `ExtraHypothesis`, plus a passing Node comparison.
   - Checks 2 and 4 state exact tiers and conservation again in TypeScript, as fast-check properties, independent of the code under test.
9. **Recorded cases were made at plan time.** [Undo]
   - The old implementation and 204 seeded cases stand in for production records.
   - Inputs are whole cents in dollars; outputs carry the old implementation's floating-point error.

## Open risks for the end-of-run review

- **The semantics loop may find a real mismatch between `eval` and Node.** Step s11 blocks rather than touching the trusted base. The options then are to fix `eval` (Migrate, B12) or to narrow the generator and record the gap (Migrate, B13).
- **The `c204` difference waits for approval.** The replay report marks it not approved until the developer adds it to `approved.json` or decides the port should match the old rounding.
- **Test time.** Several tests spawn `lake`. A cold build of `drt-eval` takes minutes. If `pnpm test` becomes too slow for the push loop, move the Lean-spawning tests to a separate vitest project.
- **Found in the post-run review.**
  - **Fixed on 2026-12-14 (decision 7):**
    - Untyped integer literals in a comparison defaulted to `Nat` in the generated Lean.
    - A field read through an `if` or `let` yielding a record did not elaborate.

    The renderer now types every expression and ascribes the ones Lean cannot infer. The golden output is unchanged.
  - **Left for the hardening plan:** the fixed tactic cannot prove some of those newly elaborating shapes, so such a function is still reported unproven, loudly:
    - a constant `if` condition;
    - a fold inside a comparison;
    - a field read on a computed record.

    Extending it touches `Semantics/Tactic.lean`, the trusted base (B12).
  - **Widened on 2026-12-14:** the semantics generator now produces:
    - nested record types;
    - array results;
    - folds over any array expression;
    - calls (127 per 200 programs, up from 38).

    Arrays inside records are still never generated.
  - **Not fixed by choice:** duplicate JSON keys keep the last value on both sides, in the codec and in the line protocol. Both sides agree, and rejecting duplicates on the Node side would need a hand-written JSON parser.
- **oxlint's JS plugins are alpha.** An oxlint upgrade can break the plugin before ESLint notices, and the plugin test runs both linters to catch it.

## Wave Plan

| Wave | Steps | Why they are independent |
| --- | --- | --- |
| 1 | s1, s2, s3, s4, s5, s6 | Disjoint files. s1 is the frontend, and s2 is the Lean reader, translator and their tests. s3 and s4 are the two codecs, which share only the plan-time vectors file. s5 is the lint package and s6 the golden replay. Only s4 edits `lakefile.toml`. |
| 2 | s7, s8 | s7 needs s2's `Ast.Expr` and s4's codec. s8 needs s3's codec. s7 is Lean and edits `lakefile.toml`, and s8 is the drt package. |
| 3 | s9, s10, s13 | s9 needs `drt-eval` (s7) and the Node side (s8). s10 needs only s8's arbitraries and leaves `index.ts` to s9. s13 needs s1 and s2, and is the only step of the wave that edits `lakefile.toml` and the golden `tsconfig.json`. |
| 4 | s11, s12, s14 | s11 joins s9 and s10. s12 is the CLI on top of s9. s14 is the golden package's acceptance tests, on top of s6, s9 and s13. Their files are disjoint. |
| 5 | s15 | It measures everything above, including s11's semantics loop. |

Agents by tier:
- **trivial:** none.
- **standard (inherited model, medium):** seven (s1, s5, s6, s12, s13, s14, s15).
- **complex (inherited model, high):** eight (s2, s3, s4, s7, s8, s9, s10, s11).

The gate checks the tree after waves 2, 3 and 4. A wave check starts once 8 steps have run, so wave 1's six steps are first checked together with wave 2.

## Affected Files Summary

| Area | Written by steps | Written at plan time |
| --- | --- | --- |
| Frontend | `packages/frontend/src/{ast,functions,expressions,compile}.ts`, tests (s1) | none |
| Lean AST and translator | `lean/Ast/{Json,Tests}.lean`, `lean/Translate/{Render,Tests}.lean`, `lean/StatementCheck/Tests.lean` (s2) | `lean/Golden/Purchase.ast.json`, `lean/Golden/Purchase.lean`, the two roadmap docs |
| Trusted base | none | `lean/Semantics/Attr.lean` (`translation_def`) |
| Properties | none | `lean/Golden/Purchase/Properties.lean` (proofs only) |
| Codec | `packages/codec/src/index.ts`, its test (s3); `lean/Codec/{Value,Tests}.lean` (s4) | `packages/codec/{package.json,tsconfig.json,tests/vectors.json}`, `lean/Codec.lean` |
| DRT | `lean/Drt/{Eval,Main,Tests}.lean` (s7); `packages/drt/src/*`, tests (s8, s9, s10, s11) | `packages/drt/{package.json,tsconfig.json}`, `lean/Drt.lean` |
| Lint | `packages/lint/src/plugin.{mjs,d.mts}`, its test (s5) | `packages/lint/{package.json,tsconfig.json}` |
| CLI | `packages/cli/src/{args,main,drt}.ts`, tests (s12) | `packages/cli/package.json` |
| Golden example | `examples/golden/replay/{convert,replay,report}.ts`, `approved.json` (s6); `fixtures/*`, `tests/*` (s6, s13, s14, s15); `cost/measure.ts` (s15) | `examples/golden/replay/{legacy.ts,recorded.json}`, `package.json`, `tsconfig.json` |
| Acceptance (Lean) | `lean/Acceptance/**` (s13) | `lean/Acceptance.lean` |
| Lake | `lean/lakefile.toml` (s4, s7, s13, one per wave) | none |

## Runbook

### Before the run (done at plan time, reviewed with this plan)

1. The main session wrote and checked the files in the right-hand column above:
   - `lake build Semantics Golden CheckFixtures` succeeds. The property proofs unfold by `translation_def`.
   - A probe of the refactored module with the attribute proves the golden properties unchanged (`/tmp/claude-transient/plan1b/refactor-probe3.lean`, exit 0).
   - `make step-check` passes on the plan-time Lean and TypeScript files.
   - Both Node binaries import the workspace `.ts` packages and the golden module.
   - oxlint 1.97.0 loads a JS plugin and prints JSON diagnostics. ESLint 10.17.0 loads the same plugin through its API.
2. The dependencies were installed with `pnpm install` after the developer agreed (decision 6).
3. The decisions were logged with `pnpm decision add` as `closed` rows.
4. Accept the workspace trust dialog, so the agents' frontmatter hooks restrict their Bash.

### Running the plan

1. The developer asks to run it: Workflow with `scriptPath: roadmap/workflows/zodac-1b-drt-acceptance.mjs`. The run goes from the first wave to the result without stopping, and the developer reviews the Final report after it.
2. On green, the workflow's own scribe has already written the Progress section. The main session spot-checks it against `results` instead of writing it.
3. If `status` is `blocked`:
   - The run finished every step that did not wait on a stopped one. It returns:
     - `blocked`: the steps that failed or were lost;
     - `red`: steps whose files still failed a wave check after repair;
     - `skipped`: the steps behind either;
     - the final gate's `verdict`.
   - Fix the plan for the blocked steps and the code for the red ones, then regenerate the script.
   - Run it again with `args: { completed: <the returned results> }` and no `resumeFromRunId`.

   If `status` is `red`, fix what remains in the main session or re-plan. Read the returned `acceptance` report even on green.
4. On green, run `/simplify`, then the two review passes of `.claude/REVIEW-RISKS.md`:
   - Pass 1 is `/code-review` at medium effort, delegated to a `model: sonnet` general-purpose agent.
   - Pass 2 is one agent per risk category with changed files. Most files fall under "JavaScript and Lean disagreeing" and "The value boundary".
5. Run `node examples/golden/replay/report.ts`. Then show the developer the `c204` row and any other differences to approve or reject in `approved.json`.
6. Run `node examples/golden/cost/measure.ts`. Write the phase 1 cost report next to this plan as `roadmap/zodac-1b-drt-acceptance.cost.md`, covering:
   - the measured numbers;
   - how often the tactic broke (the refactor check is the data point);
   - the friction of bigint and the subset seen in the fixtures;
   - the cost per property of running governance by hand once.
7. Record every decision an agent reports with `pnpm decision add`.
8. Emit the **Final report** as the turn's closing message. Never `git add` or `git commit`.

## Progress

---
**Progress Update - Step s1** (2026-12-14)

✅ Completed
- The frontend emits AST JSON version 2: a `let` carries `type`, a `record` carries its type name, keys in schema order. Changed `packages/frontend/src/{ast,functions,expressions,compile}.ts`.
- Tests: `tests/compile.test.ts` and `tests/subset.test.ts` updated, 2 new tests in `compile.test.ts` (annotated `const x: Totals` keeps `{kind:'record',name:'Totals'}`; unannotated `const n = a + b` gets `{kind:'int'}`). 6 tests added or updated. `make step-test`: 2 files, 53 passed. First run with the tests changed and the source not yet changed: 7 failed, 46 passed. `make step-check`: format, lint, types and words pass.
- The golden test now passes byte for byte against `lean/Golden/Purchase.ast.json`, which was not edited.

📝 Important notes:
- No deviations to the code. `tests/compile.test.ts` gained a local `bodyOf` helper that writes the source to a temp directory, copying `compileSource` in `subset.test.ts`.

🔍 Considerations for next steps:
- Version 1 ASTs are no longer produced.
---

---
**Progress Update - Step s2** (2026-12-14)

✅ Completed
- Lean reads AST version 2: `Ast.Expr` with typed `let_` and named `record`, `Expr.erase`, `Function.toFunDecl` using `body.erase`. The translator renders typed lets, record ascription per the render rules, and `@[translation_def]`. Changed `lean/Ast/{Json,Tests}.lean`, `lean/Translate/{Render,Tests}.lean`, `lean/StatementCheck/Tests.lean`. 13 tests added or updated.
- `make step-test`: Ast.Tests, Translate.Tests and StatementCheck.Tests pass. `make step-check`: lean build (5 modules), no `sorry`, words pass.
- The checker sees the same expression as before; the Translate.Tests round trip compares `Purchase.lean` and `Purchase/Equiv.lean` byte for byte. Version 1 and 3 are rejected, and a let or record without a type fails with `property not found: type`.

📝 Important notes:
- `Expr.erase` needs two helpers in the same mutual block, `Expr.eraseFields` and `Expr.eraseArgs`. `callees` and `term` stay on `Semantics.Expr` and are fed `f.body.erase`.
- `Ast.Tests` `withBody` now uses version 2; new negative decode checks were added.
- Not checked: other modules that may use `Ast.Function.body`, `exprFromJson?`, `inline` or `statement` with the old `Semantics.Expr` type (the search command was outside the agent's allowance). `StatementCheck/Check.lean` uses only `toFunDecl`.
- Uncovered: the decoder does not check that a record type name is declared or that a let type matches its value (both are erased before the checker, so neither can cause a false proven; a wrong name fails the generated file's Lean build). A fold body that is an `if` with record branches is not ascribed, per the rules, and would fail at build time.

🔍 Considerations for next steps:
- None beyond the above.
---

---
**Progress Update - Step s3** (2026-12-14)

✅ Completed
- `packages/codec/src/index.ts`: the canonical value codec (`Value`, `CodecError`, `toJson`, `fromJson`, `encode`, `decode`), and `packages/codec/tests/codec.test.ts`. 49 tests. `make step-test`: 1 file, 49 passed. `make step-check`: format, lint, types, words pass.
- Every `valid` vector in `vectors.json` round-trips to its canonical text, every `invalid` one throws `CodecError`, error paths are checked, and `__proto__` decodes as an own data field.

📝 Important notes:
- Additions that only reject input or name it more clearly: `toJson` throws on a cycle; symbol keys and getters throw; sparse-array holes throw; boxed bigint and class instances throw; `fromJson` throws on a raw bigint and non-plain objects; an invalid key is reported at the parent path with the key quoted.
- Two fixes for step-check: a sparse-array literal in the test and a banned word in a comment.
- Not covered: very deep nesting (throws `RangeError`, not `CodecError`); duplicate keys in the JSON text (`JSON.parse` keeps the last, and the Lean codec may disagree; this needs a decision and possibly a new vector, and the agent could not edit `vectors.json`); Proxies whose traps lie about their keys.

🔍 Considerations for next steps:
- The duplicate-key behaviour of the two codecs should be settled.
---

---
**Progress Update - Step s4** (2026-12-14)

✅ Completed
- `lean/Codec/Value.lean` and `lean/Codec/Tests.lean`; `Codec` library registered in `lean/lakefile.toml`. 4 tests. `make step-test`: Codec.Tests passes. `make step-check`: lean build (2 modules), no `sorry`, words pass.
- All 9 valid and 15 invalid shared vectors checked. A temporary change that accepted `-0` broke the build with `Codec.Tests: invalid vector {"$bigint":"-0"} parsed`; it was reverted and both commands re-run and passed.

📝 Important notes:
- The plan says a decoded record keeps the object's key order. On this toolchain (v4.36.0) `Lean.Json` stores objects in a sorted `Std.TreeMap.Raw`, so a decoded record's fields come out sorted. `render` sorts keys anyway, so the canonical text is unaffected.
- `Std.TreeMap.Raw.fold` is not available with only `import Lean`, so `kvs.toList` is used; imports are exactly `Lean` and `Semantics.Core`.
- `toJson` and `fromJson` are `partial def`, as in `lean/Ast/Json.lean`, so nothing can be proved about them.
- Not covered: duplicate keys in input JSON (believed last-wins as in JavaScript, not confirmed), very deep nesting, non-ASCII field names on the render side.

🔍 Considerations for next steps:
- See the duplicate-key note under s3.
---

---
**Progress Update - Step s5** (2026-12-14)

✅ Completed
- `packages/lint/src/plugin.mjs`, `plugin.d.mts` and `tests/plugin.test.ts`: the subset lint plugin for oxlint and ESLint. 4 tests. `make step-test`: 4 passed. `make step-check`: format, lint, types, words pass.
- ESLint and oxlint give the same `line:column rule message` list for a sample with one violation per rule, built from `DIAGNOSTICS`. The golden `purchase.theorem.ts` gives no report in either. `recommended` turns every rule on as `error`.

📝 Important notes:
- The `ESLint` constructor also gets `cwd: dirname(file)`; without it ESLint 10 returns "File ignored because outside of base path."
- oxlint diagnostics are sorted by line and column before comparison; both linters already reported matching 1-based columns.
- For an optional parameter the reported node is the Identifier, whose source text includes the annotation (`b?: bigint`).
- `plugin.d.mts` types the default export as `ESLint.Plugin`.
- The first test run happened after the plugin was written, so failing-test-first was not followed.

🔍 Considerations for next steps:
- oxlint's JS plugins are alpha; the plugin test runs both linters to catch a break.
---

---
**Progress Update - Step s6** (2026-12-14)

✅ Completed
- `examples/golden/replay/{convert,replay,report}.ts`, `approved.json` (`{ "approved": [] }`) and `examples/golden/tests/replay.test.ts`. 5 tests, which first failed because the modules did not exist. `make step-test`: 5 passed. `make step-check`: format, lint, types, words pass.

📝 Important notes:
- `report.ts` prints its summary with `process.stdout.write`, not `console.log`, because oxlint `no-console` warned and new code adds no warnings. The text is still `<n> differences, <m> not approved`.
- `RecordedCase` reuses `LegacyLimits`, `LegacyTotals` and `LegacyRequest` from `legacy.ts` as type-only imports; `legacy.ts` was not edited.
- As a script, `report.ts` compares `import.meta.url` with `process.argv[1]` and sets `process.exitCode` to 1 when any difference is not approved.
- The report script was not run from the command line (only `make step-test` and `make step-check` were allowed); only `renderReport` is tested.
- `step-check` reformatted `replay.ts` in place (joined the unapproved signature onto one line).

🔍 Considerations for next steps:
- The `c204` difference waits for the developer's approval in `approved.json`.
---

---
**Progress Update - Step s7** (2026-12-14)

✅ Completed
- `lean/Drt/Eval.lean`, `Main.lean`, `Tests.lean`; `Drt` library and `drt-eval` executable registered in `lean/lakefile.toml`. 22 tests. `make step-test`: Drt.Tests passes. `make step-check`: lean build (3 modules), no `sorry`, words pass.
- `Drt.table m` folds `Semantics.extend` over `m.functions` in source order from `Semantics.noCalls`. The decideRequest reply matches the exact expected bytes; decideMonth tests only pass if decideRequest is in the table first. Eval's and the codec's messages pass through unchanged.

📝 Important notes:
- Choices the plan did not settle: extra request keys are rejected (`bad request: expected only the keys function and args`); `args` not an array gives a `bad request` message while an invalid codec argument gives the codec's own message; a wrong argument count prints `usage: drt-eval <ast.json>` then `drt-eval: expected exactly one argument` to stderr and exits 2; lines are passed as read (Lean 4.36 has no `String.trimRight`), whitespace-only lines are skipped.
- A first test draft expected 20000 + 90000 to escalate, but it is over the hard limit; replaced with checks at the exact limits (5000 approves, 5001 escalates, 80000 escalates, 80001 rejects).
- Not covered: the executable itself has no automated test (argument handling, exit codes, flushing, end-of-input are checked only by the build); duplicate JSON keys collapse in Lean's parser; a function returning a boolean has no fixture.

🔍 Considerations for next steps:
- The DRT loop steps drive the executable and test it.
---

---
**Progress Update - Step s8** (2026-12-14)

✅ Completed
- `packages/drt`: `protocol.ts`, `node-runner.ts`, `run-node.ts`, `compare.ts`, `arbitrary.ts`, `regressions.ts`, `index.ts`, five test files, and the `typecheck` script in `package.json`. 61 tests. `make step-test`: 5 files, 61 passed. `make step-check`: format, lint, types, words pass (the first run failed only on the word "silently" in a comment, reworded).
- `decideRequest` returns the exact canonical Totals strings on `node` and `node22`, including a 2^70 value. Unknown function, non-function export, inherited name, throwing export and unencodable result give error outcomes. A module that cannot import, or that writes an extra stdout line, makes `runNode` reject.

📝 Important notes:
- `compare()` throws with fewer than two sides, or when a side's outcome count differs from the call count, so an empty list cannot read as agreement.
- `run-node.ts` also exports `type NodeRun`, re-exported from `index.ts`; `index.ts` does not re-export `node-runner.ts`, which runs when imported.
- `loadRegressions` rejects malformed files rather than ignoring bad parts, so `saveRegressions` cannot overwrite them.
- A non-Error thrown value is reported as `non-error thrown: <String(value)>`.
- `run-node.test.ts` does not use the plan's saved example; it uses limits {100, 500}, totals {10, 0, 0}, request {1, 50} plus a 2^70 amount (acceptance note). The saved example is checked on the Lean side and across both Node binaries in `e2e.test.ts`.

🔍 Considerations for next steps:
- None beyond the above.
---

---
**Progress Update - Step s9** (2026-12-14)

✅ Completed
- `packages/drt/src/run-lean.ts` and `e2e.ts`, `index.ts` exports, `tests/run-lean.test.ts` and `tests/e2e.test.ts`. 8 tests. `make step-test`: 2 files, 8 passed (it first failed with "Cannot find module"). `make step-check`: format, lint, types, words pass.
- Golden example with runs 100 and seed 1 on node and node22 gives `{seed 1, cases 200, perFunction {decideRequest 100, decideMonth 100}, disagreements []}`. With the first `add` in decideRequest changed to `sub`, the run disagrees; the saved regression keys equal the disagreement keys, and a runs-0 replay disagrees again on every saved case.

📝 Important notes:
- `run-lean.ts` exports `LeanRun`, re-exported from `index.ts`.
- `perFunction` starts every module function at 0; a regression case for a function not in the module is counted under its own name.
- The regression file is written only when there is at least one disagreement.
- `readModule` only checks that `types` and `functions` are arrays before casting to `AstModule`; drt-eval parses the same file and exits non-zero on a malformed one.
- Not covered: a Lean build failure inside `lake exe`; build output on stdout from a stale build (it would be rejected by the reply-count or parse check); duplicate names in `nodes`; a malformed AST beyond the shape check.
- A run with 0 cases is reported plainly, not treated as a pass; whether it should fail belongs to the CLI.

🔍 Considerations for next steps:
- None beyond the above.
---

---
**Progress Update - Step s10** (2026-12-14)

✅ Completed
- `packages/drt/src/generate.ts`, `print-js.ts`, `tests/generate.test.ts`, `tests/print-js.test.ts`. 14 tests. `make step-test`: 2 files, 14 passed. `make step-check`: format (reformatted `generate.ts`), lint, types, words pass.
- Generated programs are checked by an own type checker over 400 sampled programs (scoping, int operands, record field order, calls to earlier functions, folds, depth at most 4). Raising `MAX_DEPTH` to 5 made the test fail, then it was set back to 4. The printed JS runs a non-commutative fold left to right ([1,2,3] gives 27), and 60 printed programs import and return bigints or records.
- The printer throws on non-canonical literals, non-identifier names (including `__proto__`), unknown kinds and unknown or inherited operators.

📝 Important notes:
- Names `p<i>_T<j>` and `p<i>_f<j>` contain `_`, which the schema's name rule `/^[A-Za-z][A-Za-z0-9]*$/` does not allow. The plan was followed, so the printer accepts `_` after the first letter. The agent could not read `lean/Ast/Json.lean` to confirm the Lean reader accepts these names.
- Depth counts the root as level 1.
- Binder names are unique per function: params `a0..a2`, then `v<k>`, `acc<k>`, `item<k>` from one counter.
- Literals mix [-1000, 1000] with ±2^70. Generation uses `fc.sample(fc.gen(), { numRuns: programs, seed })`. `programs: 0` returns an empty module.
- A zero-field record literal would print `({  })`; the generator never produces one and no test covers it.
- `index.ts` was not touched. Not covered: division and modulo (not in the subset); extra or missing record keys in the printer's input.

🔍 Considerations for next steps:
- The semantics loop (s11) ran with these names and agreed.
---

---
**Progress Update - Step s11** (2026-12-14)

✅ Completed
- `packages/drt/src/semantics.ts` and `tests/semantics.test.ts`. 2 tests. `make step-test`: 2 passed (about 0.7 s). `make step-check`: format (reformatted the test), lint, types, words pass.
- With 200 programs, runs 20, seed 1, on node and node22, `disagreements` is `[]`. `cases` equals the module's function count times 20; `coverage` equals `coverage(module)` for the same seed with no zero entry for any of the 10 expression kinds or 9 bin/cmp operators.

📝 Important notes:
- Exported a named `SemanticsOptions` type.
- The AST file is named `programs.ast.json`.
- The temporary directory is deleted when `runSemantics` returns or throws. To reproduce a disagreement, run `sampleProgramModule` with the same seed.
- The agent did not look at how drt-eval reaches its speed (about 8000 calls in 0.7 s).
- Not covered by a dedicated test: `programs: 0` (vacuous), negative or non-integer `programs` (RangeError), empty `nodes` (compare throws), division and modulo.

🔍 Considerations for next steps:
- None.
---

---
**Progress Update - Step s12** (2026-12-14)

✅ Completed
- `zodac drt`: `packages/cli/src/drt.ts`, `args.ts` and `main.ts` changes, `tests/drt.test.ts`, `tests/cli.test.ts`. 13 tests. `make step-test`: 2 files, 34 passed (before the implementation, the drt module was missing and 5 tests in `cli.test.ts` failed). `make step-check`: format, lint, types, words pass.

📝 Important notes:
- `compare.ts` was not on the read list, so drt.ts destructures `{ function, args, ...sides }` and prints every remaining field. Because `Disagreement` nests outcomes under `outcomes`, each line prints as `<fn>(<args>): outcomes {...}`, one JSON object, not one entry per side (acceptance note: every side's outcome is present, no test covers this path).
- `@zodac/drt` is imported lazily like the frontend; `packages/cli/package.json` was not read, but type-check and the end-to-end test resolve it.
- Compile and verify still accept `--runs` and `--seed` without complaining.
- The drt end-to-end test passed in about 3 seconds, likely because the Lean build was cached.

🔍 Considerations for next steps:
- The disagreement line format could print one entry per side.
---

---
**Progress Update - Step s13** (2026-12-14)

✅ Completed
- `examples/golden/fixtures/refactored.theorem.ts`, `lean/Acceptance/Refactored.ast.json`, `Refactored.lean`, `Refactored/Equiv.lean`, `Refactored/Properties.lean`, `lean/Acceptance/Tests.lean`, `examples/golden/tests/refactored.test.ts`; `lean/lakefile.toml` and `examples/golden/tsconfig.json` edited. 4 tests. `make step-test`: refactored.test.ts and Acceptance.Tests pass. `make step-check`: format, lint, types, lean build (4 modules), no `sorry`, words pass.
- `compileFile` of the fixture equals `Refactored.ast.json`; `renderDefs` and `renderEquiv` equal the two committed files; `checkModule` reports `committedSpend`, `decideRequest` and `decideMonth` as proven; `Properties.lean` equals Golden's after renaming import, namespace and end lines, and builds with no proof edits. No skip lemmas are needed.

📝 Important notes:
- The agent read `examples/golden/package.json` (not listed) to find the frontend import name `@zodac/frontend`; it did not edit it.
- The fixture keeps the multi-line `committedSpend` layout of `purchase.theorem.ts`, not the single line written in the task; the AST does not depend on layout.
- The AST JSON and generated Lean were written by hand from the schema and render rules; both pass the exact-match checks. `lean/Acceptance.lean` was left unchanged.

🔍 Considerations for next steps:
- None.
---

---
**Progress Update - Step s14** (2026-12-14)

✅ Completed
- `examples/golden/fixtures/{subtraction,subtraction-mutant,wrong-tier}.theorem.ts`, `examples/golden/tests/properties.ts` and `acceptance.test.ts`. 6 tests. `make step-test`: 6 passed (1.33 s). `make step-check`: format, lint, types, words pass.

📝 Important notes:
- The agent read the first 40 lines of `packages/frontend/src/compile.ts` (outside the list) for the `compileFile(file, { sourceRoot })` signature; the test passes the golden directory as `sourceRoot`.
- The AST mutation in check 1 walks decideRequest's AST in key order and changes the first string value `sub` to `add`, because `ast.ts` was not on the read list. The test checks that the change happened, that Node escalates the saved example, and that the encoded example is among the disagreements.
- An empty regression file makes `loadRegressions` throw, so the test writes the example with `saveRegressions` to a fresh temp path. Compiled ASTs for checks 1 and 2 go to temp files.
- Every `runEndToEnd` call uses nodes `['node']` and seed 1.
- `properties.ts` exports `exactTiersAt(decideRequest)`, `exactTiers`, `conservation` and the arbitraries (bigints 0n to 200000n, at most 20 requests per month).
- The whole suite ran in 1.33 s, so the lake builds were already cached; no cold-build timing seen.

🔍 Considerations for next steps:
- None.
---

---
**Progress Update - Step s15** (2026-12-14)

✅ Completed
- `examples/golden/cost/measure.ts`, `examples/golden/tests/measure.test.ts`, and `"cost"` in `examples/golden/tsconfig.json`. 6 tests (it first failed with "Cannot find module '../cost/measure.ts'"). `make step-test`: 6 passed. `make step-check`: format, lint, types, words pass.

📝 Important notes:
- `runSemantics` is imported from `@zodac/drt/semantics`, since the package index does not export it.
- The Node source for `runEndToEnd` is `examples/golden/src/purchase.theorem.ts` and the AST file is `lean/Golden/Purchase.ast.json`.
- The script itself was not run (it runs Lean for minutes and is left to the main session); its paths and `lake env lean` calls are untested.
- Output shape: `proofSize` and `proofTime` keyed by Lean path relative to `lean/`; `drt` has `cases`, `ms`, `casesPerSecond`, `disagreements`; `semantics` has `cases`, `ms`, `disagreements`, `coverage`; `replay` has `cases`, `differences`, `notApproved`.
- `median([])` throws. `countTheorems` counts only lines starting with `theorem` after any number of `@[...]` attributes; indented, `private` and commented-out theorems are not counted.

🔍 Considerations for next steps:
- Run `node examples/golden/cost/measure.ts` in the main session and write the cost report.
---

---
**Progress Update - Run (all steps)** (2026-12-14)

✅ Completed
- Gate verdict: green, no failures. The wave and step checks listed above each ran `make step-test` and `make step-check` for their files, and all passed. No repair round is recorded in the results.
- All 15 steps (s1 to s15) finished with status done.

📝 Important notes:
- The gate listed unexpected files, which are the plan-time files and the plan and workflow script themselves: `examples/golden/package.json`, `lean/Golden/Purchase.ast.json`, `lean/Golden/Purchase.lean`, `lean/Golden/Purchase/Properties.lean`, `lean/Semantics/Attr.lean`, `packages/cli/package.json`, `pnpm-lock.yaml`, `roadmap/decision-log.csv`, the feature-prep document, the AST schema and render-rules docs, the workflow script, this plan, `lean/Acceptance.lean`, `lean/Codec.lean`, `lean/Drt.lean`, and the non-listed files in `packages/codec/`, `packages/lint/` and `packages/drt/` (such as `package.json` and `tsconfig.json`).
- Acceptance report status: gaps, with three findings, all graded note and declared here as deviations:
  - s12: `drt.ts` prints each disagreement as `<fn>(<args>): outcomes {...}`, one JSON object with all sides' outcomes, rather than one entry per side. No test covers the disagreement output path.
  - s8: `run-node.test.ts` runs decideRequest on both binaries with limits {100, 500}, totals {10, 0, 0}, request {1, 50} and a 2^70 amount, not the plan's saved example. The saved example is checked in `run-lean.test.ts`, `Drt/Tests.lean` and `e2e.test.ts`.
  - s4: `Codec.fromJson` builds records from `kvs.toList`, so on this toolchain a decoded record's fields come out in sorted key order, not source order. The canonical text is unaffected.

🔍 Considerations for next steps:
- Open items from the runbook: run `node examples/golden/replay/report.ts` and approve or reject `c204`; run `node examples/golden/cost/measure.ts` and write `roadmap/zodac-1b-drt-acceptance.cost.md`; settle duplicate-key behaviour across the two codecs; record agent-reported decisions with `pnpm decision add`.
---
