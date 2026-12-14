export const meta = {
  name: 'zodac-1b-drt-acceptance',
  description: 'Execute roadmap/zodac-1b-drt-acceptance.md: 5 waves, gate, acceptance, one repair round',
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

// Generated from roadmap/zodac-1b-drt-acceptance.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-1b-drt-acceptance.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [],
    "goal": "Make packages/frontend emit AST JSON version 2 exactly as roadmap/zodac-1a-trust-chain.ast-schema.md specifies: a `let` carries `type`, the type of its value, and a `record` carries `type`, the record type's name. lean/Golden/Purchase.ast.json is the agreed target, already at version 2: do not edit it. In src/ast.ts: `AstModule.version` becomes the literal type `2`; the `let` variant becomes `{ kind: 'let'; name: string; type: AstType; value: AstExpr; body: AstExpr }` and the `record` variant `{ kind: 'record'; type: string; fields: ... }`, all readonly, with the keys declared in exactly that order because the JSON is written with `JSON.stringify` and the golden test compares text. In src/functions.ts `compileConst` returns `{ kind: 'let', name, type, value: value.expr, body }`, where `type` is the variable it already computes (the annotation when there is one, otherwise the value's type). In src/expressions.ts `compileRecord` returns `{ kind: 'record', type: decl.name, fields }`; the record's name already comes from `ctx.checked.recordAlias(node)`, so no new type query is needed. In src/compile.ts the module is written with `version: 2`. Tests: tests/compile.test.ts's golden test must pass unchanged, byte for byte; update the subset-tour expectation there (the record body of `negate` gains `type: 'Point'`) and the expectations in tests/subset.test.ts that spell out a `record` or `let` node (around lines 182, 193 and 238). Add to tests/compile.test.ts: a `const x: Totals = ...` keeps the annotated record type on its let, and an unannotated `const n = a + b` gets `{ kind: 'int' }`.",
    "files": {
      "modify": [
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/compile.ts",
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
        "lean/Golden/Purchase.ast.json",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/subset.test.ts"
      ],
      "patterns": "The golden test in tests/compile.test.ts is the reference: the emitted text must equal the checked-in AST JSON."
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "complex",
    "class": "repair",
    "dependsOn": [],
    "goal": "Move the Lean side to AST JSON version 2 (roadmap/zodac-1a-trust-chain.ast-schema.md) and the version 2 render rules (roadmap/zodac-1a-trust-chain.render-rules.md): typed lets, record ascription exactly where the rules say, and `@[translation_def]` on every generated definition. The agreed targets are lean/Golden/Purchase.ast.json, lean/Golden/Purchase.lean and lean/Golden/Purchase/Equiv.lean: they build, and the translator must reproduce the two Lean files byte for byte from the AST. Do not edit them, lean/Semantics/*, or lean/StatementCheck/Check.lean. In lean/Ast/Json.lean, namespace Ast: add `inductive Expr` with the constructors of `Semantics.Expr` in the same order and with the same names and argument order, except `let_ (x : String) (type : Ty) (v body : Expr)` and `record (type : String) (fields : List (String × Expr))`, deriving `Repr, Inhabited`; add `Expr.erase : Expr → Semantics.Expr`, which drops the two type annotations and keeps everything else; `Function.body` becomes `Expr`; `Function.toFunDecl` becomes `⟨f.name, f.params.map (·.name), f.body.erase⟩`, so the statement checker, which reads only `toFunDecl`, is unchanged. Decoding: `let` reads `type` with `Ty.fromJson?`, `record` reads `type` as a string; `Module.fromJson?` accepts only version 2 and gives `unsupported AST version <n>` otherwise. Update the module doc comment to say version 2. lean/Ast/Tests.lean: the golden checks keep comparing `toFunDecl` with `Golden.Purchase.decideRequest_ast` and `decideMonth_ast`; the version error check now feeds version 1; add checks that the golden decideRequest body starts with `.let_ \"committed\" .int` and that its record literals carry `\"Totals\"`. lean/Translate/Render.lean renders from `Ast.Expr`: statement-position and inline lets with their type as the render rules write them (`let x : T := v`, `(let x : T := v; b)`), a record literal ascribed `({ ... } : T)` exactly when it is a fold's `init`, a fold's `body` or a field's record and bare everywhere else, and each translated definition prefixed `@[translation_def] ` (never `f_ast`, `table_f` or an encoder). The AST term inside `f_ast` is rendered from `body.erase`, so its text does not change. lean/Translate/Tests.lean: keep the golden round trip against both target files; move the inline test bodies to `Ast.Expr` (lets need a `Ty`, records a type name); update the expected strings for typed lets (for example `(let z : Int := y; z)`); add tests for an ascribed record as a fold init, as a fold body and as a field's record, a bare record as an `if` branch and as a call argument, and a definition line starting `@[translation_def] def`. lean/StatementCheck/Tests.lean: only the patterns that match a three-argument `.let_` change (the `withSub` helper and the check near line 98) to the four-argument form; every verdict expectation stays as it is.",
    "files": {
      "modify": [
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/StatementCheck/Tests.lean"
      ]
    },
    "tests": [
      "lean/Ast/Tests.lean",
      "lean/Translate/Tests.lean",
      "lean/StatementCheck/Tests.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "roadmap/zodac-1a-trust-chain.render-rules.md",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/StatementCheck/Check.lean",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Attr.lean",
        "lean/Golden/Purchase.ast.json",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean"
      ],
      "patterns": "lean/Golden/Purchase.lean shows typed lets and the attribute as the translator must write them; the render rules give the exact text for every construct."
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Create packages/codec/src/index.ts, the one canonical JSON encoding of runtime values that both DRT loops compare through, and packages/codec/tests/codec.test.ts. Exports: `type Value = bigint | readonly Value[] | { readonly [field: string]: Value }`; `class CodecError extends Error`; `toJson(value: Value): unknown`; `fromJson(json: unknown): Value`; `encode(value: Value): string`, which is `JSON.stringify(toJson(value))`; `decode(text: string): Value`, which parses and calls `fromJson`, turning a JSON syntax error into a `CodecError`. toJson: a bigint becomes `{ \"$bigint\": \"<decimal>\" }`; an array keeps its order; a plain object (prototype `Object.prototype` or `null`) becomes an object whose keys are sorted with the default `Array.prototype.sort` and each match `/^[A-Za-z_][A-Za-z0-9_]*$/`. Anything else (number, string, boolean, null, undefined, function, symbol, a class instance, an invalid key) throws `CodecError` with a message `<path>: <what was found>`, where the path is `$` for the root, `$.field` for a field and `$[i]` for an element. fromJson accepts exactly: an object whose only key is `$bigint` with a string matching `/^-?(0|[1-9][0-9]*)$/` other than `-0`, giving a bigint; an array, decoding each element; any other object whose keys all match the identifier pattern above, giving a plain object with its keys in sorted order. Everything else throws `CodecError` with the same path form. Tests: read packages/codec/tests/vectors.json (the contract shared with the Lean codec; do not edit it): for every `valid` entry `encode(decode(input))` equals `canonical` and `encode(decode(canonical))` equals `canonical`; for every `invalid` entry `decode` throws `CodecError`. Also: `encode({ b: 1n, a: [2n] })` is `{\"a\":[{\"$bigint\":\"2\"}],\"b\":{\"$bigint\":\"1\"}}`; `encode(1 as never)` throws a message starting `$:`; `encode({ x: undefined } as never)` throws a message starting `$.x:`; and a hand-written list of nested values round-trips through `decode(encode(v))` with `toStrictEqual`. The package has no fast-check dependency, so write no property test here.",
    "files": {
      "create": [
        "packages/codec/src/index.ts",
        "packages/codec/tests/codec.test.ts"
      ]
    },
    "tests": [
      "packages/codec/tests/codec.test.ts"
    ],
    "context": {
      "read": [
        "packages/codec/tests/vectors.json",
        "packages/codec/package.json",
        "packages/codec/tsconfig.json"
      ],
      "patterns": "The vectors file is the contract: the Lean codec in a sibling step reads the same file."
    }
  },
  {
    "id": "s4",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Create lean/Codec/Value.lean and lean/Codec/Tests.lean, the Lean half of the canonical value encoding, and register the library. lean/lakefile.toml: add a `[[lean_lib]]` named `Codec` with `globs = [\"Codec.*\"]` and the comment `# Runtime values to and from the canonical JSON the DRT loops compare: {\"$bigint\": \"...\"}.`, placed after the Golden library, and add `\"Codec\"` to `defaultTargets` after `\"Golden\"`. lean/Codec.lean already exists as a comment-only root: leave it. Codec/Value.lean imports `Lean` and `Semantics.Core` and, in `namespace Codec`, defines `toJson : Semantics.Value → Except String Lean.Json`, `fromJson : Lean.Json → Except String Semantics.Value`, `render (v : Semantics.Value) : Except String String := (toJson v).map Lean.Json.compress` and `parse (s : String) : Except String Semantics.Value`, which is `Lean.Json.parse` then `fromJson`. toJson: `.int n` becomes the object with the single key `$bigint` and the decimal string of `n`; `.array` keeps its order; `.record` becomes an object (`Json.compress` sorts the keys, which a plan-time check confirmed matches the TypeScript codec on every vector); a field name that does not match the identifier rule `[A-Za-z_][A-Za-z0-9_]*` or appears twice is an error; `.bool` is an error, because booleans are not runtime values in phase 1. fromJson mirrors the TypeScript codec exactly: an object with only `$bigint` whose string is a canonical integer (no leading zeros, no `-0`, at least one digit) becomes `.int`; an array becomes `.array`; any other object whose keys all match the identifier rule becomes `.record` with its fields in the object's key order; numbers, strings, booleans, null and a `$bigint` object with other keys are errors. Codec/Tests.lean imports `Codec.Value` and fails the build unless every check holds, as `#eval` IO actions that throw `IO.userError` on a mismatch (`lake build` runs in lean/, so the shared file is `../packages/codec/tests/vectors.json`; do not edit it): every `valid` input parses and renders to its `canonical` text, every `invalid` input fails to parse, `render (.bool true)` fails, and `render (.record [(\"b\", .int 1), (\"a\", .int 2)])` is `{\"a\":{\"$bigint\":\"2\"},\"b\":{\"$bigint\":\"1\"}}`.",
    "files": {
      "create": [
        "lean/Codec/Value.lean",
        "lean/Codec/Tests.lean"
      ],
      "modify": [
        "lean/lakefile.toml"
      ]
    },
    "tests": [
      "lean/Codec/Tests.lean"
    ],
    "context": {
      "read": [
        "packages/codec/tests/vectors.json",
        "lean/lakefile.toml",
        "lean/Codec.lean",
        "lean/Semantics/Core.lean",
        "lean/Ast/Json.lean",
        "lean/Ast/Tests.lean"
      ],
      "patterns": "lean/Ast/Json.lean parses canonical integers the same way (its parseInt is private: write your own); lean/Ast/Tests.lean shows the #eval check style and reading a file relative to lean/."
    }
  },
  {
    "id": "s5",
    "wave": 1,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [],
    "goal": "Create the subset lint plugin in packages/lint: one plain ES module that oxlint loads as a JS plugin and ESLint loads as a plugin, giving fast feedback in theorem files with the same codes, reasons and rewrites as the frontend. packages/lint/src/plugin.mjs default-exports `{ meta: { name: 'subset' }, rules }` and also exports `recommended`, an object mapping every rule id (`subset/<rule>`) to `'error'`. Each rule uses only syntax (custom oxlint rules cannot use TypeScript types) and reports `<code> <construct>: <reason> Rewrite: <rewrite>`, the `formatDiagnostic` text without the location, with the reason and rewrite copied from `DIAGNOSTICS` in packages/frontend/src/diagnostics.ts. Rules: `no-let` S102 (a `let` or `var` declaration); `no-loops` S103 (for, for-in, for-of, while, do-while); `no-throw` S104 (throw, try); `no-absent` S105 (a `null` literal, the identifier `undefined` read as a value, optional chaining, an optional property or parameter); `no-loose-equality` S107 (`==`, `!=`); `no-assignment` S109 (assignment expressions and `++`/`--`); `no-division` S110 (binary `/` and `%`); `no-number` S101 (a numeric literal); `no-string` S115 (a string or template literal, except an import or export source); `no-boolean` S117 (`true`, `false`, `&&`, `||`, `!`); `no-imports` S113 (import declarations and re-exports from a module). The construct text is the node's source text cut to 40 characters. packages/lint/src/plugin.d.mts declares the module's two exports so the TypeScript tests import it under strict mode. packages/lint/tests/plugin.test.ts writes a sample theorem file with one violation of each rule into a temporary directory and lints it twice: with ESLint 10 through its `ESLint` class (`overrideConfigFile: true`, `overrideConfig: [{ files: ['**/*.theorem.ts'], languageOptions: { parser }, plugins: { subset: plugin }, rules: recommended }]`, the parser from `@typescript-eslint/parser`), and with oxlint by spawning `<repo>/node_modules/.bin/oxlint -c <temp .oxlintrc.json> --format json <file>`, where the config is `{ \"plugins\": [], \"categories\": { \"correctness\": \"off\" }, \"jsPlugins\": [<absolute path of plugin.mjs>], \"rules\": recommended }`. oxlint prints `{ \"diagnostics\": [{ \"message\", \"code\": \"subset(no-let)\", \"labels\": [{ \"span\": { \"line\", \"column\" } }] }] }` and exits 1 when it reports anything (checked at plan time). Assert both linters report the same list of `line:column rule message` in source order, equal to the list the test expects; that examples/golden/src/purchase.theorem.ts gives no report in either; and that every rule's reason and rewrite equal `DIAGNOSTICS` (import it by relative path from `../../frontend/src/diagnostics.ts`, since the lint package does not depend on the frontend).",
    "files": {
      "create": [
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
        "packages/lint/package.json",
        "packages/lint/tsconfig.json",
        "packages/frontend/src/diagnostics.ts",
        "examples/golden/src/purchase.theorem.ts",
        "roadmap/zodac-1a-trust-chain.diagnostics.md"
      ],
      "patterns": "diagnostics.ts holds the reason and rewrite for every code; the diagnostics doc says which constructs each code covers."
    }
  },
  {
    "id": "s6",
    "wave": 1,
    "complexity": "standard",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Create the replay that compares the port (examples/golden/src/purchase.theorem.ts) with the outputs the old floating-point implementation recorded, and the report the developer reads to approve differences. examples/golden/replay/legacy.ts and recorded.json were written at plan time: legacy.ts is the old implementation in dollars, and recorded.json holds 204 cases `{ id, limits, start, requests, output }` in dollars from it. Do not edit either. examples/golden/replay/convert.ts exports `toCents(dollars: number): bigint`, which throws `Error('<dollars> has more than 2 decimals')` when `Math.abs(dollars * 100 - Math.round(dollars * 100)) > 1e-6` (excess precision is rejected, never truncated) and otherwise returns `BigInt(Math.round(dollars * 100))`; `fromCents(cents: bigint): number`, which is `Number(cents) / 100`; and `recordedCents(dollars: number): bigint`, which rounds to the nearest cent without the check, because a recorded output carries floating-point error the inputs do not. examples/golden/replay/replay.ts exports `type Port = { readonly decideMonth: typeof decideMonth; readonly toCents: (dollars: number) => bigint }`, `PORT: Port` (the real `decideMonth` with `toCents`), `type RecordedCase`, `type Difference = { readonly id: string; readonly expected: Totals; readonly actual: Totals }`, `loadRecorded(): readonly RecordedCase[]` (reads recorded.json beside it), `replay(cases, port): readonly Difference[]` (converts limits, start and each request amount with `port.toCents` and each request id with `BigInt`, runs `port.decideMonth`, and compares with the output through `recordedCents`), `loadApproved(): ReadonlyMap<string, string>` (id to reason, from approved.json beside it) and `unapproved(differences, approved)`. examples/golden/replay/approved.json is `{ \"approved\": [] }`, with entries `{ \"id\", \"reason\" }` the developer adds after reading the report. examples/golden/replay/report.ts exports `renderReport(input: { cases; differences; approved }): string`, a markdown table with one row per difference (id, the inputs in dollars, the recorded output, the port's output, and the approval reason or `not approved`), and when run as a script (`node examples/golden/replay/report.ts [--out <file>]`) writes that report to `examples/golden/replay/report.md` or `--out`, prints `<n> differences, <m> not approved`, and exits 1 when any difference is not approved. examples/golden/tests/replay.test.ts: replaying `PORT` over the recorded cases gives exactly the ids `['c204']` (checked at plan time: the old implementation's float sum reaches 1000.0000000000001 and rejects $0.20 that the cents port escalates); a port whose `toCents` rounds to whole dollars (`BigInt(Math.round(d)) * 100n`) gives at least one difference; `unapproved` drops an approved id; `toCents(1.005)` throws, `toCents(55.13)` is `5513n` and `toCents(0.1)` is `10n`; and `renderReport` contains a row for c204 marked `not approved`.",
    "files": {
      "create": [
        "examples/golden/replay/convert.ts",
        "examples/golden/replay/replay.ts",
        "examples/golden/replay/report.ts",
        "examples/golden/replay/approved.json",
        "examples/golden/tests/replay.test.ts"
      ]
    },
    "tests": [
      "examples/golden/tests/replay.test.ts"
    ],
    "context": {
      "read": [
        "examples/golden/replay/legacy.ts",
        "examples/golden/src/purchase.theorem.ts",
        "examples/golden/tests/purchase.test.ts",
        "examples/golden/tsconfig.json",
        "examples/golden/package.json"
      ],
      "patterns": "recorded.json is large: read only its first case to see the shape. tests/purchase.test.ts shows the test style."
    }
  },
  {
    "id": "s7",
    "wave": 2,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s2",
      "s4"
    ],
    "goal": "Create the Lean executable both DRT loops use as the Lean side: it loads an AST module and answers one call per input line by running `eval` through the same call table the equivalence theorems use. lean/lakefile.toml: add a `[[lean_lib]]` named `Drt` with `globs = [\"Drt.*\"]` and the comment `# Runs `eval` on AST JSON for the DRT loops.`, after the Codec library; add a `[[lean_exe]]` named `drt-eval` with `root = \"Drt.Main\"`; add `\"Drt\"` after `\"Codec\"` and `\"drt-eval\"` at the end of `defaultTargets`. lean/Drt.lean already exists as a comment-only root: leave it. lean/Drt/Eval.lean imports `Ast.Json` and `Codec.Value` and, in `namespace Drt`, defines `table (m : Ast.Module) : Semantics.Calls`, which folds `Semantics.extend` over `m.functions` in order starting from `Semantics.noCalls`, and `answer (m : Ast.Module) (line : String) : String`. A request line is a JSON object `{\"function\": <string>, \"args\": [<codec values>]}`; the reply is one line of `Json.compress`: `{\"ok\":<canonical value>}` when `table m` returns `.ok v` and `Codec.toJson v` succeeds, and `{\"error\":\"<message>\"}` otherwise, with eval's own message (for example `unknown function nope` or `arity`), the codec's message, or `bad request: <reason>` for a line that is not such an object. lean/Drt/Main.lean: `drt-eval <ast.json>` loads the module with `Ast.Module.load` (a load failure prints `drt-eval: <message>` to stderr and exits 2, and so does a wrong argument count, with a usage line), then reads stdin line by line until end of input, skips empty lines, writes one reply per request, flushes stdout after each, and exits 0. lean/Drt/Tests.lean checks `answer` on lean/Golden/Purchase.ast.json as `#eval` IO actions that throw on a mismatch: decideRequest with limits {autoApprove 25000, hard 100000}, totals {20000, 0, 0} and request {id 1, amount 4000} replies exactly `{\"ok\":{\"approved\":{\"$bigint\":\"24000\"},\"escalated\":{\"$bigint\":\"0\"},\"rejected\":{\"$bigint\":\"0\"}}}`; decideMonth from {20000, 0, 0} with two requests of 4000 replies approved 24000 and escalated 4000; function `nope` replies `{\"error\":\"unknown function nope\"}`; decideRequest with two arguments replies `{\"error\":\"arity\"}`; and the line `{\"function\": 3}` gives a reply starting `{\"error\":\"bad request:`.",
    "files": {
      "create": [
        "lean/Drt/Eval.lean",
        "lean/Drt/Main.lean",
        "lean/Drt/Tests.lean"
      ],
      "modify": [
        "lean/lakefile.toml"
      ]
    },
    "tests": [
      "lean/Drt/Tests.lean"
    ],
    "context": {
      "read": [
        "lean/lakefile.toml",
        "lean/Drt.lean",
        "lean/Ast/Json.lean",
        "lean/Codec/Value.lean",
        "lean/Semantics/Core.lean",
        "lean/StatementCheck/Main.lean",
        "lean/Ast/Tests.lean",
        "lean/Golden/Purchase.ast.json"
      ],
      "patterns": "lean/StatementCheck/Main.lean is the executable shape to copy (argument handling, exit codes, stderr); lean/Ast/Tests.lean is the test style."
    }
  },
  {
    "id": "s8",
    "wave": 2,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s3"
    ],
    "goal": "Create the Node half of the DRT loops in packages/drt, everything that does not need Lean. packages/drt/package.json: add `\"scripts\": { \"typecheck\": \"tsc --noEmit -p tsconfig.json\" }` after `\"exports\"`; it was removed at plan time because the package had no sources. src/protocol.ts: `type Call = { readonly function: string; readonly args: readonly Value[] }` (Value from `@zodac/codec`); `type Outcome = { readonly kind: 'ok'; readonly value: string } | { readonly kind: 'error'; readonly message: string }`, where `value` is the canonical encoding; `requestLine(call): string`, the JSON line `{\"function\":...,\"args\":[...]}` with args through `toJson`; and `parseReply(line: string): Outcome`, which accepts exactly `{\"ok\": <codec JSON>}` (re-encoded canonically) or `{\"error\": <string>}` and throws otherwise. The Lean runner `drt-eval` speaks the same protocol. src/node-runner.ts, run as `node <node-runner.ts> <module file>`: imports the module by file URL, reads stdin lines, and for each request calls the named export with the decoded args and writes `{\"ok\":<toJson(result)>}`, or `{\"error\":\"unknown function <name>\"}` when there is no such export, or `{\"error\":\"<error name>: <message>\"}` when the call throws or the result does not encode. src/run-node.ts: `runNode(options: { readonly node: 'node' | 'node22'; readonly module: string; readonly calls: readonly Call[] }): Promise<readonly Outcome[]>` spawns that binary with the runner, writes every request line, closes stdin, and resolves with one outcome per call; it rejects when the process exits non-zero or the number of replies differs. Both binaries strip TypeScript types by default (Node 24.24 and 22.24 on this machine), so a `.theorem.ts` module imports directly. src/compare.ts: `type Disagreement = { readonly function: string; readonly args: string; readonly outcomes: Readonly<Record<string, Outcome>> }`, with `args` the canonical encoding of the argument array; `compare(calls, sides: Readonly<Record<string, readonly Outcome[]>>): readonly Disagreement[]`. Outcomes agree only when every side is `ok` with the same canonical text: an error on any side is a disagreement, because a subset function never fails on a well-typed input. src/arbitrary.ts: `arbitraryFor(type: AstType, types: ReadonlyMap<string, AstTypeDecl>): fc.Arbitrary<Value>` (int is `fc.oneof(fc.bigInt({ min: -1000n, max: 1000n }), fc.bigInt({ min: -(2n ** 70n), max: 2n ** 70n }))`, a record is `fc.record` over its fields, an array is `fc.array(element, { maxLength: 8 })`, and an unknown record name throws); `argumentsFor(fn: AstFunction, types)`; and `sampleCalls(module: AstModule, options: { readonly runs: number; readonly seed: number }): readonly Call[]`, which takes `fc.sample(argumentsFor(fn, types), { numRuns: runs, seed })` for each function in order. The same seed gives the same calls. src/regressions.ts: a regression file is `{ \"cases\": [{ \"function\", \"args\": [<codec JSON>] }] }`; `loadRegressions(file): readonly Call[]` returns `[]` for a missing file; `saveRegressions(file, calls)` merges with what is there, drops duplicates by function and canonical args, and writes 2-space JSON with a trailing newline. src/index.ts re-exports the public API of these modules. Tests, one file per source: tests/protocol.test.ts, tests/run-node.test.ts (decideRequest on the saved example through both `node` and `node22` gives the canonical Totals encoding; an unknown function and a throwing export in a temporary `.mjs` module give error outcomes), tests/compare.test.ts, tests/arbitrary.test.ts (types are respected and a seed is reproducible) and tests/regressions.test.ts. node-runner.ts has no test of its own: run-node.test.ts covers it.",
    "files": {
      "create": [
        "packages/drt/src/protocol.ts",
        "packages/drt/src/node-runner.ts",
        "packages/drt/src/run-node.ts",
        "packages/drt/src/compare.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/regressions.ts",
        "packages/drt/src/index.ts",
        "packages/drt/tests/protocol.test.ts",
        "packages/drt/tests/run-node.test.ts",
        "packages/drt/tests/compare.test.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/regressions.test.ts"
      ],
      "modify": [
        "packages/drt/package.json"
      ]
    },
    "tests": [
      "packages/drt/tests/protocol.test.ts",
      "packages/drt/tests/run-node.test.ts",
      "packages/drt/tests/compare.test.ts",
      "packages/drt/tests/arbitrary.test.ts",
      "packages/drt/tests/regressions.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/package.json",
        "packages/drt/tsconfig.json",
        "packages/codec/src/index.ts",
        "packages/frontend/src/ast.ts",
        "examples/golden/src/purchase.theorem.ts",
        "packages/cli/src/lake.ts"
      ],
      "patterns": "packages/cli/src/lake.ts shows the spawn-and-collect style used in this repo."
    }
  },
  {
    "id": "s9",
    "wave": 3,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s7",
      "s8"
    ],
    "goal": "Create the end-to-end loop: generated inputs, derived from each function's types, run through the original TypeScript in Node and through `eval` on its AST in Lean, compared in the canonical encoding. packages/drt/src/run-lean.ts: `runLean(options: { readonly leanProject: string; readonly ast: string; readonly calls: readonly Call[] }): Promise<readonly Outcome[]>` spawns `lake exe drt-eval <absolute AST path>` with `cwd` the Lean project, speaks the protocol of src/protocol.ts, and rejects with the tail of stderr when the process exits non-zero or the reply count differs. `lake exe` builds the executable when it is stale. packages/drt/src/e2e.ts: `runEndToEnd(options: E2eOptions): Promise<E2eResult>` with `E2eOptions = { readonly source: string; readonly astFile: string; readonly leanProject: string; readonly runs: number; readonly seed: number; readonly nodes: readonly ('node' | 'node22')[]; readonly regressions?: string }` and `E2eResult = { readonly seed: number; readonly cases: number; readonly perFunction: Readonly<Record<string, number>>; readonly disagreements: readonly Disagreement[] }`. It reads the AST JSON, takes the saved regression cases first and then `sampleCalls(module, { runs, seed })`, runs them once in Lean and once per Node binary (sides named `lean`, `node`, `node22`), compares, and saves every disagreeing call to the regression file when one is given. packages/drt/src/index.ts: also export these. Tests (vitest timeout 600000 ms, since the first `lake exe` may build): tests/run-lean.test.ts checks that the saved example on lean/Golden/Purchase.ast.json (limits {25000, 100000}, totals {20000, 0, 0}, request {1, 4000}) gives an ok outcome whose value is `{\"approved\":{\"$bigint\":\"24000\"},\"escalated\":{\"$bigint\":\"0\"},\"rejected\":{\"$bigint\":\"0\"}}`, and an unknown function an error outcome; tests/e2e.test.ts runs the golden example (examples/golden/src/purchase.theorem.ts with lean/Golden/Purchase.ast.json) with runs 100 and seed 1 on both Node binaries and expects 200 cases and no disagreement, then copies the AST to a temporary file with the first `add` in decideRequest changed to `sub` and expects disagreements that are written to a temporary regression file, and a second run with runs 0 that reads that file back still disagrees.",
    "files": {
      "create": [
        "packages/drt/src/run-lean.ts",
        "packages/drt/src/e2e.ts",
        "packages/drt/tests/run-lean.test.ts",
        "packages/drt/tests/e2e.test.ts"
      ],
      "modify": [
        "packages/drt/src/index.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/run-lean.test.ts",
      "packages/drt/tests/e2e.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/src/protocol.ts",
        "packages/drt/src/run-node.ts",
        "packages/drt/src/compare.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/regressions.ts",
        "packages/drt/src/index.ts",
        "packages/drt/tests/run-node.test.ts",
        "lean/Drt/Main.lean",
        "lean/Golden/Purchase.ast.json"
      ],
      "patterns": "run-node.ts is the shape to mirror for run-lean.ts."
    }
  },
  {
    "id": "s10",
    "wave": 3,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s8"
    ],
    "goal": "Create the generator of well-typed subset programs as AST JSON version 2 (roadmap/zodac-1a-trust-chain.ast-schema.md) and the printer that turns the same AST into JavaScript for Node, so the semantics loop tests `eval` against the JavaScript engine without going through the frontend. packages/drt/src/generate.ts: `sampleProgramModule(options: { readonly programs: number; readonly seed: number }): AstModule`, a version 2 module with `source: 'generated'` holding every generated program, where program i's types are named `p<i>_T<j>` and its functions `p<i>_f<j>`, so all programs share one module and one Lean process. A program has 1 or 2 record types of 1 to 3 int fields named `f0`, `f1`, `f2`, and 1 to 3 functions whose parameters (1 to 3) are int, one of the program's records, or an array of int or of a record, and whose result is int or a record. Bodies are well-typed expressions of the result type with depth at most 4, using every construct: int literals including negative ones, variables in scope, `bin` add, sub and mul, `if` with a `cmp` condition over all six operators, `let` with its type (int or record), record literals with their type name and fields in declared order, field reads, calls to earlier functions of the same program, and folds over an array parameter with an int or record accumulator. Generation is deterministic for a seed (use fast-check's `fc.sample` with the seed). `coverage(module: AstModule): Readonly<Record<string, number>>` counts every expression kind (`int`, `var`, `bin`, `cmp`, `if`, `let`, `record`, `field`, `call`, `fold`) and every operator as `bin:add`, `cmp:lt` and so on. packages/drt/src/print-js.ts: `printModule(module: AstModule): string`, an ES module with one `export function <name>(<params>) { return <expr>; }` per function in order. Expressions: int `<value>n`, negative ones in parentheses as `(-5n)`; var as its name; bin `(<l> + <r>)`, `-`, `*`; cmp `(<l> < <r>)` with `<`, `<=`, `>`, `>=`, `===`, `!==`; if `(<c> ? <t> : <e>)`; let `((<name>) => <body>)(<value>)`; record `({ f0: <e>, f1: <e> })`; field `(<r>).<name>`; call `<fn>(<args>)`; fold `(<array>).reduce((<acc>, <item>) => <body>, <init>)`. Each form evaluates in the order `eval` does: the let value before its body, only the chosen branch, and the fold from the left from `init`. Tests: tests/print-js.test.ts checks the exact text for a hand-built module that uses every construct, and that a printed sampled module, written to a temporary `.mjs` file and imported, exports every function; tests/generate.test.ts checks that the same seed gives the same module, that names are unique, that every call targets an earlier function of the same program, and that the coverage of 200 programs is non-zero for every kind and operator. Do not modify packages/drt/src/index.ts: a sibling step owns it in this wave, and the semantics loop exports these through `@zodac/drt/semantics` in a later step.",
    "files": {
      "create": [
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
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "packages/frontend/src/ast.ts",
        "packages/drt/src/arbitrary.ts",
        "lean/Semantics/Core.lean",
        "lean/Golden/Purchase.ast.json"
      ],
      "patterns": "lean/Semantics/Core.lean is the meaning the printed JavaScript must match: read eval, choose and the fold case."
    }
  },
  {
    "id": "s11",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s9",
      "s10"
    ],
    "goal": "Create packages/drt/src/semantics.ts, the module behind the package's existing `\"./semantics\"` export: generated programs run in Node and through `eval`, which tests that `eval` matches the JavaScript engine. It re-exports `sampleProgramModule` and `coverage` from ./generate.ts and `printModule` from ./print-js.ts, and exports `runSemantics(options: { readonly leanProject: string; readonly programs: number; readonly runs: number; readonly seed: number; readonly nodes: readonly ('node' | 'node22')[] }): Promise<SemanticsResult>`, where `SemanticsResult = { readonly seed: number; readonly programs: number; readonly cases: number; readonly coverage: Readonly<Record<string, number>>; readonly disagreements: readonly Disagreement[] }`. runSemantics writes the generated module's AST JSON and its printed JavaScript (`programs.mjs`) to a fresh temporary directory, samples `runs` calls per function with `sampleCalls` and the same seed, runs them through `runLean` and `runNode` for each binary, and compares with `compare`. tests/semantics.test.ts (vitest timeout 600000 ms): 200 programs with runs 20 and seed 1 on both Node binaries give no disagreement, and the result's coverage is non-zero for every expression kind and operator. If a disagreement shows up, it is a real difference between `eval` and Node: return blocked with the program, the arguments and both outcomes. Never change lean/Semantics to make the loop pass; that is the trusted base.",
    "files": {
      "create": [
        "packages/drt/src/semantics.ts",
        "packages/drt/tests/semantics.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/semantics.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/package.json",
        "packages/drt/src/index.ts",
        "packages/drt/src/generate.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/src/run-lean.ts",
        "packages/drt/src/run-node.ts",
        "packages/drt/src/compare.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/e2e.ts"
      ],
      "patterns": "e2e.ts is the loop to mirror; the only differences are where the programs come from and that the JavaScript is printed, not written by a person."
    }
  },
  {
    "id": "s12",
    "wave": 4,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [
      "s1",
      "s9"
    ],
    "goal": "Add `zodac drt <file> --module <Module.Name> [--lean-project <dir>] [--runs <n>] [--seed <n>]`, which runs the end-to-end loop for one theorem file on both Node binaries. packages/cli/src/args.ts: a `drt` command `{ command: 'drt'; file; module; leanProject; runs: number; seed: number | undefined }`; `--runs` defaults to 1000 and must be a positive integer, `--seed` a non-negative integer, each otherwise a `UsageError` naming the option; `--out` and `--json` are rejected for drt like the other commands reject options that are not theirs; the unknown-command message lists compile, verify, drt and help. packages/cli/src/drt.ts: `drt(command): Promise<number>` loads the frontend lazily like compile.ts, compiles the file (diagnostics to stderr, exit 1), writes the AST JSON to a temporary directory, picks a seed when none is given and prints `seed <n>` first so a run can be repeated, and calls `runEndToEnd` with nodes `node` and `node22` and the regression file `<lean-project>/<Module/Path>.regressions.json` (path from `modulePath` in lake.ts). It prints `<function>: <n> cases agree` per function when nothing disagrees and returns 0; otherwise prints one line per disagreement with the function, the canonical args and each side's outcome, then `saved <k> cases to <file>`, and returns 1. A tooling failure (lake missing, drt-eval failing) prints `zodac drt: <message>` and returns 2. packages/cli/src/main.ts: dispatch the command and add it to HELP in the same style as the others. Tests: argument parsing cases in tests/cli.test.ts beside the existing ones; tests/drt.test.ts runs `drt` on examples/golden/src/purchase.theorem.ts with module Golden.Purchase, the real lean/ project, runs 20 and seed 1, and expects exit 0 and both function lines (vitest timeout 600000 ms). The golden example agrees, so no regression file is written: assert that lean/Golden/Purchase.regressions.json does not exist afterwards.",
    "files": {
      "create": [
        "packages/cli/src/drt.ts",
        "packages/cli/tests/drt.test.ts"
      ],
      "modify": [
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/tests/cli.test.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/cli.test.ts",
      "packages/cli/tests/drt.test.ts"
    ],
    "context": {
      "read": [
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/compile.ts",
        "packages/cli/src/lake.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/drt/src/e2e.ts",
        "packages/drt/src/index.ts"
      ],
      "patterns": "compile.ts is the command shape to mirror, including the lazy frontend import."
    }
  },
  {
    "id": "s13",
    "wave": 3,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s1",
      "s2"
    ],
    "goal": "Create the refactored golden example and its Lean files, so the sixth acceptance check can show that a behaviour-preserving refactor regenerates the translation proofs and leaves the business property proofs unchanged. examples/golden/fixtures/refactored.theorem.ts: a copy of examples/golden/src/purchase.theorem.ts with `export function committedSpend(totals: Totals): bigint { return totals.approved + totals.escalated }` declared before decideRequest, and decideRequest's first two lines replaced by `const after = committedSpend(totals) + request.amount`; nothing else changes. examples/golden/tsconfig.json: add `\"fixtures\"` to `include`. lean/Acceptance/Refactored.ast.json: exactly what the version 2 frontend writes for that file (roadmap/zodac-1a-trust-chain.ast-schema.md), with `source` `examples/golden/fixtures/refactored.theorem.ts`, written as `JSON.stringify(module, null, 2)` plus a newline; a test below checks it against the frontend. lean/Acceptance/Refactored.lean and lean/Acceptance/Refactored/Equiv.lean: exactly what `renderDefs` and `renderEquiv` in lean/Translate/Render.lean produce for that AST with module name `Acceptance.Refactored`, following roadmap/zodac-1a-trust-chain.render-rules.md; lean/Golden/Purchase.lean and Equiv.lean show every part of the layout. lean/Acceptance/Refactored/Properties.lean: lean/Golden/Purchase/Properties.lean with only `import Golden.Purchase`, `namespace Golden.Purchase` and `end Golden.Purchase` changed to `Acceptance.Refactored`; every other line, statements and proofs, is identical. The proofs unfold the program with `simp only [translation_def]`, which a plan-time probe showed proves this refactor unchanged. lean/lakefile.toml: add a `[[lean_lib]]` named `Acceptance` with `globs = [\"Acceptance.*\"]` and the comment `# Phase 1 acceptance checks that need Lean: the golden example refactored with an extracted helper.`, after the Golden library, and add `\"Acceptance\"` to `defaultTargets` after `\"Golden\"`. lean/Acceptance.lean already exists as a comment-only root: leave it. lean/Acceptance/Tests.lean fails the build unless: `renderDefs` and `renderEquiv` of the loaded AST equal the two committed files; `StatementCheck.checkModule` reports all three functions proven; and Properties.lean equals Golden's Properties.lean after the three replaced lines. examples/golden/tests/refactored.test.ts checks that `compileFile` of the fixture (with the repository root as `sourceRoot`) serialises exactly to lean/Acceptance/Refactored.ast.json.",
    "files": {
      "create": [
        "examples/golden/fixtures/refactored.theorem.ts",
        "lean/Acceptance/Refactored.ast.json",
        "lean/Acceptance/Refactored.lean",
        "lean/Acceptance/Refactored/Equiv.lean",
        "lean/Acceptance/Refactored/Properties.lean",
        "lean/Acceptance/Tests.lean",
        "examples/golden/tests/refactored.test.ts"
      ],
      "modify": [
        "lean/lakefile.toml",
        "examples/golden/tsconfig.json"
      ]
    },
    "tests": [
      "lean/Acceptance/Tests.lean",
      "examples/golden/tests/refactored.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "roadmap/zodac-1a-trust-chain.render-rules.md",
        "examples/golden/src/purchase.theorem.ts",
        "lean/Golden/Purchase.ast.json",
        "lean/Golden/Purchase.lean",
        "lean/Golden/Purchase/Equiv.lean",
        "lean/Golden/Purchase/Properties.lean",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/StatementCheck/Tests.lean",
        "lean/lakefile.toml",
        "lean/Acceptance.lean",
        "packages/frontend/tests/compile.test.ts"
      ],
      "patterns": "lean/Translate/Tests.lean shows the render round trip and lean/StatementCheck/Tests.lean the checkModule call; packages/frontend/tests/compile.test.ts shows the compileFile comparison."
    }
  },
  {
    "id": "s14",
    "wave": 4,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s1",
      "s6",
      "s9",
      "s13"
    ],
    "goal": "Write examples/golden/tests/acceptance.test.ts, one `test()` per acceptance check of the spec's \"Phase 1 acceptance checks\" table, each named after the deliberate change it makes, and the fixtures they use. Vitest timeout 600000 ms for the tests that call Lean. Saved examples are in cents with limits `{ autoApprove: 25000n, hard: 100000n }`. examples/golden/tests/properties.ts: the business properties stated independently in TypeScript, as fast-check properties over a function under test: `exactTiers(decideRequest)` (approved when committed plus amount is at most autoApprove, escalated when above it and at most hard, rejected otherwise, each changing exactly one total by exactly the amount) and `conservation(decideMonth)` (the three totals grow by exactly the sum of the amounts); with arbitraries for limits, totals and requests over non-negative bigints up to 200000n. Fixtures in examples/golden/fixtures: subtraction.theorem.ts is the golden policy written with room left: `const committed = totals.approved + totals.escalated`, `const autoRoom = limits.autoApprove - committed`, `const hardRoom = limits.hard - committed`, approve when `request.amount <= autoRoom`, escalate when `request.amount <= hardRoom`, reject otherwise, plus decideMonth as in the golden file; subtraction-mutant.theorem.ts is the same with `limits.autoApprove - committed` changed to `limits.autoApprove + committed`; wrong-tier.theorem.ts is the golden file with the approve condition changed to `after < limits.autoApprove - 1000n`, so $200 committed and a $40 request is escalated. (1) Subtraction changed to addition in the frontend: compile subtraction.theorem.ts with `compileFile`, change the first `sub` in decideRequest's AST to `add` (simulating the frontend bug), and run `runEndToEnd` against the original TypeScript with a regression file holding the saved example totals {20000n, 0n, 0n} and request {1n, 10000n}: the disagreements include that example (Node escalates it, the mutated AST approves it). (2) The same change in the business logic: `runEndToEnd` on subtraction-mutant.theorem.ts with its own AST finds no disagreement in 100 runs, and `fc.check` of `exactTiers` on the mutant's decideRequest fails with a counterexample. (3) Another function's AST substituted, or a hypothesis added: `lake build CheckFixtures.SwappedStatement CheckFixtures.ExtraHypothesis` exits 0 (Lean accepts both proofs), `lake build StatementCheck.Tests` exits 0 (its checks require the statement checker to reject both fixtures), and `runEndToEnd` on the golden example finds no disagreement in 50 runs. (4) A wrong tier policy that still balances: `conservation` holds for wrong-tier's decideMonth over 500 runs, `exactTiers` is false on the saved example totals {20000n, 0n, 0n} and request {1n, 4000n}, and the golden decideRequest satisfies `exactTiers` on that example. (5) The port rounds amounts differently: `replay(loadRecorded(), { decideMonth, toCents: (d) => BigInt(Math.round(d)) * 100n })` gives at least one difference, while replaying `PORT` gives only `c204`. (6) A behaviour-preserving refactor: `lake build Acceptance` exits 0 (its Tests module re-renders the translation, checks every statement proven, and requires the property file to equal the golden one), and `runEndToEnd` on examples/golden/fixtures/refactored.theorem.ts with lean/Acceptance/Refactored.ast.json finds no disagreement in 50 runs. Spawn lake with `node:child_process` and `cwd` the lean/ directory; the golden package does not depend on the CLI. examples/golden/tests/properties.ts is a helper module, not a test file.",
    "files": {
      "create": [
        "examples/golden/fixtures/subtraction.theorem.ts",
        "examples/golden/fixtures/subtraction-mutant.theorem.ts",
        "examples/golden/fixtures/wrong-tier.theorem.ts",
        "examples/golden/tests/properties.ts",
        "examples/golden/tests/acceptance.test.ts"
      ]
    },
    "tests": [
      "examples/golden/tests/acceptance.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/feature-prep-provable-typescript→lean-compiler.md",
        "examples/golden/src/purchase.theorem.ts",
        "examples/golden/tests/purchase.test.ts",
        "examples/golden/replay/replay.ts",
        "examples/golden/fixtures/refactored.theorem.ts",
        "packages/drt/src/e2e.ts",
        "packages/drt/src/index.ts",
        "packages/frontend/src/index.ts",
        "lean/StatementCheck/Tests.lean",
        "lean/Acceptance/Tests.lean",
        "lean/Golden/Purchase/Properties.lean"
      ],
      "patterns": "Read only the \"Phase 1 acceptance checks\" and \"First properties\" sections of the spec. Golden/Purchase/Properties.lean states the two properties the TypeScript predicates restate."
    }
  },
  {
    "id": "s15",
    "wave": 5,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s6",
      "s9",
      "s11"
    ],
    "goal": "Create examples/golden/cost/measure.ts, the script the main session runs after the plan to gather the numbers for the phase 1 cost report, and examples/golden/tests/measure.test.ts. Run as `node examples/golden/cost/measure.ts`, it prints one JSON object: `proofSize` (lines, bytes and theorem count of lean/Golden/Purchase/Equiv.lean, lean/Golden/Purchase/Properties.lean and lean/Acceptance/Refactored/Equiv.lean); `proofTime` (the median wall-clock milliseconds of three runs of `lake env lean <file>` in lean/ for Golden/Purchase/Equiv.lean and Golden/Purchase/Properties.lean); `drt` (cases, wall-clock milliseconds and cases per second of `runEndToEnd` on the golden example with runs 1000 and seed 1 on both Node binaries, and its disagreement count); `semantics` (`runSemantics` with 200 programs, runs 20 and seed 1: cases, milliseconds, disagreement count and the full coverage table, so the report says what the generators actually produced); and `replay` (the number of recorded cases, differences and differences not approved). examples/golden/tsconfig.json: add `\"cost\"` to `include`. Export the pure helpers `countTheorems(text: string): number` (lines starting with `theorem `, after optional attributes such as `@[simp] `) and `median(values: readonly number[]): number`, and test only those in tests/measure.test.ts: the script itself runs Lean for minutes and is run by the main session.",
    "files": {
      "create": [
        "examples/golden/cost/measure.ts",
        "examples/golden/tests/measure.test.ts"
      ],
      "modify": [
        "examples/golden/tsconfig.json"
      ]
    },
    "tests": [
      "examples/golden/tests/measure.test.ts"
    ],
    "context": {
      "read": [
        "examples/golden/tsconfig.json",
        "examples/golden/replay/report.ts",
        "examples/golden/replay/replay.ts",
        "packages/drt/src/index.ts",
        "packages/drt/src/semantics.ts",
        "packages/drt/src/e2e.ts"
      ],
      "patterns": "examples/golden/replay/report.ts is a script in the same package with the same run-as-script shape."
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