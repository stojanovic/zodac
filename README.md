<img src="docs/assets/zodac.svg" alt="Zodac logo" width="320">

# Zodac

Zodac helps you prove that the most important rules in your TypeScript code always hold, for every input and not only for the ones your tests try.

You write that part of your business logic in `*.theorem.ts` files and import them in the rest of your code like any other module. Zodac translates them to [Lean](https://lean-lang.org), a language for writing proofs that a computer checks, and helps you state your rules and prove them there. Production keeps running your TypeScript.

> **Status: pre-alpha.** The compiler and its commands run on the golden examples in this repository. Nothing is published yet.

## An example

A purchase is approved, sent to a person for review, or rejected, depending on two spending limits:

```ts
// purchase.theorem.ts
export type Limits = {
  readonly autoApprove: bigint
  readonly hard: bigint
}

export type Decision = { readonly kind: 'approved' } | { readonly kind: 'needsReview' } | { readonly kind: 'rejected' }

export function decidePurchase(limits: Limits, spent: bigint, amount: bigint): Decision {
  const total = spent + amount
  if (total <= limits.autoApprove) return { kind: 'approved' }
  if (total <= limits.hard) return { kind: 'needsReview' }
  return { kind: 'rejected' }
}
```

The rest of your code imports it as usual:

```ts
import { decidePurchase } from './purchase.theorem.ts'

const decision = decidePurchase(team.limits, spentThisMonth, order.amount)
```

Your rule is: "A purchase that takes spending above the hard limit is always rejected." In Lean, it says:

```lean
theorem over_hard_limit_is_rejected (limits : Limits) (spent amount : Int)
    (over : limits.hard < spent + amount) :
    decidePurchase limits spent amount = .rejected
```

**This code breaks the rule.** If someone sets the auto-approve limit to 500 and the hard limit to 100, a purchase of 300 is approved. Tests with sensible limits all pass, but the rule can't be proven, because it isn't true. Check the hard limit first, and Lean accepts the proof for all limits and all amounts:

```ts
  if (total > limits.hard) return { kind: 'rejected' }
  if (total <= limits.autoApprove) return { kind: 'approved' }
  return { kind: 'needsReview' }
```

## Why use it

- **Rules that hold for every input.** A test checks the cases someone thought of. A proof covers all of them, including the limits nobody expected.
- **You keep writing TypeScript.** There is no second implementation to keep in step, and no Lean in production. The proofs are about a translation of your code, and Zodac checks that translation for every function.
- **Safer changes, also by AI agents.** When a change breaks a proven rule, `zodac verify` fails in CI. An agent can rewrite the code, but a new meaning for your rule needs a signature with your key.
- **You don't have to write Lean.** You say the rule in one sentence, and AI agents write the Lean and the proof. Lean checks the proof, and you check that the statement says what you meant.
- **You can start small.** Move one decision to a theorem file and leave the rest of your code as it is.

It fits logic where a mistake is expensive: billing, limits, permissions, eligibility, data retention. The code has to be pure, so reading a database or the clock stays outside and the result comes in as a parameter. The subset is strict too: for example, every number is a `bigint`, and text can't be used as data yet.

## How it works

Theorem files use a subset of TypeScript that `tsc --strict` accepts and that lint rules enforce. For every function, Zodac produces:

1. **A readable Lean definition**, plus a theorem, checked by Lean's kernel, that the definition agrees with a formal semantics of the subset.
2. **A comparison with Node**: differential random testing runs the original TypeScript in Node and the same function in Zodac's Lean interpreter, which follows the formal semantics, on generated inputs, and compares the results. It does not run the readable definition: only the proof covers that.
3. **A place for business properties**: Lean theorems stated against the generated definitions, written by coding agents and approved in plain words by a person.

Each function reports these three results separately, never as one merged verdict. Lean runs at build time only; nothing in production depends on it.

<img src="docs/assets/how-zodac-works.png" alt="Your app imports a theorem file and runs it as it is. Zodac compiles the file to a readable Lean definition, which gets a translation proof and business properties. Separately, Node and Zodac's Lean interpreter run it on the same random inputs and have to agree. zodac verify reports each result separately." width="640">

The loop: edit a theorem file while `pnpm zodac watch` compiles it on every save, or run `pnpm zodac compile` once. State a property in Lean and list it in the registry beside its file. `pnpm zodac test` looks for a counterexample on random inputs, and `pnpm zodac mutate` shows which changes to the code no property notices. When the property is proven, a person reads it with `pnpm zodac property show <Full.Name>` and signs it with `pnpm zodac property approve <Full.Name> --key <file>`. `pnpm zodac verify` then checks the generated files, the proofs and the approvals, and prints the report. Each command takes `--config zodac.config.json`; see [docs/config.md](docs/config.md) and [docs/properties.md](docs/properties.md). [docs/writing-theorem-files.md](docs/writing-theorem-files.md) shows what a theorem file may contain, with an example of each construct. To use Zodac in another project, see [docs/installing.md](docs/installing.md).

<img src="docs/assets/how-a-property-gets-approved.png" alt="A property is stated in Lean and in a plain sentence, tested on random inputs, proven in Lean, then read and signed by a person. zodac verify checks the proof and the signature. When the property's meaning changes, a person has to sign it again." width="640">

A proof shows that the code meets the statement, not that the statement says what you meant. So [packages/governance](packages/governance) has a `property` command that uses three AI agents: one writes the property, one says what it means without seeing your sentence, and one attacks it by looking for wrong code that it would accept. Every finding goes to you, not back to an agent, and only you can approve the property.

<img src="docs/assets/how-agents-check-a-property.png" alt="You write a sentence and its assumptions. A writer agent states and proves it in Lean. zodac test looks for an input that breaks it, a reader agent says what the Lean means, and a breaker agent looks for wrong code it accepts. You decide on each finding, and a change starts again from the sentence. Then you judge examples from the real code and from broken versions of it, without being told which is which. If all your answers match, you sign it with your key." width="640">

**An example**, with made-up findings, about the credit left over from one billing cycle to the next:

- **Step 1.** You write: "Carry-over never exceeds the previous balance."
- **Step 2.** The writer states it as `carriedOver p c ≤ p`, where `p` is the previous balance and `c` is the cap, and proves it.
- **Steps 3 to 5.** `zodac test` finds no input that breaks it, and the reader's description matches your sentence. The breaker finds that code which throws all credit away also passes: from a balance of 500, it carries over 0.
- **Step 6.** You decide that the property has to say more: "A positive balance carries over in full, up to the cap." The writer states it as `carriedOver p c = min p c` for a positive `p`, and every check runs again. This time the breaker finds nothing.
- **Step 7.** You judge examples by what you know about the business:

  | Balance | Cap | Carried over | Your answer |
  | --- | --- | --- | --- |
  | 500 | 300 | 300 | right |
  | 200 | 300 | 200 | right |
  | 500 | 300 | 500 | wrong, because it ignores the cap |

  The last one came from a broken version of the code, but you aren't told that while you judge.
- **Step 8.** All your answers match, so you read the statement once more and sign it.

The method follows Cedar's verification-guided development: an executable Lean model, proofs about it, and differential random testing against production code. The difference is that the Lean side is derived from the TypeScript, so there is one source of truth.

## What it is not

- Not all of TypeScript: the subset stays small and widens only when real code needs it.
- Not an annotation language: properties live in Lean, not in comments.
- Not a compiler verified once for all programs: correctness is checked per compiled function.
- Not a replacement for tests, and not verification of V8, Node or `tsc`.

## Repository layout

| Path | What it holds |
| --- | --- |
| `packages/` | TypeScript packages (pnpm workspaces) |
| `lean/` | The Lake project |
| `roadmap/` | The specification, agent plans and the decision log |
| `scripts/`, `.claude/` | Development tooling |
| `devtools/` | The dev container |

## Development

Requirements: Node 24 (DRT also runs on Node 22), pnpm 10, and Lean through elan with the version in `lean/lean-toolchain`. The dev container in `devtools/` has all of them:

```sh
make -C devtools init    # build the image
make -C devtools shell   # start a shell in it
```

Inside it:

```sh
pnpm install
pnpm test          # vitest
pnpm lint          # oxlint
pnpm typecheck     # tsc
pnpm lean:build    # lake build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the working rules, the commands and the lint policy.

## Name

Zodac is not affiliated with Mattel.

## License

MIT, see [LICENSE](LICENSE).
