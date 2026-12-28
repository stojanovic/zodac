export const meta = {
  name: 'text-ids-and-fixed-text',
  description: 'Execute roadmap/text-ids-and-fixed-text.md: 2 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/text-ids-and-fixed-text.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/text-ids-and-fixed-text.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Teach the differential random tests to draw and print text. The AST is version 6. A text id has the type { kind: 'text' }. An unchecked brand may have { kind: 'text' } as its base. Fixed text is the declaration { kind: 'choice', name, values: readonly string[] } with two or more distinct values, and the type { kind: 'choice', name }. A text value is the expression { kind: 'str', value }. A match whose 'union' names a choice tests the variable itself: { kind: 'match', on, union: <choice name>, arms: [{ tag: <value>, body }], default }. At run time an id and a fixed value are plain JavaScript strings, and Value.str in Lean.\n1. packages/drt/src/arbitrary.ts: export const TEXT_IDS: readonly string[] = ['id0', 'id1', 'id2', 'id3']. Export const texts = (): fc.Arbitrary<string> => fc.oneof({ arbitrary: fc.constantFrom(...TEXT_IDS), weight: 6 }, { arbitrary: fc.constantFrom('', 'in-progress', 'é', '🙂'), weight: 1 }, { arbitrary: fc.string({ maxLength: 6 }), weight: 1 }). fc.string without a unit draws printable ASCII, so it never holds a lone surrogate, which the codec refuses. drawFor: case 'text' returns texts(); case 'choice' returns fc.constantFrom(...declOf(type, types, 'choice').values). brandFor already returns the base for a brand without a check, so a branded id needs no change there.\n2. packages/drt/src/pool.ts, constantOf: 'text' gives { kind: 'str', value: '' }, 'choice' gives { kind: 'str', value: <its first declared value> }. shapesOf keeps refusing a declaration of another kind.\n3. packages/drt/src/print-js.ts: a 'str' expression and a string tag print as JSON.stringify(value), since a value may now be any text; a value that is no string is still refused with the message there today. A field, parameter or function name is still printed only when it is an identifier. Unions becomes a map from a declared name to its tag field, or to undefined for a choice; a match on a choice compares the variable itself, as in (c === \"in-progress\" ? … : …), and an unknown name still throws 'no union named <name>'. Take choices from module.types as unions are taken today.\nTests, in the existing files: over 2000 draws of a pair of ids at least a fifth are equal and at least a fifth differ; no drawn id holds a lone surrogate; a choice draws every value and nothing else; a branded id draws ids; a list, a record field and a nullable of each; printed code, evaluated in Node, for === on ids, a str with a quote, a backslash and a line break in it, and a match on a choice with and without a default; a pool function for a function type that returns an id and one that returns a choice. Existing tests that pin single quotes around a printed string change to double quotes, and tests that a non-identifier tag is refused become tests that it is printed exactly.\nInvariant: every value drawn for a type is one the codec encodes and decodes to itself.",
    "files": {
      "create": [],
      "modify": [
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/pool.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/pool.test.ts",
        "packages/drt/tests/print-js.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/arbitrary.test.ts",
      "packages/drt/tests/pool.test.ts",
      "packages/drt/tests/print-js.test.ts"
    ],
    "context": {
      "read": [
        "docs/ast-schema.md",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/index.ts",
        "packages/codec/src/index.ts"
      ],
      "patterns": "the 'bool' and 'literal' cases in arbitrary.ts and pool.ts"
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Let PropertyRun read and describe text. In generated Lean a text id is String, a branded id is abbrev WorkerId := String, and fixed text is an inductive type whose constructors have no fields and are encoded as their exact text: inductive Coverage where | all | «in-progress», with instance : Encode Coverage := ⟨fun | .all => .str \"all\" | .«in-progress» => .str \"in-progress\"⟩. Always take the text from the Encode instance, never from the constructor's name. Semantics has the instance Encode String.\n1. lean/PropertyRun/Compile.lean: add def textsOf? (t : Expr) : MetaM (Option (List (Name × String))). For an inductive type with an Encode instance where every constructor has no arguments and its encoding reduces to Semantics.Value.str of a string literal, it gives the constructors with their texts, else none. Two constructors with one text are an error that names the type. readerFor: before the inductive case, when textsOf? gives a list, build a reader from a new readChoice in lean/PropertyRun/Decode.lean: def readChoice {α : Type} (text : String) (value : α) (next : Read α) : Read α := fun j => if j == .str text then .ok value else next j, ending in noVariant. Register it like the readers of other inductive types. shapesOf stays as it is and still refuses such a type.\n2. lean/PropertyRun/Literal.lean, literal: a choice gives the constructor whose text the JSON holds, else the error 'no variant of … matches …' that is there today.\n3. lean/PropertyRun/Describe.lean, typeJson: String gives {\"kind\": \"text\"}; a choice is declared as {\"kind\": \"choice\", \"name\", \"values\": [its texts in constructor order]} and referred to as {\"kind\": \"choice\", \"name\"}. termJson: a String literal, and a constructor of a choice, both give {\"kind\": \"str\", \"value\": <the text>}.\n4. lean/PropertyRun/Fixtures.lean: add an inductive type Channel with the constructors mail and «in-person», its Encode instance as above, and three theorems with simple proofs: text_binder (a b : String) (h : a = b) : b = a, choice_binder (c : Channel) (h : c ≠ .mail) : c = .«in-person», and choice_in_list (cs : List Channel) (o : Option Channel) (h : o = some .mail) : o ≠ none.\n5. lean/PropertyRun/Tests.lean: each of the three is tested on JSON inputs with the expected counts; a text no value has is counted as invalid with the message of noVariant; describe gives the exact JSON for text_binder and choice_binder; the kernel decides choice_binder at one input, as the existing tests do for other statements.\nInvariant: a value that is read back from JSON encodes to the same JSON.",
    "files": {
      "create": [],
      "modify": [
        "lean/PropertyRun/Compile.lean",
        "lean/PropertyRun/Decode.lean",
        "lean/PropertyRun/Literal.lean",
        "lean/PropertyRun/Describe.lean",
        "lean/PropertyRun/Fixtures.lean",
        "lean/PropertyRun/Tests.lean"
      ]
    },
    "tests": [
      "lean/PropertyRun/Tests.lean"
    ],
    "context": {
      "read": [
        "lean/Semantics/Core.lean",
        "lean/PropertyRun/Evaluate.lean",
        "lean/PropertyRun/Mutate.lean",
        "lean/PropertyRun/Elab.lean",
        "lean/Codec/Value.lean"
      ],
      "patterns": "readVariant and inductiveReader for the readers, two_instances and union_equality in Fixtures.lean for the theorems"
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Change how lean/PropertyCheck/Print.lean treats names in quotes. Settled by the developer (decision 6 of the plan): the printed Lean stays as it is, because Lean reads it back; a quoted value gets a line that says which text it is, and no longer a note.\nIn printProperty, after text is built: call a constructor of an inductive type among d.items a quoted value when all of this holds: it has no arguments; its last name component is written «n»; every character of n is printable ASCII (codes 32 to 126); so n holds neither « nor ». Find every occurrence of «…» in text. An occurrence is explained when it is the last component of a quoted value and stands in one of two places: directly after a full stop, as in Channel.«in-progress»; or in printItem's list of constructors, where a line is exactly two spaces, a bar, a space and the quoted name. When there is at least one occurrence and every one is explained:\n- put a section first, before TYPES, with the title VALUES IN QUOTES and one line per distinct quoted value that occurs, in the order of the types and their constructors: two spaces, the quoted name, ' is the text ', and the text as a JSON string (Lean.Json.compress of Json.str n);\n- leave « and » out of the check for unexpected characters, and add no note for them.\nWhen one occurrence is not explained, everything stays as today: both notes, and no section. A text without « stays byte for byte as today, so nothing changes for properties approved now. The frozen text and the digest (Freeze.lean) are not touched.\nTests: a new fixture lean/PropertyFixtures/Quoted.lean with inductive Permission where | read | «people:read» | «in-progress», a def that matches on it, theorems whose statements use the values directly, through that def, and in a list; a theorem that also uses a def named «0 ≤ balance ∧ True»; a type with a constructor whose quoted name holds an é; and a type with a quoted constructor that takes an argument. In lean/PropertyCheck/Tests.lean, next to the tests of Misleading: the exact section and no notes for the first ones; both notes and no section for each of the other three. The existing expectations for by_name and Ambiguous stay unchanged.\ndocs/properties.md, in Known limits, the entry about properties that mislead nobody: add that a value in quotes, such as .«in-progress», is explained above the statement, and that any other name in quotes still cannot be approved.\nInvariant: a quoted name that is not a listed value without arguments still prevents an approval; the test with «0 ≤ balance ∧ True» shows it.",
    "files": {
      "create": [
        "lean/PropertyFixtures/Quoted.lean"
      ],
      "modify": [
        "lean/PropertyCheck/Print.lean",
        "lean/PropertyCheck/Tests.lean",
        "docs/properties.md"
      ]
    },
    "tests": [
      "lean/PropertyCheck/Tests.lean"
    ],
    "context": {
      "read": [
        "lean/PropertyCheck/Assume.lean",
        "lean/PropertyCheck/Freeze.lean",
        "lean/PropertyCheck/Check.lean",
        "lean/PropertyFixtures/Misleading.lean",
        "lean/PropertyFixtures/Ambiguous.lean",
        "lean/PropertyFixtures/Patterns.lean",
        "lean/lakefile.toml"
      ],
      "patterns": "the by_name expectation in PropertyCheck/Tests.lean and the fixture Misleading.lean. PropertyFixtures is built by a glob, so a new module needs no entry in lakefile.toml"
    }
  },
  {
    "id": "s4",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s1"
    ],
    "goal": "Extend packages/drt/src/generate.ts so that the random AST programs hold text. The AST is version 6. A text id has the type { kind: 'text' }. An unchecked brand may have { kind: 'text' } as its base. Fixed text is the declaration { kind: 'choice', name, values: readonly string[] } with two or more distinct values, and the type { kind: 'choice', name }. A text value is the expression { kind: 'str', value }. A match whose 'union' names a choice tests the variable itself: { kind: 'match', on, union: <choice name>, arms: [{ tag: <value>, body }], default }. At run time an id and a fixed value are plain JavaScript strings, and Value.str in Lean.\n1. const TEXT: AstType = { kind: 'text' }. Every program declares one choice, first in its types, so that records may use it: { kind: 'choice', name: `p${index}C`, values: ['v0', 'in-progress', 'open'] }. The names of the records and of the union stay as they are.\n2. valueTypes returns TEXT and each choice next to the named types. The field types a program draws for its records and its union's variants also include TEXT and the program's choice.\n3. computeFeasible: 'text' and 'choice' are true at any budget. choices: for 'text' a literal { kind: 'str', value } from TEXT_IDS, which ./arbitrary.ts exports; for 'choice' a literal from its declared values.\n4. For 'bool': offer { kind: 'cmp', op: eq or ne } on two operands of type TEXT, and on two operands of one choice.\n5. A scope variable of a choice type can be matched as a union variable is: distinct arms in random order, with or without a default by the same rules, tag = the value, union = the choice's name. No arm gains a read. Use least and share as the union case does, and matched so that it is not matched again inside its own arm.\n6. coverage gets the keys 'cmp:text', 'cmp:choice' and 'match:choice'. An expression does not carry its type, so decide it from the module: a match by whether its union names a choice in module.types; a comparison by its operands, where a str literal, or a variable that is a parameter of the function with that type, tells the type. A comparison whose operands tell nothing is not counted. Keep the function's signature.\nTests in packages/drt/tests/generate.test.ts: over the sample the file uses today, each new key is above 0 and every existing key still is; every generated body stays within BODY_SIZE; every program is well typed by the checks already there, extended for the two types. packages/drt/tests/semantics.test.ts runs the programs in Lean and Node and must pass; if it pins numbers that depend on the seed, update those.\nInvariant: a generated program never compares values of two different types, so Node and the evaluator never meet a comparison the language does not have.",
    "files": {
      "create": [],
      "modify": [
        "packages/drt/src/generate.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/semantics.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/generate.test.ts",
      "packages/drt/tests/semantics.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/pool.ts",
        "packages/drt/src/print-js.ts",
        "packages/drt/src/semantics.ts",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/index.ts",
        "docs/ast-schema.md"
      ],
      "patterns": "the union match at the end of choices(), and the NON_ZERO constants"
    }
  },
  {
    "id": "s5",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s1",
      "s2"
    ],
    "goal": "Let packages/properties/src/inputs.ts work with text. Lean describes a statement with the types { kind: 'text' } and { kind: 'choice', name }, the declaration { kind: 'choice', name, values }, and the term { kind: 'str', value } for a text literal or a fixed value. BinderType and Term in runner.ts are built from AstType and AstExpr, which have these kinds already.\n1. placeOf: case 'str' returns constant(term.value). A match in a TypeScript function's body whose union is a choice tests the variable itself and not a tag field: in the 'match' cases of evaluation and of repair, use the variable's value when the name is a declared choice. scope.tags holds the tag field per union; leave choices out of it.\n2. repairComparison with op 'ne' on a string: when the current value is one of the values of a declared choice, draw from the other values of that choice; otherwise set it to scope.g(texts), with texts from @zodac/drt. 'eq' needs no change: it copies one side to the other.\n3. readable: 'text' is a string without a lone surrogate (test with /\\p{Cs}/u); 'choice' is one of the declared values.\n4. Lean's name of a type is a full name such as Golden.Module.Coverage, while a function's body uses the short name; follow what is done for unions.\nExport texts from packages/drt/src/index.ts.\nTests in packages/properties/tests/inputs.test.ts, in the style of the file: an equality of two ids is met in at least 90 of 100 inputs; an inequality of two ids that start equal; an equality of a field with a fixed value, and an inequality with one; ids inside a list under 'every'; a function whose body matches on a fixed text and is used as an assumption; and no input ever holds a text the choice does not have.\nInvariant: every input handed to Lean is readable for its type.",
    "files": {
      "create": [],
      "modify": [
        "packages/properties/src/inputs.ts",
        "packages/properties/tests/inputs.test.ts",
        "packages/drt/src/index.ts"
      ]
    },
    "tests": [
      "packages/properties/tests/inputs.test.ts"
    ],
    "context": {
      "read": [
        "packages/properties/src/runner.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/frontend/src/ast.ts",
        "lean/PropertyRun/Describe.lean",
        "docs/ast-schema.md"
      ],
      "patterns": "the 'bool' handling in repairComparison and the 'literal' case of readable"
    }
  },
  {
    "id": "s6",
    "wave": 2,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s1"
    ],
    "goal": "Add six shapes with text to the generator of random TypeScript programs, in a new file packages/cli/src/programs/shapes-text.ts that exports TEXT_SHAPES: readonly ShapeWriter[].\n1. program.ts: Type gains { kind: 'id'; name?: string } (typeText: name ?? 'string') and ChoiceType = { kind: 'choice'; name: string; values: readonly string[] } (typeText: its name). The existing kind 'text' means a type written by hand and stays.\n2. world.ts: World gains choice(): ChoiceType, which reuses a declared one half of the time as union() does, and otherwise declares export type <Name> = 'a' | 'b' | … with three or four distinct values, two of them picked from ['in-progress', 'people:read', '2xx', 'open', 'not found'] and the rest names with the role 'tag'. It gains idType(): Type, which is { kind: 'id' } or, half of the time, a brand it declares once per program as export type <Name> = Brand<string, '<Name>'>. value(): a choice gives a read or a quoted literal; an id gives a read, and throws the error that 'text' throws when none is in scope, because a theorem file cannot make up an id. In shapes-lists.ts, hasText also returns true for 'id', so no list shape asks for an id literal.\n3. The shapes, each with one exported function:\n - id-compared: (record with an id field and an int field, id) => return r.owner === id ? <int> : <int>, or half of the time an && with an int comparison, returning a boolean.\n - id-kept: (record with an id field, list of ids) => return ids.includes(r.owner) ? r.owner : null, result <id> | null.\n - choice-switched: (choice, int) => a switch with one case per value, each returning an int expression; half of the time the last cases become a default.\n - choice-compared: (record with a choice field, boolean) => return r.state === 'v' && flag, also with !== and ||.\n - choice-or-null: (record with a choice field and an int field, int) => if (<comparison>) return null, then return r.state, result <Choice> | null.\n - choice-in-list: (list of choices, choice) => return items.includes('v') || items.includes(state).\n4. generate.ts: WRITERS is [...VALUE_SHAPES, ...LIST_SHAPES, ...TEXT_SHAPES].\n5. packages/cli/tests/programs/shapes.theorem.ts.txt: one reference example per new shape, under a line '// <shape name>' like the others, with the types they need added beside the existing ones.\n6. Tests: a new packages/cli/tests/programs/shapes-text.test.ts with the checks of shapes-values.test.ts (names, reference example, structure by a regular expression, 60 seeds accepted by the frontend, at least 10 different texts, all shapes together); program.test.ts and world.test.ts for the new kinds; generate.test.ts: 79 shapes, SHAPES is values, lists, texts in this order, and the sample of 260 programs becomes 290, which holds every shape at least 20 times. If 290 is not enough, use the next multiple of 10 that is, and report the number.\nDo not write packages/cli/programs/shares.json. run.test.ts builds the reference file in Lean and compares it with Node; it needs a change only where it lists shapes by name.",
    "files": {
      "create": [
        "packages/cli/src/programs/shapes-text.ts",
        "packages/cli/tests/programs/shapes-text.test.ts"
      ],
      "modify": [
        "packages/cli/src/programs/program.ts",
        "packages/cli/src/programs/world.ts",
        "packages/cli/src/programs/generate.ts",
        "packages/cli/src/programs/shapes-lists.ts",
        "packages/cli/tests/programs/shapes.theorem.ts.txt",
        "packages/cli/tests/programs/program.test.ts",
        "packages/cli/tests/programs/world.test.ts",
        "packages/cli/tests/programs/generate.test.ts",
        "packages/cli/tests/programs/shapes-lists.test.ts",
        "packages/cli/tests/programs/run.test.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/programs/shapes-text.test.ts",
      "packages/cli/tests/programs/program.test.ts",
      "packages/cli/tests/programs/world.test.ts",
      "packages/cli/tests/programs/generate.test.ts",
      "packages/cli/tests/programs/shapes-lists.test.ts",
      "packages/cli/tests/programs/run.test.ts"
    ],
    "context": {
      "read": [
        "packages/cli/src/programs/shapes-values.ts",
        "packages/cli/tests/programs/shapes-values.test.ts",
        "packages/cli/src/programs/words.ts",
        "packages/cli/src/programs/random.ts",
        "packages/cli/src/programs/run.ts",
        "docs/writing-theorem-files.md"
      ],
      "patterns": "shapes-values.ts and its test"
    }
  },
  {
    "id": "s7",
    "wave": 2,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s1"
    ],
    "goal": "Write packages/drt/tests/broken-text.test.ts. A JavaScript string can hold half of a surrogate pair, which a Lean String cannot, so the codec refuses it and no comparison with Lean covers it. The claim to test: a theorem file can only compare ids for equality, so giving a function broken ids instead of valid ones with the same pattern of equality changes nothing but the ids in its result.\nCompile examples/golden/fixtures/text-values.theorem.ts with compileFile from @zodac/frontend, with the repository root as sourceRoot, and import the same file as a module. Draw calls with sampleCalls from ../src/arbitrary.ts and a fixed seed, for every function without a function type among its parameters or in its result. Keep the calls whose strings are all in TEXT_IDS, which ../src/arbitrary.ts exports, or among the values of the module's choices, and raise the number of runs until at least 100 calls are kept for every function that takes an id. No value of a choice may be in TEXT_IDS: assert it. BROKEN has as many entries as TEXT_IDS, all different: '\\ud83d', '\\ude00', 'a\\ud800' and '\\udc00\\ud800'. rename(value) walks arrays and plain objects and replaces a string in TEXT_IDS by the entry of BROKEN at the same index; other strings stay, so a fixed value is never touched.\nFor each kept call, fn(...rename(args)) must equal rename(fn(...args)) by toStrictEqual. Also assert that encode from @zodac/codec refuses each entry of BROKEN, which is why this test exists. Name the function and the arguments in the failure message, with JSON.stringify and bigints as text.\nProve that the test can fail: run the same check on a function written in the test that returns 1n when id.length > 2 and 0n otherwise, and expect a difference.",
    "files": {
      "create": [
        "packages/drt/tests/broken-text.test.ts"
      ],
      "modify": []
    },
    "tests": [
      "packages/drt/tests/broken-text.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/protocol.ts",
        "packages/codec/src/index.ts",
        "packages/frontend/src/index.ts",
        "examples/golden/fixtures/text-values.theorem.ts",
        "examples/golden/tests/patterns.test.ts"
      ],
      "patterns": "examples/golden/tests/patterns.test.ts for compileFile on a fixture"
    }
  }
]

// The plan's own files and the decision log: written before the run and perhaps not committed yet. Repairs may not touch them.
const BEFORE_RUN = [
  "roadmap/text-ids-and-fixed-text.md",
  "roadmap/workflows/text-ids-and-fixed-text.mjs",
  "roadmap/decision-log.csv",
  "zodac.lock",
  "README.md",
  "docs/",
  "examples/golden/",
  "packages/frontend/",
  "packages/lint/",
  "packages/cli/",
  "packages/drt/",
  "lean/Ast/",
  "lean/Semantics/",
  "lean/StatementCheck/",
  "lean/Translate/",
  "lean/CheckFixtures/",
  "lean/Acceptance/",
  "lean/Golden/",
  "lean/Drt/"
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
  `Changed before the run by the main session, so expected too, where an entry that ends in / stands for everything below it: ${JSON.stringify(BEFORE_RUN)}`,
  'Run the full gate per your agent definition, pnpm build included, and return the structured verdict.',
  'pnpm build refuses to pack Lean files that differ from the last commit, and this plan changes some before the developer commits. When that refusal is its only error, it is planned: do not count it as a failure. Any other error of pnpm build is one.',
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
    `Changed before the run by the main session, so expected too, where an entry that ends in / stands for everything below it: ${JSON.stringify(BEFORE_RUN)}`,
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
