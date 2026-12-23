<img src="docs/assets/zodac.svg" alt="Zodac logo" width="320">

# Zodac

Zodac compiles business logic written in a strict subset of TypeScript into Lean, so that important properties of that logic can be proven in Lean while production keeps running the original TypeScript.

> **Status: pre-alpha.** The compiler and its commands run on the golden examples in this repository. Nothing is published yet.

## The idea

You write pure business logic in files named `*.theorem.ts`, in a subset of TypeScript that `tsc --strict` accepts and that lint rules enforce. For every function, Zodac produces:

1. **A readable Lean definition**, plus a theorem, checked by Lean's kernel, that the definition agrees with a formal semantics of the subset.
2. **A comparison with Node**: differential random testing runs the original TypeScript and the Lean definition on generated inputs and compares the results.
3. **A place for business properties**: Lean theorems stated against the generated definitions, written by coding agents and approved in plain words by a person.

Each function reports these three results separately, never as one merged verdict. Lean runs at build time only; nothing in production depends on it.

The loop: edit a theorem file while `pnpm zodac watch` compiles it on every save, or run `pnpm zodac compile` once. State a property in Lean and list it in the registry beside its file. `pnpm zodac test` looks for a counterexample on random inputs, and `pnpm zodac mutate` shows which changes to the code no property notices. When the property is proven, a person reads it with `pnpm zodac property show <Full.Name>` and signs it with `pnpm zodac property approve <Full.Name> --key <file>`. `pnpm zodac verify` then checks the generated files, the proofs and the approvals, and prints the report. Each command takes `--config zodac.config.json`; see [docs/config.md](docs/config.md) and [docs/properties.md](docs/properties.md). [docs/writing-theorem-files.md](docs/writing-theorem-files.md) shows what a theorem file may contain, with an example of each construct.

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

To be decided.
