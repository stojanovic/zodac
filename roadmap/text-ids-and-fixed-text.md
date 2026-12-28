# Text ids and fixed text values

From the brief `roadmap/prep/text-ids-and-fixed-text.md` (local, gitignored).

## Summary

A theorem file will be able to use text the way real code does: ids that are compared with `===`, and fixed values such as `'medical' | 'payroll'`.

The work has two parts:

1. **The foundation, in the main session, before the run.** The AST, the frontend, the renderer, the statement checker and the lint plugin. It cannot be part of the run: it changes what `zodac.lock` hashes, so `pnpm test` and `verify` fail until `zodac compile` has run, and the agents of a run cannot run it. Phase 5 and the proof gaps of phase 6 did the same.
2. **The run: 7 steps in 2 waves.** Random tests against Node, property tests, the signing screen and the random TypeScript programs. Each of them has to know text before "proven" and "tested" mean the same for text as for numbers.

**The developer looks at the statement checker between the two parts.** It decides every "proven", so nothing builds on it before that.

The highest decision class is **Migrate**.

### Current State

- Text is allowed only as a union's tag. `string` and `'a' | 'b'` as types are rejected (S115, `packages/frontend/src/types.ts:8,20`).
- A tag has to be a plain name (S116, `types.ts:146`), so `'in-progress'`, `'people:read'` and `'open'` are rejected.
- The evaluator holds and compares text already (`lean/Semantics/Core.lean:17,98`), and the codec carries it exactly.
- A property whose printed statement holds a name in quotes cannot be approved (`lean/PropertyCheck/Print.lean:633`).

### Target State

- `string`, branded strings and fixed text work as parameters, results, fields, list items and `T | null`. `===`, `!==`, `switch` and `list.includes(value)` work on them, and all of it proves.
- Any fixed value or tag is accepted, apart from ten names Lean generates itself and values that hold `»`.
- `zodac drt`, `zodac test`, `zodac mutate` and the random programs cover text.
- A rule about `people:read` can be shown and signed.

## Architecture Overview

| Written in TypeScript | In the AST | In Lean | Encoded as |
| --- | --- | --- | --- |
| `string` | `{ "kind": "text" }` | `String` | `.str s` |
| `Brand<string, 'WorkerId'>` | a brand with the base `text` | `abbrev WorkerId := String` | `.str s` |
| `type Coverage = 'all' \| 'in-progress'` | `{ "kind": "choice", "name": "Coverage", "values": ["all", "in-progress"] }` | `inductive Coverage where \| all \| «in-progress»` | `.str "in-progress"` |
| `c === 'all'`, `switch (c)` | `match` with `union: "Coverage"` and no tag field | `match c with …` | |
| `ids.includes(id)` | `some` with a `cmp eq` | `ids.any (fun x => x = id)` | |

- **`eval` does not change.** The library gains only lemmas: `Encode String`, that an encoded `String` is not `null`, and one equality lemma per fixed text type, which the renderer writes.
- **A constructor's name is never its meaning.** The encoding holds the exact text, and the checker compares the encoding. So a quoting rule that went wrong would fail to build, or be rejected, and could not prove something false.

## What was checked at plan time

- **A prototype of the generated Lean**, with the tactic as it is: nine functions with ids, a branded id, fixed text with quoted names, a `switch`, comparisons joined with `&&`, `T | null` and `includes`. Eight prove at once. The ninth proves once a callee's theorem states a text parameter as `.str p`, as it does for booleans today. The axioms are the three approved ones.
- **Names:** 17 difficult values build as quoted constructors with an encoder and a match, among them the empty text, `true`, `2xx`, `people:read` and an emoji. Ten clash with what Lean generates: `rec`, `recOn`, `casesOn`, `noConfusion`, `noConfusionType`, `ctorIdx`, `ctorElim`, `ctorElimType`, `ofNat`, `ofNat_ctorIdx`. The last one is accepted as a tag today and does not build.
- **Broken strings:** in Node, a sample function gave the same result for broken and for valid ids in all 4,096 patterns of equality.
- **What the lock covers:** `packages/frontend` and the libraries `Ast`, `Semantics`, `StatementCheck` and `Translate` (`packages/cli/src/lock.ts`). No step of the run touches them.

## The foundation (main session, before the run)

Each item starts with a failing test.

**F1. AST version 6, at both ends.**
- `packages/frontend/src/ast.ts`: the type kinds `text` and `choice`, the declaration `choice`, version 6. `packages/frontend/src/typed.ts`: `sameType` and the rest.
- `lean/Ast/Json.lean`: `Ty.text`, `Ty.choice`, `TypeDecl.choice`. The tag field of `match_` becomes optional, and without one the erasure compares the variable itself. Both kinds have the shape `scalar` for `equals`. The reader refuses a choice with fewer than two values or with a repeated one, and a match arm whose value the choice does not have.
- Version 5 becomes 6 in `packages/frontend/src/compile.ts`, `packages/drt/src/generate.ts:128`, `packages/drt/src/pool.ts:164`, the tests and the 15 committed AST files. `docs/ast-schema.md` describes the new version.

**F2. The library and the renderer.**
- `lean/Semantics/Core.lean`: `Encode String` and its lemmas, also inside `T | null`.
- `lean/Translate/Render.lean`: the types, the declaration of a choice with its encoder, its lemmas and `EncodeNotNull`, the match, and `.str p` in a `__limit` statement.
- Names: `Ast.Tag.ctorName` stays the exact text. A new function writes a name, quoted only when Lean needs it. A test against Lean's own token table shows that every name accepted before keeps its form.

**F3. The statement checker**, `lean/StatementCheck/Check.lean`.
- `typeIn`: `text` is `String`. A choice is its own type.
- `structureReason`: a choice is an inductive type in `Type` without parameters, whose constructors are exactly the values, in order, each without arguments.
- `encoder`: each constructor encodes to `.str` of its value, built from the AST alone, as for a union.
- `lean/CheckFixtures/` gets translations it has to refuse: two values swapped in the encoder, a value missing, a value too many, a wrong text, the right names in another order, a constructor with an argument, and a branded id that is not a `String`. Each one is a theorem that Lean itself accepts.

**F4. The frontend.**
- `types.ts`: `string`, `Brand<string, 'X'>`, a type alias that is a union of text literals, and the same written inline with `null`. `Checked` stays for whole numbers.
- `===` and `!==` on two ids of one type, or on two values of one fixed text. A literal compared with a fixed text narrows it, also in `&&`, `||` and `!`, as tags do. `switch` on a variable that holds fixed text.
- `includes` on a list of ids, fixed text, whole numbers or booleans. The value is bound once, before the list is read.
- Three messages: S115 gets narrower (measuring, ordering, joining and templates). S139 is a value Lean cannot name, one of the ten or one with `»`. S140 is an id compared with a literal, and says to use a fixed text type.
- An id where fixed text is expected, or the other way round, is rejected, although TypeScript allows the first.
- `packages/lint/src/plugin.mjs` follows, since its tests compare it with the frontend.

**F5. The acceptance module.** `examples/golden/fixtures/text-values.theorem.ts` with the module `Acceptance.TextValues`: every row of the table above, in parameters, results, records, tagged unions, lists, callbacks, loops, recursion, generic calls and `T | null`, and values that need quotes.

**F6. The guide and the README.** `docs/writing-theorem-files.md` (the section on text and the examples of the new codes), `docs/render-rules.md` (the forms, and broken strings under the documented mismatches), `docs/diagnostics.md`, and the limits in `README.md`.

**Done when** the whole gate passes, `zodac compile` changes no generated Lean of the golden modules, all 38 approvals stay valid, and the review of the statement checker has no open finding.

## Implementation Plan

The steps of the run. Each one builds on the finished foundation.

### Step s1: Random ids and fixed text reach the comparison with Node

Ids have to be equal often. With independent random strings `===` is nearly always false, and the comparison would test nothing.

```yaml step
id: s1
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  Teach the differential random tests to draw and print text. The AST is version 6. A text id has the type { kind: 'text' }. An unchecked brand may have { kind: 'text' } as its base. Fixed text is the declaration { kind: 'choice', name, values: readonly string[] } with two or more distinct values, and the type { kind: 'choice', name }. A text value is the expression { kind: 'str', value }. A match whose 'union' names a choice tests the variable itself: { kind: 'match', on, union: <choice name>, arms: [{ tag: <value>, body }], default }. At run time an id and a fixed value are plain JavaScript strings, and Value.str in Lean.
  1. packages/drt/src/arbitrary.ts: export const TEXT_IDS: readonly string[] = ['id0', 'id1', 'id2', 'id3']. Export const texts = (): fc.Arbitrary<string> => fc.oneof({ arbitrary: fc.constantFrom(...TEXT_IDS), weight: 6 }, { arbitrary: fc.constantFrom('', 'in-progress', 'é', '🙂'), weight: 1 }, { arbitrary: fc.string({ maxLength: 6 }), weight: 1 }). fc.string without a unit draws printable ASCII, so it never holds a lone surrogate, which the codec refuses. drawFor: case 'text' returns texts(); case 'choice' returns fc.constantFrom(...declOf(type, types, 'choice').values). brandFor already returns the base for a brand without a check, so a branded id needs no change there.
  2. packages/drt/src/pool.ts, constantOf: 'text' gives { kind: 'str', value: '' }, 'choice' gives { kind: 'str', value: <its first declared value> }. shapesOf keeps refusing a declaration of another kind.
  3. packages/drt/src/print-js.ts: a 'str' expression and a string tag print as JSON.stringify(value), since a value may now be any text; a value that is no string is still refused with the message there today. A field, parameter or function name is still printed only when it is an identifier. Unions becomes a map from a declared name to its tag field, or to undefined for a choice; a match on a choice compares the variable itself, as in (c === "in-progress" ? … : …), and an unknown name still throws 'no union named <name>'. Take choices from module.types as unions are taken today.
  Tests, in the existing files: over 2000 draws of a pair of ids at least a fifth are equal and at least a fifth differ; no drawn id holds a lone surrogate; a choice draws every value and nothing else; a branded id draws ids; a list, a record field and a nullable of each; printed code, evaluated in Node, for === on ids, a str with a quote, a backslash and a line break in it, and a match on a choice with and without a default; a pool function for a function type that returns an id and one that returns a choice. Existing tests that pin single quotes around a printed string change to double quotes, and tests that a non-identifier tag is refused become tests that it is printed exactly.
  Invariant: every value drawn for a type is one the codec encodes and decodes to itself.
files:
  create: []
  modify:
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/pool.ts
    - packages/drt/src/print-js.ts
    - packages/drt/tests/arbitrary.test.ts
    - packages/drt/tests/pool.test.ts
    - packages/drt/tests/print-js.test.ts
tests:
  - packages/drt/tests/arbitrary.test.ts
  - packages/drt/tests/pool.test.ts
  - packages/drt/tests/print-js.test.ts
context:
  read:
    - docs/ast-schema.md
    - packages/frontend/src/ast.ts
    - packages/frontend/src/index.ts
    - packages/codec/src/index.ts
  patterns: "the 'bool' and 'literal' cases in arbitrary.ts and pool.ts"
```

### Step s2: Property tests read ids and fixed text in Lean

This is what `zodac test` and `zodac mutate` run. It reads a type from its `Encode` instance, and today it expects every declared type to be a record.

```yaml step
id: s2
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  Let PropertyRun read and describe text. In generated Lean a text id is String, a branded id is abbrev WorkerId := String, and fixed text is an inductive type whose constructors have no fields and are encoded as their exact text: inductive Coverage where | all | «in-progress», with instance : Encode Coverage := ⟨fun | .all => .str "all" | .«in-progress» => .str "in-progress"⟩. Always take the text from the Encode instance, never from the constructor's name. Semantics has the instance Encode String.
  1. lean/PropertyRun/Compile.lean: add def textsOf? (t : Expr) : MetaM (Option (List (Name × String))). For an inductive type with an Encode instance where every constructor has no arguments and its encoding reduces to Semantics.Value.str of a string literal, it gives the constructors with their texts, else none. Two constructors with one text are an error that names the type. readerFor: before the inductive case, when textsOf? gives a list, build a reader from a new readChoice in lean/PropertyRun/Decode.lean: def readChoice {α : Type} (text : String) (value : α) (next : Read α) : Read α := fun j => if j == .str text then .ok value else next j, ending in noVariant. Register it like the readers of other inductive types. shapesOf stays as it is and still refuses such a type.
  2. lean/PropertyRun/Literal.lean, literal: a choice gives the constructor whose text the JSON holds, else the error 'no variant of … matches …' that is there today.
  3. lean/PropertyRun/Describe.lean, typeJson: String gives {"kind": "text"}; a choice is declared as {"kind": "choice", "name", "values": [its texts in constructor order]} and referred to as {"kind": "choice", "name"}. termJson: a String literal, and a constructor of a choice, both give {"kind": "str", "value": <the text>}.
  4. lean/PropertyRun/Fixtures.lean: add an inductive type Channel with the constructors mail and «in-person», its Encode instance as above, and three theorems with simple proofs: text_binder (a b : String) (h : a = b) : b = a, choice_binder (c : Channel) (h : c ≠ .mail) : c = .«in-person», and choice_in_list (cs : List Channel) (o : Option Channel) (h : o = some .mail) : o ≠ none.
  5. lean/PropertyRun/Tests.lean: each of the three is tested on JSON inputs with the expected counts; a text no value has is counted as invalid with the message of noVariant; describe gives the exact JSON for text_binder and choice_binder; the kernel decides choice_binder at one input, as the existing tests do for other statements.
  Invariant: a value that is read back from JSON encodes to the same JSON.
files:
  create: []
  modify:
    - lean/PropertyRun/Compile.lean
    - lean/PropertyRun/Decode.lean
    - lean/PropertyRun/Literal.lean
    - lean/PropertyRun/Describe.lean
    - lean/PropertyRun/Fixtures.lean
    - lean/PropertyRun/Tests.lean
tests:
  - lean/PropertyRun/Tests.lean
context:
  read:
    - lean/Semantics/Core.lean
    - lean/PropertyRun/Evaluate.lean
    - lean/PropertyRun/Mutate.lean
    - lean/PropertyRun/Elab.lean
    - lean/Codec/Value.lean
  patterns: "readVariant and inductiveReader for the readers, two_instances and union_equality in Fixtures.lean for the theorems"
```

### Step s3: A property about a quoted value can be shown and signed

Today every quoted name gives a warning, and a property with a warning cannot be approved. Without this step no rule about `people:read` could be signed. The warning stays for every other quoted name.

```yaml step
id: s3
wave: 1
complexity: complex
class: migrate
dependsOn: []
goal: |
  Change how lean/PropertyCheck/Print.lean treats names in quotes. Settled by the developer (decision 6 of the plan): the printed Lean stays as it is, because Lean reads it back; a quoted value gets a line that says which text it is, and no longer a note.
  In printProperty, after text is built: call a constructor of an inductive type among d.items a quoted value when all of this holds: it has no arguments; its last name component is written «n»; every character of n is printable ASCII (codes 32 to 126); so n holds neither « nor ». Find every occurrence of «…» in text. An occurrence is explained when it is the last component of a quoted value and stands in one of two places: directly after a full stop, as in Channel.«in-progress»; or in printItem's list of constructors, where a line is exactly two spaces, a bar, a space and the quoted name. When there is at least one occurrence and every one is explained:
  - put a section first, before TYPES, with the title VALUES IN QUOTES and one line per distinct quoted value that occurs, in the order of the types and their constructors: two spaces, the quoted name, ' is the text ', and the text as a JSON string (Lean.Json.compress of Json.str n);
  - leave « and » out of the check for unexpected characters, and add no note for them.
  When one occurrence is not explained, everything stays as today: both notes, and no section. A text without « stays byte for byte as today, so nothing changes for properties approved now. The frozen text and the digest (Freeze.lean) are not touched.
  Tests: a new fixture lean/PropertyFixtures/Quoted.lean with inductive Permission where | read | «people:read» | «in-progress», a def that matches on it, theorems whose statements use the values directly, through that def, and in a list; a theorem that also uses a def named «0 ≤ balance ∧ True»; a type with a constructor whose quoted name holds an é; and a type with a quoted constructor that takes an argument. In lean/PropertyCheck/Tests.lean, next to the tests of Misleading: the exact section and no notes for the first ones; both notes and no section for each of the other three. The existing expectations for by_name and Ambiguous stay unchanged.
  docs/properties.md, in Known limits, the entry about properties that mislead nobody: add that a value in quotes, such as .«in-progress», is explained above the statement, and that any other name in quotes still cannot be approved.
  Invariant: a quoted name that is not a listed value without arguments still prevents an approval; the test with «0 ≤ balance ∧ True» shows it.
files:
  create:
    - lean/PropertyFixtures/Quoted.lean
  modify:
    - lean/PropertyCheck/Print.lean
    - lean/PropertyCheck/Tests.lean
    - docs/properties.md
tests:
  - lean/PropertyCheck/Tests.lean
context:
  read:
    - lean/PropertyCheck/Assume.lean
    - lean/PropertyCheck/Freeze.lean
    - lean/PropertyCheck/Check.lean
    - lean/PropertyFixtures/Misleading.lean
    - lean/PropertyFixtures/Ambiguous.lean
    - lean/PropertyFixtures/Patterns.lean
    - lean/lakefile.toml
  patterns: "the by_name expectation in PropertyCheck/Tests.lean and the fixture Misleading.lean. PropertyFixtures is built by a glob, so a new module needs no entry in lakefile.toml"
```

### Step s4: Random AST programs use text

These programs compare the meaning of the language in Lean with Node, below the frontend. So they may use a text literal as an id, which a theorem file may not.

```yaml step
id: s4
wave: 2
complexity: complex
class: undo
dependsOn: [s1]
goal: |
  Extend packages/drt/src/generate.ts so that the random AST programs hold text. The AST is version 6. A text id has the type { kind: 'text' }. An unchecked brand may have { kind: 'text' } as its base. Fixed text is the declaration { kind: 'choice', name, values: readonly string[] } with two or more distinct values, and the type { kind: 'choice', name }. A text value is the expression { kind: 'str', value }. A match whose 'union' names a choice tests the variable itself: { kind: 'match', on, union: <choice name>, arms: [{ tag: <value>, body }], default }. At run time an id and a fixed value are plain JavaScript strings, and Value.str in Lean.
  1. const TEXT: AstType = { kind: 'text' }. Every program declares one choice, first in its types, so that records may use it: { kind: 'choice', name: `p${index}C`, values: ['v0', 'in-progress', 'open'] }. The names of the records and of the union stay as they are.
  2. valueTypes returns TEXT and each choice next to the named types. The field types a program draws for its records and its union's variants also include TEXT and the program's choice.
  3. computeFeasible: 'text' and 'choice' are true at any budget. choices: for 'text' a literal { kind: 'str', value } from TEXT_IDS, which ./arbitrary.ts exports; for 'choice' a literal from its declared values.
  4. For 'bool': offer { kind: 'cmp', op: eq or ne } on two operands of type TEXT, and on two operands of one choice.
  5. A scope variable of a choice type can be matched as a union variable is: distinct arms in random order, with or without a default by the same rules, tag = the value, union = the choice's name. No arm gains a read. Use least and share as the union case does, and matched so that it is not matched again inside its own arm.
  6. coverage gets the keys 'cmp:text', 'cmp:choice' and 'match:choice'. An expression does not carry its type, so decide it from the module: a match by whether its union names a choice in module.types; a comparison by its operands, where a str literal, or a variable that is a parameter of the function with that type, tells the type. A comparison whose operands tell nothing is not counted. Keep the function's signature.
  Tests in packages/drt/tests/generate.test.ts: over the sample the file uses today, each new key is above 0 and every existing key still is; every generated body stays within BODY_SIZE; every program is well typed by the checks already there, extended for the two types. packages/drt/tests/semantics.test.ts runs the programs in Lean and Node and must pass; if it pins numbers that depend on the seed, update those.
  Invariant: a generated program never compares values of two different types, so Node and the evaluator never meet a comparison the language does not have.
files:
  create: []
  modify:
    - packages/drt/src/generate.ts
    - packages/drt/tests/generate.test.ts
    - packages/drt/tests/semantics.test.ts
tests:
  - packages/drt/tests/generate.test.ts
  - packages/drt/tests/semantics.test.ts
context:
  read:
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/pool.ts
    - packages/drt/src/print-js.ts
    - packages/drt/src/semantics.ts
    - packages/frontend/src/ast.ts
    - packages/frontend/src/index.ts
    - docs/ast-schema.md
  patterns: "the union match at the end of choices(), and the NON_ZERO constants"
```

### Step s5: Random inputs for properties can hold and repair text

An assumption such as `hold.worker = id` is seldom met by chance. The generator repairs an input until it holds.

```yaml step
id: s5
wave: 2
complexity: complex
class: undo
dependsOn: [s1, s2]
goal: |
  Let packages/properties/src/inputs.ts work with text. Lean describes a statement with the types { kind: 'text' } and { kind: 'choice', name }, the declaration { kind: 'choice', name, values }, and the term { kind: 'str', value } for a text literal or a fixed value. BinderType and Term in runner.ts are built from AstType and AstExpr, which have these kinds already.
  1. placeOf: case 'str' returns constant(term.value). A match in a TypeScript function's body whose union is a choice tests the variable itself and not a tag field: in the 'match' cases of evaluation and of repair, use the variable's value when the name is a declared choice. scope.tags holds the tag field per union; leave choices out of it.
  2. repairComparison with op 'ne' on a string: when the current value is one of the values of a declared choice, draw from the other values of that choice; otherwise set it to scope.g(texts), with texts from @zodac/drt. 'eq' needs no change: it copies one side to the other.
  3. readable: 'text' is a string without a lone surrogate (test with /\p{Cs}/u); 'choice' is one of the declared values.
  4. Lean's name of a type is a full name such as Golden.Module.Coverage, while a function's body uses the short name; follow what is done for unions.
  Export texts from packages/drt/src/index.ts.
  Tests in packages/properties/tests/inputs.test.ts, in the style of the file: an equality of two ids is met in at least 90 of 100 inputs; an inequality of two ids that start equal; an equality of a field with a fixed value, and an inequality with one; ids inside a list under 'every'; a function whose body matches on a fixed text and is used as an assumption; and no input ever holds a text the choice does not have.
  Invariant: every input handed to Lean is readable for its type.
files:
  create: []
  modify:
    - packages/properties/src/inputs.ts
    - packages/properties/tests/inputs.test.ts
    - packages/drt/src/index.ts
tests:
  - packages/properties/tests/inputs.test.ts
context:
  read:
    - packages/properties/src/runner.ts
    - packages/drt/src/arbitrary.ts
    - packages/frontend/src/ast.ts
    - lean/PropertyRun/Describe.lean
    - docs/ast-schema.md
  patterns: "the 'bool' handling in repairComparison and the 'literal' case of readable"
```

### Step s6: Random TypeScript programs with ids and fixed text

Earlier shapes missed ordinary code twice, because nobody had listed it. These six come from the code an outside trial could not write. The main session writes the shares file after the run, because it needs a command the agents cannot run.

```yaml step
id: s6
wave: 2
complexity: standard
class: undo
dependsOn: [s1]
goal: |
  Add six shapes with text to the generator of random TypeScript programs, in a new file packages/cli/src/programs/shapes-text.ts that exports TEXT_SHAPES: readonly ShapeWriter[].
  1. program.ts: Type gains { kind: 'id'; name?: string } (typeText: name ?? 'string') and ChoiceType = { kind: 'choice'; name: string; values: readonly string[] } (typeText: its name). The existing kind 'text' means a type written by hand and stays.
  2. world.ts: World gains choice(): ChoiceType, which reuses a declared one half of the time as union() does, and otherwise declares export type <Name> = 'a' | 'b' | … with three or four distinct values, two of them picked from ['in-progress', 'people:read', '2xx', 'open', 'not found'] and the rest names with the role 'tag'. It gains idType(): Type, which is { kind: 'id' } or, half of the time, a brand it declares once per program as export type <Name> = Brand<string, '<Name>'>. value(): a choice gives a read or a quoted literal; an id gives a read, and throws the error that 'text' throws when none is in scope, because a theorem file cannot make up an id. In shapes-lists.ts, hasText also returns true for 'id', so no list shape asks for an id literal.
  3. The shapes, each with one exported function:
   - id-compared: (record with an id field and an int field, id) => return r.owner === id ? <int> : <int>, or half of the time an && with an int comparison, returning a boolean.
   - id-kept: (record with an id field, list of ids) => return ids.includes(r.owner) ? r.owner : null, result <id> | null.
   - choice-switched: (choice, int) => a switch with one case per value, each returning an int expression; half of the time the last cases become a default.
   - choice-compared: (record with a choice field, boolean) => return r.state === 'v' && flag, also with !== and ||.
   - choice-or-null: (record with a choice field and an int field, int) => if (<comparison>) return null, then return r.state, result <Choice> | null.
   - choice-in-list: (list of choices, choice) => return items.includes('v') || items.includes(state).
  4. generate.ts: WRITERS is [...VALUE_SHAPES, ...LIST_SHAPES, ...TEXT_SHAPES].
  5. packages/cli/tests/programs/shapes.theorem.ts.txt: one reference example per new shape, under a line '// <shape name>' like the others, with the types they need added beside the existing ones.
  6. Tests: a new packages/cli/tests/programs/shapes-text.test.ts with the checks of shapes-values.test.ts (names, reference example, structure by a regular expression, 60 seeds accepted by the frontend, at least 10 different texts, all shapes together); program.test.ts and world.test.ts for the new kinds; generate.test.ts: 79 shapes, SHAPES is values, lists, texts in this order, and the sample of 260 programs becomes 290, which holds every shape at least 20 times. If 290 is not enough, use the next multiple of 10 that is, and report the number.
  Do not write packages/cli/programs/shares.json. run.test.ts builds the reference file in Lean and compares it with Node; it needs a change only where it lists shapes by name.
files:
  create:
    - packages/cli/src/programs/shapes-text.ts
    - packages/cli/tests/programs/shapes-text.test.ts
  modify:
    - packages/cli/src/programs/program.ts
    - packages/cli/src/programs/world.ts
    - packages/cli/src/programs/generate.ts
    - packages/cli/src/programs/shapes-lists.ts
    - packages/cli/tests/programs/shapes.theorem.ts.txt
    - packages/cli/tests/programs/program.test.ts
    - packages/cli/tests/programs/world.test.ts
    - packages/cli/tests/programs/generate.test.ts
    - packages/cli/tests/programs/shapes-lists.test.ts
    - packages/cli/tests/programs/run.test.ts
tests:
  - packages/cli/tests/programs/shapes-text.test.ts
  - packages/cli/tests/programs/program.test.ts
  - packages/cli/tests/programs/world.test.ts
  - packages/cli/tests/programs/generate.test.ts
  - packages/cli/tests/programs/shapes-lists.test.ts
  - packages/cli/tests/programs/run.test.ts
context:
  read:
    - packages/cli/src/programs/shapes-values.ts
    - packages/cli/tests/programs/shapes-values.test.ts
    - packages/cli/src/programs/words.ts
    - packages/cli/src/programs/random.ts
    - packages/cli/src/programs/run.ts
    - docs/writing-theorem-files.md
  patterns: "shapes-values.ts and its test"
```

### Step s7: Broken ids behave like valid ones

The argument for keeping the Lean `String`: a function can only ask whether two ids are equal. This test holds the frontend to it.

```yaml step
id: s7
wave: 2
complexity: standard
class: undo
dependsOn: [s1]
goal: |
  Write packages/drt/tests/broken-text.test.ts. A JavaScript string can hold half of a surrogate pair, which a Lean String cannot, so the codec refuses it and no comparison with Lean covers it. The claim to test: a theorem file can only compare ids for equality, so giving a function broken ids instead of valid ones with the same pattern of equality changes nothing but the ids in its result.
  Compile examples/golden/fixtures/text-values.theorem.ts with compileFile from @zodac/frontend, with the repository root as sourceRoot, and import the same file as a module. Draw calls with sampleCalls from ../src/arbitrary.ts and a fixed seed, for every function without a function type among its parameters or in its result. Keep the calls whose strings are all in TEXT_IDS, which ../src/arbitrary.ts exports, or among the values of the module's choices, and raise the number of runs until at least 100 calls are kept for every function that takes an id. No value of a choice may be in TEXT_IDS: assert it. BROKEN has as many entries as TEXT_IDS, all different: '\ud83d', '\ude00', 'a\ud800' and '\udc00\ud800'. rename(value) walks arrays and plain objects and replaces a string in TEXT_IDS by the entry of BROKEN at the same index; other strings stay, so a fixed value is never touched.
  For each kept call, fn(...rename(args)) must equal rename(fn(...args)) by toStrictEqual. Also assert that encode from @zodac/codec refuses each entry of BROKEN, which is why this test exists. Name the function and the arguments in the failure message, with JSON.stringify and bigints as text.
  Prove that the test can fail: run the same check on a function written in the test that returns 1n when id.length > 2 and 0n otherwise, and expect a difference.
files:
  create:
    - packages/drt/tests/broken-text.test.ts
  modify: []
tests:
  - packages/drt/tests/broken-text.test.ts
context:
  read:
    - packages/drt/src/arbitrary.ts
    - packages/drt/src/protocol.ts
    - packages/codec/src/index.ts
    - packages/frontend/src/index.ts
    - examples/golden/fixtures/text-values.theorem.ts
    - examples/golden/tests/patterns.test.ts
  patterns: "examples/golden/tests/patterns.test.ts for compileFile on a fixture"
```

## Success Criteria

The foundation delivers 1 to 3 before the run, and its files are in the tree. The steps deliver 5 and 6. Number 4 needs the shares the main session writes after the run, and 7 is the developer's. None of 1, 2, 3, 4 and 7 is a gap of a step.

1. Every function of `Acceptance.TextValues` is proven, and Node agrees on at least 2,000 inputs each.
2. The statement checker refuses every wrong translation of F3.
3. No generated Lean of the golden modules changes, and all 38 approvals stay valid.
4. The six new shapes prove at 100%, and no share is lower.
5. A property about a quoted value prints without a note, and one with any other quoted name still cannot be approved.
6. `zodac test` finds a counterexample to a wrong rule about ids.
7. The outside trial runs again with its ids and fixed text as they are in production, and reports how many of the 113 lines of conversion are left. The developer runs it after the commit.

## Out of scope

- Comparing an id with a literal, joining text, its length, its order, templates and searching inside text.
- `Checked` brands over text.
- Reading a record by a fixed text key, membership in a constant `Set`, and text keys in `OrderedMap`.
- A suffix for the ten names Lean generates. They are rejected with a message.
- Mutants that change one fixed value to another.
- Dates, which are the next feature.

## Key Design Decisions

1. **AST version 6.** [Migrate] Approved by the developer. Chose a new version over staying on 5, because every earlier extension got one and an old tool then says clearly that it is too old. Commits us to one changed line in each of the 15 AST files.
2. **The statement checker learns a text id and a fixed text type.** [Migrate] Approved by the developer. Chose a type of its own for fixed text over a plain `String`, because Lean then knows every value and a `switch` can cover them all.
3. **Quote a name only when Lean needs it, and use one rule for tags and fixed text.** [Migrate] Settled in the brief. The ten names and values with `»` are rejected.
4. **Text stays a Lean `String`.** [Migrate] Settled in the brief. Chose it over 16-bit code units, which would change the text that tags, the evaluator, the codec and the checker share. Step s7 tests the argument that nothing is lost.
5. **An id is never compared with a literal, and text is never joined.** [Migrate] Settled in the brief. The specification allowed joining, so this narrows it.
6. **A quoted value no longer prevents an approval.** [Migrate] The brief settled the extra line on the signing screen. At plan time it turned out that today's warning also blocks the approval, so the warning has to go for these values. It stays for every other name in quotes.
7. **The foundation is not part of the run.** [Undo] The lock file forces it. It also gives the developer a point to look at the statement checker.
8. **A fixed value in the AST names its type.** [Repair] Found while building. `str` has an optional `type`, and the generated Lean reads each text from a constant, `Leave.text__sick`. Chose it over working the type out in the renderer, because two types can share a value and the renderer could not tell them apart. The checker drops the key. A step may leave it out: without it, a `str` is still compared by its text.
9. **More values are rejected than the ten names and `»`.** [Migrate] Approved by the developer. Also `below` and `brecOn` in a union that contains itself, `true__`, `false__`, anything that starts with `encode__` or `text__`, a carriage return, and half of a surrogate pair. **Options**: (a) reject them with S139 (built); (b) let Lean fail on them; (c) a documented suffix later.
10. **The statement checker reads values only through what the kernel makes.** [Migrate] Approved by the developer. A review forged a `casesOn`, which Lean writes as an ordinary definition, and a wrong function was reported as proven. Unions had the same weakness before this plan. **Options**: (a) the recursor and the primitive projections (built); (b) compare each `casesOn` and projection with Lean's own; (c) leave it, since the translator never writes such a module.

## Open risks for the end-of-run review

- **A value with a character outside ASCII**, such as `'café'`, compiles and proves, but a property that shows it still cannot be approved, because of the check for unexpected characters. Options: leave it, or allow letters of other languages later.
- **CI time.** The sample of random programs grows from 260 to about 290.
- **Names in Lean.** A property about `people:read` reads `.«people:read»`. If that turns out to be hard to read, the alternative is a plain name with a table beside it.

## Wave Plan

| Wave | Steps | Why they are independent |
| --- | --- | --- |
| 1 | s1, s2, s3 | Three separate tools: the comparison with Node, the property tests in Lean, and the signing screen. No file is shared. |
| 2 | s4, s5, s6, s7 | All draw random text from s1, and s5 also reads what s2 describes. Each has its own files. |

The foundation leaves a green tree, so wave 1 starts from one. The plan has 7 steps, so the full checks run once, at the end.

## Affected Files Summary

| File | Change | Step |
| --- | --- | --- |
| `docs/properties.md` | changed | s3 |
| `lean/PropertyCheck/Print.lean` | changed | s3 |
| `lean/PropertyCheck/Tests.lean` | changed | s3 |
| `lean/PropertyFixtures/Quoted.lean` | new | s3 |
| `lean/PropertyRun/Compile.lean` | changed | s2 |
| `lean/PropertyRun/Decode.lean` | changed | s2 |
| `lean/PropertyRun/Describe.lean` | changed | s2 |
| `lean/PropertyRun/Fixtures.lean` | changed | s2 |
| `lean/PropertyRun/Literal.lean` | changed | s2 |
| `lean/PropertyRun/Tests.lean` | changed | s2 |
| `packages/cli/src/programs/generate.ts` | changed | s6 |
| `packages/cli/src/programs/program.ts` | changed | s6 |
| `packages/cli/src/programs/shapes-lists.ts` | changed | s6 |
| `packages/cli/src/programs/shapes-text.ts` | new | s6 |
| `packages/cli/src/programs/world.ts` | changed | s6 |
| `packages/cli/tests/programs/generate.test.ts` | changed | s6 |
| `packages/cli/tests/programs/program.test.ts` | changed | s6 |
| `packages/cli/tests/programs/run.test.ts` | changed | s6 |
| `packages/cli/tests/programs/shapes-lists.test.ts` | changed | s6 |
| `packages/cli/tests/programs/shapes-text.test.ts` | new | s6 |
| `packages/cli/tests/programs/shapes.theorem.ts.txt` | changed | s6 |
| `packages/cli/tests/programs/world.test.ts` | changed | s6 |
| `packages/drt/src/arbitrary.ts` | changed | s1 |
| `packages/drt/src/generate.ts` | changed | s4 |
| `packages/drt/src/index.ts` | changed | s5 |
| `packages/drt/src/pool.ts` | changed | s1 |
| `packages/drt/src/print-js.ts` | changed | s1 |
| `packages/drt/tests/arbitrary.test.ts` | changed | s1 |
| `packages/drt/tests/broken-text.test.ts` | new | s7 |
| `packages/drt/tests/generate.test.ts` | changed | s4 |
| `packages/drt/tests/pool.test.ts` | changed | s1 |
| `packages/drt/tests/print-js.test.ts` | changed | s1 |
| `packages/drt/tests/semantics.test.ts` | changed | s4 |
| `packages/properties/src/inputs.ts` | changed | s5 |
| `packages/properties/tests/inputs.test.ts` | changed | s5 |

The foundation changes `packages/frontend/`, `packages/lint/`, `lean/Ast/`, `lean/Semantics/`, `lean/StatementCheck/`, `lean/Translate/`, `lean/CheckFixtures/`, `lean/Acceptance/`, the AST files, `zodac.lock`, and the docs of F6.

Not touched: the registries, `approvers`, `lean/PropertyCheck/Freeze.lean`, and the meaning of `eval`.

## Runbook (main session)

### Before the run

1. The developer commits this plan and its script.
2. Record decisions 1 to 6 with `pnpm decision add`, decided by the developer.
3. Do F1 to F6. Run `pnpm zodac compile --config zodac.config.json`, and check that it writes no golden Lean file.
4. Run every check of the gate, and `pnpm programs check`: no share may fall.
5. Review the trusted base as `.claude/REVIEW-RISKS.md` describes: one agent on the statement checker, and one on the renderer and the names. Fix what holds.
6. Show the developer the change to `lean/StatementCheck/Check.lean` and the translations it refuses. **Stop until the developer says to go on.** The developer may commit here.

### The run

1. The developer asks to run it: Workflow with `scriptPath: roadmap/workflows/text-ids-and-fixed-text.mjs`. It goes from the first wave to the result without stopping.
2. On green, the scribe has written the Progress section. Check it against `results`.
3. If `status` is `blocked`: fix the plan for the blocked steps and the code for the red ones, regenerate the script, and run it again with `args: { completed: <the returned results> }` and no `resumeFromRunId`. If it is `red`: fix what remains in the main session or plan again. Read the `acceptance` report even on green.

### After the run

1. `pnpm zodac compile --config zodac.config.json --check` exits 0: the run changes nothing the lock hashes.
2. `pnpm programs update --programs <the number of s6>` writes the shares. A lower share needs a decision of the developer.
3. `/simplify`, then the two review passes of `.claude/REVIEW-RISKS.md`. Verify each finding, fix what matters, list the rest, and repeat the second pass over what the fixes changed.
4. Record every decision an agent reports.
5. End with the Final report: Commit, Changes, Review first, Decisions, Problems. Never `git add` or `git commit`.
6. After the developer's commit: `pnpm build`, and the outside trial of Success Criterion 7.
7. When the plan is complete and the developer agrees, move it to `roadmap/archive/` and delete its script.

## Progress
