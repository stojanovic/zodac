# Installing Zodac in another project

The packages are not published yet. You make the files in this repository and install them from disk.

## What you need

- Node 22.18 or newer.
- git.
- Lean through [elan](https://lean-lang.org/install/). It downloads the Lean version the project names.
- Optional: a second Node on the `PATH` as `node22`. `zodac drt` then compares with both ([config.md](config.md)).

## Make the files

In this repository, run:

```sh
pnpm install
pnpm build
```

This writes `zodac-cli-<version>.tgz`, `zodac-stdlib-<version>.tgz` and `zodac-lint-<version>.tgz` to `dist/packages`. It publishes nothing.

The CLI pins the commit you build from, and a project gets Zodac's Lean code from that commit. So:

- **Commit the Lean files first.** `pnpm build` stops when one of the files it describes has uncommitted changes.
- **Push the commit.** Otherwise the other project cannot download it.
- **Give access.** While this repository is private, git needs read access to it on every machine that runs Zodac, CI included.

## Install them

In the other project, with the standard library first because the CLI needs it:

```sh
pnpm add <path>/zodac-stdlib-<version>.tgz
pnpm add -D <path>/zodac-cli-<version>.tgz <path>/zodac-lint-<version>.tgz
```

With npm, use `npm install` and `npm install --save-dev`.

`@zodac/stdlib` is a normal dependency, because production code imports it. The CLI and the lint plugin are development dependencies.

## Set up the project

Run `pnpm exec zodac init`, or `npx zodac init`, from the project root. It writes:

| File | What it is |
| --- | --- |
| `zodac.config.json` | The config, with one module. |
| `src/total.theorem.ts` | An example theorem file, written only together with a new config. |
| `lean/lean-toolchain`, `lean/lakefile.toml` | The Lean project, with the Lean version and the commit this release needs. |
| `.gitignore` | The build directories and the saved results. |
| `ZODAC.md` | Instructions for agents and people. |
| `.claude/` | The property agents, the commands and the guard hook. |

It never replaces a file. For a lakefile or `.gitignore` that is already there, it prints what to add. Last, it prints the next steps.

Then run `zodac compile`, `zodac verify` and `zodac drt`, each with `--config zodac.config.json`. The first run downloads this repository and builds its Lean code, which takes a while and about 1 GB of disk space.

## What Zodac checks

Before it uses Lean, an installed copy checks that the project has the Lean version, the library names and the Lean sources, compared by hash, that it was released with. If not, it stops with exit code 2, which says nothing about your code.

| Error | Fix |
| --- | --- |
| `there is no Lean project at <lean>` | Run `zodac init`, or correct `lean` in the config. |
| `<lean>/lean-toolchain names <version>, and Zodac <version> needs <version>` | Write the version it needs into `lean-toolchain`. |
| `Lake cannot find Zodac's Lean package from <lean>` | Check the `[[require]]` block in the lakefile. Lake's own message follows: if the download failed, check that the commit is pushed and that git can read the repository. |
| `the Lean package at <dir> is not the one Zodac <version> was released with` | Set `rev` for `zodac` in the lakefile to the commit in the message, then run `lake update zodac` in the Lean project. |
| `<lean>/lake-manifest.json does not load Zodac's Lean package once, from its own lakefile.toml` | Run `lake update zodac` in the Lean project. If nobody changed that file on purpose, find out how it changed: another build file can replace the program that checks the proofs. |
| `<lean>/.lake/package-overrides.json can replace Zodac's Lean package` | Remove that file. |
| `this project or one of its dependencies has a Lean library named <names>` | Rename that library. Lean would use it instead of Zodac's. |
| `this project or one of its dependencies has a Lean library with the modules <names>` | Rename those modules, for the same reason. |

`zodac init works only from an installed copy of Zodac` means that you ran it in this repository.

## Upgrade

1. Install the new `.tgz` files, all three from the same build. Zodac does not notice a `@zodac/stdlib` from another build, because every build has the same version until the packages are published.
2. In the same change, set `rev` in `lean/lakefile.toml` to the new commit. It is `lean.rev` in `node_modules/@zodac/cli/dist/release.json`. If the Lean version changed, write `lean.toolchain` from that file into `lean/lean-toolchain`.
3. Run `lake update zodac` in `lean/`.
4. Run `zodac compile --config zodac.config.json`, and commit the result with the changes above.

`zodac init` keeps the old `ZODAC.md` and the files it wrote under `.claude/`. To get the new ones, delete only those files and run it again.
