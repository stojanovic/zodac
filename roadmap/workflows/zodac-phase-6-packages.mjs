export const meta = {
  name: 'zodac-phase-6-packages',
  description: 'Execute roadmap/zodac-phase-6-packages.md: 7 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Wave 3' },
    { title: 'Wave 4' },
    { title: 'Wave 5' },
    { title: 'Wave 6' },
    { title: 'Wave 7' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/zodac-phase-6-packages.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-phase-6-packages.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "In an installed project Zodac's Lean code is a Lake dependency, so its programs are built under the dependency's own directory. packages/properties/src/runner.ts (function program) and packages/governance/src/freeze.ts (function run) look for them in the project's own .lake/build instead.\n\nCreate packages/properties/src/lean-project.ts with exactly these exports:\n  export type ToolProject = { readonly dir: string; readonly leanPath: string }\n  export function toolProject(lean: string): ToolProject\nIt reads <lean>/lake-manifest.json synchronously. dir is the absolute directory of the package whose name is \"zodac\", and resolve(lean) when there is no manifest or no such package (that is this repository itself, and the stub projects in the tests). A manifest entry looks like one of:\n  { \"type\": \"git\", \"name\": \"zodac\", \"subDir\": \"lean\", \"url\": \"...\", \"rev\": \"...\", \"inherited\": false }\n  { \"type\": \"path\", \"name\": \"zodac\", \"dir\": \"/workspace/lean\", \"inherited\": false }\nA git package is in <lean>/<packagesDir>/<name>/<subDir>. packagesDir is a top-level key of the manifest, usually \".lake/packages\", and subDir can be absent or null. A path package is resolve(lean, dir). A manifest that is not JSON throws an error that names the file.\nleanPath joins, with path.delimiter, <dir>/.lake/build/lib/lean for: the tool's directory first, then the project, then every other package of the manifest, each once. The tool comes first so that its own modules win.\n\nAdd the subpath export \"./lean-project\": \"./src/lean-project.ts\" to packages/properties/package.json. Governance must import it as '@zodac/properties/lean-project', never from the package root: the root loads the TypeScript compiler, which verify avoids at start-up. Do not re-export it from the package's index.\n\nIn runner.ts and freeze.ts take the program from <dir>/.lake/build/bin and LEAN_PATH from leanPath. Keep cwd as the project's own Lean directory. Keep the message of freeze.ts for a missing program, but it must no longer say to build in a directory that cannot build it: \"check-properties is not built: run 'lake build check-properties' in <project's lean directory>\" stays right, because Lake builds a dependency's program from the project.\n\nInvariant: a project without a zodac entry in its manifest behaves exactly as before. Existing tests of both packages must pass unchanged.\n\nTests, first: lean-project.test.ts covers no manifest, a manifest without zodac, a git package with and without subDir, a path package (absolute and relative dir), the order of leanPath with a third package, and a broken manifest. In runner.test.ts and freeze.test.ts add one test each with a stub program that lies only in a git package's directory (write a lake-manifest.json in the stub project) and is found.",
    "files": {
      "create": [
        "packages/properties/src/lean-project.ts",
        "packages/properties/tests/lean-project.test.ts"
      ],
      "modify": [
        "packages/properties/package.json",
        "packages/properties/src/runner.ts",
        "packages/properties/tests/runner.test.ts",
        "packages/governance/src/freeze.ts",
        "packages/governance/tests/freeze.test.ts"
      ]
    },
    "tests": [
      "packages/properties/tests/lean-project.test.ts",
      "packages/properties/tests/runner.test.ts",
      "packages/governance/tests/freeze.test.ts"
    ],
    "context": {
      "read": [
        "packages/properties/src/index.ts",
        "packages/frontend/package.json",
        "packages/governance/package.json"
      ],
      "patterns": "The \"./ast\" subpath export of packages/frontend/package.json is the shape of the new one. stubProject in runner.test.ts and fakeProject in freeze.test.ts are the stubs to extend."
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [],
    "goal": "readBase in packages/governance/src/base.ts reads the commit that approvals are compared with. In a new project without git it fails with \"cannot read the base 'refs/remotes/origin/main': fetch full history first ...\", which is wrong advice.\n\nAt the start of readBase, after the check for a base that starts with '-', run git rev-parse --git-dir in dir with the existing git() helper. If it fails, throw an Error whose message is:\n  there is no git repository at <dir>: approvals are compared with a commit, so run 'git init' and commit the project first\nfollowed by a line break and git's trimmed stderr, because the same call also fails for other reasons, such as a directory git does not trust.\nThen, only when no base was given, run git rev-list -n 1 --all. If it prints nothing, throw:\n  the git repository at <dir> has no commit yet: approvals are compared with a commit, so commit the project first\nBoth still throw, so verify still exits 2. What counts as a base does not change, and neither does any message for a repository that has commits: an unknown branch, an unknown commit and a shallow clone keep \"fetch full history\".\n\nIn packages/governance/tests/base.test.ts the last line of the test 'an unknown commit, branch or directory throws and says to fetch full history' expects the old message for a directory without a repository. Move that case into a new test that expects the new message, and rename the old test to match what is left. Add a test for a repository without commits. The test that deletes .git after readBase stays as it is.\n\nTwo CLI tests run verify without a repository and expect the old message: \"verify --config without properties calls git only when a base is given\" in cli.test.ts, and \"test reports each listed property ...\" in test.test.ts. Change what they expect to: there is no git repository at",
    "files": {
      "create": [],
      "modify": [
        "packages/governance/src/base.ts",
        "packages/governance/tests/base.test.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/test.test.ts"
      ]
    },
    "tests": [
      "packages/governance/tests/base.test.ts",
      "packages/cli/tests/cli.test.ts",
      "packages/cli/tests/test.test.ts"
    ],
    "context": {
      "read": [],
      "patterns": "The existing git() and unreadable() helpers in base.ts."
    }
  },
  {
    "id": "s3",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "zodac drt and zodac semantics always run two Node binaries, 'node' and 'node22', and fail with \"spawnSync node22 ENOENT\" when the second is missing. The second becomes optional.\n\nCreate packages/cli/src/nodes.ts:\n  export type FoundNode = { readonly name: NodeName; readonly version: string }\n  export function foundNodes(): readonly FoundNode[]\n  export function missingNote(nodes: readonly FoundNode[]): string | undefined\nfoundNodes runs '<name> --version' for 'node' and then 'node22' with spawnSync. 'node' must exist: an error is thrown. 'node22' is left out only when the error code is ENOENT. Every other failure of either one, a non-zero exit included, throws and names the binary: a broken node22 must never look like a missing one. version is the trimmed output, such as v24.24.0.\nmissingNote returns undefined when node22 was found, and otherwise exactly: note: compared with Node <version> only, because there is no node22 on the PATH\n\nNodeName is a type exported by '@zodac/drt'. Import it with 'import type', because the package root is loaded lazily elsewhere in the CLI.\n\nIn packages/cli/src/drt.ts replace the two uses of the fixed list (the runEndToEnd call in compare, and 'about' in drtProject) and delete nodeVersion. Look the nodes up once per command, pass them down in the Comparison object, and print the note once, on stdout, before the first module. In packages/cli/src/semantics.ts do the same after the seed line. With both binaries present the output of both commands does not change by a character.\n\nIn packages/cli/src/report.ts, summary() prints '  Node comparison passed 1/1, 1000 cases'. When at least one function passed, append the versions: '  Node comparison passed 1/1, 1000 cases, Node v24.24.0 and v22.23.1', taken from the 'nodes' of the first passed function (all of one module come from one saved run). The JSON report already has them and does not change.\n\nIn packages/drt/src/run-node.ts the helper is found as 'node-runner.ts'. Once built it is 'node-runner.js' beside the built file. Pick the ending from import.meta.url: '.ts' when it ends in '.ts', otherwise '.js'.\n\nInvariant: a comparison made with one Node is never reported as one made with two. Prove it with tests: nodes.test.ts stubs PATH (vi.stubEnv) with a temporary directory that holds small shell scripts named node and node22, for both present, node22 absent, and node22 present but exiting 1. A test in drt.test.ts runs drtProject with a PATH that has node, lake and git but no node22, and expects the note, exit 0, and one entry in 'nodes' of the saved .drt.json. A test in results.test.ts pins the summary line with one and with two versions.",
    "files": {
      "create": [
        "packages/cli/src/nodes.ts",
        "packages/cli/tests/nodes.test.ts"
      ],
      "modify": [
        "packages/cli/src/drt.ts",
        "packages/cli/src/semantics.ts",
        "packages/cli/src/report.ts",
        "packages/drt/src/run-node.ts",
        "packages/cli/tests/drt.test.ts",
        "packages/cli/tests/semantics.test.ts",
        "packages/cli/tests/results.test.ts",
        "packages/drt/tests/run-node.test.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/nodes.test.ts",
      "packages/cli/tests/drt.test.ts",
      "packages/cli/tests/semantics.test.ts",
      "packages/cli/tests/results.test.ts",
      "packages/drt/tests/run-node.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/src/protocol.ts",
        "packages/drt/src/index.ts",
        "packages/cli/src/results.ts",
        "packages/drt/src/node-runner.ts"
      ],
      "patterns": "drt.test.ts already runs drtProject on a temporary module and reads the saved .drt.json."
    }
  },
  {
    "id": "s4",
    "wave": 1,
    "complexity": "trivial",
    "class": "undo",
    "dependsOn": [],
    "goal": "Create LICENSE at the repository root with the standard MIT text and the line: Copyright (c) 2026 Slobodan Stojanovic\n\nIn packages/cli/package.json, packages/stdlib/package.json and packages/lint/package.json set \"version\" to \"0.1.0\" and add \"license\": \"MIT\" right after it. Leave \"private\": true and everything else as it is: publishing is out of scope.",
    "files": {
      "create": [
        "LICENSE"
      ],
      "modify": [
        "packages/cli/package.json",
        "packages/stdlib/package.json",
        "packages/lint/package.json"
      ]
    },
    "tests": [],
    "context": {
      "read": [],
      "patterns": ""
    }
  },
  {
    "id": "s5",
    "wave": 1,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [],
    "goal": "Create packages/cli/ZODAC.md: one short file (at most 120 lines) that an AI agent, or a person, reads in a project that uses Zodac. Plain words, short sentences, no reference to Zodac's own repository layout. Sections:\n1. What this is: theorem files (*.theorem.ts) are ordinary TypeScript that Zodac translates to Lean and proves equal to the translation. Node runs the original.\n2. Run it: every command in the document is written 'zodac ...'. If the shell does not find it, run it through the package manager: 'npx zodac ...' or 'pnpm exec zodac ...'. Run it from the project root, always with --config zodac.config.json.\n3. Set up: needs Node 22.18 or newer, git, and Lean through elan (https://lean-lang.org/install/). 'zodac init' writes the missing files and never replaces one. The first command that uses Lean downloads and builds the Lean package, which takes a while and about 1 GB.\n4. Check the install: compile, verify, drt, each with what success looks like (exit 0).\n5. Write a theorem file: the steps from a new file to an entry in \"modules\" of zodac.config.json, then compile, then verify, then drt. Import only from '@zodac/stdlib' and other theorem files. A rejected construct is reported with a code such as S101 and a rewrite: follow the rewrite, never silence it. Commit the theorem file together with the generated Lean, the AST JSON and zodac.lock. Never edit generated files.\n6. Business properties: use the /property command. It stops where a person decides.\n7. Where to stop: agents never run 'zodac property approve' or 'zodac property retire', never edit a registry or the approver list, never create or ask for a signing key, and never change the pinned Lean commit to make an error go away. Name what waits for a person, and end the turn.\n8. For the person: add the guard hook to .claude/settings.json (copy the JSON block from packages/governance/README.md, section 'Wire the guard'), because an agent should not change its own permissions. How the approver list and the \"properties\" and \"approvals\" config keys look: copy the shapes in docs/config.md.\n9. Exit codes: 0 fine, 1 the code or a proof is at fault, 2 the tooling failed and says nothing about the code.\n\nIn packages/governance/agents/property-writer.md, packages/governance/agents/property-breaker.md, packages/governance/commands/property.md and packages/governance/commands/property-holes.md add one sentence to the body, next to where the commands are first run: \"If the shell does not find `zodac`, `ZODAC.md` says how to run it.\" Do not touch any frontmatter.\n\nIn packages/governance/README.md change the sentence that says to copy the three directories by hand: 'zodac init' copies them, and copying by hand still works.\n\nIn packages/governance/tests/agents.test.ts add init (no flags) to COMMANDS, and add ZODAC.md to the files whose zodac commands are checked. It is '../cli/ZODAC.md' relative to the governance package.",
    "files": {
      "create": [
        "packages/cli/ZODAC.md"
      ],
      "modify": [
        "packages/governance/README.md",
        "packages/governance/agents/property-writer.md",
        "packages/governance/agents/property-breaker.md",
        "packages/governance/commands/property.md",
        "packages/governance/commands/property-holes.md",
        "packages/governance/tests/agents.test.ts"
      ]
    },
    "tests": [
      "packages/governance/tests/agents.test.ts"
    ],
    "context": {
      "read": [
        "docs/config.md",
        "docs/writing-theorem-files.md"
      ],
      "patterns": "The tone of packages/governance/README.md."
    }
  },
  {
    "id": "s6",
    "wave": 3,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s1"
    ],
    "goal": "fingerprint() in packages/cli/src/lock.ts hashes the source files of Zodac's npm packages and Lean libraries. An installed copy has neither: the packages are bundled, and the Lean libraries lie in a Lake dependency. The packages' lines are therefore recorded when Zodac is packed, and the Lean files are read from where they are.\n\nCreate packages/cli/src/sources.ts, which imports nothing but Node built-ins, because a build script imports it too:\n  export function hashOf(text: string): string                      // moved from lock.ts, unchanged\n  export type Library = 'Ast' | 'Codec' | 'Drt' | 'PropertyCheck' | 'PropertyRun' | 'Semantics' | 'StatementCheck' | 'Translate'\n  export const LIBRARY_ROOTS: Readonly<Record<Library, string>>     // one module of each library, see below\n  export const PACKAGES = ['codec', 'drt', 'frontend', 'properties', 'stdlib'] as const\n  export function packageLines(name: string, src: string): Promise<readonly string[]>    // '<name>/<relative path> <hash>'\n  export function libraryLines(lean: string, name: string): Promise<readonly string[]>   // the same, plus '<name>.lean <hash>' when that file exists\nLIBRARY_ROOTS: Ast.Json, Codec.Value, Drt.Main, PropertyCheck.Main, PropertyRun.Main, Semantics.Core, StatementCheck.Main, Translate.Main.\nMove isPackageSource, isLibrarySource and sourceFiles there. The lines must be character for character what fingerprint() builds today, and an empty directory must still throw. lock.ts re-exports hashOf, so its importers do not change.\n\nCreate packages/cli/src/release.ts:\n  export type Release = {\n    readonly version: string\n    readonly lean: { readonly url: string; readonly rev: string; readonly toolchain: string }\n    readonly packages: Readonly<Record<string, readonly string[]>>    // packageLines by package name\n    readonly libraries: Readonly<Record<string, readonly string[]>>   // libraryLines by library name\n    readonly lakefile: string                                        // hashOf the Lean package's lakefile.toml\n  }\n  export function readRelease(): Promise<Release | undefined>\nreadRelease reads release.json beside the running file (new URL('release.json', import.meta.url)). The pack script writes it into the built package. In this repository it does not exist, and the result is undefined.\n\nIn lock.ts, fingerprint(config, tool, release) takes the lines of each package from release.packages when there is a release, and from packageLines otherwise. A package the release does not list throws. The Lean lines always come from libraryLines(toolProject(config.lean).dir, name), with toolProject from '@zodac/properties/lean-project' (step s1). The files of BUILD stay the project's own. compareFingerprint and propertyFingerprint take an optional second parameter, release, which defaults to await readRelease(). Add and use generateFingerprint(config, release?) for what currentLock computes.\n\nInvariant: in this repository the fingerprint's value does not change, and an installed copy packed from the same sources computes the same value. Tests: the zodac line of the committed zodac.lock equals generateFingerprint(config); each of the three fingerprints is the same with a Release built from packageLines as without one; changing one recorded package line changes it; a release without a needed package throws. sources.test.ts covers Tests.lean and stray files being left out and an empty directory throwing.\n\nThen simplify packages/cli/tests/lean-project.ts, which hides the installed layout from every test that uses it. leanProject() must stop linking the tool's sources and programs into the project: link only lean-toolchain, and in .lake/build/lib/lean only the entries whose name starts with 'Golden'. It must write lean/lake-manifest.json itself, so the package is found before Lake first runs:\n  {\"version\":\"1.3.0\",\"packagesDir\":\".lake/packages\",\"packages\":[{\"type\":\"path\",\"scope\":\"\",\"name\":\"zodac\",\"manifestFile\":\"lake-manifest.json\",\"inherited\":false,\"dir\":\"<root>/lean\",\"copy\":false,\"configFile\":\"lakefile.toml\"}],\"name\":\"fixture\",\"lakeDir\":\".lake\",\"fixedToolchain\":false}\nIf one of the four test files that use it fails for a reason other than this repository's own bug in finding the package, keep the link that test needs and say so in a comment.",
    "files": {
      "create": [
        "packages/cli/src/sources.ts",
        "packages/cli/src/release.ts",
        "packages/cli/tests/sources.test.ts"
      ],
      "modify": [
        "packages/cli/src/lock.ts",
        "packages/cli/tests/lock.test.ts",
        "packages/cli/tests/lean-project.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/sources.test.ts",
      "packages/cli/tests/lock.test.ts",
      "packages/cli/tests/test.test.ts",
      "packages/cli/tests/mutate.test.ts",
      "packages/cli/tests/properties.test.ts",
      "packages/cli/tests/property.test.ts"
    ],
    "context": {
      "read": [
        "packages/properties/src/lean-project.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/src/config.ts",
        "packages/cli/tests/test.test.ts",
        "packages/cli/tests/mutate.test.ts",
        "packages/cli/tests/properties.test.ts",
        "packages/cli/tests/property.test.ts",
        "zodac.lock"
      ],
      "patterns": "lock.test.ts already loads the repository config and computes propertyFingerprint on temporary Lean directories."
    }
  },
  {
    "id": "s7",
    "wave": 4,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s1",
      "s6"
    ],
    "goal": "Verdicts are only worth something when the Lean code that decides them is Zodac's. In an installed project two things can replace it: another commit of the Lean package, and a library of the project (or of another dependency) with the name of one of Zodac's, which Lake prefers even when it builds Zodac's own programs.\n\nCreate packages/cli/src/install.ts:\n  export class InstallError extends Error {}\n  export async function checkInstall(lean: string, release?: Release): Promise<void>\nrelease defaults to await readRelease(). Without a release it returns at once and runs nothing: this repository checks its own sources. With one, in this order, each failure an InstallError:\n\n1. <lean>/lakefile.toml or lakefile.lean must exist. Message: there is no Lean project at <lean>: run 'zodac init', or see ZODAC.md\n2. The trimmed <lean>/lean-toolchain must equal release.lean.toolchain. Message: <lean>/lean-toolchain names <found, or 'nothing'>, and Zodac <version> needs <needed>: write that into the file. This comes before anything runs Lake, because Lake would first download the wrong toolchain.\n3. Every module of LIBRARY_ROOTS must come from Zodac's package. Run runLake(lean, ['query', ...]) with the eight targets '+<module>:lean'. Checked with Lean 4.36: it prints one absolute source path per target on stdout, in order, in under a second, builds nothing, and fetches the dependency and writes lake-manifest.json when they are missing. When a project library has the name, the query fails (\"no such file or directory\", exit 1), or prints a path in the project.\n   If the query of all eight fails, ask for each one on its own. If all eight fail, Lake itself has the problem, such as a missing [[require]] or no network. Message: Lake cannot find Zodac's Lean package from <lean>: check the [[require]] block in its lakefile, followed by lastLines of Lake's stderr.\n   Otherwise each library that fails alone, or whose path is not inside toolProject(lean).dir, clashes. Compare real paths (realpathSync on both), because on macOS /tmp is a link. Message: this project or one of its dependencies has a Lean library named <names, comma separated>, and Lean would use it instead of Zodac's: rename it\n4. libraryLines(toolProject(lean).dir, name) must equal release.libraries[name] for all eight, and hashOf the package's lakefile.toml must equal release.lakefile. Message: the Lean package at <dir> is not the one Zodac <version> was released with: set rev = \"<release.lean.rev>\" for zodac in the lakefile, then run 'lake update zodac' in <lean>\n   A toolProject(lean).dir that is the project itself (no zodac entry in the manifest) fails here too, with the same message.\n\nCall it from packages/cli/src/main.ts before every command that uses Lean: in runProject right after loadConfig (watch included, once at its start), and for the single-file compile, verify, drt and semantics with resolve(command.leanProject). help never calls it. An InstallError reaches the existing catch, so it prints 'zodac: <message>' and exits 2.\nIn the same file change the two help texts that say 'both Node binaries' (under drt and semantics) to: Node, and node22 when it is on the PATH.\n\nInvariant: with a release present, no path reaches a Lean verdict when the sources differ or a name clashes. Tests in install.test.ts build a Release from this repository's lean directory with libraryLines, and temporary projects with a path dependency on it (see the manifest and lakefile in packages/cli/tests/lean-project.ts): a good project passes; a library Codec with one file clashes and is named; a library Semantics that holds a full copy of the real one clashes too, since its paths lie in the project; one changed line in release.libraries, a changed release.lakefile and another toolchain each fail with their message; a lakefile without the [[require]] fails; without a release nothing runs, proven with a PATH without lake. In cli.test.ts check only that existing behavior is unchanged.",
    "files": {
      "create": [
        "packages/cli/src/install.ts",
        "packages/cli/tests/install.test.ts"
      ],
      "modify": [
        "packages/cli/src/main.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/install.test.ts",
      "packages/cli/tests/cli.test.ts"
    ],
    "context": {
      "read": [
        "packages/cli/src/sources.ts",
        "packages/cli/src/release.ts",
        "packages/cli/src/lake.ts",
        "packages/cli/src/args.ts",
        "packages/properties/src/lean-project.ts",
        "packages/cli/tests/lean-project.ts",
        "packages/cli/tests/cli.test.ts",
        "lean/lakefile.toml"
      ],
      "patterns": "runLake and lastLines in lake.ts."
    }
  },
  {
    "id": "s8",
    "wave": 5,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s5",
      "s6",
      "s7"
    ],
    "goal": "'zodac init' prepares the current directory for Zodac. It writes the files that are missing and never replaces one.\n\nCreate packages/cli/src/init.ts:\n  export type InitOptions = { readonly dir: string; readonly release: Release; readonly assets: string }\n  export async function init(options: InitOptions): Promise<number>\n  export async function initHere(): Promise<number>\ninitHere uses process.cwd(), readRelease(), and the built package's root as assets (fileURLToPath(new URL('../', import.meta.url)), since the built file is in dist/). Without a release it throws: zodac init works only from an installed copy of Zodac.\nThe assets directory holds ZODAC.md and claude/ with agents/, commands/ and hooks/ (step s9 packs it so).\n\nFiles, in this order. Write with the 'wx' flag, so that a file made meanwhile is kept too. For each print 'wrote <path>' or 'kept <path>, which was already there':\n- zodac.config.json: { \"sourceRoot\": \".\", \"lean\": \"lean\", \"modules\": [{ \"file\": \"src/total.theorem.ts\", \"module\": \"Shop.Total\", \"mustProve\": true }] }, formatted with two spaces\n- src/total.theorem.ts:\nimport { max } from '@zodac/stdlib'\n\n/** What is left to pay after a discount, never below zero. */\nexport function total(price: bigint, discount: bigint): bigint {\n  return max(price - discount, 0n)\n}\n- lean/lean-toolchain: release.lean.toolchain and a line break\n- lean/lakefile.toml:\nname = \"theorems\"\ndefaultTargets = [\"Shop\"]\n\n[[require]]\nname = \"zodac\"\ngit = \"<release.lean.url>\"\nsubDir = \"lean\"\nrev = \"<release.lean.rev>\"\n\n[[lean_lib]]\nname = \"Shop\"\nglobs = [\"Shop.*\"]\n- .gitignore: node_modules/, lean/.lake/, lean/**/*.report.json, lean/**/*.drt.json, lean/**/*.properties.json, lean/**/*.mutation.json, one per line\n- ZODAC.md, and every file under claude/ at the same path under .claude/\n\nIf zodac.config.json was already there, do not write src/total.theorem.ts: it would be a theorem file no config lists. When a lean/lakefile.toml or a lakefile.lean was kept, print the [[require]] block to add; a lakefile.lean also means that lakefile.toml is not written. When .gitignore was kept, print those of its lines the file does not have. Then print the next steps: zodac compile, verify and drt with --config zodac.config.json; add a line to CLAUDE.md or AGENTS.md that names ZODAC.md; a person adds the guard to .claude/settings.json as ZODAC.md shows. It creates no key and no approver list, writes no settings, runs no command, and returns 0.\n\nWire it in: packages/cli/src/args.ts gets { readonly command: 'init' }, which takes no argument and no option (any gives a UsageError in the style of the others), and 'init' in the list of the 'unknown command' message, before semantics. packages/cli/src/main.ts gets the help text, first in the list, and the call. main.ts must not run checkInstall for init.\n\nTests: init.test.ts runs init() on temporary directories with an assets directory it writes itself and an invented release: an empty directory gets every file with the exact lakefile text; a second run writes nothing and leaves an edited file as it was; a project with its own config, lakefile, .gitignore and one .claude agent keeps them, gets the printed blocks, and gets no example. The written config passes parseConfig. cli.test.ts covers the parser and the changed message.",
    "files": {
      "create": [
        "packages/cli/src/init.ts",
        "packages/cli/tests/init.test.ts"
      ],
      "modify": [
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/tests/cli.test.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/init.test.ts",
      "packages/cli/tests/cli.test.ts"
    ],
    "context": {
      "read": [
        "packages/cli/src/release.ts",
        "packages/cli/src/install.ts",
        "packages/cli/src/config.ts",
        "packages/cli/ZODAC.md",
        "packages/cli/tests/install.test.ts"
      ],
      "patterns": "The parsing and errors of semantics in args.ts."
    }
  },
  {
    "id": "s9",
    "wave": 6,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s4",
      "s5",
      "s6",
      "s8"
    ],
    "goal": "Create scripts/pack.mjs. It builds the packages @zodac/cli, @zodac/stdlib and @zodac/lint into installable .tgz files. It publishes nothing.\n  node scripts/pack.mjs [--out <dir>] [--lean-url <url>] [--lean-rev <commit>]\nDefaults: --out dist/packages, --lean-url https://github.com/stojanovic/zodac.git, --lean-rev the output of git rev-parse HEAD. --lean-rev must be 40 hex digits: Lake refuses a short one. Export async function pack({ out, leanUrl, leanRev }), which returns the paths of the three .tgz files, and run it only when the file is the main module.\n\nOnly the command line, not pack(), first runs git status --porcelain over lean/lakefile.toml, lean/lean-toolchain and, for each of the eight libraries, lean/<Library> and lean/<Library>.lean. If it prints anything it stops with exit 1: the packed hash would describe Lean files that the pinned commit does not have.\n\nLayout, under <out>/build/<package>, which is deleted and made again on each run (delete only that build directory):\n- stdlib: dist/index.js from packages/stdlib/src/index.ts, and dist/index.d.ts. Types come from the TypeScript API: ts.createProgram with declaration, emitDeclarationOnly, strict, target ESNext, module NodeNext and outDir, then emit; any diagnostic is an error. package.json: exports { \".\": { \"types\": \"./dist/index.d.ts\", \"default\": \"./dist/index.js\" } }.\n- lint: src/ and README.md copied as they are. package.json: exports as in packages/lint/package.json.\n- cli: a rolldown bundle with input { main: packages/cli/src/main.ts, 'node-runner': packages/drt/src/node-runner.ts }, external ['typescript', 'fast-check', '@zodac/stdlib'], platform 'node', written with format 'esm' and entryFileNames '[name].js' to dist/ (checked: the default chunk names keep every file directly in dist/, and the #! line of main.ts is kept). Also dist/release.json, a Release as packages/cli/src/release.ts defines it; ZODAC.md; and claude/agents, claude/commands and claude/hooks copied from packages/governance. package.json: bin { \"zodac\": \"./dist/main.js\" }, dependencies typescript and fast-check with the exact versions in packages/frontend/package.json and packages/drt/package.json, peerDependencies { \"@zodac/stdlib\": \"<its exact version>\" }, so that a project has one copy of the standard library.\nEvery package.json also has name, version, description, license and type from the package's own manifest, \"private\": true (npm then refuses to publish it), \"engines\": { \"node\": \">=22.18\" }, and a copy of LICENSE beside it. No workspace: version may be left in any of them.\n\nRelease: version from packages/cli/package.json; lean { url, rev, toolchain: the trimmed lean/lean-toolchain }; packages from packageLines(name, packages/<name>/src) for PACKAGES; libraries from libraryLines('lean', name) for the keys of LIBRARY_ROOTS; lakefile hashOf lean/lakefile.toml. Import these from packages/cli/src/sources.ts: Node runs the TypeScript file directly.\n\nPack each directory with 'pnpm pack --pack-destination <out>' (checked: it packs a private package and names the file zodac-cli-0.1.0.tgz), and print the three paths.\n\nIn the root package.json change the \"build\" script to: node scripts/pack.mjs. Change nothing else there.\n\nTests in scripts/pack.test.mjs, beside the script like the other tests there: call pack() once into a temporary directory with an invented URL and rev, list each file with tar -tf, and check the exact top-level layout; that no .ts file except .d.ts is in cli or stdlib; that the manifests have no 'workspace:'; that release.json has the url and rev, all packages and all eight libraries; that the built 'node <build>/cli/dist/main.js help' prints the usage (put a node_modules with links to typescript, fast-check and the built stdlib in the temporary directory above it); and that a short --lean-rev is refused.",
    "files": {
      "create": [
        "scripts/pack.mjs",
        "scripts/pack.test.mjs"
      ],
      "modify": [
        "package.json"
      ]
    },
    "tests": [
      "scripts/pack.test.mjs"
    ],
    "context": {
      "read": [
        "packages/cli/src/sources.ts",
        "packages/cli/src/release.ts",
        "packages/cli/package.json",
        "packages/stdlib/package.json",
        "packages/lint/package.json",
        "packages/frontend/package.json",
        "packages/drt/package.json",
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs"
      ],
      "patterns": "scripts/drt-ci.mjs for the options and the main-module check. Scripts keep their tests beside them."
    }
  },
  {
    "id": "s10",
    "wave": 7,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s2",
      "s3",
      "s7",
      "s8",
      "s9"
    ],
    "goal": "Create scripts/install-test.mjs: it installs Zodac into an empty project and checks everything an adopter needs. It runs on Linux and macOS, with Node built-ins only. It never touches this repository's registries, approvers or keys. Do not try to run it: your tools cannot, and the main session will. This step has no test file of its own.\n\nEverything happens in one directory from mkdtempSync(join(tmpdir(), 'zodac-install-')), removed at the end, also after a failure or an interrupt, unless --keep is given; then its path is printed. Each check has a name, prints 'ok <name>' or 'FAILED <name>' with the command, exit code and output, and the first failure ends the script with exit 1. Commands run with spawnSync and an argument array, never through a shell, with GIT_* variables removed from the environment.\n\n1. pack: node scripts/pack.mjs --out <temp>/packages --lean-url file://<repository root>. The Lean code is then taken from the last commit, which works before a push and in a pull request.\n2. install: a project directory with package.json { \"name\": \"trial\", \"private\": true, \"type\": \"module\" }; npm install --save-exact with the three .tgz files and oxlint in the version of this repository's node_modules/oxlint/package.json.\n3. init: node_modules/.bin/zodac init. Expect lean/lakefile.toml, src/total.theorem.ts, ZODAC.md, .claude/agents/property-writer.md, .claude/commands/property.md and .claude/hooks/property-guard.mjs. Change src/total.theorem.ts by a comment and run init again: nothing is replaced.\n4. compile, verify and drt --runs 200, with --config zodac.config.json: exit 0. verify's output has 'translation proven     1/1', and drt's 'total: ' with 'cases agree'.\n5. property: write lean/Shop/Properties.lean with:\nimport Shop.Total.Equiv\n\nnamespace Shop\n\nopen Shop.Total\n\ntheorem total_nonneg (price discount : Int) : 0 ≤ total price discount := by\n  unfold total\n  omega\n\nend Shop\n   and lean/Shop/Properties.registry.json: { \"version\": 1, \"module\": \"Shop.Properties\", \"checks\": [], \"properties\": [{ \"theorem\": \"total_nonneg\", \"sentence\": \"The total is never negative.\", \"assumptions\": [], \"process\": \"full\" }], \"acceptedSurvivors\": [], \"approvals\": [] }. Add \"properties\": [{ \"module\": \"Shop.Properties\", \"covers\": [\"Shop.Total\"] }] and \"approvals\": { \"signers\": \"approvers\", \"branch\": \"main\" } to the config. (This theorem was proven in an installed project with exactly this text.)\n6. no git: verify exits 2 and says there is no git repository.\n7. Throwaway key: ssh-keygen -q -t ed25519 -N '' -C install-test -f <temp>/key. Write approvers as one line: install-test namespaces=\"property-approval\" <type> <data>, from the .pub file. git init -b main, git add, git commit with -c user.name, -c user.email=install-test@example.invalid and -c commit.gpgsign=false.\n8. test exits 0. mutate exits 0 and prints 'killed'. property show Shop.total_nonneg exits 0. property examples Shop.total_nonneg exits 0 and prints JSON.\n9. verify exits 1 with 'awaits approval'.\n10. approve: zodac property approve Shop.total_nonneg --config zodac.config.json --key <temp>/key asks on the terminal, so run it in a simulated one, with 'yes\\n' as input. Linux: script -qec '<command>' /dev/null, where the command is one string of words without spaces in them (stop with a clear message if the path has a space). macOS: script -q /dev/null <command words>. Checked on Linux: the prompt reads the answer, and the exit code is the command's.\n11. Commit, then verify exits 0 and says '1 approved, 0 awaiting'.\n12. lint: write oxlint.config.ts and check.theorem.ts from the code blocks of node_modules/@zodac/lint/README.md, as packages/lint/tests/readme.test.ts does, run node_modules/.bin/oxlint check.theorem.ts, and expect exit 1 with S101 and S107.\n13. guard: run node .claude/hooks/property-guard.mjs with a PreToolUse event for Edit on the registry as input ({ \"tool_name\": \"Edit\", \"tool_input\": { \"file_path\", \"old_string\", \"new_string\" }, \"cwd\" }) and expect \"permissionDecision\":\"deny\".\n14. clash: add a [[lean_lib]] named Codec with globs [\"Codec.*\"] and a file lean/Codec/Mine.lean. verify exits 2 and names Codec. Undo both.\n15. changed trust: append a comment line to lean/.lake/packages/zodac/lean/Semantics/Core.lean. verify exits 2 with 'is not the one Zodac'. Put the file back, and verify exits 0 again.\n16. one Node: run drt with a PATH directory that holds links to node, git and lake only, plus /usr/bin and /bin when node22 is not in them. When node22 was on the original PATH, expect the note that there is no node22.\n\nIn .github/workflows/ci.yml add a job 'install' with needs: checks, beside drt. Copy the drt job's checkout (fetch-depth 0), buildx, image and Install steps, then run, in the same docker form: node scripts/install-test.mjs. Change no other job.",
    "files": {
      "create": [
        "scripts/install-test.mjs"
      ],
      "modify": [
        ".github/workflows/ci.yml"
      ]
    },
    "tests": [],
    "context": {
      "read": [
        "scripts/pack.mjs",
        "packages/cli/src/init.ts",
        "packages/cli/src/install.ts",
        "packages/cli/src/nodes.ts",
        "packages/cli/src/property.ts",
        "packages/governance/src/base.ts",
        "packages/governance/hooks/property-guard.mjs",
        "packages/lint/README.md",
        "packages/lint/tests/readme.test.ts",
        "packages/cli/src/report.ts"
      ],
      "patterns": "The docker run form of the drt job in ci.yml."
    }
  },
  {
    "id": "s11",
    "wave": 7,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s3",
      "s7",
      "s8",
      "s9"
    ],
    "goal": "Create docs/installing.md, at most 90 lines: what is needed (Node 22.18 or newer, git, Lean through elan; node22 is optional); making the files with 'pnpm build' and where they land (dist/packages); installing the three .tgz files in another project, and that the CLI and the lint plugin are development dependencies while @zodac/stdlib is a normal one, because production code imports it; zodac init and what it writes; the first run, which downloads this repository and builds about 1 GB; the pinned commit, which must be pushed, and access to the repository while it is private; what Zodac checks before it uses Lean (toolchain, library names, the hash of the Lean sources), with each error and its fix; upgrading (the npm packages and the rev in lean/lakefile.toml together, then lake update zodac, then compile). Say that the packages are not published yet. Take the error texts from packages/cli/src/install.ts.\n\ndocs/config.md: in the nodeComparison table 'passed' says 'Lean and both Node binaries agreed on every case', and the drt section says 'both Node binaries'. Say that it compares with node, and with node22 when it is on the PATH, that 'nodes' names the versions used, and that a comparison with one version covers only that version. Add the exit code 2 for an install Zodac refuses, where the exit codes are described.\n\ndocs/lock-file.md: the table's zodac row says it covers the source of the frontend package. Add that an installed copy uses the hashes recorded when it was packed, so the same version gives the same value everywhere, and that the Lean sources are read from the installed Lean package.\n\nREADME.md: the 'Requirements' sentence stays, and the License section becomes: MIT, see [LICENSE](LICENSE). Add one sentence and a link to docs/installing.md where the loop is described.\n\nCONTRIBUTING.md: in the Commands table add 'pnpm build' (packs the npm packages into dist/packages; publishes nothing), 'node scripts/install-test.mjs' (installs them into an empty temporary project and checks everything there, signing one invented property with a throwaway key) and 'pnpm zodac init' (works only from an installed copy). Change nothing else in it.",
    "files": {
      "create": [
        "docs/installing.md"
      ],
      "modify": [
        "docs/config.md",
        "docs/lock-file.md",
        "README.md",
        "CONTRIBUTING.md"
      ]
    },
    "tests": [],
    "context": {
      "read": [
        "packages/cli/src/install.ts",
        "packages/cli/src/init.ts",
        "packages/cli/src/nodes.ts",
        "packages/cli/ZODAC.md",
        "scripts/pack.mjs"
      ],
      "patterns": "The tone and length of docs/lock-file.md."
    }
  }
]

// A rerun passes the previous run's returned `results` as args.completed; steps
// that finished `done` are skipped. Resume caching is no substitute: it
// re-runs every call after the first changed one, finished steps included.
const completed = new Map(
  ((typeof args !== 'undefined' && args?.completed) || []).filter((r) => r?.status === 'done').map((r) => [r.stepId, r])
)

// The tiers of .claude/STEP-COMPLEXITY.md. `complex` never names a model:
// inheriting is "current or better", pinning one could downgrade it.
const TIERS = {
  trivial: { model: 'sonnet', effort: 'medium' },
  standard: { effort: 'medium' },
  complex: { effort: 'high' },
}

const STEP_RESULT = {
  type: 'object',
  properties: {
    stepId: { type: 'string' },
    status: { enum: ['done', 'blocked'] },
    filesChanged: { type: 'array', items: { type: 'string' } },
    testsAddedOrUpdated: { type: 'number' },
    verifySummary: { type: 'string', description: 'make step-test summary lines verbatim' },
    checkSummary: { type: 'string', description: 'make step-check summary lines verbatim' },
    invariant: { type: 'string', description: 'complex steps only: the invariant preserved and the test that proves it' },
    deviations: { type: 'string' },
  },
  required: ['stepId', 'status', 'filesChanged', 'verifySummary', 'checkSummary'],
}

const GATE_VERDICT = {
  type: 'object',
  properties: {
    status: { enum: ['green', 'red'] },
    failures: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          check: { type: 'string' },
          error: { type: 'string' },
          suspectFiles: { type: 'array', items: { type: 'string' } },
        },
        required: ['check', 'error'],
      },
    },
    unexpectedFiles: { type: 'array', items: { type: 'string' } },
  },
  required: ['status', 'failures'],
}

const ACCEPTANCE_REPORT = {
  type: 'object',
  properties: {
    status: { enum: ['complete', 'gaps'] },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stepId: { type: 'string' },
          asked: { type: 'string' },
          found: { type: 'string' },
          files: { type: 'array', items: { type: 'string' } },
          grade: { enum: ['blocking', 'note'] },
        },
        required: ['stepId', 'asked', 'found', 'grade'],
      },
    },
  },
  required: ['status', 'findings'],
}

const SCRIBE_RESULT = {
  type: 'object',
  properties: {
    status: { enum: ['done', 'blocked'] },
    filesChanged: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' },
  },
  required: ['status', 'filesChanged', 'summary'],
}

const ownedFiles = (step) => [...(step.files.create ?? []), ...(step.files.modify ?? [])]
// step-test fails when nothing resolves, so a step without tests must not run it.
const verifyLine = (tests) =>
  tests?.length > 0
    ? `Verify with exactly: make step-test FILES="${tests.join(' ')}"`
    : 'This step has no scoped test: do not run make step-test; report "no scoped test, gate verifies" as your verifySummary.'
// Runs for every step, tests or not: step-test never sees the source files.
const checkLine = (step) =>
  `Before reporting, format and lint exactly your files and fix every error it reports: make step-check FILES="${ownedFiles(step).join(' ')}"`

// Unknown complexity is a typo, not a default: a silent fallback to standard
// would strip high effort off a risky step. Overlapping files within a wave
// would let two parallel implementers write the same file.
for (const step of STEPS) {
  if (step.complexity != null && !(step.complexity in TIERS)) {
    throw new Error(`step ${step.id}: unknown complexity "${step.complexity}"`)
  }
  const clash = STEPS.find(
    (other) => other !== step && other.wave === step.wave &&
      [...ownedFiles(other), ...(other.files.delete ?? [])].some((f) => [...ownedFiles(step), ...(step.files.delete ?? [])].includes(f))
  )
  if (clash) throw new Error(`wave ${step.wave}: steps ${step.id} and ${clash.id} share a file`)
}
// The tier is decided at plan time so it can be inspected: say what each step resolved to.
for (const step of STEPS) {
  const tier = step.complexity ?? 'standard'
  log(`${step.id} (wave ${step.wave}): ${tier}, model ${step.model ?? TIERS[tier].model ?? 'inherited'}, effort ${TIERS[tier].effort}`)
}

const implementerOpts = ({ step, label, phaseTitle }) => {
  const tier = step?.complexity ?? 'standard'
  const opts = {
    label,
    phase: phaseTitle,
    agentType: tier === 'complex' ? 'implementer-complex' : 'implementer',
    schema: STEP_RESULT,
    ...TIERS[tier],
  }
  if (step?.model) opts.model = step.model
  return opts
}

const implementPrompt = (step) =>
  [
    `Implement step ${step.id} of the agent plan ${PLAN}.`,
    `Goal: ${step.goal}`,
    `Files you may create: ${JSON.stringify(step.files.create ?? [])}`,
    `Files you may modify: ${JSON.stringify(step.files.modify ?? [])}`,
    `Read first, and nothing beyond it: ${JSON.stringify(step.context.read)}.`,
    step.context.patterns ? `Pattern to follow: ${step.context.patterns}` : '',
    verifyLine(step.tests),
    checkLine(step),
    'Your agent definition carries the standing rules: TDD, file discipline, step-test and step-check only, 3 attempts, blocked over improvising.',
  ]
    .filter(Boolean)
    .join('\n')

// The gate always checks the whole repo: the Lean library and the packages import
// each other's output (the AST JSON, the codec), so a change in one can break another
// no step touched.
const expectedFiles = STEPS.flatMap((s) => [...ownedFiles(s), ...(s.files.delete ?? [])])

const gatePrompt = [
  `All implementation waves of ${PLAN} have finished. This is the final gate.`,
  `Expected changed files: ${JSON.stringify(expectedFiles)}`,
  'Run the full gate per your agent definition, pnpm build included, and return the structured verdict.',
].join('\n')

// The run is one unattended pass, so it checks the tree at wave boundaries rather
// than only at the end: a slip in an early wave would otherwise surface after
// every later step had built on it. Small plans skip it; the final gate is enough.
const WAVE_CHECK_MIN_STEPS = 8
const filesThroughWave = (wave) => STEPS.filter((s) => s.wave <= wave).flatMap((s) => [...ownedFiles(s), ...(s.files.delete ?? [])])
const waveCheckPrompt = (wave) => {
  const files = filesThroughWave(wave)
  return [
    `Wave ${wave} of ${PLAN} has finished and later waves build on it. This is a wave-boundary check, not the final gate.`,
    `Expected changed files so far: ${JSON.stringify(files)}`,
    'Run every check in your agent definition except pnpm build, which the final gate runs; that is planned, so do not report it as skipped.',
    'Return the structured verdict.',
  ].join('\n')
}

// A changed output can break a test no step lists. Repair agents may edit those
// when the gate names them; any other file outside the plan stays off limits.
// Lean files are not in this set: a theorem that stops proving is not a test to update.
const TEST_FILE = /\.(test|spec)\.[cm]?[tj]sx?$/
const repairableFile = (p) => expectedFiles.includes(p) || TEST_FILE.test(p)

// The gate proves the tree is healthy and says nothing about whether a step
// delivered its whole goal. Acceptance runs AFTER the gate so its findings join
// the same repair round rather than buying a second one. It reads the steps from
// the plan itself, in groups: one agent cannot read a hundred goals against the tree.
const ACCEPTANCE_GROUP_SIZE = 15
const acceptanceGroups = []
for (let i = 0; i < STEPS.length; i += ACCEPTANCE_GROUP_SIZE) acceptanceGroups.push(STEPS.slice(i, i + ACCEPTANCE_GROUP_SIZE).map((s) => s.id))
const acceptancePrompt = ({ ids, first, stepResults, verdict }) =>
  [
    `All implementation waves of ${PLAN} have finished and the gate has run.`,
    'Check step coverage per your agent definition: which planned obligations the tree does not contain.',
    `Check ONLY these steps; other agents cover the rest: ${JSON.stringify(ids)}.`,
    `Read each of those steps' goal and file lists from its yaml step block in ${PLAN} (find it with "id: <step id>"), and the plan's out-of-scope section.`,
    first ? 'You also own the plan-level check: read the Success Criteria section and report a criterion no step delivers.' : 'Skip the Success Criteria section; another agent owns it.',
    `What each implementer reported: ${JSON.stringify(
      stepResults
        .filter((r) => ids.includes(r.stepId))
        .map(({ stepId, status, filesChanged, deviations }) => ({ stepId, status, filesChanged, deviations }))
    )}`,
    `Gate verdict: ${verdict ? verdict.status : 'lost'}; failures: ${JSON.stringify(verdict?.failures ?? [])}`,
  ].join('\n')
// A lost group makes the whole report lost: half a coverage check is not clean.
const runAcceptance = async (stepResults, verdict, phaseTitle, tag) => {
  const reports = await parallel(
    acceptanceGroups.map((ids, i) => () =>
      agent(acceptancePrompt({ ids, first: i === 0, stepResults, verdict }), {
        label: `${tag}-${i + 1}`,
        phase: phaseTitle,
        agentType: 'acceptance',
        schema: ACCEPTANCE_REPORT,
      })
    )
  )
  if (reports.some((r) => !r)) return null
  const findings = reports.flatMap((r) => r.findings)
  return { status: findings.length > 0 ? 'gaps' : 'complete', findings }
}

// One repair round for a set of gate failures. Failures sharing a file merge into
// one agent, because one file often fails several checks and parallel agents must
// own disjoint files. A failure pinned on nothing repairable is left for the main session.
const repairGateFailures = async ({ failures, phaseTitle, tag }) => {
  const repairable = failures
    .map((f) => ({ ...f, files: (f.suspectFiles ?? []).filter(repairableFile) }))
    .filter((f) => f.files.length > 0)
  if (repairable.length < failures.length) {
    log(`${tag}: ${failures.length - repairable.length} failure(s) not attributable to plan or test files, left for the main session`)
  }
  const groups = []
  for (const f of repairable) {
    const overlapping = groups.filter((g) => g.files.some((p) => f.files.includes(p)))
    const merged = {
      failures: [f, ...overlapping.flatMap((g) => g.failures)],
      files: [...new Set([...f.files, ...overlapping.flatMap((g) => g.files)])],
    }
    for (const g of overlapping) groups.splice(groups.indexOf(g), 1)
    groups.push(merged)
  }
  if (groups.length === 0) return
  const repairs = await parallel(
    groups.map((group, i) => () => {
      const owner = STEPS.find((s) => ownedFiles(s).some((p) => group.files.includes(p)))
      const verify = [...new Set([...group.files.filter((p) => TEST_FILE.test(p)), ...(owner?.tests ?? [])])]
      return agent(
        [
          `Repair these gate failures from ${PLAN}; they share files, so fix them together.`,
          ...group.failures.map((f) => `Failed check: ${f.check}\nError: ${f.error}`),
          `Files you may modify: ${JSON.stringify(group.files)}`,
          'A test in that list that no step of the plan owns broke because output it pins changed on purpose: update its expectations to the new output, do not revert the source.',
          verifyLine(verify),
          `Before reporting, format and lint exactly your files: make step-check FILES="${group.files.join(' ')}"`,
          'Fix ONLY these failures.',
        ].join('\n'),
        implementerOpts({ step: owner, label: `${tag}-${i + 1}`, phaseTitle })
        // Its own id, so a rerun's args.completed never mistakes a repair for the step.
      ).then((r) => (r ? { ...r, stepId: `${tag}-${i + 1}` } : r))
    })
  )
  results.push(...repairs.filter(Boolean))
}

// A blocked step stops only what waits on it: steps depending on it, or reading or
// modifying a file it owns, are skipped; independent steps keep running.
const results = [...completed.values()]
const stopped = new Set()
const skipped = []
// Steps that reported done but whose files still failed a wave check after repair.
const red = []
const waitsOnStopped = (step) =>
  (step.dependsOn ?? []).some((id) => stopped.has(id)) ||
  [...(step.files.modify ?? []), ...(step.context.read ?? [])].some((f) =>
    STEPS.some((other) => stopped.has(other.id) && ownedFiles(other).includes(f))
  )
const waves = [...new Set(STEPS.map((s) => s.wave))].sort((a, b) => a - b)
for (const wave of waves) {
  const title = `Wave ${wave}`
  phase(title)
  const runnable = []
  for (const s of STEPS.filter((s) => s.wave === wave && !completed.has(s.id))) {
    if (waitsOnStopped(s)) {
      stopped.add(s.id)
      skipped.push(s.id)
    } else {
      runnable.push(s)
    }
  }
  const waveResults = await parallel(
    runnable.map((s) => () => agent(implementPrompt(s), implementerOpts({ step: s, label: s.id, phaseTitle: title })))
  )
  waveResults.forEach((r, i) => {
    if (!r || r.status === 'blocked') stopped.add(runnable[i].id)
    if (r) results.push(r)
  })

  // The last wave runs straight into the final gate, and a few steps with their
  // own scoped tests are not worth a repo-wide run yet.
  const stepsSoFar = STEPS.filter((s) => s.wave <= wave).length
  if (runnable.length === 0 || wave === waves[waves.length - 1] || stepsSoFar < WAVE_CHECK_MIN_STEPS) continue
  const checkOpts = (label) => ({ label, phase: title, agentType: 'gate', schema: GATE_VERDICT })
  let check = await agent(waveCheckPrompt(wave), checkOpts(`check-w${wave}`))
  if (check && check.status === 'red' && check.failures.length > 0) {
    await repairGateFailures({ failures: check.failures, phaseTitle: title, tag: `repair-w${wave}` })
    check = await agent(`${waveCheckPrompt(wave)}\nThis is the recheck after one repair round.`, checkOpts(`recheck-w${wave}`))
  }
  if (!check) {
    log(`wave ${wave} check was lost; later waves run on an unverified tree`)
  } else if (check.status === 'red') {
    // Still red after repair: stop only what builds on the failing files.
    const suspects = check.failures.flatMap((f) => f.suspectFiles ?? [])
    const owners = STEPS.filter((s) => s.wave <= wave && !stopped.has(s.id) && ownedFiles(s).some((f) => suspects.includes(f)))
    for (const s of owners) {
      stopped.add(s.id)
      red.push(s.id)
    }
    log(`wave ${wave} check still red after repair; steps marked red: ${owners.map((s) => s.id).join(', ') || 'none (failures not pinned on plan files)'}`)
  }
}

// The gate runs even when steps were blocked: the developer reviews once, at the
// end, and needs to know how healthy the tree is, not only which steps stopped.
phase('Gate')
let verdict = await agent(gatePrompt, { label: 'gate', phase: 'Gate', agentType: 'gate', schema: GATE_VERDICT })

if (stopped.size > 0) {
  const blocked = [...stopped].filter((id) => !skipped.includes(id) && !red.includes(id))
  log(`blocked or lost: ${blocked.join(', ') || 'none'}; red after a wave check: ${red.join(', ') || 'none'}; skipped behind them: ${skipped.join(', ') || 'none'}`)
  return { status: 'blocked', blocked, red, skipped, results, verdict }
}

phase('Acceptance')
let acceptance = await runAcceptance(results, verdict, 'Acceptance', 'acceptance')

// A lost report is NOT clean. Notes are for the developer and never repaired
// automatically, or one bounded round turns into three chasing judgment.
const blockingGaps = (report) => (report ? report.findings.filter((f) => f.grade === 'blocking') : [])
const acceptanceClean = (report) => Boolean(report) && blockingGaps(report).length === 0

const gateFailures = verdict && verdict.status === 'red' ? verdict.failures : []
const gaps = blockingGaps(acceptance)

if (gateFailures.length > 0 || gaps.length > 0) {
  phase('Repair')
  // Gate failures and coverage gaps can name the same file, so the two groups
  // run one after the other rather than in one fan-out.
  if (gateFailures.length > 0) await repairGateFailures({ failures: gateFailures, phaseTitle: 'Repair', tag: 'repair' })
  // Gaps in the same step share that step's files, so each step gets one agent.
  const gapsByStep = [...new Set(gaps.map((g) => g.stepId))].map((stepId) => ({
    step: STEPS.find((s) => s.id === stepId),
    stepId,
    gaps: gaps.filter((g) => g.stepId === stepId),
  }))
  if (gapsByStep.length > 0) {
    const closures = await parallel(
      gapsByStep.map(({ step, stepId, gaps: stepGaps }, i) => () =>
        agent(
          [
            `Close the coverage gaps the acceptance check found in ${PLAN}, step ${stepId}.`,
            ...stepGaps.map((g) => `What the plan asked for: ${g.asked}\nWhat the tree actually has: ${g.found}`),
            `Files you may modify: ${JSON.stringify(step ? ownedFiles(step) : [])}`,
            verifyLine(step?.tests),
            'Deliver ONLY these obligations. Do not redesign the step and do not touch a file outside the list.',
          ].join('\n'),
          implementerOpts({ step, label: `gap-${i}`, phaseTitle: 'Repair' })
        ).then((r) => (r ? { ...r, stepId: `gap-${stepId}` } : r))
      )
    )
    results.push(...closures.filter(Boolean))
  }
  verdict = await agent(gatePrompt, { label: 'gate-recheck', phase: 'Repair', agentType: 'gate', schema: GATE_VERDICT })
  acceptance = await runAcceptance(results, verdict, 'Repair', 'acceptance-recheck')
}

const green = Boolean(verdict) && verdict.status === 'green' && acceptanceClean(acceptance)

let record = null
if (green) {
  phase('Record')
  record = await agent(
    [
      `The agent-plan run for ${PLAN} finished GREEN. Record it per your agent definition.`,
      `Step results: ${JSON.stringify(results)}`,
      `Gate verdict: ${JSON.stringify(verdict)}`,
      `Acceptance report: ${JSON.stringify(acceptance)}. Record its notes as deviations; they are declared, not failures.`,
    ].join('\n'),
    { label: 'scribe', phase: 'Record', agentType: 'scribe', schema: SCRIBE_RESULT }
  )
  if (!record || record.status !== 'done') log('scribe did not record the run; the main session must write the Progress section')
}

const recorded = Boolean(record) && record.status === 'done'
return { status: green ? 'green' : 'red', recorded, results, verdict, acceptance, record }
