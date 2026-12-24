# Phase 5 formats and rules

Plan data for `roadmap/zodac-phase-5.md`. Every step that reads or writes one of these files or commands follows this document. The Lean programs' request and response formats are in `roadmap/zodac-phase-5.lean-formats.md`.

## Configuration

`zodac.config.json` gains two optional keys. Unknown keys stay errors.

```json
{
  "sourceRoot": ".",
  "lean": "lean",
  "modules": [],
  "properties": [
    { "module": "Golden.CreditWallet.Properties", "covers": ["Golden.CreditWallet.Money"], "inputs": "examples/golden/src/credit-wallet/inputs.ts" }
  ],
  "approvals": { "signers": "approvers", "branch": "main" }
}
```

- `properties[].module`: the Lean module of a hand-written property file. `covers`: the configured modules its properties are about, in config order, each listed in `modules`. `inputs` (optional): a TypeScript file whose `inputs` export maps a full Lean type name to a fast-check arbitrary of its values.
- `approvals.signers`: an OpenSSH allowed-signers file, relative to the config. `branch`: the protected branch. Required as soon as `properties` is not empty.
- Two entries with one `module`, a `covers` entry that is not configured, and a missing `inputs` file are errors that name the key.

## Registry: `<lean>/<Module/Path>.registry.json`

```ts
type Registry = {
  version: 1
  module: string
  /** Full names of functions that only check inputs. They and what only they reach get their own mutation score. */
  checks: string[]
  properties: {
    theorem: string // without the namespace: the module name minus its last segment
    sentence: string
    assumptions: string[] // "name: what must hold"
    process: 'full' | 'before-process'
    /** Why no mutant can break this property. Required once a mutation run finds that none does. */
    killsNothing?: string
    /** Written by `property approve`, only to name what moved. Never trusted. */
    frozen?: { statement: string; parts: Record<string, string>; assumes: Record<string, string> } // sha256 hex
  }[]
  acceptedSurvivors: { module: string; function: string; change: string; reason: string }[]
  approvals: Approval[] // append-only
}
type Approval = { date: string; lean: string; entries: string[]; signature: string } // date is YYYY-MM-DD
```

Written as `JSON.stringify(value, null, 2)` plus a newline, keys in the order above.

**What a person signs.** For one property, `digest` is the sha256 hex of:

```
property 1
module: "<module>"
theorem: "<theorem>"
sentence: "<sentence>"
assumptions: ["..."]
process: "full"
freeze: <sha256 hex of the freeze text check-properties prints>
assumes: <sha256 hex of its assumed items, sorted by name, one "<name> <sha256 of text>" per line>
```

Values are JSON, so a line break in a sentence cannot forge a line. The text ends with one newline. An approval's signed text is:

```
property-approvals 1
date: "2026-12-22"
lean: "4.36.0"
approve Golden.CreditWallet.canSpend_positive <digest>
retire Golden.CreditWallet.oldName <digest>
```

It is signed with `ssh-keygen -Y sign -n property-approval`. One approval covers as many properties as the person signs at once, and is stored in every registry one of its entries belongs to, whole, so its text can always be rebuilt from `date`, `lean` and `entries`.

**When a property is approved.** Take the approvals whose signature verifies against the trusted signers at the approval's date. The last one that mentions the theorem must say `approve` with the current digest. An approval whose signature does not verify is an error on its own.

**What is listed.** A registry with no properties, and a public theorem of the property file that is not listed, are not errors: the report names such theorems as helpers, so a property left out is visible. A listed theorem that does not exist is an error.

**Against the base.** The base is `--base <commit>`, or the configured branch: `origin/<branch>` when that exists, else `<branch>`. The gate reads the signers file, the `approvals` key and every registry from the base, never from the working tree:

1. The base's `approvals` array is a prefix of the current one.
2. Every property approved at the base is still listed, or a valid later approval retires it.
3. Every property module in the base's config is still configured, or all its properties are retired.
4. With no signers file anywhere, every property awaits approval, with the reason "there is no approver list". If only the base lacks one, the working tree's is used, and the report says "the approver list is not on <branch> yet". Once the base has one, only that one counts.
5. If the base cannot be read (a shallow clone, an unknown commit), the command stops with exit 2 and says how to fetch it. It never skips the check.

## Results between commands

All sit beside the generated Lean, are gitignored, and carry `version: 1`, `tool` (the fingerprint of the packages that produced them), `seed` and `runs`. `verify` compares the hash each one stores with the current one and shows a difference as `stale`.

- `<Module/Path>.drt.json`: as `packages/cli/src/report.ts` defines it.
- `<Properties/Path>.properties.json`: `{ version, module, tool, seed, runs, source, properties: Record<theorem, PropertyResult> }`.
- `<Module/Path>.mutation.json`: `{ version, module, tool, seed, runs, source, properties, scores: { rules: Score, checks: Score }, survivors, kills, killsByProperty }`.

```ts
type PropertyResult =
  | { status: 'passed'; cases: number; met: number; unreached: string[] }
  | { status: 'failed'; cases: number; met: number; counterexample: { input: unknown; conjunct: string; sides: string } }
  | { status: 'not-tested'; reason: string; cases: number; met: number }
type Score = { killed: number; survived: number; notTested: number; invalid: number; rejected: number }
type Survivor = { file: string; line: number; column: number; function: string; change: string; score: 'rules' | 'checks' }
type Kill = Survivor & { theorem: string; input: unknown; sides: string }
```

`source` of a property file covers the hashes of every function in the modules it covers, plus the text of the property file. `properties` in a mutation result is that same hash. An accepted survivor matches on module, function and change, not on the line, and still counts as survived.

## Rules

- **Tested:** 1000 inputs by default. Fewer than 10% meeting the assumptions, no decidable statement, a timeout, or any input Lean could not read makes it `not-tested` with the reason. A counterexample is always `failed`.
- **Property status:** `proven` needs a proof the gate accepts, `tested` a passed test on the current source, `stated` neither. The three facts stay separate in the report.
- **Killed:** only by a counterexample whose statement the Lean kernel also evaluates to false. A mutant on which no property met its assumptions on at least 30 inputs is `notTested`, not a survivor.
- **Baseline:** the unchanged modules go through the same mutation run first. If a property fails on them, the run stops with an error.
- **Seeds:** `20261222` unless `--seed` is given. The weekly run passes a new one.

## Commands

| Command | Does | Exit |
| --- | --- | --- |
| `zodac compile --config <c> [--check]` | generated files and `zodac.lock` | 1 on a rejection or a difference |
| `zodac verify --config <c> [--base <commit>] [--json]` | the same comparison, then proofs, properties, approvals and the report | 1 on a difference, an unproven function of a mustProve module, an unproven property, or one that awaits approval |
| `zodac drt --config <c> [--runs] [--seed]` | Node comparison, saved | 1 on a disagreement |
| `zodac test --config <c> [--runs] [--seed]` | random testing of properties, saved | 1 on a counterexample |
| `zodac mutate --config <c> [--base <commit>] [--module <M>] [--runs] [--seed]` | mutation testing, saved; `--base` keeps only modules whose lock entries differ from that commit's `zodac.lock` | 0 with survivors, 1 when a rejected baseline stops it |
| `zodac watch --config <c>` | compile on save | - |
| `zodac property list --config <c>` | every property, its status, and what moved since it was approved | 0 |
| `zodac property show <Full.Name> --config <c>` | the statement and what it depends on, with neutral names and no comments | 1 when printing has a warning |
| `zodac property examples <Full.Name> --config <c>` | cases to judge blind, as JSON, without Lean's answer; `--answers <file>` compares a person's answers | 1 when an answer differs |
| `zodac property approve [<Full.Name>...] --config <c> --key <file>` | shows each property that awaits approval, asks for `yes` on a terminal, signs them as one approval | 1 when nothing was signed |
| `zodac property retire <Full.Name> --config <c> --key <file>` | signs a retirement and removes the property | 1 when nothing was signed |

Exit 2 always means the tooling failed, never a verdict.

`verify --config` prints, for a property that awaits approval, the reason: never approved; the statement, a named helper or a named type changed; a function its assumptions rely on changed (naming it); the sentence or assumptions changed; the approval is by a key that is not trusted.

## Example cases for the blind answers

`property examples` prints `{ "theorem": string, "cases": [{ "id": string, "input": unknown, "sides": string }] }`: six cases by default, in an order fixed by the seed. Half come from inputs near a boundary with the real implementation, half from killed mutants of the covered modules. Nothing in the output says which. `--answers` takes `{ "<id>": "right" | "wrong" }`. A real case the person calls wrong, or a mutant's case they call right, is a difference.
