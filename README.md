<img src="docs/assets/zodac.svg" alt="Zodac logo" width="320">

# Zodac

**Your tests pass, and the rule is still wrong.** Tests check the cases someone thought of. Zodac helps you prove that a rule holds for every input, on the TypeScript you already ship.

You write the most important part of your business logic in `*.theorem.ts` files and import them in the rest of your code like any other module. Zodac translates them to [Lean](https://lean-lang.org), a language for writing proofs that a computer checks. AI agents write the proofs, and you sign the rules. Production keeps running your TypeScript.

> **Status: pre-alpha.** Nothing is published yet. You can [build the packages from this repository](docs/installing.md) and try them in your own project.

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

**The code above breaks the rule**, and tests with sensible limits all pass. `zodac test` finds an input most people wouldn't think of (the output here and below is shortened):

```console
$ zodac test
over_hard_limit_is_rejected: FAILED on 1000 inputs
  counterexample  limits { autoApprove: 4, hard: 1 }, spent 2, amount 0
  left {"kind":"approved"}, right {"kind":"rejected"}
```

If someone sets the auto-approve limit above the hard limit, a purchase over the hard limit is approved. Check the hard limit first:

```ts
  if (total > limits.hard) return { kind: 'rejected' }
  if (total <= limits.autoApprove) return { kind: 'approved' }
  return { kind: 'needsReview' }
```

Now the rule can be proven, for all limits and all amounts:

```console
$ zodac test
over_hard_limit_is_rejected: passed on 1000 inputs

$ zodac verify
purchase.theorem.ts
  translation proven     1/1
  Node comparison passed 1/1, 1000 cases, Node v24.24.0 and v22.24.0
properties: 1 listed, 1 proven | 0 approved, 1 awaiting
```

The last line waits for you. `zodac verify` passes once you have read the rule and signed it with your key. From then on it fails in CI when a change breaks the rule, or gives it another meaning.

## Why I built this

I work on a few projects with complex calculations and business logic, such as [Vacation Tracker](https://vacationtracker.io), a leave-tracking app that has been in production for 8 years and is used by 3,500+ companies. Lean is a great fit for that logic, but the projects are written in TypeScript. I'd have to keep a Lean copy in sync with the TypeScript and trust that an LLM got it right, and then the proofs are about the copy, not the code I ship.

This is not a unique problem. A few solutions already exist, but each has downsides for my use case. Since code is cheap, why not have some fun and build a new one?

So Zodac makes the Lean from the TypeScript, and you don't have to trust that step. For every function, Lean checks a proof that the generated code matches a formal model of the TypeScript subset. The model itself is tested against Node on random inputs.

It's built for coding agents, not for writing by hand. Agents write the TypeScript, the Lean and the proofs. The human part is reading each rule and signing it.

*[Slobodan Stojanović](https://slobodan.me)*

## What it adds to your tests

| | Checks | Misses |
| --- | --- | --- |
| Unit tests | The cases you wrote | The cases you didn't think of |
| Property tests | Many random inputs | Rare inputs |
| Zodac | Every input | A rule you stated wrongly, and code outside theorem files |

- **You keep writing TypeScript.** There is no second implementation to keep in step, and no Lean in production.
- **Safer changes, also by AI agents.** An agent can rewrite the code freely. Breaking a proven rule fails CI, and changing what a rule means needs your signature.
- **You don't have to write Lean.** You say the rule in one sentence. Agents write the Lean and the proof, Lean checks the proof, and you check that the statement says what you meant.
- **You can start small.** Move one decision to a theorem file and leave the rest of your code as it is.

## Built for our own production projects

We build Zodac for the code we run ourselves, and try it on that code first. **Our trial on code that builds pay periods found 20 new bugs in code that is in production.** They came from the whole process: writing the rules down, moving the code to a theorem file, and comparing old and new on 3,000,000 random inputs. The proofs then cover the new code: 36 of 36 functions are proven, and so are three rules about the periods.

The first trial was a data-erasure decision: whether a person's records may be deleted, given legal holds and minimum retention periods. The ported version isn't in production yet.

- 23 of 23 functions are proven, in about 5 seconds.
- 6 existing rules, until then proven only about a hand-written Lean model, are proven about the ported TypeScript, such as "a worker under a full legal hold is never erased".
- 600,000 random inputs give the same result as the original code.
- Zodac asked for one renamed field and four rewritten comparisons. It accepts those comparisons now.

That trial found no bug, because the code was already well tested. What it adds there is certainty, and a check that fails when someone breaks a rule later.

## Where it fits

Use it where a mistake is expensive: billing, limits, permissions, eligibility, data retention. The main limits today:

- **Pure code only.** Reading a database or the clock stays outside, and the result comes in as a parameter.
- **Whole numbers only**, written as `bigint`. Money is held in cents, for example.
- **Text is only compared.** Ids and fixed values such as `'open' | 'closed'` work. Joining, measuring, ordering and searching text does not.
- **Sometimes more code.** A theorem file can only use part of the language, so it can be longer than ordinary TypeScript, especially where the original works with `number` and optional fields. Converting values on the way in and out adds some too. But code is cheap, and AI writes most of it anyway. A wrong rule in production is not cheap.
- **Your code outside theorem files isn't covered**, including the code that converts values on the way in and out.

[docs/writing-theorem-files.md](docs/writing-theorem-files.md) shows everything a theorem file may contain, with an example of each.

## Try it

Build and install the packages as [docs/installing.md](docs/installing.md) describes. Then, in your project:

```sh
npx zodac init                                  # a config, an example theorem file and a Lean project
npx zodac compile --config zodac.config.json    # translate the example to Lean
npx zodac verify --config zodac.config.json     # check every proof
npx zodac drt --config zodac.config.json        # compare with Node on random inputs
```

The first run downloads and builds the Lean code, about 1 GB. After that, all three commands should pass on the example.

**Moving existing code?** `npx zodac compare <file.ts>` runs the old and the new code on the same random inputs and shows where they differ. It needs no Lean, so you can start with it. [docs/comparing-a-port.md](docs/comparing-a-port.md) has an example and what to watch out for.

## How it works

For every function in a theorem file, Zodac produces three results and reports them separately:

1. **A readable Lean definition**, with a theorem, checked by Lean's kernel, that it agrees with a formal semantics of the TypeScript subset.
2. **A comparison with Node.** Random inputs run through your TypeScript in Node and through Zodac's Lean interpreter, which follows the same semantics, and the results have to match.
3. **A place for your rules**: Lean theorems about the generated definitions, written by agents and signed by a person.

<img src="docs/assets/how-zodac-works.png" alt="Your app imports a theorem file and runs it as it is. Zodac compiles the file to a readable Lean definition, which gets a translation proof and business properties. Separately, Node and Zodac's Lean interpreter run it on the same random inputs and have to agree. zodac verify reports each result separately." width="640">

**AI writes the proof, you sign the rule.** A proof shows that the code meets the statement, not that the statement says what you meant. So before you sign, one agent says in plain words what the statement means without seeing your sentence, and another looks for wrong code that it would accept. [docs/properties.md](docs/properties.md) follows one rule from the sentence to the signature.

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
