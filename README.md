<img src="docs/assets/zodac.svg" alt="Zodac logo" width="320">

# Zodac

**Zodac is a TypeScript to Lean compiler.** It lets you ship business rules you can be sure of: proven on the TypeScript you already have, for every input and not only the ones you tested.

```sh
npm install @zodacjs/stdlib
npm install --save-dev @zodacjs/cli
```

[Prove your first rule](docs/getting-started.md) · [Compare old code with new, no setup](docs/comparing-a-port.md)

## All your tests are green. Users still report bugs.

Say your shop gives discounts and takes returns. All amounts are in cents:

```ts
/** Half a cent is rounded up. */
export function afterDiscount(amount: bigint, discount: bigint): bigint {
  return (amount * (100n - discount) + 50n) / 100n
}

export function paid({ price, quantity, discount }: Order): bigint {
  return afterDiscount(price * quantity, discount)
}

export function refund({ price, discount }: Order, items: bigint): bigint {
  return afterDiscount(price * items, discount)
}
```

Someone buys two items at 9.99, with 50% off, and pays 9.99. Returning one refunds 5.00. Returning both refunds 9.99. Every function is right, and so is every test.

Then they return the items one at a time, and get 10.00 back.

You can write a test for that, once you know about it. But the mistake is in none of these functions. It is in how they add up, and nobody thought of adding them up.

An agent most likely wrote this code, and the tests too. There is more of it every week, and less and less chance that you read all of it. You still answer for what it does. **You shouldn't have to hope that the code that decides about money, access or people's data is right.**

You can't read everything. You can read one sentence: "Two refunds never add up to more than the customer paid."

## I know that feeling

I work on [Vacation Tracker](https://vacationtracker.io), a leave-tracking app that has been in production for 8 years and is used by 3,500+ companies. Its calculations are the kind that look simple. Until the end of February. Or until you have customers almost everywhere in the world, from New Zealand to California, and need to support all their local laws and in-house rules.

There are languages for proving such things, and [Lean](https://lean-lang.org) is a great one. But my code is TypeScript. I didn't want a second copy of it in another language, and proofs about the copy instead of the code I ship.

So I built Zodac. Or, to be fair, my AI agents built it. I steered, and shaped it into something useful for my own projects.

It makes the Lean from your TypeScript, and proves that the two match. Production keeps running your TypeScript. And you don't have to take my agents' word for it, or yours: Lean checks every proof, and Zodac compares the results with Node on random inputs.

*[Slobodan Stojanović](https://slobodan.me)*

## See if it's useful for you

**1. Move one decision.** Put it in a file that ends in `.theorem.ts` (or `.zodac.ts` or `.lean.ts`), and import it like any other module. It stays TypeScript.

**2. Say the rule in one sentence.** AI agents write it in Lean and look for the proof. For the refunds above there is none, and `zodac test` shows why (shortened):

```console
refunds_within_paid: FAILED on 1000 inputs
  counterexample  price 1, quantity 14, discount 4, returning 12 items and then 2
  refunded 14, paid 13
```

The agent corrects the code: each return refunds the price of what the customer had, minus the price of what they keep. Now the rule is proven, for every price, every quantity and every discount from 0 to 100%.

**3. Sign it.** You read the rule and sign it with your key. From then on, CI fails when a change breaks the rule, or gives it another meaning.

You don't have to know Lean, and you don't have to move the rest of your code.

## Install it

**Ready for a proof?** You need Node 22.18 or newer, git and [Lean](https://lean-lang.org/install/).

```sh
# elan, Lean's version manager, if you don't have it. Then open a new terminal
curl -sSf https://elan.lean-lang.org/elan-init.sh | sh

npm install @zodacjs/stdlib
npm install --save-dev @zodacjs/cli @zodacjs/lint
npm pkg set scripts.zodac=zodac
npm run zodac -- init
```

[Getting started](docs/getting-started.md) takes you from there to your first signed rule. On the first run, elan downloads the version of Lean that Zodac needs, and Zodac is built from source, so get a coffee:

| What | Size |
| --- | --- |
| Lean (the actual language), once for all your projects | 3 GB |
| The program that checks your proofs, with a copy of Lean inside | 255 MB |
| Zodac's own Lean code, and this repository | 120 MB |
| **In production:** what you use of `@zodacjs/stdlib` | **3 KB at most**, minified |

If your coding agents run in Docker, [add Lean to the image](docs/installing.md#in-a-container).

**Not ready yet?** Rewriting something, or letting an agent do it? `zodac compare` runs the old and the new code on the same random inputs and shows where they differ. It needs no Lean. [Try it on one function](docs/comparing-a-port.md).

## What it looks like when it works

- **You merge with a reason.** Not because the diff looked fine, but because the rule holds for every input.
- **Agents can rewrite freely.** If they break a proven rule, CI says so. If they change what a rule means, it needs your signature again.
- **"Are we sure?" has an answer.** The rule is one sentence, with a proof and a name under it.

We tried it on our own code first. Moving just one part of our calculations **found 20 new bugs in code that is in production**. Most of them are edge cases, but they are still bugs. They came from the whole process: writing the rules down, moving the code, and comparing old and new on 3,000,000 random inputs. In the new code, 36 of 36 functions are proven to match their Lean version, and three business rules are proven too. It isn't in production yet.

## What happens otherwise

Usually nothing, for a long time. Then a customer finds the case for you, in an invoice, a permission or a deleted record, and you find out how many others it reached.

## What Zodac can't do

- **It can't know what you meant.** A proof shows that the code follows the rule, not that it is the right rule. That is why a person signs it.
- **It covers only theorem files,** and not the code that converts values on the way in and out.
- **It takes a strict part of TypeScript:** calculations only, whole numbers as `bigint`, and text that is compared but not changed. [Everything it takes](docs/writing-theorem-files.md) has an example. When something isn't supported, the message says what to write instead.
- **It is new.** [The changelog](CHANGELOG.md) lists the known gaps. Please [report the others](https://github.com/stojanovic/zodac/issues).

## Under the hood

For every function, Zodac reports three separate results:

1. **A readable Lean definition,** with a proof, checked by Lean's kernel, that it matches a formal model of the TypeScript subset.
2. **A comparison with Node.** Your TypeScript and the model run on the same random inputs, and have to agree.
3. **Your rules,** proven about the Lean definition and signed by a person.

<img src="docs/assets/how-zodac-works.png" alt="Your app imports a theorem file and runs it as it is. Zodac compiles the file to a readable Lean definition, which gets a translation proof and business properties. Separately, Node and Zodac's Lean interpreter run it on the same random inputs and have to agree. zodac verify reports each result separately." width="640">

**AI writes the proof, you decide.** One agent writes your rule in Lean and proves it. Another says what the Lean means, without seeing your sentence. A third looks for wrong code that the rule would accept. Every finding goes to you, and only you can sign:

<img src="docs/assets/how-agents-check-a-property.png" alt="You write a sentence and its assumptions. A writer agent states and proves it in Lean. zodac test looks for an input that breaks it, a reader agent says what the Lean means, and a breaker agent looks for wrong code it accepts. You decide on each finding, and a change starts again from the sentence. Then you judge examples from the real code and from broken versions of it, without being told which is which. If all your answers match, you sign it with your key." width="640">

[Properties and approvals](docs/properties.md) follows one rule from the sentence to the signature. [CONTRIBUTING.md](CONTRIBUTING.md) is for working on Zodac itself.

## Name

Zodac is not affiliated with Mattel. I just grew up playing with He-Man.

## License

MIT, see [LICENSE](LICENSE).
