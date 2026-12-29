# Getting started

From an empty folder to a rule that is proven and signed. You need Node 22.18 or newer, git, and Lean through [elan](https://lean-lang.org/install/).

The first run takes a while, because it downloads Lean, about 3 GB on disk. Then it builds Zodac's own Lean code, about 400 MB, in well under a minute on a recent laptop. After that, a check takes seconds. If your coding agents run in Docker, [add Lean to the image](installing.md#in-a-container) first.

## 1. Install

If your terminal does not know the command `elan`, install it first, and open a new terminal. elan is Lean's version manager: on the first run, it downloads the version of Lean that Zodac needs. On Windows, or to use a package manager, see [Lean's own page](https://lean-lang.org/install/):

```sh
curl -sSf https://elan.lean-lang.org/elan-init.sh | sh
```

In your project:

```sh
npm install @zodacjs/stdlib
npm install --save-dev @zodacjs/cli @zodacjs/lint
npm pkg set scripts.zodac=zodac
npm run zodac -- init
```

The third line adds a script, so that `npm run zodac` always runs the version you installed. With pnpm, write `pnpm zodac init`, without the script. We don't use `npx` here: where Zodac is not installed, it offers to download whatever package has that name.

`init` writes a config, an example and a small Lean project, and never replaces a file you have. The example is `src/total.theorem.ts`:

```ts src/total.theorem.ts
import { max } from '@zodacjs/stdlib'

/** What is left to pay after a discount, never below zero. */
export function total(price: bigint, discount: bigint): bigint {
  return max(price - discount, 0n)
}
```

It is ordinary TypeScript. Import it and run it like any other file.

## 2. Check the translation

```sh
npm run zodac -- compile --config zodac.config.json
npm run zodac -- verify --config zodac.config.json
npm run zodac -- drt --config zodac.config.json
```

- **`compile`** writes the Lean version of your code to `lean/Shop/Total.lean`. Have a look: it is readable. Commit it with your code.
- **`verify`** checks the proof that the Lean version does the same as a formal model of TypeScript. It has to say `translation proven     1/1`.
- **`drt`** runs both versions on random inputs, yours in Node.

You now know that the Lean version matches your code. You don't know yet whether your code is right. That takes a rule.

## 3. State a rule

The rule: "The total is never negative." With Claude Code, type this, and the agents of `zodac init` write the Lean and the proof, and look for holes in it:

```text
/property The total is never negative.
```

By hand, or with another tool, a rule is two files. The theorem, in `lean/Shop/Properties.lean`:

```lean lean/Shop/Properties.lean
import Shop.Total.Equiv

namespace Shop

open Shop.Total

theorem total_nonneg (price discount : Int) : 0 ≤ total price discount := by
  unfold total
  omega

end Shop
```

And a line that says the same in English, in `lean/Shop/Properties.registry.json`:

```json lean/Shop/Properties.registry.json
{
  "version": 1,
  "module": "Shop.Properties",
  "checks": [],
  "properties": [
    { "theorem": "total_nonneg", "sentence": "The total is never negative.", "assumptions": [], "process": "full" }
  ],
  "acceptedSurvivors": [],
  "approvals": []
}
```

Then add both keys to `zodac.config.json`:

```json zodac.config.json
{
  "properties": [{ "module": "Shop.Properties", "covers": ["Shop.Total"] }],
  "approvals": { "signers": "approvers", "branch": "main" }
}
```

`"process": "full"` says that the rule went through the steps of `/property`. If you wrote it by hand and skipped them, write `"before-process"`.

## 4. Try to break it

```sh
npm run zodac -- test --config zodac.config.json
npm run zodac -- mutate --config zodac.config.json
```

`test` looks for an input that breaks the rule. `mutate` changes your code in small ways and lists the changes that no rule notices. Here it reports `- -> +`: if the discount were added to the price, the total would still never be negative. So one rule is not enough. A second one would catch it: "When neither the price nor the discount is negative, the total is never above the price."

## 5. Sign it

A proof shows that the code meets the rule. Only a person can say that it is the right rule. Make a key once, with a passphrase, and keep it where no agent can use it:

```sh
ssh-keygen -t ed25519 -C ana@example.com -f ~/.ssh/property-approval
```

Put its public half in a file called `approvers`, on one line:

```text
ana@example.com namespaces="property-approval" ssh-ed25519 AAAAC3Nz...
```

Commit all of it to `main`. Then read the rule and sign it:

```sh
npm run zodac -- property show Shop.total_nonneg --config zodac.config.json
npm run zodac -- property approve Shop.total_nonneg --config zodac.config.json --key ~/.ssh/property-approval
```

`zodac verify` now passes with `1 approved, 0 awaiting`. Run it in CI. It fails when a change breaks the rule, and when the rule itself gets another meaning.

## Your own code

1. **Pick one decision where a mistake is expensive,** such as a limit, a price or a permission. It has to be a calculation: whatever it reads from a database or the clock comes in as a parameter.
2. **Move it to a file that ends in `.theorem.ts`** and add the file to `modules` in `zodac.config.json`. [Writing theorem files](writing-theorem-files.md) shows what such a file may contain. When something is not supported, `zodac compile` says what to write instead.
3. **Compare it with the code it replaces.** `zodac compare` runs both on the same random inputs. In our own trials, this step and writing down the rules found more mistakes than the proofs did. [Comparing a port](comparing-a-port.md) has an example.
4. **Then prove the rules that matter.** [Properties and approvals](properties.md) has the details.

Turn on the [lint plugin](../packages/lint/README.md) to see most problems while you type. Point your coding agent at `ZODAC.md`, which `zodac init` wrote for it.
