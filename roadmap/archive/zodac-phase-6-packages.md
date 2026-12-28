# Zodac phase 6, part 1: installable packages

From the brief `roadmap/prep/phase-6-installable-packages.md`. The documentation part of phase 6 gets its own plan.

## Summary

The highest decision class here is **Migrate**: decisions 1 to 4 and 6. The developer settled them on 2026-12-24, before the script was written.

### Current State

- All eight npm packages are private, export TypeScript sources and have no build. Node refuses to run TypeScript under `node_modules`.
- The Lean code works as a Lake dependency, but the two property programs are looked up in the project's own build directory (`packages/governance/src/freeze.ts:138`, `packages/properties/src/runner.ts:102`).
- The tool fingerprint reads Zodac's own source files (`packages/cli/src/lock.ts:180`), which an installed copy does not have.
- `zodac drt` fails without a `node22` binary (`packages/cli/src/drt.ts:47`).
- A Lean library in the project with the name of one of Zodac's silently takes its place.

A trial install on Linux got through every command except `verify` with properties and `property list`, after seven places in a scratch bundle were patched.

### Target State

An empty project installs three `.tgz` files, runs `zodac init`, and compiles, proves, tests and signs in that project. Zodac refuses to use a Lean package it was not released with. CI proves all of it on every push.

## Architecture Overview

```
scripts/pack.mjs                          an installed project
  packages/* ──rolldown──► @zodac/cli       node_modules/@zodac/cli/dist/main.js
                           @zodac/stdlib    node_modules/@zodac/stdlib   (the only production dependency)
                           @zodac/lint
  lean/ ──hashes──► release.json          lean/lakefile.toml ──git, pinned commit──► .lake/packages/zodac/lean
                        │                                                                  │
                        └───────────── zodac checks that these two match ─────────────────┘
```

- **`release.json`** is written when packing. It holds the pinned commit, the Lean version, the hashes of the Lean sources and the hashes of the bundled TypeScript sources. This repository has none, so everything here works as before.
- **`toolProject()`** answers where Zodac's Lean code is: this repository's `lean/`, or the dependency's directory from `lake-manifest.json`.
- **`checkInstall()`** runs before every command that uses Lean, and only when there is a `release.json`.

## Implementation Plan

### Step s1: Find Zodac's Lean package from a project that depends on it ✅ COMPLETED (2026-12-24)

The two property programs are the only ones not started through Lake, so they are the only ones that break in an installed project.

```yaml step
id: s1
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  In an installed project Zodac's Lean code is a Lake dependency, so its programs are built under the dependency's own directory. packages/properties/src/runner.ts (function program) and packages/governance/src/freeze.ts (function run) look for them in the project's own .lake/build instead.

  Create packages/properties/src/lean-project.ts with exactly these exports:
    export type ToolProject = { readonly dir: string; readonly leanPath: string }
    export function toolProject(lean: string): ToolProject
  It reads <lean>/lake-manifest.json synchronously. dir is the absolute directory of the package whose name is "zodac", and resolve(lean) when there is no manifest or no such package (that is this repository itself, and the stub projects in the tests). A manifest entry looks like one of:
    { "type": "git", "name": "zodac", "subDir": "lean", "url": "...", "rev": "...", "inherited": false }
    { "type": "path", "name": "zodac", "dir": "/workspace/lean", "inherited": false }
  A git package is in <lean>/<packagesDir>/<name>/<subDir>. packagesDir is a top-level key of the manifest, usually ".lake/packages", and subDir can be absent or null. A path package is resolve(lean, dir). A manifest that is not JSON throws an error that names the file.
  leanPath joins, with path.delimiter, <dir>/.lake/build/lib/lean for: the tool's directory first, then the project, then every other package of the manifest, each once. The tool comes first so that its own modules win.

  Add the subpath export "./lean-project": "./src/lean-project.ts" to packages/properties/package.json. Governance must import it as '@zodac/properties/lean-project', never from the package root: the root loads the TypeScript compiler, which verify avoids at start-up. Do not re-export it from the package's index.

  In runner.ts and freeze.ts take the program from <dir>/.lake/build/bin and LEAN_PATH from leanPath. Keep cwd as the project's own Lean directory. Keep the message of freeze.ts for a missing program, but it must no longer say to build in a directory that cannot build it: "check-properties is not built: run 'lake build check-properties' in <project's lean directory>" stays right, because Lake builds a dependency's program from the project.

  Invariant: a project without a zodac entry in its manifest behaves exactly as before. Existing tests of both packages must pass unchanged.

  Tests, first: lean-project.test.ts covers no manifest, a manifest without zodac, a git package with and without subDir, a path package (absolute and relative dir), the order of leanPath with a third package, and a broken manifest. In runner.test.ts and freeze.test.ts add one test each with a stub program that lies only in a git package's directory (write a lake-manifest.json in the stub project) and is found.
files:
  create:
    - packages/properties/src/lean-project.ts
    - packages/properties/tests/lean-project.test.ts
  modify:
    - packages/properties/package.json
    - packages/properties/src/runner.ts
    - packages/properties/tests/runner.test.ts
    - packages/governance/src/freeze.ts
    - packages/governance/tests/freeze.test.ts
tests:
  - packages/properties/tests/lean-project.test.ts
  - packages/properties/tests/runner.test.ts
  - packages/governance/tests/freeze.test.ts
context:
  read:
    - packages/properties/src/index.ts
    - packages/frontend/package.json
    - packages/governance/package.json
  patterns: "The \"./ast\" subpath export of packages/frontend/package.json is the shape of the new one. stubProject in runner.test.ts and fakeProject in freeze.test.ts are the stubs to extend."
```

### Step s2: Say clearly that a project has no git repository or no commit ✅ COMPLETED (2026-12-24)

```yaml step
id: s2
wave: 1
complexity: standard
class: undo
dependsOn: []
goal: |
  readBase in packages/governance/src/base.ts reads the commit that approvals are compared with. In a new project without git it fails with "cannot read the base 'refs/remotes/origin/main': fetch full history first ...", which is wrong advice.

  At the start of readBase, after the check for a base that starts with '-', run git rev-parse --git-dir in dir with the existing git() helper. If it fails, throw an Error whose message is:
    there is no git repository at <dir>: approvals are compared with a commit, so run 'git init' and commit the project first
  followed by a line break and git's trimmed stderr, because the same call also fails for other reasons, such as a directory git does not trust.
  Then, only when no base was given, run git rev-list -n 1 --all. If it prints nothing, throw:
    the git repository at <dir> has no commit yet: approvals are compared with a commit, so commit the project first
  Both still throw, so verify still exits 2. What counts as a base does not change, and neither does any message for a repository that has commits: an unknown branch, an unknown commit and a shallow clone keep "fetch full history".

  In packages/governance/tests/base.test.ts the last line of the test 'an unknown commit, branch or directory throws and says to fetch full history' expects the old message for a directory without a repository. Move that case into a new test that expects the new message, and rename the old test to match what is left. Add a test for a repository without commits. The test that deletes .git after readBase stays as it is.

  Two CLI tests run verify without a repository and expect the old message: "verify --config without properties calls git only when a base is given" in cli.test.ts, and "test reports each listed property ..." in test.test.ts. Change what they expect to: there is no git repository at
files:
  create: []
  modify:
    - packages/governance/src/base.ts
    - packages/governance/tests/base.test.ts
    - packages/cli/tests/cli.test.ts
    - packages/cli/tests/test.test.ts
tests:
  - packages/governance/tests/base.test.ts
  - packages/cli/tests/cli.test.ts
  - packages/cli/tests/test.test.ts
context:
  read: []
  patterns: "The existing git() and unreadable() helpers in base.ts."
```

### Step s3: Compare with node22 only when it exists, and name the versions ✅ COMPLETED (2026-12-24)

This changes what a verdict claims, so the report must show it. The decision is settled in Key Design Decisions 3.

```yaml step
id: s3
wave: 2
complexity: complex
class: undo
dependsOn: []
goal: |
  zodac drt and zodac semantics always run two Node binaries, 'node' and 'node22', and fail with "spawnSync node22 ENOENT" when the second is missing. The second becomes optional.

  Create packages/cli/src/nodes.ts:
    export type FoundNode = { readonly name: NodeName; readonly version: string }
    export function foundNodes(): readonly FoundNode[]
    export function missingNote(nodes: readonly FoundNode[]): string | undefined
  foundNodes runs '<name> --version' for 'node' and then 'node22' with spawnSync. 'node' must exist: an error is thrown. 'node22' is left out only when the error code is ENOENT. Every other failure of either one, a non-zero exit included, throws and names the binary: a broken node22 must never look like a missing one. version is the trimmed output, such as v24.24.0.
  missingNote returns undefined when node22 was found, and otherwise exactly: note: compared with Node <version> only, because there is no node22 on the PATH

  NodeName is a type exported by '@zodac/drt'. Import it with 'import type', because the package root is loaded lazily elsewhere in the CLI.

  In packages/cli/src/drt.ts replace the two uses of the fixed list (the runEndToEnd call in compare, and 'about' in drtProject) and delete nodeVersion. Look the nodes up once per command, pass them down in the Comparison object, and print the note once, on stdout, before the first module. In packages/cli/src/semantics.ts do the same after the seed line. With both binaries present the output of both commands does not change by a character.

  In packages/cli/src/report.ts, summary() prints '  Node comparison passed 1/1, 1000 cases'. When at least one function passed, append the versions: '  Node comparison passed 1/1, 1000 cases, Node v24.24.0 and v22.23.1', taken from the 'nodes' of the first passed function (all of one module come from one saved run). The JSON report already has them and does not change.

  In packages/drt/src/run-node.ts the helper is found as 'node-runner.ts'. Once built it is 'node-runner.js' beside the built file. Pick the ending from import.meta.url: '.ts' when it ends in '.ts', otherwise '.js'.

  Invariant: a comparison made with one Node is never reported as one made with two. Prove it with tests: nodes.test.ts stubs PATH (vi.stubEnv) with a temporary directory that holds small shell scripts named node and node22, for both present, node22 absent, and node22 present but exiting 1. A test in drt.test.ts runs drtProject with a PATH that has node, lake and git but no node22, and expects the note, exit 0, and one entry in 'nodes' of the saved .drt.json. A test in results.test.ts pins the summary line with one and with two versions.
files:
  create:
    - packages/cli/src/nodes.ts
    - packages/cli/tests/nodes.test.ts
  modify:
    - packages/cli/src/drt.ts
    - packages/cli/src/semantics.ts
    - packages/cli/src/report.ts
    - packages/drt/src/run-node.ts
    - packages/cli/tests/drt.test.ts
    - packages/cli/tests/semantics.test.ts
    - packages/cli/tests/results.test.ts
    - packages/drt/tests/run-node.test.ts
tests:
  - packages/cli/tests/nodes.test.ts
  - packages/cli/tests/drt.test.ts
  - packages/cli/tests/semantics.test.ts
  - packages/cli/tests/results.test.ts
  - packages/drt/tests/run-node.test.ts
context:
  read:
    - packages/drt/src/protocol.ts
    - packages/drt/src/index.ts
    - packages/cli/src/results.ts
    - packages/drt/src/node-runner.ts
  patterns: "drt.test.ts already runs drtProject on a temporary module and reads the saved .drt.json."
```

### Step s4: Add the MIT licence and a first version number ✅ COMPLETED (2026-12-24)

No scoped test covers this step. The gate does.

```yaml step
id: s4
wave: 1
complexity: trivial
class: undo
dependsOn: []
goal: |
  Create LICENSE at the repository root with the standard MIT text and the line: Copyright (c) 2026 Slobodan Stojanovic

  In packages/cli/package.json, packages/stdlib/package.json and packages/lint/package.json set "version" to "0.1.0" and add "license": "MIT" right after it. Leave "private": true and everything else as it is: publishing is out of scope.
files:
  create:
    - LICENSE
  modify:
    - packages/cli/package.json
    - packages/stdlib/package.json
    - packages/lint/package.json
tests: []
context:
  read: []
  patterns: ""
```

### Step s5: Write the instructions an agent follows in an installed project ✅ COMPLETED (2026-12-24)

zodac init (s8) copies this file into the project, and the pack script (s9) ships it.

```yaml step
id: s5
wave: 1
complexity: standard
class: undo
dependsOn: []
goal: |
  Create packages/cli/ZODAC.md: one short file (at most 120 lines) that an AI agent, or a person, reads in a project that uses Zodac. Plain words, short sentences, no reference to Zodac's own repository layout. Sections:
  1. What this is: theorem files (*.theorem.ts) are ordinary TypeScript that Zodac translates to Lean and proves equal to the translation. Node runs the original.
  2. Run it: every command in the document is written 'zodac ...'. If the shell does not find it, run it through the package manager: 'npx zodac ...' or 'pnpm exec zodac ...'. Run it from the project root, always with --config zodac.config.json.
  3. Set up: needs Node 22.18 or newer, git, and Lean through elan (https://lean-lang.org/install/). 'zodac init' writes the missing files and never replaces one. The first command that uses Lean downloads and builds the Lean package, which takes a while and about 1 GB.
  4. Check the install: compile, verify, drt, each with what success looks like (exit 0).
  5. Write a theorem file: the steps from a new file to an entry in "modules" of zodac.config.json, then compile, then verify, then drt. Import only from '@zodac/stdlib' and other theorem files. A rejected construct is reported with a code such as S101 and a rewrite: follow the rewrite, never silence it. Commit the theorem file together with the generated Lean, the AST JSON and zodac.lock. Never edit generated files.
  6. Business properties: use the /property command. It stops where a person decides.
  7. Where to stop: agents never run 'zodac property approve' or 'zodac property retire', never edit a registry or the approver list, never create or ask for a signing key, and never change the pinned Lean commit to make an error go away. Name what waits for a person, and end the turn.
  8. For the person: add the guard hook to .claude/settings.json (copy the JSON block from packages/governance/README.md, section 'Wire the guard'), because an agent should not change its own permissions. How the approver list and the "properties" and "approvals" config keys look: copy the shapes in docs/config.md.
  9. Exit codes: 0 fine, 1 the code or a proof is at fault, 2 the tooling failed and says nothing about the code.

  In packages/governance/agents/property-writer.md, packages/governance/agents/property-breaker.md, packages/governance/commands/property.md and packages/governance/commands/property-holes.md add one sentence to the body, next to where the commands are first run: "If the shell does not find `zodac`, `ZODAC.md` says how to run it." Do not touch any frontmatter.

  In packages/governance/README.md change the sentence that says to copy the three directories by hand: 'zodac init' copies them, and copying by hand still works.

  In packages/governance/tests/agents.test.ts add init (no flags) to COMMANDS, and add ZODAC.md to the files whose zodac commands are checked. It is '../cli/ZODAC.md' relative to the governance package.
files:
  create:
    - packages/cli/ZODAC.md
  modify:
    - packages/governance/README.md
    - packages/governance/agents/property-writer.md
    - packages/governance/agents/property-breaker.md
    - packages/governance/commands/property.md
    - packages/governance/commands/property-holes.md
    - packages/governance/tests/agents.test.ts
tests:
  - packages/governance/tests/agents.test.ts
context:
  read:
    - docs/config.md
    - docs/writing-theorem-files.md
  patterns: "The tone of packages/governance/README.md."
```

### Step s6: Make the tool fingerprint work without the source tree ✅ COMPLETED (2026-12-24)

The value must stay the same, or every committed lock file would go out of date.

```yaml step
id: s6
wave: 3
complexity: complex
class: undo
dependsOn: [s1]
goal: |
  fingerprint() in packages/cli/src/lock.ts hashes the source files of Zodac's npm packages and Lean libraries. An installed copy has neither: the packages are bundled, and the Lean libraries lie in a Lake dependency. The packages' lines are therefore recorded when Zodac is packed, and the Lean files are read from where they are.

  Create packages/cli/src/sources.ts, which imports nothing but Node built-ins, because a build script imports it too:
    export function hashOf(text: string): string                      // moved from lock.ts, unchanged
    export type Library = 'Ast' | 'Codec' | 'Drt' | 'PropertyCheck' | 'PropertyRun' | 'Semantics' | 'StatementCheck' | 'Translate'
    export const LIBRARY_ROOTS: Readonly<Record<Library, string>>     // one module of each library, see below
    export const PACKAGES = ['codec', 'drt', 'frontend', 'properties', 'stdlib'] as const
    export function packageLines(name: string, src: string): Promise<readonly string[]>    // '<name>/<relative path> <hash>'
    export function libraryLines(lean: string, name: string): Promise<readonly string[]>   // the same, plus '<name>.lean <hash>' when that file exists
  LIBRARY_ROOTS: Ast.Json, Codec.Value, Drt.Main, PropertyCheck.Main, PropertyRun.Main, Semantics.Core, StatementCheck.Main, Translate.Main.
  Move isPackageSource, isLibrarySource and sourceFiles there. The lines must be character for character what fingerprint() builds today, and an empty directory must still throw. lock.ts re-exports hashOf, so its importers do not change.

  Create packages/cli/src/release.ts:
    export type Release = {
      readonly version: string
      readonly lean: { readonly url: string; readonly rev: string; readonly toolchain: string }
      readonly packages: Readonly<Record<string, readonly string[]>>    // packageLines by package name
      readonly libraries: Readonly<Record<string, readonly string[]>>   // libraryLines by library name
      readonly lakefile: string                                        // hashOf the Lean package's lakefile.toml
    }
    export function readRelease(): Promise<Release | undefined>
  readRelease reads release.json beside the running file (new URL('release.json', import.meta.url)). The pack script writes it into the built package. In this repository it does not exist, and the result is undefined.

  In lock.ts, fingerprint(config, tool, release) takes the lines of each package from release.packages when there is a release, and from packageLines otherwise. A package the release does not list throws. The Lean lines always come from libraryLines(toolProject(config.lean).dir, name), with toolProject from '@zodac/properties/lean-project' (step s1). The files of BUILD stay the project's own. compareFingerprint and propertyFingerprint take an optional second parameter, release, which defaults to await readRelease(). Add and use generateFingerprint(config, release?) for what currentLock computes.

  Invariant: in this repository the fingerprint's value does not change, and an installed copy packed from the same sources computes the same value. Tests: the zodac line of the committed zodac.lock equals generateFingerprint(config); each of the three fingerprints is the same with a Release built from packageLines as without one; changing one recorded package line changes it; a release without a needed package throws. sources.test.ts covers Tests.lean and stray files being left out and an empty directory throwing.

  Then simplify packages/cli/tests/lean-project.ts, which hides the installed layout from every test that uses it. leanProject() must stop linking the tool's sources and programs into the project: link only lean-toolchain, and in .lake/build/lib/lean only the entries whose name starts with 'Golden'. It must write lean/lake-manifest.json itself, so the package is found before Lake first runs:
    {"version":"1.3.0","packagesDir":".lake/packages","packages":[{"type":"path","scope":"","name":"zodac","manifestFile":"lake-manifest.json","inherited":false,"dir":"<root>/lean","copy":false,"configFile":"lakefile.toml"}],"name":"fixture","lakeDir":".lake","fixedToolchain":false}
  If one of the four test files that use it fails for a reason other than this repository's own bug in finding the package, keep the link that test needs and say so in a comment.
files:
  create:
    - packages/cli/src/sources.ts
    - packages/cli/src/release.ts
    - packages/cli/tests/sources.test.ts
  modify:
    - packages/cli/src/lock.ts
    - packages/cli/tests/lock.test.ts
    - packages/cli/tests/lean-project.ts
tests:
  - packages/cli/tests/sources.test.ts
  - packages/cli/tests/lock.test.ts
  - packages/cli/tests/test.test.ts
  - packages/cli/tests/mutate.test.ts
  - packages/cli/tests/properties.test.ts
  - packages/cli/tests/property.test.ts
context:
  read:
    - packages/properties/src/lean-project.ts
    - packages/cli/src/generate.ts
    - packages/cli/src/config.ts
    - packages/cli/tests/test.test.ts
    - packages/cli/tests/mutate.test.ts
    - packages/cli/tests/properties.test.ts
    - packages/cli/tests/property.test.ts
    - zodac.lock
  patterns: "lock.test.ts already loads the repository config and computes propertyFingerprint on temporary Lean directories."
```

### Step s7: Stop when the installed Lean package is not the one this Zodac was released with ✅ COMPLETED (2026-12-24)

This is the trust check. The rule is settled in Key Design Decisions 1 and 2, and the step only carries it out.

```yaml step
id: s7
wave: 4
complexity: complex
class: undo
dependsOn: [s1, s6]
goal: |
  Verdicts are only worth something when the Lean code that decides them is Zodac's. In an installed project two things can replace it: another commit of the Lean package, and a library of the project (or of another dependency) with the name of one of Zodac's, which Lake prefers even when it builds Zodac's own programs.

  Create packages/cli/src/install.ts:
    export class InstallError extends Error {}
    export async function checkInstall(lean: string, release?: Release): Promise<void>
  release defaults to await readRelease(). Without a release it returns at once and runs nothing: this repository checks its own sources. With one, in this order, each failure an InstallError:

  1. <lean>/lakefile.toml or lakefile.lean must exist. Message: there is no Lean project at <lean>: run 'zodac init', or see ZODAC.md
  2. The trimmed <lean>/lean-toolchain must equal release.lean.toolchain. Message: <lean>/lean-toolchain names <found, or 'nothing'>, and Zodac <version> needs <needed>: write that into the file. This comes before anything runs Lake, because Lake would first download the wrong toolchain.
  3. Every module of LIBRARY_ROOTS must come from Zodac's package. Run runLake(lean, ['query', ...]) with the eight targets '+<module>:lean'. Checked with Lean 4.36: it prints one absolute source path per target on stdout, in order, in under a second, builds nothing, and fetches the dependency and writes lake-manifest.json when they are missing. When a project library has the name, the query fails ("no such file or directory", exit 1), or prints a path in the project.
     If the query of all eight fails, ask for each one on its own. If all eight fail, Lake itself has the problem, such as a missing [[require]] or no network. Message: Lake cannot find Zodac's Lean package from <lean>: check the [[require]] block in its lakefile, followed by lastLines of Lake's stderr.
     Otherwise each library that fails alone, or whose path is not inside toolProject(lean).dir, clashes. Compare real paths (realpathSync on both), because on macOS /tmp is a link. Message: this project or one of its dependencies has a Lean library named <names, comma separated>, and Lean would use it instead of Zodac's: rename it
  4. libraryLines(toolProject(lean).dir, name) must equal release.libraries[name] for all eight, and hashOf the package's lakefile.toml must equal release.lakefile. Message: the Lean package at <dir> is not the one Zodac <version> was released with: set rev = "<release.lean.rev>" for zodac in the lakefile, then run 'lake update zodac' in <lean>
     A toolProject(lean).dir that is the project itself (no zodac entry in the manifest) fails here too, with the same message.

  Call it from packages/cli/src/main.ts before every command that uses Lean: in runProject right after loadConfig (watch included, once at its start), and for the single-file compile, verify, drt and semantics with resolve(command.leanProject). help never calls it. An InstallError reaches the existing catch, so it prints 'zodac: <message>' and exits 2.
  In the same file change the two help texts that say 'both Node binaries' (under drt and semantics) to: Node, and node22 when it is on the PATH.

  Invariant: with a release present, no path reaches a Lean verdict when the sources differ or a name clashes. Tests in install.test.ts build a Release from this repository's lean directory with libraryLines, and temporary projects with a path dependency on it (see the manifest and lakefile in packages/cli/tests/lean-project.ts): a good project passes; a library Codec with one file clashes and is named; a library Semantics that holds a full copy of the real one clashes too, since its paths lie in the project; one changed line in release.libraries, a changed release.lakefile and another toolchain each fail with their message; a lakefile without the [[require]] fails; without a release nothing runs, proven with a PATH without lake. In cli.test.ts check only that existing behavior is unchanged.
files:
  create:
    - packages/cli/src/install.ts
    - packages/cli/tests/install.test.ts
  modify:
    - packages/cli/src/main.ts
tests:
  - packages/cli/tests/install.test.ts
  - packages/cli/tests/cli.test.ts
context:
  read:
    - packages/cli/src/sources.ts
    - packages/cli/src/release.ts
    - packages/cli/src/lake.ts
    - packages/cli/src/args.ts
    - packages/properties/src/lean-project.ts
    - packages/cli/tests/lean-project.ts
    - packages/cli/tests/cli.test.ts
    - lean/lakefile.toml
  patterns: "runLake and lastLines in lake.ts."
```

### Step s8: Add zodac init ✅ COMPLETED (2026-12-24)

```yaml step
id: s8
wave: 5
complexity: standard
class: undo
dependsOn: [s5, s6, s7]
goal: |
  'zodac init' prepares the current directory for Zodac. It writes the files that are missing and never replaces one.

  Create packages/cli/src/init.ts:
    export type InitOptions = { readonly dir: string; readonly release: Release; readonly assets: string }
    export async function init(options: InitOptions): Promise<number>
    export async function initHere(): Promise<number>
  initHere uses process.cwd(), readRelease(), and the built package's root as assets (fileURLToPath(new URL('../', import.meta.url)), since the built file is in dist/). Without a release it throws: zodac init works only from an installed copy of Zodac.
  The assets directory holds ZODAC.md and claude/ with agents/, commands/ and hooks/ (step s9 packs it so).

  Files, in this order. Write with the 'wx' flag, so that a file made meanwhile is kept too. For each print 'wrote <path>' or 'kept <path>, which was already there':
  - zodac.config.json: { "sourceRoot": ".", "lean": "lean", "modules": [{ "file": "src/total.theorem.ts", "module": "Shop.Total", "mustProve": true }] }, formatted with two spaces
  - src/total.theorem.ts:
  import { max } from '@zodac/stdlib'

  /** What is left to pay after a discount, never below zero. */
  export function total(price: bigint, discount: bigint): bigint {
    return max(price - discount, 0n)
  }
  - lean/lean-toolchain: release.lean.toolchain and a line break
  - lean/lakefile.toml:
  name = "theorems"
  defaultTargets = ["Shop"]

  [[require]]
  name = "zodac"
  git = "<release.lean.url>"
  subDir = "lean"
  rev = "<release.lean.rev>"

  [[lean_lib]]
  name = "Shop"
  globs = ["Shop.*"]
  - .gitignore: node_modules/, lean/.lake/, lean/**/*.report.json, lean/**/*.drt.json, lean/**/*.properties.json, lean/**/*.mutation.json, one per line
  - ZODAC.md, and every file under claude/ at the same path under .claude/

  If zodac.config.json was already there, do not write src/total.theorem.ts: it would be a theorem file no config lists. When a lean/lakefile.toml or a lakefile.lean was kept, print the [[require]] block to add; a lakefile.lean also means that lakefile.toml is not written. When .gitignore was kept, print those of its lines the file does not have. Then print the next steps: zodac compile, verify and drt with --config zodac.config.json; add a line to CLAUDE.md or AGENTS.md that names ZODAC.md; a person adds the guard to .claude/settings.json as ZODAC.md shows. It creates no key and no approver list, writes no settings, runs no command, and returns 0.

  Wire it in: packages/cli/src/args.ts gets { readonly command: 'init' }, which takes no argument and no option (any gives a UsageError in the style of the others), and 'init' in the list of the 'unknown command' message, before semantics. packages/cli/src/main.ts gets the help text, first in the list, and the call. main.ts must not run checkInstall for init.

  Tests: init.test.ts runs init() on temporary directories with an assets directory it writes itself and an invented release: an empty directory gets every file with the exact lakefile text; a second run writes nothing and leaves an edited file as it was; a project with its own config, lakefile, .gitignore and one .claude agent keeps them, gets the printed blocks, and gets no example. The written config passes parseConfig. cli.test.ts covers the parser and the changed message.
files:
  create:
    - packages/cli/src/init.ts
    - packages/cli/tests/init.test.ts
  modify:
    - packages/cli/src/args.ts
    - packages/cli/src/main.ts
    - packages/cli/tests/cli.test.ts
tests:
  - packages/cli/tests/init.test.ts
  - packages/cli/tests/cli.test.ts
context:
  read:
    - packages/cli/src/release.ts
    - packages/cli/src/install.ts
    - packages/cli/src/config.ts
    - packages/cli/ZODAC.md
    - packages/cli/tests/install.test.ts
  patterns: "The parsing and errors of semantics in args.ts."
```

### Step s9: Build and pack the three npm packages ✅ COMPLETED (2026-12-24)

rolldown is a development dependency added before the run (runbook). Node, TypeScript and fast-check stay ordinary dependencies of the CLI.

```yaml step
id: s9
wave: 6
complexity: standard
class: undo
dependsOn: [s4, s5, s6, s8]
goal: |
  Create scripts/pack.mjs. It builds the packages @zodac/cli, @zodac/stdlib and @zodac/lint into installable .tgz files. It publishes nothing.
    node scripts/pack.mjs [--out <dir>] [--lean-url <url>] [--lean-rev <commit>]
  Defaults: --out dist/packages, --lean-url https://github.com/stojanovic/zodac.git, --lean-rev the output of git rev-parse HEAD. --lean-rev must be 40 hex digits: Lake refuses a short one. Export async function pack({ out, leanUrl, leanRev }), which returns the paths of the three .tgz files, and run it only when the file is the main module.

  Only the command line, not pack(), first runs git status --porcelain over lean/lakefile.toml, lean/lean-toolchain and, for each of the eight libraries, lean/<Library> and lean/<Library>.lean. If it prints anything it stops with exit 1: the packed hash would describe Lean files that the pinned commit does not have.

  Layout, under <out>/build/<package>, which is deleted and made again on each run (delete only that build directory):
  - stdlib: dist/index.js from packages/stdlib/src/index.ts, and dist/index.d.ts. Types come from the TypeScript API: ts.createProgram with declaration, emitDeclarationOnly, strict, target ESNext, module NodeNext and outDir, then emit; any diagnostic is an error. package.json: exports { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } }.
  - lint: src/ and README.md copied as they are. package.json: exports as in packages/lint/package.json.
  - cli: a rolldown bundle with input { main: packages/cli/src/main.ts, 'node-runner': packages/drt/src/node-runner.ts }, external ['typescript', 'fast-check', '@zodac/stdlib'], platform 'node', written with format 'esm' and entryFileNames '[name].js' to dist/ (checked: the default chunk names keep every file directly in dist/, and the #! line of main.ts is kept). Also dist/release.json, a Release as packages/cli/src/release.ts defines it; ZODAC.md; and claude/agents, claude/commands and claude/hooks copied from packages/governance. package.json: bin { "zodac": "./dist/main.js" }, dependencies typescript and fast-check with the exact versions in packages/frontend/package.json and packages/drt/package.json, peerDependencies { "@zodac/stdlib": "<its exact version>" }, so that a project has one copy of the standard library.
  Every package.json also has name, version, description, license and type from the package's own manifest, "private": true (npm then refuses to publish it), "engines": { "node": ">=22.18" }, and a copy of LICENSE beside it. No workspace: version may be left in any of them.

  Release: version from packages/cli/package.json; lean { url, rev, toolchain: the trimmed lean/lean-toolchain }; packages from packageLines(name, packages/<name>/src) for PACKAGES; libraries from libraryLines('lean', name) for the keys of LIBRARY_ROOTS; lakefile hashOf lean/lakefile.toml. Import these from packages/cli/src/sources.ts: Node runs the TypeScript file directly.

  Pack each directory with 'pnpm pack --pack-destination <out>' (checked: it packs a private package and names the file zodac-cli-0.1.0.tgz), and print the three paths.

  In the root package.json change the "build" script to: node scripts/pack.mjs. Change nothing else there.

  Tests in scripts/pack.test.mjs, beside the script like the other tests there: call pack() once into a temporary directory with an invented URL and rev, list each file with tar -tf, and check the exact top-level layout; that no .ts file except .d.ts is in cli or stdlib; that the manifests have no 'workspace:'; that release.json has the url and rev, all packages and all eight libraries; that the built 'node <build>/cli/dist/main.js help' prints the usage (put a node_modules with links to typescript, fast-check and the built stdlib in the temporary directory above it); and that a short --lean-rev is refused.
files:
  create:
    - scripts/pack.mjs
    - scripts/pack.test.mjs
  modify:
    - package.json
tests:
  - scripts/pack.test.mjs
context:
  read:
    - packages/cli/src/sources.ts
    - packages/cli/src/release.ts
    - packages/cli/package.json
    - packages/stdlib/package.json
    - packages/lint/package.json
    - packages/frontend/package.json
    - packages/drt/package.json
    - scripts/drt-ci.mjs
    - scripts/drt-ci.test.mjs
  patterns: "scripts/drt-ci.mjs for the options and the main-module check. Scripts keep their tests beside them."
```

### Step s10: Prove the whole install in an empty project, in CI ✅ COMPLETED (2026-12-24)

Implementers cannot run this script, because it needs the network and commands they do not have. The main session runs it after the run (runbook). No scoped test covers this step.

```yaml step
id: s10
wave: 7
complexity: complex
class: undo
dependsOn: [s2, s3, s7, s8, s9]
goal: |
  Create scripts/install-test.mjs: it installs Zodac into an empty project and checks everything an adopter needs. It runs on Linux and macOS, with Node built-ins only. It never touches this repository's registries, approvers or keys. Do not try to run it: your tools cannot, and the main session will. This step has no test file of its own.

  Everything happens in one directory from mkdtempSync(join(tmpdir(), 'zodac-install-')), removed at the end, also after a failure or an interrupt, unless --keep is given; then its path is printed. Each check has a name, prints 'ok <name>' or 'FAILED <name>' with the command, exit code and output, and the first failure ends the script with exit 1. Commands run with spawnSync and an argument array, never through a shell, with GIT_* variables removed from the environment.

  1. pack: node scripts/pack.mjs --out <temp>/packages --lean-url file://<repository root>. The Lean code is then taken from the last commit, which works before a push and in a pull request.
  2. install: a project directory with package.json { "name": "trial", "private": true, "type": "module" }; npm install --save-exact with the three .tgz files and oxlint in the version of this repository's node_modules/oxlint/package.json.
  3. init: node_modules/.bin/zodac init. Expect lean/lakefile.toml, src/total.theorem.ts, ZODAC.md, .claude/agents/property-writer.md, .claude/commands/property.md and .claude/hooks/property-guard.mjs. Change src/total.theorem.ts by a comment and run init again: nothing is replaced.
  4. compile, verify and drt --runs 200, with --config zodac.config.json: exit 0. verify's output has 'translation proven     1/1', and drt's 'total: ' with 'cases agree'.
  5. property: write lean/Shop/Properties.lean with:
  import Shop.Total.Equiv

  namespace Shop

  open Shop.Total

  theorem total_nonneg (price discount : Int) : 0 ≤ total price discount := by
    unfold total
    omega

  end Shop
     and lean/Shop/Properties.registry.json: { "version": 1, "module": "Shop.Properties", "checks": [], "properties": [{ "theorem": "total_nonneg", "sentence": "The total is never negative.", "assumptions": [], "process": "full" }], "acceptedSurvivors": [], "approvals": [] }. Add "properties": [{ "module": "Shop.Properties", "covers": ["Shop.Total"] }] and "approvals": { "signers": "approvers", "branch": "main" } to the config. (This theorem was proven in an installed project with exactly this text.)
  6. no git: verify exits 2 and says there is no git repository.
  7. Throwaway key: ssh-keygen -q -t ed25519 -N '' -C install-test -f <temp>/key. Write approvers as one line: install-test namespaces="property-approval" <type> <data>, from the .pub file. git init -b main, git add, git commit with -c user.name, -c user.email=install-test@example.invalid and -c commit.gpgsign=false.
  8. test exits 0. mutate exits 0 and prints 'killed'. property show Shop.total_nonneg exits 0. property examples Shop.total_nonneg exits 0 and prints JSON.
  9. verify exits 1 with 'awaits approval'.
  10. approve: zodac property approve Shop.total_nonneg --config zodac.config.json --key <temp>/key asks on the terminal, so run it in a simulated one, with 'yes\n' as input. Linux: script -qec '<command>' /dev/null, where the command is one string of words without spaces in them (stop with a clear message if the path has a space). macOS: script -q /dev/null <command words>. Checked on Linux: the prompt reads the answer, and the exit code is the command's.
  11. Commit, then verify exits 0 and says '1 approved, 0 awaiting'.
  12. lint: write oxlint.config.ts and check.theorem.ts from the code blocks of node_modules/@zodac/lint/README.md, as packages/lint/tests/readme.test.ts does, run node_modules/.bin/oxlint check.theorem.ts, and expect exit 1 with S101 and S107.
  13. guard: run node .claude/hooks/property-guard.mjs with a PreToolUse event for Edit on the registry as input ({ "tool_name": "Edit", "tool_input": { "file_path", "old_string", "new_string" }, "cwd" }) and expect "permissionDecision":"deny".
  14. clash: add a [[lean_lib]] named Codec with globs ["Codec.*"] and a file lean/Codec/Mine.lean. verify exits 2 and names Codec. Undo both.
  15. changed trust: append a comment line to lean/.lake/packages/zodac/lean/Semantics/Core.lean. verify exits 2 with 'is not the one Zodac'. Put the file back, and verify exits 0 again.
  16. one Node: run drt with a PATH directory that holds links to node, git and lake only, plus /usr/bin and /bin when node22 is not in them. When node22 was on the original PATH, expect the note that there is no node22.

  In .github/workflows/ci.yml add a job 'install' with needs: checks, beside drt. Copy the drt job's checkout (fetch-depth 0), buildx, image and Install steps, then run, in the same docker form: node scripts/install-test.mjs. Change no other job.
files:
  create:
    - scripts/install-test.mjs
  modify:
    - .github/workflows/ci.yml
tests: []
context:
  read:
    - scripts/pack.mjs
    - packages/cli/src/init.ts
    - packages/cli/src/install.ts
    - packages/cli/src/nodes.ts
    - packages/cli/src/property.ts
    - packages/governance/src/base.ts
    - packages/governance/hooks/property-guard.mjs
    - packages/lint/README.md
    - packages/lint/tests/readme.test.ts
    - packages/cli/src/report.ts
  patterns: "The docker run form of the drt job in ci.yml."
```

### Step s11: Document installing, and correct what the docs claim ✅ COMPLETED (2026-12-24)

Only what this plan changes. The full documentation is the next part of phase 6. No scoped test covers this step.

```yaml step
id: s11
wave: 7
complexity: standard
class: undo
dependsOn: [s3, s7, s8, s9]
goal: |
  Create docs/installing.md, at most 90 lines: what is needed (Node 22.18 or newer, git, Lean through elan; node22 is optional); making the files with 'pnpm build' and where they land (dist/packages); installing the three .tgz files in another project, and that the CLI and the lint plugin are development dependencies while @zodac/stdlib is a normal one, because production code imports it; zodac init and what it writes; the first run, which downloads this repository and builds about 1 GB; the pinned commit, which must be pushed, and access to the repository while it is private; what Zodac checks before it uses Lean (toolchain, library names, the hash of the Lean sources), with each error and its fix; upgrading (the npm packages and the rev in lean/lakefile.toml together, then lake update zodac, then compile). Say that the packages are not published yet. Take the error texts from packages/cli/src/install.ts.

  docs/config.md: in the nodeComparison table 'passed' says 'Lean and both Node binaries agreed on every case', and the drt section says 'both Node binaries'. Say that it compares with node, and with node22 when it is on the PATH, that 'nodes' names the versions used, and that a comparison with one version covers only that version. Add the exit code 2 for an install Zodac refuses, where the exit codes are described.

  docs/lock-file.md: the table's zodac row says it covers the source of the frontend package. Add that an installed copy uses the hashes recorded when it was packed, so the same version gives the same value everywhere, and that the Lean sources are read from the installed Lean package.

  README.md: the 'Requirements' sentence stays, and the License section becomes: MIT, see [LICENSE](LICENSE). Add one sentence and a link to docs/installing.md where the loop is described.

  CONTRIBUTING.md: in the Commands table add 'pnpm build' (packs the npm packages into dist/packages; publishes nothing), 'node scripts/install-test.mjs' (installs them into an empty temporary project and checks everything there, signing one invented property with a throwaway key) and 'pnpm zodac init' (works only from an installed copy). Change nothing else in it.
files:
  create:
    - docs/installing.md
  modify:
    - docs/config.md
    - docs/lock-file.md
    - README.md
    - CONTRIBUTING.md
tests: []
context:
  read:
    - packages/cli/src/install.ts
    - packages/cli/src/init.ts
    - packages/cli/src/nodes.ts
    - packages/cli/ZODAC.md
    - scripts/pack.mjs
  patterns: "The tone and length of docs/lock-file.md."
```

## Success Criteria

1. In an empty project outside this repository, installed from the packed files: `compile`, `verify` and `drt` exit 0; `test` and `mutate` run; `verify` accepts one signed approval; the lint plugin reports S101 and S107; the property agents, commands and guard are in place.
2. `node scripts/install-test.mjs` checks all of criterion 1 and passes on Linux in CI and on the developer's Mac.
3. In an installed project, a library with one of Zodac's eight names, changed Lean sources or another Lean version stops every command that uses Lean, with exit 2 and what to do.
4. Without `node22`, `drt` works, and its output and the report name the one version used.
5. In this repository nothing moves: the committed `zodac.lock` and generated Lean are unchanged, and no approval needs signing again.
6. `zodac init` never replaces a file, creates no key and approves nothing.

## Out of scope

- Publishing to npm or a Lean registry. The packed manifests keep `private: true`.
- A separate repository for the Lean package. Installed projects download this whole repository (8.5 MB), but never build or import the golden example.
- The full documentation, text ids, lists inside unions, porting Graphybara code, Windows.
- The improvements the phase 5 pilot found for `/property`.
- Renaming the Lean libraries under `Zodac.*`.

## Key Design Decisions

1. **The Lean package must be the one this Zodac was released with.** [Migrate, B12+B21, settled by the developer]
   **Options**: (a) compare the Lean sources with hashes in the npm package; (b) compare version numbers only.
   **Chosen**: (a). A version number does not notice an edited or forked copy.
   **Pulls in**: whoever upgrades. The npm packages and the pinned commit move together.
2. **Zodac refuses a project library with any of its eight names.** [Migrate, B12+B21, settled by the developer]
   **Options**: (a) refuse all eight; (b) refuse only the trusted ones; (c) rename Zodac's libraries under `Zodac.*`.
   **Chosen**: (a), because the checking programs are built from all of them. The cost is that a project cannot name its own library `Codec` or `Ast`. (c) stays possible, and could need every approval signed again.
   Lake itself is asked where each module comes from (`lake query +Codec.Value:lean`), so the lakefile's form does not matter.
3. **`node22` is optional.** [Migrate, B14, settled by the developer]
   **Options**: (a) compare with `node`, and with `node22` when it exists; (b) require both.
   **Chosen**: (a). A comparison with one Node says less, so the versions are printed. A `node22` that exists but does not work is an error, never a missing one.
4. **MIT licence.** [Migrate, B18, settled by the developer]
   **Options**: MIT or Apache 2.0.
   **Chosen**: MIT, in the repository and in each package.
5. **rolldown builds the packages.** [Repair, B10, settled by the developer]
   **Chose** rolldown 1.4.0 **over** esbuild, Rollup and TypeScript alone, **because** vitest already installs it and it bundled the CLI in the trial. **Commits us to** one development dependency. Adopters never get it.
6. **The install test may sign, with a throwaway key.** [Migrate, unmapped, settled by the developer]
   **Options**: (a) one exception in CONTRIBUTING.md for this script; (b) only CI and the developer run it; (c) no signing in the test.
   **Chosen**: (a). The script signs one invented property in a temporary project. `approve` keeps its terminal check, and the script simulates a terminal.
7. **An installed copy uses recorded hashes of its TypeScript sources.** [Repair, B2]
   **Chose** recording the same lines when packing **over** hashing the bundled files, **because** the fingerprint then has one value for one version everywhere, and the committed lock files do not change. **Commits us to** `release.json` as part of the built package.
8. **The commit is pinned from the commit that is packed.** [Undo] `release.json` is never committed, so nothing is circular. Packing refuses uncommitted changes to the Lean package.
9. **`@zodac/stdlib` is a peer dependency of the CLI, in its exact version.** [Undo] The project then has one copy, and the code it ships is the code that was compared.
10. **`init` copies the guard hook but does not switch it on.** [Undo] An agent should not change its own permissions, so a person adds it to the settings.
11. **`init` writes no property.** [Undo] An unsigned property makes `verify` fail, and that should not be a new project's first result.

## Open risks for the end-of-run review

- **The install test runs for the first time after the run.** Implementers and the gate cannot run it. Expect to correct the script, or what it finds, in the main session.
- **Mac.** Nothing here was tried on macOS. The developer's own run is the first.
- **What the check does not cover.** It guards against wrong versions and name clashes, not against a project that sets out to cheat: a `lakefile.lean` can run any code, and someone can edit built files under `.lake`. CI on a fresh checkout avoids the second. Options: accept and document it, or later have CI check with a lakefile it controls.
- **Private repository.** While this repository is private, every installed project needs access to it, its CI included. That matters for the Graphybara trial.
- **Disk.** Each installed project builds its own 1 GB copy of the Lean package.
- **The `@zodac` scope on npm.** Nobody has checked that it is free. It matters only for publishing.

## Wave Plan

| Wave | Steps | Why they are independent |
| --- | --- | --- |
| 1 | s1, s2, s4, s5 | Finding the Lean package, git errors, licence and agent texts share no file and no contract |
| 2 | s3 | Its tests load the CLI, which imports the files s1 and s2 change |
| 3 | s6 | The fingerprint needs `toolProject` from s1, and s3's tests must not run while it changes |
| 4 | s7 | The trust check needs the hashes and the release format from s6 |
| 5 | s8 | `init` changes the same `main.ts` as s7 |
| 6 | s9 | Packing bundles the CLI, so nothing may still be editing it |
| 7 | s10, s11 | The install test and the docs describe the finished commands and share no file |

Most of the work is one chain through the CLI, so most waves hold one step. A wave check runs after waves 5 and 6, once the run has passed eight steps.

## Affected Files Summary

| File | | Steps |
| --- | --- | --- |
| `.github/workflows/ci.yml` | changed | s10 |
| `CONTRIBUTING.md` | changed | s11 |
| `LICENSE` | new | s4 |
| `README.md` | changed | s11 |
| `docs/config.md` | changed | s11 |
| `docs/installing.md` | new | s11 |
| `docs/lock-file.md` | changed | s11 |
| `package.json` | changed | s9 |
| `packages/cli/ZODAC.md` | new | s5 |
| `packages/cli/package.json` | changed | s4 |
| `packages/cli/src/args.ts` | changed | s8 |
| `packages/cli/src/drt.ts` | changed | s3 |
| `packages/cli/src/init.ts` | new | s8 |
| `packages/cli/src/install.ts` | new | s7 |
| `packages/cli/src/lock.ts` | changed | s6 |
| `packages/cli/src/main.ts` | changed | s7, s8 |
| `packages/cli/src/nodes.ts` | new | s3 |
| `packages/cli/src/release.ts` | new | s6 |
| `packages/cli/src/report.ts` | changed | s3 |
| `packages/cli/src/semantics.ts` | changed | s3 |
| `packages/cli/src/sources.ts` | new | s6 |
| `packages/cli/tests/cli.test.ts` | changed | s2, s8 |
| `packages/cli/tests/drt.test.ts` | changed | s3 |
| `packages/cli/tests/init.test.ts` | new | s8 |
| `packages/cli/tests/install.test.ts` | new | s7 |
| `packages/cli/tests/lean-project.ts` | changed | s6 |
| `packages/cli/tests/lock.test.ts` | changed | s6 |
| `packages/cli/tests/nodes.test.ts` | new | s3 |
| `packages/cli/tests/results.test.ts` | changed | s3 |
| `packages/cli/tests/semantics.test.ts` | changed | s3 |
| `packages/cli/tests/sources.test.ts` | new | s6 |
| `packages/cli/tests/test.test.ts` | changed | s2 |
| `packages/drt/src/run-node.ts` | changed | s3 |
| `packages/drt/tests/run-node.test.ts` | changed | s3 |
| `packages/governance/README.md` | changed | s5 |
| `packages/governance/agents/property-breaker.md` | changed | s5 |
| `packages/governance/agents/property-writer.md` | changed | s5 |
| `packages/governance/commands/property-holes.md` | changed | s5 |
| `packages/governance/commands/property.md` | changed | s5 |
| `packages/governance/src/base.ts` | changed | s2 |
| `packages/governance/src/freeze.ts` | changed | s1 |
| `packages/governance/tests/agents.test.ts` | changed | s5 |
| `packages/governance/tests/base.test.ts` | changed | s2 |
| `packages/governance/tests/freeze.test.ts` | changed | s1 |
| `packages/lint/package.json` | changed | s4 |
| `packages/properties/package.json` | changed | s1 |
| `packages/properties/src/lean-project.ts` | new | s1 |
| `packages/properties/src/runner.ts` | changed | s1 |
| `packages/properties/tests/lean-project.test.ts` | new | s1 |
| `packages/properties/tests/runner.test.ts` | changed | s1 |
| `packages/stdlib/package.json` | changed | s4 |
| `scripts/install-test.mjs` | new | s10 |
| `scripts/pack.mjs` | new | s9 |
| `scripts/pack.test.mjs` | new | s9 |

Not touched: everything under `lean/`, `packages/frontend/src`, `packages/codec/src`, `packages/stdlib/src`, and the registries and `approvers`. A change to the frontend or the Lean code would move the lock file.

## Runbook (main session)

### Before the run

1. The developer commits this plan and its script together.
2. Add the dependency, which asks for permission: `pnpm add -Dw --save-exact rolldown@1.4.0`. Approved in decision 5.
3. Add the exception of decision 6 to CONTRIBUTING.md, after "An agent stops at the property that awaits approval and names it.": "The one exception is `scripts/install-test.mjs`, which signs an invented property in a temporary project with a key it makes and deletes."
4. Record decisions 1 to 7 with `pnpm decision add --plan roadmap/zodac-phase-6-packages.md`, 1 to 6 decided by the developer. Then run `pnpm decision verify`.

### The run

1. The developer asks to run it: Workflow with `scriptPath: roadmap/workflows/zodac-phase-6-packages.mjs`. It goes from the first wave to the result without stopping.
2. On green, the scribe has written the Progress section. Check it against `results`.
3. If `status` is `blocked`: fix the plan for the blocked steps and the code for the red ones, regenerate the script, and run it again with `args: { completed: <the returned results> }` and no `resumeFromRunId`. If it is `red`: fix what remains in the main session or plan again. Read the `acceptance` report even on green.

### After the run

1. Copy the changed agent texts from `packages/governance/agents` and `commands` to `.claude/`, which holds untracked copies. This changes agent definitions, so the developer approves it.
2. Run `node scripts/install-test.mjs` and correct what it finds, at most 3 attempts per failure. No file under `lean/` changes, so it works before the changes are committed.
3. Check criterion 5: `pnpm zodac compile --config zodac.config.json --check` exits 0, and `git status` shows no change to `zodac.lock` or `lean/`.
4. Run `/simplify`, then review in the two passes of `.claude/REVIEW-RISKS.md`: `/code-review` at medium effort by a `model: sonnet` general-purpose agent, then one agent per risk category with changed files. Verify each finding, fix what matters, list the rest, run the touched checks again, and repeat the second pass over the files the fixes changed.
5. End with the Final report: Commit, Changes, Review first, Decisions, Problems. Never `git add` or `git commit`.
6. The developer runs `node scripts/install-test.mjs` once on their Mac.
7. Once the plan is complete and the developer agrees, move it to `roadmap/archive/` and delete its script.

## Progress

---
**Progress Update - Step s1** (2026-12-24)

✅ Completed
- Finding Zodac's Lean package from a project that depends on it. Files: `packages/properties/src/lean-project.ts`, `packages/properties/tests/lean-project.test.ts`, `packages/properties/package.json`, `packages/properties/src/runner.ts`, `packages/properties/tests/runner.test.ts`, `packages/governance/src/freeze.ts`, `packages/governance/tests/freeze.test.ts`
- Verify: 70 passed. Check: all PASS

📝 Important notes:
- A manifest that is valid JSON but malformed also throws, naming the file. freeze.ts now passes absolute paths in LEAN_PATH.

🔍 Considerations for next steps:
- None reported.
---

---
**Progress Update - Step s2** (2026-12-24)

✅ Completed
- Clear errors for a project without a git repository or commit. Files: `packages/governance/src/base.ts`, `packages/governance/tests/base.test.ts`, `packages/cli/tests/cli.test.ts`, `packages/cli/tests/test.test.ts`
- Verify: base.test.ts 12 passed; cli.test.ts and test.test.ts 112 passed. Check: all PASS

📝 Important notes:
- If git rev-list itself fails, readBase goes on to the existing checks. The main session updated the two CLI tests after the first run.

🔍 Considerations for next steps:
- None reported.
---

---
**Progress Update - Step s3** (2026-12-24)

✅ Completed
- `node22` is optional and the compared Node versions are named. Files: `packages/cli/src/nodes.ts`, `packages/cli/src/drt.ts`, `packages/cli/src/semantics.ts`, `packages/cli/src/report.ts`, `packages/drt/src/run-node.ts`, `packages/cli/tests/nodes.test.ts`, `packages/cli/tests/drt.test.ts`, `packages/cli/tests/semantics.test.ts`, `packages/cli/tests/results.test.ts`, `packages/drt/tests/run-node.test.ts`
- Verify: 76 passed. Check: all PASS

📝 Important notes:
- A node22 entry on the PATH that is a broken link or has a missing interpreter throws instead of counting as absent. In the single-file drt form the note comes before the seed line, and a missing node is thrown to the CLI entry point.

🔍 Considerations for next steps:
- None reported.
---

---
**Progress Update - Step s4** (2026-12-24)

✅ Completed
- MIT licence and first version number. Files: `LICENSE`, `packages/cli/package.json`, `packages/stdlib/package.json`, `packages/lint/package.json`
- Verify: no scoped test, gate verifies. Check: all PASS

📝 Important notes:
- The formatter put license after description, not right after version.

🔍 Considerations for next steps:
- None reported.
---

---
**Progress Update - Step s5** (2026-12-24)

✅ Completed
- Instructions for an agent in an installed project. Files: `packages/cli/ZODAC.md`, `packages/governance/README.md`, `packages/governance/agents/property-writer.md`, `packages/governance/agents/property-breaker.md`, `packages/governance/commands/property.md`, `packages/governance/commands/property-holes.md`, `packages/governance/tests/agents.test.ts`
- Verify: agents.test.ts passed. Check: all PASS

📝 Important notes:
- ZODAC.md says every command except zodac init takes --config, and that exit code 1 also covers a property that awaits approval.

🔍 Considerations for next steps:
- Runbook "After the run" item 1: the changed agent and command texts still have to be copied to `.claude/`, with the developer's approval.
---

---
**Progress Update - Step s6** (2026-12-24)

✅ Completed
- Tool fingerprint that works without the source tree. Files: `packages/cli/src/sources.ts`, `packages/cli/src/release.ts`, `packages/cli/src/lock.ts`, `packages/cli/tests/sources.test.ts`, `packages/cli/tests/lock.test.ts`, `packages/cli/tests/lean-project.ts`
- Verify: Five of its six test files passed in the first run. The sixth, test.test.ts, passes after the main session corrected an expected message that belongs to s2. Check: all PASS

📝 Important notes:
- A release that lists an empty array for a needed package also throws. The property fingerprint test now writes valid JSON into lake-manifest.json, because toolProject parses it.

🔍 Considerations for next steps:
- None reported.
---

---
**Progress Update - Step s7** (2026-12-24)

✅ Completed
- `checkInstall` stops when the installed Lean package is not the released one. Files: `packages/cli/src/install.ts`, `packages/cli/tests/install.test.ts`, `packages/cli/src/main.ts`
- Tests added or updated: 38. Verify: 2 test files, 147 tests passed. Check: format, lint, types and words PASS
- Invariant: with a release present, no command reaches a Lean verdict when the package's sources differ from the release, or when Lake would take one of its modules from elsewhere.
- Tested with real Lake runs in temporary projects (clashes, package contents, setup errors, passing cases, no release). Wiring tested with a mocked release for 12 command forms; each exits 2 with the install message, and help never runs the check.

📝 Important notes:
1. Added a check the plan does not have. The eight planned queries missed a real case: a project library named Mine with roots = ["Semantics.Attr"] passed, although Lake resolved Semantics.Attr to the project's copy. After the planned checks, checkInstall now also queries every module listed in release.libraries. It fails with: "this project or one of its dependencies has a Lean library with the modules <names>, and Lean would use them instead of Zodac's: rename them". This adds one Lake query per command in an installed project.
2. Stricter path check: each module's path must be exactly <package>/<Module/Path>.lean, not just inside the package. Otherwise a project inside the package directory could hide a clash.
3. The case where toolProject(lean).dir is the project itself is reported before the clash check, with the planned step 4 message. Otherwise a project with no zodac entry could be told to rename libraries it does not have.
4. libraryLines are compared sorted, because the order in which a directory is listed differs between file systems.
5. watch now loads the config in runProject before watchProject, as the plan says. If watchProject tolerated an invalid config at its start, watch now exits 2 instead. I did not read watch.ts or run its tests, so run those at the wave gate.
6. Outside the reading list, I viewed only the git diff of packages/properties/package.json, to find the import path '@zodac/properties/lean-project'.

🔍 Considerations for next steps:
- Edge cases not covered by a test, as reported:
  - A manifest that is not valid makes toolProject throw a plain Error, so the message is not an InstallError. It should still exit 2 through the existing catch.
  - lake missing from the PATH gives 'spawn lake ENOENT', as before.
  - A lakefile.lean placed beside the package's unchanged lakefile.toml is not detected.
  - Files ending in Tests.lean are outside libraryLines, so changes to them are not detected.
  - Prebuilt files under the package's .lake directory are not checked.
  - I did not examine whether a project's own lean_exe named like one of Zodac's programs (translate, for example) could be run instead. That depends on how the other commands start those programs, in files outside my reading list.
---

---
**Progress Update - Step s8** (2026-12-24)

✅ Completed
- `zodac init`. Files: `packages/cli/src/init.ts`, `packages/cli/tests/init.test.ts`, `packages/cli/src/args.ts`, `packages/cli/src/main.ts`, `packages/cli/tests/cli.test.ts`
- Tests added or updated: 17. Verify: 2 test files, 124 tests passed. Check: format, lint, types and words PASS

📝 Important notes:
- No departures from the step. Choices and gaps to know about:
1. A lakefile.lean cannot hold a TOML [[require]] block, so the text above the printed block says to add what the block says. It does not give the Lean `require` syntax.
2. The [[require]] block is printed whenever a lakefile was kept, as the step says. That includes a second run, where the block is already there, so the text ends with "unless it is there".
3. Gap in the plan: if a project has its own lakefile but no zodac.config.json, init writes the example as module Shop.Total, but the printed block has no [[lean_lib]] for Shop. Nothing tells the person to add that library, so I expect the example not to build until they do. I did not test this or add extra output for it.
4. init rejects every option with "--<option> does not apply to init", including --check, --base, --key and --answers, because its check runs before the shared ones.
5. All assets are read before the first write, so an installation with missing assets fails without leaving some files written.
6. initHere throws InstallError. main.ts adds its usual prefix, so the message reads "zodac: zodac init works only from an installed copy of Zodac", with exit code 2.
7. initHere has only been tested without a release. The packed layout (assets at the package root, one level above dist/) depends on step s9.

🔍 Considerations for next steps:
- The `[[lean_lib]]` gap for `Shop` (note 3) is open and untested.
---

---
**Progress Update - Step s9** (2026-12-24)

✅ Completed
- Building and packing the three npm packages. Files: `scripts/pack.mjs`, `scripts/pack.test.mjs`, `package.json`
- Tests added or updated: 14. Verify: 1 test file, 14 tests passed. Check: format, lint and words PASS

📝 Important notes:
- No departures from the step's behaviour. Details to know:
  - pack.mjs also exports parseOptions and leanChanges for the tests. The 40-hex-digit check is in parseOptions, so pack() itself does not validate leanRev.
  - The default --out is dist/packages under the repo root; a relative --out resolves against the current directory.
  - The type emit also sets allowImportingTsExtensions and rootDir, which the step did not list.
  - The layout test is exact for the top level of each package and for claude/. For dist/ it only requires the named files to be present, because the names of extra chunks and .d.ts files can change.
  - Not run: the command line end to end (`node scripts/pack.mjs` or `pnpm build`), because my allowed commands exclude it. leanChanges is tested against a temporary git repo and pack() is tested in full, but main()'s exit 1 on uncommitted Lean files and its printing of the three paths have no test.
  - I did not check whether dist/ is git-ignored (.gitignore was outside my reading list). If it is not, the default output will appear as untracked files.

🔍 Considerations for next steps:
- Check that `dist/` is git-ignored, and run `pnpm build` end to end.
---

---
**Progress Update - Step s10** (2026-12-24)

✅ Completed
- Install test script and the CI `install` job. Files: `scripts/install-test.mjs`, `.github/workflows/ci.yml`
- Tests added or updated: 0. Verify: no scoped test, gate verifies. Check: format, lint and words PASS
- Invariant: the script passes only if every listed behaviour of an installed Zodac was seen, and it writes only inside its own temporary directory. NOT PROVEN: install-test.mjs has never been executed, only formatted, linted and word-checked, as the step said not to run it. The main session's run is the first real test.

📝 Important notes:
1. The CI 'Install test' command also adds /workspace/.git as a git safe.directory, which the drt job does not. Lake clones file:///workspace as root from a checkout the runner user owns. As I understand git, serving a clone checks the owner of the .git directory itself, so /workspace alone would give 'detected dubious ownership'. My attempt to confirm this was blocked by the Bash guards, so it is unverified. If it is not needed, the entry can be removed.
2. The last check always expects the 'there is no node22 on the PATH' note, not only when node22 was on the original PATH. The restricted PATH never has node22, so this is stricter than the step asks.
3. The path check for spaces runs at the start instead of at the approve step, so it fails before the long build. On Linux it also rejects other characters a shell could read, and non-ASCII ones.
4. check.theorem.ts is deleted after the lint check, as the lint README says.

Assumptions to watch on the first run, from code I was not given to read:
- drt prints 'total: ' and 'cases agree' on the same line.
- 'property examples' prints only JSON on stdout.
- The macOS form of 'script' follows the step text and is untested.

🔍 Considerations for next steps:
- Not covered, as reported: SIGKILL leaves the temporary directory behind; there is no timeout, so a command that hangs blocks the script until it is interrupted; a signal sent only to the script's own process waits for the running command to end; a repository path with a space is passed to file:// without encoding.
---

---
**Progress Update - Step s11** (2026-12-24)

✅ Completed
- Install documentation and corrected claims. Files: `docs/installing.md`, `docs/config.md`, `docs/lock-file.md`, `README.md`, `CONTRIBUTING.md`
- Tests added or updated: 0. Verify: no scoped test, gate verifies. Check: words PASS

📝 Important notes:
- Nothing in the docs was run: no build, install or init. step-check ran only the word blocklist on these files.

Not confirmed, because the files were outside the reading list:
- docs/config.md gives exit code 2 for a refused install to compile, verify, drt, test and mutate. I took that from the task text and did not check in packages/cli/src/main.ts that each command calls checkInstall and maps InstallError to 2. The watch section is unchanged.
- I did not check that the root package.json has the 'build' script, or that scripts/install-test.mjs exists. It is not in the git status snapshot from the start of the session. The CONTRIBUTING.md rows follow the task text.

Added beyond the task text in docs/installing.md, derived from the files I read: install @zodac/stdlib first because it is a peer dependency of the CLI; where to read the new rev and toolchain when upgrading (dist/release.json); zodac init keeps old ZODAC.md and .claude files, so delete only those to refresh them.

I also tried to grep the plan document for s11, which was outside the reading list. The hook denied it and I did not retry, so I worked from the task text without reading the plan's own s11 section.

🔍 Considerations for next steps:
- The watch section of `docs/config.md` needs the start-up behaviour from the run-level entry below.
---

---
**Progress Update - Run** (2026-12-24)

✅ Completed
- All 11 steps reported done. Gate verdict: green, with no failures. The verdict does not list the commands the gate ran.
- The gate listed two unexpected files: `roadmap/workflows/zodac-phase-6-packages.mjs` and `roadmap/zodac-phase-6-packages.md`.
- No gate repair round is reported. The step results do report main-session corrections: the two CLI tests of s2 after the first run, and an expected message in `test.test.ts` that belongs to s2 (reported under s6).

📝 Declared deviations (acceptance status `gaps`, all graded `note`):
- s7, watch: `main.ts` now calls `loadConfig` before `watchProject`, so a config that is invalid when watch starts exits 2. Previously the first pass in `watch.ts` printed the error and kept watching. An invalid config after the start is still tolerated. `docs/config.md` still says for watch that "An invalid config or a failing Lean process is printed as an error of that pass, and the watch goes on", which is no longer true at start-up, also in this repository.
- s7, checks: all four planned checks are there. Added: a fifth check that queries every module listed in `release.libraries`, with a new message and one more Lake query per command in an installed project. The case where the tool directory is the project itself is reported before the clash check. Both are tested in `install.test.ts`, and `docs/installing.md` lists the new error.
- s8: a project with its own lakefile but no `zodac.config.json` gets the example as module `Shop.Total`, but the printed block has no `[[lean_lib]]` for `Shop`. The implementer expects the example not to build until it is added, and has not tested this.
- s10, Success Criteria 1 and 2: the script has a check for all 16 listed items and `ci.yml` has the `install` job, but no reported result shows that the script has run. Both criteria are written, not demonstrated. The extra git `safe.directory` entry for `/workspace/.git` in the CI job is unverified.

🔍 Considerations for next steps:
- Runbook "After the run" is still to do, including the first run of `node scripts/install-test.mjs`, the criterion 5 check, the copy of the agent texts to `.claude/`, the reviews and the developer's Mac run.
- Correct the watch section of `docs/config.md`, or change the start-up behaviour.
---

---
**Progress Update - After the run** (2026-12-24)

✅ Completed
- `node scripts/install-test.mjs` passes on Linux in the dev container. Criterion 5 holds: `compile --check` exits 0, and `zodac.lock` and `lean/` have no change.
- `/simplify`, the review of the whole diff and one review per risk category. No semantics, subset, codec or generator file changed, so those two categories were skipped.

📝 Fixed after the run:
- A project could replace the program that checks the proofs, and `verify` would believe it. Two ways, both shown by running them: a `lean_exe` of the same name, and a `lake-manifest.json` or `.lake/package-overrides.json` that loads Zodac's package from another build file. Zodac's programs are now named with their package (`@zodac/check-statements`), and `checkInstall` refuses the second.
- `watch` starts with an invalid config again, and checks the install once the config is valid.
- `init` prints the library of the example, uses the Lean directory of a kept config, and ignores `Scratch/`.
- `pack.mjs --lean-rev` compares the Lean files with the commit it pins, not with HEAD.
- The shipped instructions say how to create a registry, and `/property` checks the proof once the registry lists it. Before that `verify` exits 0 even with a `sorry`.
- The install test now fails when nothing is killed, tested or compared with the Node versions it names.

🔍 Known limits:
- A `@zodac/stdlib` from another build goes unnoticed while every build has version 0.1.0. A saved Node comparison then names the wrong tool.
- `checkInstall` does not check that modules of Lean itself, such as `Lean.Data.Json`, come from the toolchain. No working attack is known.
- A project `lakefile.lean` runs any code, so it has to be reviewed like code.
- Not run yet: the CI `install` job and the install test on macOS. The copy of the agent texts to `.claude/` waits for the developer.
---
