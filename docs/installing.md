# Installing Zodac

New to Zodac? [Getting started](getting-started.md) goes from an empty folder to a signed rule. This page has the details.

## What you need

- Node 22.18 or newer.
- git.
- Lean through [elan](https://lean-lang.org/install/). It downloads the Lean version the project names.
- Optional: a second Node on the `PATH` as `node22`. `zodac drt` then compares with both ([config.md](config.md)).

## Install

```sh
npm install --save-exact @zodacjs/stdlib
npm install --save-dev --save-exact @zodacjs/cli @zodacjs/lint
```

With pnpm, use `pnpm add -E` and `pnpm add -DE`. All three have to be of one version, so pin it: a new version also needs the steps under [Upgrade](#upgrade).

`@zodacjs/stdlib` is a normal dependency, because production code imports it. The CLI and the lint plugin are development dependencies.

## Set up the project

With npm, add a script once, `npm pkg set scripts.zodac=zodac`, and run `npm run zodac -- init` from the project root. With pnpm, run `pnpm zodac init`. It writes:

| File | What it is |
| --- | --- |
| `zodac.config.json` | The config, with one module. |
| `src/total.theorem.ts` | An example theorem file, written only together with a new config. |
| `lean/lean-toolchain`, `lean/lakefile.toml` | The Lean project, with the Lean version and the commit this release needs. |
| `.gitignore` | The build directories and the saved results. |
| `ZODAC.md` | Instructions for agents and people. |
| `.claude/` | The property agents, the commands and the guard hook. |

It never replaces a file. For a lakefile or `.gitignore` that is already there, it prints what to add. Last, it prints the next steps.

Then run `zodac compile`, `zodac verify` and `zodac drt`, each with `--config zodac.config.json`. The first run downloads Lean, about 3 GB on disk, once for all your projects. It also downloads this repository and builds its Lean code, about 400 MB in each project:

| What | Size |
| --- | --- |
| `zodac-lean`, the program that translates and checks. It contains a copy of Lean, which it needs to check proofs | 255 MB |
| Zodac's Lean modules, compiled, including the calendar and its proofs | 68 MB |
| This repository, with its history | about 50 MB |

None of it goes to production. Your code imports only `@zodacjs/stdlib`, which is 3 KB minified, and a bundler leaves out the functions you don't use.

## In a container

If your coding agents run in a Docker container, add Lean to its image. This is for a Debian-based Node image, such as `node:24-bookworm-slim`. Lean brings its own compiler, so nothing else is needed:

```dockerfile
RUN apt-get update \
  && apt-get install -y --no-install-recommends git curl ca-certificates openssh-client \
  && rm -rf /var/lib/apt/lists/*

# The user your agents run as
USER node
RUN curl --proto '=https' --tlsv1.2 -sSf https://raw.githubusercontent.com/leanprover/elan/v4.5.0/elan-init.sh \
  | sh -s -- -y --default-toolchain leanprover/lean4:v4.36.0 --no-modify-path
ENV PATH=/home/node/.elan/bin:$PATH
RUN lean --version
```

- **Size:** Lean takes about 3 GB in the image. What Zodac builds, about 400 MB, goes to `lean/.lake` in your project. Keep that directory between runs, or every new container builds it again.
- **Keep your signing key out of the container.** An agent that can read the key can sign its own rules. Sign on your own machine, which needs Node and Lean too.
- **After an upgrade of Zodac,** the project may name another Lean version. elan downloads it on the first run, and a new image with that version saves the wait.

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

1. Install the new version of all three packages. [CHANGELOG.md](../CHANGELOG.md) says what changed.
2. In the same change, set `rev` in `lean/lakefile.toml` to the new commit. It is `lean.rev` in `node_modules/@zodacjs/cli/dist/release.json`. If the Lean version changed, write `lean.toolchain` from that file into `lean/lean-toolchain`.
3. Run `lake update zodac` in `lean/`.
4. Run `zodac compile --config zodac.config.json`, and commit the result with the changes above.

`zodac init` keeps the old `ZODAC.md` and the files it wrote under `.claude/`. To get the new ones, delete only those files and run it again.

## A version that is not released

To try a commit of this repository, pack it yourself:

```sh
pnpm install
pnpm build
```

This writes the three packages to `dist/packages`, as `.tgz` files that you install by their path, the standard library first. They name the commit you packed, and a project downloads Zodac's Lean code from it. So commit first, as `pnpm build` stops when a Lean file has changes, and push the commit.
