# @zodacjs/cli

**Zodac is a TypeScript to Lean compiler.** It takes a strict part of TypeScript, and proves for each function that the Lean code does the same.

**All your tests are green. Users still report bugs.** Tests check the cases someone thought of. Zodac helps you prove that a rule holds for every input, on the TypeScript you already ship.

You write the most important part of your business logic in `*.theorem.ts` files and import them like any other module. Zodac translates them to [Lean](https://lean-lang.org), a language for writing proofs that a computer checks. AI agents write the proofs, and you sign the rules. Production keeps running your TypeScript.

## Install

You need Node 22.18 or newer, git, and Lean through [elan](https://lean-lang.org/install/).

```sh
# elan, Lean's version manager, if you don't have it. Then open a new terminal
curl -sSf https://elan.lean-lang.org/elan-init.sh | sh

npm install @zodacjs/stdlib
npm install --save-dev @zodacjs/cli @zodacjs/lint
npm pkg set scripts.zodac=zodac
npm run zodac -- init
```

`init` writes a config, an example theorem file and a small Lean project. Then:

```sh
npm run zodac -- compile --config zodac.config.json   # translate the example to Lean
npm run zodac -- verify --config zodac.config.json    # check every proof
npm run zodac -- drt --config zodac.config.json       # compare with Node on random inputs
```

The first run downloads Lean, about 3 GB on disk, and builds Zodac's own Lean code, about 400 MB. If your coding agents run in Docker, [add Lean to the image](https://github.com/stojanovic/zodac/blob/main/docs/installing.md#in-a-container).

## Read on

- [Getting started](https://github.com/stojanovic/zodac/blob/main/docs/getting-started.md): from an empty folder to a rule you signed.
- [Writing theorem files](https://github.com/stojanovic/zodac/blob/main/docs/writing-theorem-files.md): everything a theorem file may contain, with an example of each.
- [Comparing a port](https://github.com/stojanovic/zodac/blob/main/docs/comparing-a-port.md): run existing code and its replacement on the same inputs. It needs no Lean, so you can start with it.
- [What Zodac proves, and what it does not](https://github.com/stojanovic/zodac#what-zodac-cant-do)

MIT license.
