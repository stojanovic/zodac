# Feature Prep: Zodac, a Provable TypeScript → Lean Compiler

Dec 9, 2026 · @Slobodan Stojanovic

This is the final specification for Zodac v1. No open questions remain for the tool. The first adopter's own tasks are listed at the end.

## Purpose

The goal is to have TypeScript-based business logic easily compiled to Lean, verified, and DRTed. The logic stays in TypeScript and gains machine-checked proofs of its important properties.

The model is Cedar's verification-guided development: an executable Lean model, proofs about that model, and differential random testing (DRT) against production code. Cedar wrote its Lean model by hand next to a Rust implementation. Here the Lean side is derived from the TypeScript source, so there is one source of truth.

Two existing approaches fall short of this goal:

- **Annotation-based verification** puts the spec in comments. Annotations are not business logic code, and the two could drift.
- **Emit-only compilers** produce Lean from TypeScript but give no proof that the Lean means what the JavaScript does.

The idea is a JS subset with strict linting rules that compiles easily into Lean, plus a compiler whose output is itself checked by Lean theorems and tested by DRT.

## Objective

Success is a pure business-logic module, written in ordinary TypeScript, about which Lean theorems can be proven with every unproven step named and tested.

The desired end state:

- **Writing code.** Business logic lives in files named like business-logic.theorem.ts, written in a strict subset of TypeScript. Lint rules for oxlint or ESLint reject anything outside the subset, with feedback a coding agent or a human can act on.
- **Compiling.** A build step turns each function into a readable Lean definition, plus a machine-checked theorem that the definition agrees with the subset's formal semantics.
- **Proving.** Business properties are Lean theorems in separate files, stated against the generated definitions. Coding agents write the properties and proofs, and a person approves each property in plain words before it is frozen. A code change that breaks a property breaks the build.
- **Testing.** DRT runs in CI and compares Node against Lean on generated programs and generated inputs.
- **Reporting.** Every function shows three results: translation from AST proven, Node comparison passed on N cases, and named business properties proven.

Ordinary TypeScript and JavaScript functions import the theorem files like any other module, and production keeps running that original TypeScript. Lean runs only at build time.

The tool, named Zodac, is a separate, generic open-source project. Its first adopter is chosen when phase 7 starts: Vacation Tracker, starting with its balance calculation, or graphybara.

## Scope

Zodac is generic, and nothing specific to an adopter lives in it. The first adopter keeps its own material in its own repository.

| Where | What it holds |
| --- | --- |
| Zodac, open source | The subset and lint plugin, the frontend, `eval`, the elaborator, the statement checker, the gate, the lock file, the codec, the DRT and replay harnesses, the golden example, and the documentation for people and AI agents. |
| The first adopter, its own repository | Its real rules as theorem files, recorded production cases, its properties and its policy decisions. For Vacation Tracker, also its days and hours converter. |

The golden example is an approval policy for buying AI API tokens, the kind of rule a software factory needs around its agents' spending. Purchases within a month are auto-approved while the month's committed spend stays at or under $250, escalated to a person up to $1,000, and rejected beyond that. Amounts are held in cents. It ships with an old-style implementation, written with floating-point dollars the way such code usually is, to replay against. It is invented, so it carries hard cases (thresholds, ties, float rounding) without carrying any adopter's rules.

v1 covers all seven phases. Phases 1 to 5 build Zodac against the golden example. Phase 6 documents it for the people and AI agents who will write theorem files. Phase 7 is the first adoption, which tests whether Zodac is usable on real code.

## Approach

The design has six parts: a subset, an untrusted frontend, a Lean semantics, an elaborator that proves its own output, a small standard library, and two DRT loops.

&#91;embedded content: trust chain · 8 parts, 2 DRT loops\]

The elaborator stays untrusted because the highlighted theorem checks its output. The frontend's output is not proven: the end-to-end DRT loop compares it with Node on tested inputs. The dashed DRT loops cover what cannot be proven: that `eval` and the frontend agree with what Node actually runs.

### File convention and lint feedback

A file suffix marks the verified core: `business-logic.theorem.ts`. Everything in a `.theorem.ts` file must be in the subset, and everything in the subset is compiled to Lean.

`.zodac.ts` is accepted as a second suffix, and theorem files live in a configured directory. Lint and the frontend check both rules.

- **Imports in.** A theorem file imports only other theorem files and the subset's standard library.
- **Imports out.** Any TypeScript or JavaScript file imports a theorem file as an ordinary module. No Lean is needed to run it.
- **Lint is the feedback loop.** Rules for oxlint or ESLint check theorem files as they are written, in the editor and in agent runs.
- **Feedback is written to be acted on.** Each diagnostic gives a stable code, the construct found, why the subset excludes it, and the in-subset rewrite. A coding agent can fix it without a human.
- **The frontend is the authority.** Lint gives fast feedback. The frontend repeats every check at compile time, so a missed lint rule cannot let code through.

Lean property files sit next to their theorem file or in a separate proofs directory. A project setting chooses which.

Rules that need type information are the hard case: truthiness, exhaustive `switch`, non-discriminated unions. [Oxlint's JS plugins](https://oxc.rs/docs/guide/usage/linter/js-plugins) use an ESLint-compatible API and are in alpha, and custom rules there cannot use TypeScript types yet. Those checks come from built-in type-aware rules where one exists, and from the frontend otherwise.

### The subset

Every program the subset accepts is also accepted by `tsc --strict`. All compiled functions are total: they terminate on every input.

| Area | In | Out |
| --- | --- | --- |
| Values | `const`; function-local `let` only as a loop accumulator | Top-level mutation, property and element assignment |
| Types | Records, discriminated unions, `T \| null`, parametric generics | `any`, `unknown`, intersections other than brands, mapped and conditional types, optional properties |
| Control flow | `if`, ternary, exhaustive `switch`, `for…of`, bounded `for` | Truthiness, unbounded `while` |
| Functions | Declarations, arrows, higher-order functions, structural recursion | `async`, generators, `this`, inheritance |
| Failure | `Result<T, E>` return types | `throw`, `try`/`catch` |
| Numbers | Integers as bigint, with every quantity held as a scaled whole number | Floating point |
| Collections | Immutable arrays with `map`, `filter`, `reduce`, `concat`, `slice`; a pure stable sort by integer keys; an ordered map keyed by bigint | `push`, in-place `sort`, mutable `Map`/`Set` |
| Environment | Time, randomness and IDs passed in as values | `Date.now()`, `Math.random()`, I/O, globals |

### Input domain

"Every input" means every value of the modelled types, not everything a JavaScript caller can pass. Phase 1 names its admitted operators and runtime data shapes, says which checked constructors validate them, and states each guarantee over those values.

A partial operation needs an explicit rule before it is admitted. Division shows why: `1n / 0n` throws in JavaScript, while Lean's integer division by zero returns 0. Division, modulo, indexing and map lookup each either return a `Result` or require a checked operand.

### Units and the converter

Quantities are whole numbers of the application's smallest unit, the way Stripe holds $1.05 as 105 cents. Zodac does not fix the unit. Vacation Tracker, as an example, has two:

| Quantity | Product precision | Held as | Example |
| --- | --- | --- | --- |
| Days | 4 decimals | Days × 10,000 | 1.5 days is 15000 |
| Hours | 2 decimals | Hours × 100 | 7.25 hours is 725 |

This matches the precision the product already stores. Converting in and out loses nothing, and the replay against the current calculator compares exactly.

- **Converter.** A converter runs before and after each theorem module. It is the adopter's code and handles ordinary numbers, so it sits outside the proven core and is covered by tests, replay and DRT.
- **Separate types.** Days and hours are distinct branded types, so the two scales cannot be mixed by accident.
- **Days to hours.** Converting between them divides by the length of a working day, so it needs a stated rounding rule.
- **Excess precision.** A value with more decimals than its unit allows is rejected, or rounded by a stated rule. It is never silently truncated.
- **Remainders.** Division inside the core, such as a yearly quota spread over accrual periods, still needs a rule for the remainder.

### JavaScript and Lean mismatches

Seven places exist where JavaScript and Lean disagree inside the subset as first drawn. DRT finds one only if a generator happens to produce the case, so each is ruled out by a subset rule and not left to testing.

| Mismatch | JavaScript | Lean | Rule in the subset |
| --- | --- | --- | --- |
| Signed division and modulo | Truncates toward zero: `-7n / 2n` is `-3n` and `-7n % 2n` is `-1n` | `/` and `%` on `Int` are Euclidean: `-4` and `1` | `eval` models truncating division and modulo, with a lemma in the standard library. |
| Equality of records and arrays | `===` compares references | `=` compares structure | `===` is allowed on primitives only. Records and arrays use a library `equals`. |
| Array lengths and indices | `length` is a `number`, and `slice(1n)` throws a `TypeError` | One integer type | Every array operation goes through library wrappers that take and return bigint. Raw `.length` and index access are rejected. |
| Deep recursion | A deep enough call throws `RangeError` | A structurally recursive function always returns | Loops and library folds run iteratively. User recursion needs a depth bound in the input domain. |
| Missing, `undefined` and `null` | Three different things under spread and `in` | One `Option` | `null` is the only absent value. Optional properties, `undefined`, `in` and `delete` are rejected, and the codec rejects missing keys. |
| String ordering | `<` compares UTF-16 code units | Compares Unicode scalar values | `<`, `>`, `<=`, `>=` and `localeCompare` on strings are rejected. Dates cross the boundary as integers. |
| Mutation from outside | Arrays and objects are mutable unless typed `readonly` | Values never change | Theorem files require `readonly` types, hold no state between calls and are synchronous, so nothing outside can change a value during a call. |

The JavaScript column was confirmed on Node 22. The Lean operator names are to be confirmed against the pinned toolchain. Several of these rules need type information, so the frontend enforces them where lint cannot.

### Frontend

The frontend is written in TypeScript on the compiler API. It checks the subset and emits a typed AST as JSON. It is not trusted: a wrong AST is caught by end-to-end DRT, because Node runs the original source.

### Semantics

The meaning of the subset is defined once, in Lean: an AST type (`Expr`) and a total interpreter (`eval`) over a universe of runtime values. This plays the role of Cedar's Lean model, but it models the language, not the business logic.

### Elaborator

A Lean command reads the JSON and generates three things per function:

1. The function's AST as a Lean constant.
2. An idiomatic Lean definition over native Lean types (structures, inductives, `Option`, `Int`).
3. A theorem that evaluating the AST on encoded arguments gives the encoded result of the definition.

```lean
theorem f_correct (args) :
  eval f_ast (encode args) = .ok (encode (f args))
```

A fixed tactic proves the theorem. Lean's kernel checks it, so the elaborator itself does not need to be trusted. If the proof fails, the function keeps the verdict "DRT-tested" and the build goes on.

The elaborator writes both the definition and the theorem statement, so a small separate checker confirms each theorem is the exact expected statement for its function. The checker rejects `sorry` and any axiom that is not on an approved list.

The checker binds each statement to three things: the AST the frontend emitted for that function, the intended definition, and the expected encoders. It rejects any added hypothesis. Lean will accept a valid proof about another function's AST, or one that assumes `used = 0`; the checker must not.

A hand-written proof of the same statement is the escape hatch when the fixed tactic fails. The checker accepts it on the same terms, so one hard function does not stall a module.

### Lock file

Generated Lean is locked, and any change invalidates the lock. A lock file records, per function, a hash of the source AST, the generated definition and the theorem statement, plus the Zodac and Lean versions that produced them.

- **What invalidates an entry.** A change to the function's AST, to a function it calls, or to either version.
- **What invalidation means.** That function is regenerated and re-proven, and the properties that depend on it are re-checked. Entries that still match are skipped, which keeps builds incremental.
- **Hand edits.** An edit to generated Lean breaks its hash, so "never edited by hand" is enforced, not only stated.
- **Formatting.** The hash is taken from the AST, so whitespace and comments invalidate nothing.
- **Body or signature.** A changed body calls for new proofs. A changed signature also sends the function's properties back for approval.

The gate recomputes every hash itself. It never takes the lock file's word, because anyone who can run the tool can write a matching file.

### Standard library

Each built-in is implemented once in Lean, with its `eval` lemma proven once. The library is small on purpose: integer arithmetic, array combinators, a pure stable sort, an ordered map, string equality and concatenation, and structural equality for records and arrays.

### DRT loops

- **Semantics loop.** Generated well-typed subset programs run in Node and through `eval`. This tests that `eval` matches the JavaScript engine.
- **End-to-end loop.** Generated inputs, derived from each real function's types, run through the original TypeScript in Node and through the compiled Lean definition. This tests the frontend and the value encoding.

Both loops compare output in one canonical encoding. JSON has no bigint and JSON.stringify throws on one, so each integer travels as a tagged object such as {"$bigint":"15000"}, which describes itself without the function's types. fast-check, the frontend and Lean share that single codec. The codec covers runtime values crossing between Node and Lean. An integer literal in the AST JSON is part of the program, not a runtime value, and its node already names its kind, so it is written as `{"kind":"int","value":"15000"}`.

Case counts are configurable. Every push runs 100,000 generated cases per function and 2,000 generated programs for the semantics loop; a weekly scheduled run repeats that on new seeds while the code is unchanged. Seeds are recorded, and every failing case is saved as a regression case.

### What is trusted

| Part | Status | Checked by |
| --- | --- | --- |
| Lean kernel | Trusted |  |
| `eval` matches the JavaScript engine | Trusted, tested | Semantics DRT loop |
| Value encoding at the boundary | Trusted, tested | Both DRT loops |
| Frontend AST fidelity | Untrusted | End-to-end DRT loop |
| Elaborator and generated definitions | Untrusted | Per-function equivalence theorem |
| Standard-library lemmas | Proven once | Lean kernel |
| Business properties | Proven | Lean kernel |
| Theorem statements | Checked | Statement checker: exact expected statement, no sorry, no unapproved axioms |

### What "proven" means

The proof covers the step from AST to Lean. The step from TypeScript source to AST is compared with Node on tested inputs, and is not proven.

An example shows the gap. The TypeScript says `accrued - used`, but a frontend bug emits an AST for `accrued + used`. The elaborator generates a Lean function that adds, and Lean correctly proves it agrees with the AST. The proof passes. A Node comparison with `used = 30n` catches the bug; one with `used = 0n` misses it.

So each function reports three separate results, never one merged verdict:

1. **Translation from AST proven.** The equivalence theorem holds and its statement passed the checker.
2. **Node comparison passed on N cases.** The end-to-end DRT loop agreed on every generated and saved input.
3. **Named business properties proven.** Each approved property is listed by name with its status.

The report is written as JSON for agents and as a readable summary for people.

## Finding logic bugs

The two DRT loops in the approach test the translation, not the logic. Logic bugs are found by giving DRT something independent to compare against, and by measuring what the properties fail to constrain.

### Independent checks

| Technique | What is compared | Cost | Used for |
| --- | --- | --- | --- |
| Random testing of theorem statements | Each stated property, run on generated inputs before any proof is attempted | Low | Every property |
| Metamorphic properties | Two runs of the same function related by a rule: reordered inputs, one request split into two, a larger input | Low | Any function with such a relation |
| Reference spec | The TypeScript function against a naive, obviously correct Lean version written by hand, later proven equal | High: a second code base | Opt-in, critical functions only |
| Independently derived model | The TypeScript against a Lean model written from the prose requirements, without sight of the code | Medium | Opt-in. A disagreement is a bug or an ambiguous requirement. |
| Replay of recorded inputs | Recorded production inputs run through the properties and reference specs | Medium | Cases generators never produce |
| Replay against the current calculator | Inputs and outputs recorded from the adopter's existing implementation, replayed against the port | Low | Every ported rule. The policy owner approves intentional differences. |

Each property climbs its own ladder: stated, randomly tested, proven. The verdict report shows that status beside each function's equivalence verdict.

### Holes in the properties

- **Mutation testing.** The TypeScript is mutated: a comparison flipped, a branch dropped, a constant changed. A mutant is killed only by a counterexample or another demonstrated violation. A proof that merely stops going through is inconclusive, because a harmless refactor can do the same. Random testing of the stated properties against each mutant is the main killer, with refutation in Lean as the fallback. Mutants skip the equivalence proofs. Surviving mutants list the lines that nothing constrains.
- **Failed proofs.** A proof that gets stuck can point at a case nobody considered, or only at a missing lemma. It becomes a logic finding once a counterexample is found.

Mutation score, the share of mutants killed, is a phase gate. It is reported from phase 5. Phase 7 passes only when every surviving mutant in the first adopter's module is killed by a new property or explicitly accepted. There is no numeric target.

## Property governance

Business properties are approved in plain words, then frozen and guarded, so an agent cannot weaken a property to make a proof pass. The process is borrowed from the [neurosymbolic software factory](https://github.com/simalexan/neurosymbolic-ai-software-factory) and adapted to pure functions.

1. **Goals in plain words.** The policy owner writes each property as one sentence, plus the assumptions it rests on.
2. **Formalized by an agent.** A writer agent states each sentence as a Lean theorem about the generated definition.
3. **Read back blind.** A second agent sees only the Lean, with comments removed, and writes what it guarantees. A reading that differs from the sentence blocks approval.
4. **Attacked.** A breaker agent looks for a property no implementation could meet, and for one no wrong implementation could fail. Each finding comes with Lean that compiles.
5. **Examples answered blind.** The policy owner marks concrete cases as right or wrong before seeing what Lean decides. A property clears only when the two agree. The tool picks the cases: inputs near boundaries with their outputs, including wrong outputs taken from killed mutants.
6. **Frozen.** Approved statements are hashed. A guard keeps agents from editing them, and the gate fails if one changes.
7. **Decided by a gate.** A deterministic gate rebuilds from nothing and compares each compiled theorem with its approved statement and its axioms. It bans `sorry`, new axioms and `native_decide`. No agent's opinion counts as a pass.

Two more rules come from the same source:

- **Wrong versions.** Each property must kill at least one mutant. The mutants are generated automatically from the TypeScript.
- **Named assumptions.** Each assumption about inputs is a named line, established by a brand's checked constructor and checked by a test at the boundary.

The process is adapted from the factory's. The factory states goals about a handler with a start state and a step, and its examples enumerate a finite set of calls. Zodac's functions take data, so examples become concrete inputs and outputs, and bounded search becomes random testing.

Properties are stated against a module's exported functions, never its internals. Restructuring a function then changes the generated definition without breaking the properties.

The process is heavy: several agents and a person for each property. The phase 5 pilot measured the cost on three properties (`roadmap/archive/zodac-phase-5.pilot.md`), and the scope is settled from the first adopter's experience in phase 7. Until then, every property gets the full process.

## Sequence

The work starts with a tracer bullet that exercises the whole trust chain on a tiny subset, then widens the subset one area at a time. Each phase ends at a gate; a failed gate is a reason to stop and rethink, not to push on.

| Phase | Scope | Exit gate |
| --- | --- | --- |
| 1. Tracer bullet | Integers, records, `const`, `if`, and one fold over a list of purchase requests. Frontend, statement checker, `eval`, elaborator, shared codec, both DRT loops. The .theorem.ts convention and its first lint rules. Recorded inputs and outputs from the golden example's old-style implementation. | Conservation and exact tiers proven for the generated Lean definition of the golden example's approval rule. The original TypeScript agrees on the recorded and generated cases. All six acceptance checks pass. Equivalence theorems prove automatically for every function in the sample. |
| 2. Data modelling | Discriminated unions, exhaustive `switch`, `T \| null`, `Result`. Boolean values (`true`, `false`, `&&`, `\|\|`, `!`, comparisons as values), which phase 1 leaves out. Division and modulo, through `Result` or a checked non-zero operand. | A sample with realistic domain types compiles, and its equivalence theorems still prove automatically. Boolean operators short-circuit in `eval` as they do in JavaScript, and division truncates toward zero. A brand with a checked constructor becomes a Lean subtype. A brand without one is erased to its base type. |
| 3. Collections | Immutable arrays and their combinators, the ordered map, `for…of`. | Standard-library lemmas proven for every combinator in the subset. |
| 4. Recursion and modules | Structural recursion, imports across files, generics, higher-order functions. | Every function in a must-prove module has its translation proven. Elsewhere the share is reported, with a recorded reason for each unproven function. If it is low, the subset is narrowed. |
| 5. Developer loop | Subset diagnostics in the editor, verdict report, DRT and proofs in CI. Random testing of stated properties. Mutation testing. Property governance: read-back, freeze, guard and gate. | A code change that breaks a theorem or leaves the subset fails CI with a readable message. Mutation score is reported per module. |
| 6. Docs | First, packaging: another repository can install the CLI, the lint plugin, the governance agents and the Lean package, and the licence is chosen. Then documentation for people and for AI agents, from the developer loop phase 5 settles. For people: getting started, the subset by what you want to write, one page per diagnostic with its rewrite, what each verdict claims and does not, stating and freezing properties, and the JavaScript and Lean mismatches. For agents: an entry point an adopter repository installs, with a compact subset reference, the code-to-rewrite table and the report formats. | Every example in the docs compiles in CI, and every example that claims a proof proves. A fresh agent session given only the installed docs takes a new rule from plain TypeScript to a proven, DRT-checked theorem file without repository context. |
| 7. First adopter | The first adopter's core calculation (Vacation Tracker's balance calculation, or graphybara's, chosen when the phase starts) ported into theorem files in its own repository. Surviving mutants triaged. | Its chosen invariants are proven, the port matches the current calculator on recorded cases apart from approved differences, and the cost of porting and proving is known. Every surviving mutant is killed by a new property or explicitly accepted. |

Phase 1 is the cheapest test of the riskiest idea: that equivalence theorems can be proven automatically. Phase 7 is the test of whether the subset is livable for real code.

### Phase 1 acceptance checks

Phase 1 uses the golden example's approval rule over a month's purchase requests, and passes only when six deliberate changes give the expected results.

| Deliberate change | Expected result |
| --- | --- |
| Subtraction changed to addition in the frontend | Node and Lean disagree on a saved nonzero example. |
| The same change made in the TypeScript business logic | Node and Lean still agree. An independently stated business property fails with a counterexample. |
| Another function's AST substituted into the equivalence theorem, or a hypothesis such as `amount = 0` added to it | Lean accepts both proofs and Node comparisons pass. The statement checker rejects both. |
| A wrong tier policy that still balances: $200 committed, a $40 request, escalated instead of approved | Conservation still holds. The exact-tiers rule fails on that saved example. |
| The port rounds amounts differently from the old implementation, or orders same-time requests differently | Replay against the old-style implementation disagrees. The policy owner approves only intentional differences. |
| A behavior-preserving refactor, such as extracting a helper | Translation proofs regenerate, and the existing business properties still prove. |

The checks show which mechanism catches a bad translation, a product bug, a weak theorem statement, a wrong policy and an accidental change from production behaviour, and what a harmless refactor costs. Passing them at a cost the team will pay is the go/no-go for widening the subset.

Phase 1 also records what the result cost: proof size, proof time, how often the tactic breaks under small code changes, the friction of bigint and the subset, and the cost per property of running the governance steps once by hand. It also reports what the DRT generators actually produced. "It proves" is not enough to pass.

The target shape of the generated Lean for the phase 1 fold is agreed before the elaborator is built. Business properties are written against that definition, so encoding noise in it fails the readability constraint.

The golden example lives in the Zodac repository, so every check runs in the open. Vacation Tracker can run the same six checks privately on one of its own rules.

If the automatic-proof gate fails, the fallback is still useful: translation tested by DRT, with hand-assisted proofs of properties on the generated definitions.

### First properties

The golden example carries these properties. An adopter states its own versions of such properties in its own repository. Conservation and exact tiers are the phase 1 theorems; the other three follow as the subset widens. Each statement is rewritten precisely before any proof starts.

Each request is decided whole. A month's committed spend is what was approved plus what was escalated, since an escalated request may still be bought; rejected amounts commit nothing.

| Property | Precise statement | Product decision it forces |
| --- | --- | --- |
| Conservation | The amounts requested in a month equal the approved total plus the escalated total plus the rejected total. | Whether a request is decided whole or split across tiers. |
| Exact tiers | A request is approved when committed spend plus its amount is at most the auto-approve limit, escalated when that sum is above it and at most the hard limit, and rejected otherwise. | Whether escalated requests count toward committed spend. |
| No double counting | A request whose id was already decided this month changes no total. | What makes two requests the same request. |
| Order | Requests are decided in order of request time, with the request id breaking ties, so permuting the input rows does not change any decision. | The tie-breaker for two requests with the same time. |
| Limits respected | After every request, committed spend is at most the hard limit, and the approved total is at most the auto-approve limit. | Holds only when the month starts at or under the limits; the input domain says so. |

Order matters by design. With $200 committed and two $40 requests, the first is approved ($240) and the second escalated ($280); swapping them swaps which one is approved. So the policy fixes a processing order instead of claiming the result does not depend on one.

Conservation alone admits a wrong policy that still balances. With $200 committed, a $40 request that is escalated instead of approved leaves every total summing correctly, yet $240 is within the $250 limit. So the tiers get their own rule, derived from the policy, and this example is kept as a saved test.

The policy owner approves concrete examples like this one alongside each theorem statement. The golden example fixes one answer for each decision. An adopter settles its own before writing the matching theorem.

## Rationale

The design is per-function translation validation: the compiler is not proven correct in general, but each thing it compiles comes with a checked proof. The proof covers AST to Lean. TypeScript source to AST is checked against Node on tested inputs, so this is less than the guarantee of a verified compiler.

| Alternative | What it offers | Why it was not chosen |
| --- | --- | --- |
| Hand-written Lean model plus DRT (Cedar's approach) | Two independent implementations, so DRT finds logic bugs. | Two code bases to keep in step. Business logic changes far more often than a policy-language core. |
| Spec annotations in TypeScript comments | Specs sit next to the code. | Annotations are not business logic code, and they could drift. |
| Emit-only compiler validated on an example corpus | Simple, and already exists. | No proof that the emitted Lean means what the JavaScript does. |
| Compiler verified once for all programs | Strongest guarantee. | The target is Lean itself, which makes the theorem awkward to state, and the proof effort is large. |
| Prove directly about `eval` with no generated definitions | No elaborator to build. | Theorems would be about an interpreter over untyped values, which is unreadable for business properties. |
| Write the logic in Lean and generate TypeScript | Lean is the source of truth. | The goal is TypeScript-based business logic. |

Trade-offs accepted:

- **The translation DRT loops do not find logic bugs.** The Lean is derived from the TypeScript, so the two cannot disagree about the logic. Those loops test the translation. Logic bugs are found by the independent checks and ruled out by theorems.
- **Engine conformance is tested, not proven.** No formal model of V8 exists to prove against. The step from TypeScript source to AST is tested the same way.
- **Some functions will not reach "proven equivalent".** The verdict ladder keeps them usable and makes the gap visible.
- **The subset constrains coding style.** Pure functions, immutable data and explicit failure are required in the verified core.

## Key Decisions

Every decision is settled for v1. One is provisional: governance scope is confirmed from the first adopter's experience in phase 7.

| Decision | Options | Deciding factors | Outcome |
| --- | --- | --- | --- |
| Integer representation | `bigint`, or a branded safe-integer `number` | `bigint` maps exactly to Lean `Int` with no axioms and no overflow, but is awkward in JSON and libraries. Branded `number` is ergonomic but needs a range check modelled on every operation. | `bigint` for every quantity, held as a scaled whole number the way Stripe holds cents. Vacation Tracker uses days × 10,000 and hours × 100. Decided. Values are converted at the boundary |
| Failure model | `Result` types only, or also `throw` mapped to `Except` | `Result` keeps failure in the type, with no annotation. `throw` matches existing code but its type is invisible to TypeScript. | `Result` only. Decided. |
| Unbounded loops | Ban `while`, or allow it with explicit fuel | Totality is required either way. Fuel adds a parameter that leaks into signatures. | Decided: banned in v1. Revisit when a real module needs it. |
| Frontend | New frontend on the TypeScript compiler API, or build on Thales | A new frontend gets tsc's types for free and emits the AST the elaborator needs. Thales already has a checker and diagnostics, written in Lean. | Decided: a new frontend on the TypeScript compiler API. |
| Runtime values | Untyped `Value` universe, or an intrinsically typed AST | Untyped is simpler and mirrors the JavaScript runtime. Typed makes `eval` total by construction but complicates the elaborator. | Decided: one untyped Value type. |
| Strings | Opaque (equality and concatenation), or modelled as UTF-16 | JavaScript and Lean disagree on string length and indexing. They also order some strings differently, which rules out string keys in an ordered map. Modelling UTF-16 is costly. | Decided: opaque. Ordered-map keys are bigint only. String keys are allowed for lookup, never for iteration order. |
| Money and decimals | Integer minor units, or a decimal type | Integer units need nothing new. A decimal type needs its own library and lemmas. | Decided: scaled integers only. No decimal type in v1. |
| DRT generators | fast-check on the TypeScript side, or generators in Lean | Inputs must reach both sides as the same JSON. Generator quality decides what DRT can find. | Decided: fast-check for everything that decides a verdict. Plausible is an optional proof aid with auto-derived generators, and its results never count in the report. |
| Failed equivalence proof | Warn, or fail the build | Failing blocks work on a tooling limit. Warning lets coverage decay silently. | Decided: warn by default, fail for modules marked as must-prove. |
| Generated Lean | Committed, or a build artifact | Committed files show diffs in review. Artifacts cannot go stale, but property files are written against the generated definitions, so reviewers and Lean's language server need to see them. | Decided: committed, with a CI check that regenerating gives no diff. A watcher keeps editors and agents on fresh definitions. A lock file records per-function hashes and is invalidated by any change. |
| Linter | oxlint, ESLint, or one ESLint-compatible plugin that runs in both | oxlint is faster and runs ESLint-style JS plugins, but they are in alpha and cannot use type information. ESLint with typescript-eslint can. The Vacation Tracker repository runs both today. | Decided: both linters, through one ESLint-compatible plugin for the syntactic rules. Built-in type-aware rules and the frontend cover the rest. |
| File convention | A .theorem.ts suffix, a dedicated directory, or both | A suffix travels with the file and is easy for lint globs and agents to see. A directory keeps the core in one place. | Decided: both. The suffix is .theorem.ts or .zodac.ts, and such files live in a configured directory. |
| Value encoding | Integers as decimal strings decoded by type, or tagged objects | JSON.stringify throws on bigint. Type-directed output stays readable, but every reader needs the function's types. Tagged values describe themselves and are noisier. | Decided: tagged objects, through one shared codec. |
| Loops and local let | Model reassignment in eval, or desugar for…of into a fold | Proving an imperative eval equal to a functional fold is much harder than proving pure expressions. Desugaring keeps the tactic simple, but moves work into the frontend, which is tested and not proven. | Decided: the frontend desugars for…of into a fold. let is allowed only as a loop accumulator. |
| Input preconditions | Branded types mapped to Lean subtypes, or plain data with preconditions as theorem hypotheses | Subtypes complicate the codec and the generators. Hypotheses keep the boundary plain, but something must establish them. | Decided: branded types mapped to Lean subtypes. Each such brand has a checked constructor whose predicate is in the subset. The codec re-checks the predicate on decode, and generators produce only values that satisfy it. |
| Proof backend | Lean only, or Lean plus SMT solvers through Strata | Solvers could prove arithmetic properties automatically and give counterexamples. They add Strata, cvc5 and Z3, an unproven translation to Laurel, and a second trust base. A dependency has to be clearly worth it. | Decided: Lean only. Strata is added only if an optional spike shows it is clearly worth the dependency. |
| Name | Zodac, a respelling such as Zodak, or an unrelated name | Zodac is a Mattel character name. Zodak is one too, and a one-letter change gives no real distance. For an open-source project, a rename is the accepted worst case. | Decided: Zodac. No Mattel artwork, lettering or taglines. The README says the project is not affiliated with Mattel. The name appears only where it is cheap to change. The npm name is free and no Lean repository uses it. The GitHub account name zodac is taken, so the repository lives under another owner. |
| Governance scope | The full process for every property, or for critical ones only | The process takes several agents and a person per property. The phase 5 pilot measured 80,000 to 177,000 agent tokens and a few minutes per property, for one person on one small module. | Decided: every property to start. The scope is settled for good in phase 7. |
| Gate tooling | Reuse the software factory's gate, auditor and guard, or build Zodac's own | The factory's tooling assumes a handler with a start state and a step, and would be a dependency to adapt. | Decided: Zodac builds its own, borrowing the factory's design. |
| Reference specs | None by default, critical functions, or every exported function | A reference spec is a second code base. Replay against the current calculator and the properties already cover v1. | Decided: none by default. A reference spec is opt-in per function. |

## Antigoals

- **Not all of TypeScript or JavaScript.** The subset stays small, and widens only when real code demands it.
- **Not an annotation language.** No specs in comments or JSDoc. Properties live in Lean.
- **Not a compiler verified once for all programs.** Correctness is checked per compiled function.
- **Not verification of V8, Node or tsc.** Agreement with the engine is tested by DRT.
- **Not verification of adapters, I/O or infrastructure.** Only the pure core is in scope.
- **Not Lean in production.** Production runs the original TypeScript. Lean runs at build time.
- **Not automatic proof of business properties.** The tool makes the code provable. Agents state and prove each property, and a person approves the statement.
- **Not floating-point reasoning.** The verified core has no floats.
- **Not a replacement for example tests.** Tests remain the check on logic that has no theorem yet.
- **Not a schedule.** Phases end at gates. There are no dates and no time boxes.

## Constraints

- **One source of truth.** The TypeScript source is the only place business logic is written. Generated Lean is never edited by hand.
- **Plain TypeScript.** Every accepted program passes `tsc --strict`. No new syntax, so editors, linters and CI keep working.
- **Totality.** Every compiled function terminates on every input in its stated domain.
- **Determinism.** The core takes time, randomness and identifiers as arguments. It reads no globals.
- **Readable output.** Generated definitions must be clean enough to state theorems against.
- **No silent gaps.** Anything trusted but not proven appears in the verdict report.
- **Pinned toolchains.** The Lean version is pinned. DRT runs against Node 22 and Node 24.
- **Fast inner loop.** Lint diagnostics appear in the editor and in agent runs, each naming the rule, the reason and the in-subset rewrite. Proofs and DRT may run in CI.
- **Few dependencies.** A dependency is added only when it is clearly worth it.
- **Cheap to rename.** The tool's name stays out of config keys and generated identifiers. The .zodac.ts suffix is a configurable alias of .theorem.ts, so a rename changes one default, the package name and the docs.

## Risks

The risk that decides the project is whether equivalence theorems can be proven automatically. The rest are costs that can be managed. Rows are ordered by how badly each could hurt.

| Risk | Why it matters | Containment |
| --- | --- | --- |
| Automatic equivalence proofs fail on recursion and folds | Without them, generated definitions are only tested, which is where Thales already is. | Phase 1 tests a fold over a list of purchase requests first. Restrict recursion to shapes with a generated induction. A hand-written proof is the escape hatch for a hard function. The verdict ladder keeps failures non-blocking. |
| `eval` differs from V8 where DRT does not look | Theorems would be about the wrong semantics. | Type-directed program generators, a small standard library, and the matching slice of test262. Track what the generators actually produce. |
| The subset is too strict for real business logic | Nobody ports code into it. | Phase 7 ports a real module. Widen the subset on demand, not by guesswork. |
| Proof churn | Code changes break theorems. Cedar's proofs ran about 3.4 lines per line of model. | State theorems about stable invariants. Use AI provers for repair. Keep failed proofs visible, not blocking. |
| False confidence from DRT | Derived Lean cannot disagree with the TypeScript about logic, so green DRT says nothing about logic bugs. | Say so in the verdict report. Logic assurance comes from theorems, the independent checks and mutation score. |
| Standard-library modelling cost | Strings, maps and sorting are where the two languages differ most. | Keep the library tiny. Treat strings as opaque. Add built-ins only with a proven lemma. |
| bigint hurts ergonomics | `bigint` is awkward in JSON, libraries and existing code. | One shared codec converts at the boundary. Phase 1 measures the friction on real code. |
| Slow builds | Lean elaboration in the edit loop would be ignored. | Editor shows subset diagnostics only. Proofs run incrementally and in CI. |
| Toolchain churn | Lean releases often, and tactics can break between versions. | Pin the toolchain. Upgrade deliberately. |
| Lean expertise | Few people can maintain the elaborator and tactics. | Keep the trusted and clever parts small. Document the proof strategy per construct. |
| Semantic mismatches inside the subset | Where JavaScript and Lean differ, eval and Node disagree silently, and DRT notices only if a generator hits the case. | Each known mismatch is ruled out by a subset rule. Generator coverage is reported from phase 1. |
| Governance cost per property | Several agents and a person per property could make properties too expensive to write. | The first adopter's cost decides in phase 7. If it is high, keep the full process for critical properties only. |
| Boundary cost | Result-only cores, scaled bigint values and no Date mean an adapter and a codec around every theorem module. Throw-based and date-heavy code pays the most. | Count it as migration cost. Share one adapter pattern and one codec. |
| Owning the frontend and the trust chain | Very few maintainers would carry a TypeScript frontend, a Lean semantics, an elaborator and a gate. | Keep the frontend thin on the compiler API. Treat the AST format as the interface, so a shared frontend such as Thales could feed it later. |

Cedar's experience shows the limits of random testing. Its generators produced only well-formed inputs, so some parser bugs and a rare non-termination case were missed. Proof work found that non-termination bug.

## Relevant Context

Three pieces of prior art shape this design: Cedar supplies the method, Thales supplies most of the TypeScript-to-Lean mapping, and the neurosymbolic software factory supplies the property governance. A fourth, Strata, is a candidate proof backend and not a dependency.

| Prior art | What it does | What this design takes |
| --- | --- | --- |
| [Cedar](https://cdn.amazon.science/d3/86/99db1aa142ffb6981d86dc849e4c/how-we-built-cedar-a-verification-guided-approach.pdf) | Hand-written Lean models of the evaluator, authorizer and validator, with seven proven properties. DRT runs millions of generated inputs through the model and the Rust code. Proofs found 4 bugs; DRT and property tests found 21. | The loop of model, proofs and DRT. The lesson that generator quality limits what DRT finds. |
| [Thales](https://github.com/jessealama/thales) | Compiles a strict TypeScript subset to Lean 4. Requires identical stdout, stderr and exit code between `tsx` and the emitted Lean on an example corpus. Its docs say this is not a semantic-equivalence proof. | A subset of `tsc --strict` with no new syntax, coded diagnostics, the type mappings, `bigint` to `Int`, and the idea of a verdict ladder. |
| Neurosymbolic software factory | Agents write the Lean goals, the code and the proofs. A person approves the goals once, in plain words. A gate script and Lean's kernel decide. The implementation is written in Lean, and its README says the production code is not proven. | The property governance process: blind read-back, breaker, blind examples, freeze, guard, auditing gate, wrong versions and named assumptions. |
| Strata | A Lean-built platform of intermediate verification languages. Laurel is meant as a target for Java, Python and JavaScript. Verification conditions go to the SMT solvers cvc5 and Z3, and undecided ones can be exported as Lean theorems. No TypeScript frontend was found. | Nothing yet. It is a candidate second proof backend, to be added only if it proves clearly worth the dependency. |

Where this design departs from Thales:

- **Totality.** Thales emits `partial def` unless a function is marked `@total`. Here every function is total.
- **Numbers.** Thales maps `number` to `Float` and relies on twelve postulated IEEE-754 axioms. Here the core has no floats.
- **Specs.** The Thales [roadmap](https://github.com/jessealama/thales/blob/main/docs/future.md) adds `@ensures` annotations. Here properties are Lean theorems.
- **Correctness link.** Thales compares outputs on a fixed corpus. Here each function carries an equivalence theorem, and DRT generates its inputs.

The Thales subset rules are in its [subset contract](https://github.com/jessealama/thales/blob/main/docs/subset.md). Thales was read, not run, for this document.

LemmaScript, an annotation-driven verification toolchain for TypeScript, was ruled out for its approach and not reviewed in depth.

The factory and Zodac fit together. The factory proves a Lean implementation, and its tie to production covers a finite table of observed steps, with calls that carry data listed as not built. Zodac derives the Lean from the TypeScript and handles functions over data. So the factory's process governs the properties, and Zodac supplies the tie to production.

The factory's [README](https://github.com/simalexan/neurosymbolic-ai-software-factory/blob/main/README.md), process document and tooling reference were read at commit 354240c. Nothing was run.

[Strata](https://github.com/strata-org/strata) could prove the integer-arithmetic properties with no proof written, and return counterexamples for mutants. It would also add three dependencies, a hand-written translation from TypeScript to Laurel with no proof behind it, and trust in the solvers instead of Lean's kernel. It is weak on inductive properties such as order independence.

The default is Lean only. A spike is optional, and runs only if phase 1 shows that arithmetic proofs in Lean are costly: write the phase 1 approval rule in Laurel by hand. Strata earns a place only if it proves conservation and exact tiers unaided, and finds counterexamples that random testing misses.

Strata's README, architecture document and parts of its Lean-export and verification-mode documents were read at commit a857195. It was not built or run.

## Adoption Tasks for Vacation Tracker

These apply if Vacation Tracker is chosen as the first adopter, and live in its own repository. None of them blocks Zodac's phases 1 to 6.

- [ ] Document the rounding and half-day rules of today's calculator, and where they apply when values become scaled integers.
- [ ] Settle the policy decisions its properties force: the tie-breaker for same-time events, when a cap applies, how clipped and expired credits are recorded, and what counts as already applied.
- [ ] Build the converter for days × 10,000 and hours × 100.
- [ ] Record production inputs and outputs for replay.
- [ ] Port the balance calculation into theorem files and state its properties.
