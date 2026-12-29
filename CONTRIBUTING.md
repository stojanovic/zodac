# Contributing

These rules apply to people and agents alike. The tooling in `.claude/` assumes them.

## Setup

You need Node 24 (`zodac drt` also runs on Node 22), pnpm 10, and Lean through elan with the version in `lean/lean-toolchain`. The dev container has all of them:

```sh
make -C devtools init    # build the image
make -C devtools shell   # start a shell in it
```

Then run `pnpm install`. The checks are under [Commands](#commands).

## How to work

- **Think before coding.** State your assumptions, list the interpretations, push back when something simpler exists, and stop to ask when something is unclear.
- **Simplicity first.** Write the minimum code that solves the problem. No speculative features, abstractions or configurability.
- **Surgical changes.** Every changed line traces back to the request. Remove only the orphans your own change created.
- **Goal-driven.** Turn a task into a check you can verify, a failing test first, and loop until it passes.
- **At most 3 attempts per task.** After 3 failures, stop and write down what you tried, the exact errors, and why you think it failed.

## Code

- **At most 3 function parameters.** Use one typed object parameter instead. oxlint warns at 4.
- **Comments: none by default.** Write only the non-obvious why. Never mention roadmap steps, waves, PR numbers or tickets: plans go stale, and the commit message holds the history.
- **Banned words.** `scripts/word-blocklist.mjs` lists vague filler and words that read as machine-written, each with the replacement to use. `pnpm check:words` runs it. It has no inline ignore. To add a word, add a `RULES` entry and fix the existing violations in the same change.
- **Tests live in `tests/` beside the code they cover**, named `<source stem>.test.ts`, so `make step-test` can find them from the source file. Use `test()`, not `it()`.
- **Lean:** a `sorry` is never a finished state. `make step-check` fails on one in the files you touched.

## Layout

| Path | What it holds |
| --- | --- |
| `packages/*` | TypeScript packages, one pnpm workspace each. Each has its own `tsconfig.json` and a `typecheck` script. |
| `lean/` | The Lake project. The toolchain is pinned in `lean/lean-toolchain` and in `devtools/docker/Dockerfile`; they move together. |
| `scripts/` | Repo tooling: the decision log and the word blocklist. |
| `.claude/` | Agent tooling: hooks, agents, commands, and the guides they follow. |
| `docs/` | The contracts code is written against: the AST JSON schema, the render rules for generated Lean, the diagnostic codes. |
| `roadmap/` | Feature briefs, agent plans, their workflow scripts, and the decision log. Finished plans move to `roadmap/archive/`. |
| `devtools/` | The dev container. CI (`.github/workflows/`) builds and runs it. |

## Commands

| Command | What it does |
| --- | --- |
| `pnpm test` | Every vitest project: each package plus the repo tooling. |
| `pnpm lint` | oxlint from the root. A package's own `oxlint.config.mts` applies inside that package. |
| `pnpm typecheck` | `tsc --noEmit` in every package that has a `typecheck` script. |
| `pnpm format` / `pnpm format:check` | oxfmt over JS and TS. |
| `pnpm lean:build` | `lake build` in `lean/`. |
| `pnpm check:words` | The banned-words list. |
| `pnpm build` | Packs the npm packages into `dist/packages`. It publishes nothing. With `--release` they can be published, by a person: [docs/releasing.md](docs/releasing.md). |
| `node scripts/install-test.mjs` | Installs those packages into an empty temporary project and checks everything there, signing one invented property with a throwaway key. |
| `pnpm decision verify` | Fails if a committed row of `roadmap/decision-log.csv` was edited or removed. |
| `pnpm zodac <command>` | The CLI from source. The commands below take `--config zodac.config.json`; [docs/config.md](docs/config.md) has their options and exit codes. |
| `pnpm zodac compile` | Writes the generated Lean and `zodac.lock`. With `--check` it writes nothing and names what differs. |
| `pnpm zodac watch` | Compiles on every save. |
| `pnpm zodac verify` | Checks the generated files, the proofs, the properties and their approvals, and prints the report. `--base <commit>` names the commit the approvals are compared with. |
| `pnpm zodac drt` | Compares Node and Lean on random inputs. |
| `pnpm zodac test` | Tests the properties on random inputs. |
| `pnpm zodac mutate` | Changes the code in small ways and lists the changes no property notices. |
| `pnpm zodac property list` | Every property, its status, and what moved since it was approved. [docs/properties.md](docs/properties.md) has the other `property` commands. |
| `pnpm zodac compare <file.ts>` | Runs existing code and the code that replaces it on the same inputs, and counts where they differ. It takes no `--config` and needs no Lean. [docs/comparing-a-port.md](docs/comparing-a-port.md) has the rest. |
| `pnpm zodac init` | Writes the files of a new Zodac project. It takes no `--config` and works only from an installed copy, so not in this repository. |
| `pnpm programs check` | Compiles, proves and runs the random programs of `packages/cli/programs/shares.json` and every saved failure. Fails when a program fails or a share is lower than in that file. |
| `pnpm programs update` | Runs the same programs and writes the new shares. A lower share needs `--decision <id>`. |
| `make step-test FILES="..."` | The tests that cover exactly those files: vitest for JS/TS, `lake build <Module>` for Lean. |
| `make step-check FILES="..."` | Format, lint, type-check, Lean build with the `sorry` check, and banned words, for exactly those files. |

## Theorem files and approvals

- **Commit a change to a theorem file together with what `pnpm zodac compile --config zodac.config.json` writes**: the generated Lean, the AST JSON and `zodac.lock`. CI fails when they differ.
- **Agents never sign approvals.** `zodac property approve` and `zodac property retire` are run by a person who has read the statement, with their own key. An agent stops at the property that awaits approval and names it. The one exception is `scripts/install-test.mjs`, which signs an invented property in a temporary project with a key it makes and deletes.

## Lint policy

1. **`error` is enforced now; `warn` is a ratchet.** A rule existing code violates starts as `warn` with a comment saying why. New code adds no warnings. Promote the rule to `error` once its count reaches zero.
2. **Baselines only shrink.** When a structural rule arrives with existing violators, list them in a JSON baseline passed as a rule option (`{ baseline: [...] }`), with the comment "Remove an entry once it follows the rules; never add one."
3. **An escape hatch names the rule and the reason.** A disable comment without a reason is not accepted.
4. **Every custom rule message names the fix**, not only the problem. Custom rules live in `oxlint-plugin/repo.mjs` and encode this repo's architecture and its incidents, not style.
5. **Every rule is listed explicitly**, with `correctness` off, so an oxlint upgrade changes nothing until a rule is added.
6. **Tightening a rule CI enforces is a decision**, classed under `.claude/DECISION-CLASS.md`: it can fail code outside the change.

This lint setup is for the repo's own code. The lint plugin Zodac ships for `.theorem.ts` files is a product package with its own rules.

## Shares of proven programs

`packages/cli/programs/shares.json` holds the seed and the number of the random programs, and for each shape of function the share that Zodac proves.

- **CI fails when a share falls**, both against that file and against the file in the base commit.
- **A share goes down only with a decision of the developer**, named with `pnpm programs update --decision <id>`. The same goes for another seed or fewer programs, which could hide it. The decision has to be new: record it in the change that lowers the share. An agent whose change lowers a share stops and asks.
- **A saved failure stays.** A program that failed is saved in `packages/cli/programs/regressions`. Commit it with the fix and keep it there afterwards: every later run checks it again.
- **`LEAN_WORDS` in `packages/cli/src/programs/words.ts` is extended by hand** when a new Lean version adds keywords.

## Decisions

Every decision gets a class from `.claude/DECISION-CLASS.md`, by what it costs to put right if it turns out wrong. Decisions above Undo go into `roadmap/decision-log.csv` through `pnpm decision add`, the only writer of that file.

## Staging and publishing

Agents do not `git add`, `git commit` or push unless a person asks them to create a pull request. Then they commit on a branch and push it with `git push origin <branch>`, the only push the Bash regulator allows. Agents never push to `main` and never publish: those are the developer's.
