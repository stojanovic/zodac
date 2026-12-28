# zodac.config.json

A project lists its theorem files in `zodac.config.json`. `zodac compile`, `zodac verify`, `zodac drt`, `zodac test`, `zodac mutate` and `zodac watch` take it with `--config <path>` and run on every module it lists, in its order. The single-file forms (such as `zodac compile <file> --module <Module.Name>`) work without a config, on a file that imports no other theorem file. `test`, `mutate` and `watch` have no single-file form.

## Format

```json
{
  "sourceRoot": ".",
  "lean": "lean",
  "modules": [
    { "file": "src/money.theorem.ts", "module": "Wallet.Money", "mustProve": true },
    { "file": "src/rules.lean.ts", "module": "Wallet.Rules", "mustProve": true },
    { "file": "src/experiments.zodac.ts", "module": "Wallet.Experiments", "mustProve": false }
  ],
  "properties": [
    { "module": "Wallet.Properties", "covers": ["Wallet.Money", "Wallet.Rules"], "inputs": "src/inputs.ts" }
  ],
  "approvals": { "signers": "approvers", "branch": "main" }
}
```

| Key | Meaning |
| --- | --- |
| `sourceRoot` | The directory import paths and an AST's `source` are relative to. |
| `lean` | The Lake project the generated Lean, the AST JSON and the reports go to. |
| `modules` | Every theorem file, in build order. Not empty. |
| `modules[i].file` | The theorem file. It ends in `.theorem.ts`, `.zodac.ts` or `.lean.ts` and lies inside `sourceRoot`. |
| `modules[i].module` | Its Lean module name: dotted capitalised names like `Golden.Purchase`. |
| `modules[i].mustProve` | `true` when an unproven function in this module fails `verify`; `false` when it is a warning. |
| `properties` | Optional. The hand-written property files. |
| `properties[i].module` | The Lean module of the property file, such as `Wallet.Properties`. Its registry is `<Module/Path>.registry.json` in the Lean project, and only the theorems the registry lists are tested and must be approved ([properties.md](properties.md)). |
| `properties[i].covers` | The modules its properties are about: at least one, each listed in `modules`, once, in the same order. |
| `properties[i].inputs` | Optional. A TypeScript file whose `inputs` export maps a full Lean type name, such as `Wallet.Rules.Rule`, to a fast-check arbitrary of its values. Use it when too few random inputs meet a property's assumptions. It replaces the values of a record or union that a listed property takes itself or as a list; `test` fails on any other name. |
| `approvals` | Who approves properties. Required as soon as `properties` is not empty. |
| `approvals.signers` | An OpenSSH allowed-signers file. |
| `approvals.branch` | The protected branch. `verify` compares the approvals with it unless `--base` names a commit. |

Every path is relative to the directory holding the config. Each key not marked optional is required, and any other key is an error naming it, as are a repeated `file` or `module`, a module name whose last part is `Equiv` (where the proofs are written), a covered module that `modules` does not list, and an `inputs` file that does not exist.

**Order is dependency order.** A module may import only modules listed before it. `compile`, `verify` and `drt` stop with exit code 2 when a module imports one listed after it, or one the config does not list.

## `zodac compile --config <path> [--check]`

Compiles every module, then writes `<Module/Path>.ast.json`, `<Module/Path>.lean` and `<Module/Path>/Equiv.lean` in the Lean project, and `zodac.lock` beside the config ([lock-file.md](lock-file.md)). It prints the path of each file it wrote; a file whose text did not change is left alone.

It prints the diagnostics of every module, and if there are any it writes nothing.

With `--check` it writes nothing at all. It names each committed file and lock entry that differs from what the source generates.

| Exit | When |
| --- | --- |
| 0 | The files were written, or with `--check`, nothing differs. |
| 1 | A theorem file was rejected, or with `--check`, something differs. |
| 2 | The config is invalid, Zodac refuses the install ([installing.md](installing.md#what-zodac-checks)), or the tooling failed. |

## `zodac verify --config <path> [--base <commit>] [--json]`

1. Compiles the TypeScript and makes the same comparison as `compile --check`. On a difference it stops with exit 1 before it proves anything, because the proofs would be about another program.
2. Builds the equivalence module of every module and runs `check-statements` on what built. One failure does not stop the rest:
   - **A proof fails.** Only that function is unproven for its own proof, and every other function of the module keeps its own result. A function that reaches the failed one through calls is unproven with the reason `depends on unproven f`, or `depends on unproven Other.Module.f` across modules. To get the other results, `verify` compiles a copy of the equivalence file in a temporary directory, with a placeholder for the failed proofs, and `check-statements` judges it. The copy is compiled without the Lean options of the project's lakefile, so a proof that needs one of them can be reported as rejected; a proof Lake rejected is never reported as proven. The copy is then deleted, and nothing in the project changes.
   - **Generated definitions do not build.** The functions of that module are not checked, with the reason `<Module> did not build`. Neither are the functions of a module that imports it, nor the properties of a file that covers either. `verify` still checks everything else, prints Lean's first error last, and exits 2 whatever `mustProve` says.
3. Writes `<Module/Path>.report.json` per module in the Lean project.
4. Builds every property file, checks the proofs of the listed properties, and compares the approvals with the base: the commit given with `--base`, or the protected branch ([properties.md](properties.md)). A property file that does not build does not stop the others.
5. Prints a summary, or with `--json` the whole report as one JSON object.

A config with neither `properties` nor `approvals` skips step 4, unless `--base` is given.

| Exit | When |
| --- | --- |
| 0 | Every `mustProve` module is proven, and every listed property is proven and approved. Unproven functions of other modules are warnings. |
| 1 | A theorem file was rejected, a committed file or `zodac.lock` differs, or a `mustProve` module has an unproven function. A listed property is unproven, awaits approval or has a counterexample on the current source. An approval is invalid, or an approval or a property of the base is missing. |
| 2 | The config is invalid, Zodac refuses the install ([installing.md](installing.md#what-zodac-checks)), the base cannot be read, a generated module does not build, or the tooling failed: `lake` is missing, or a checker's output does not match what it was asked. When 1 applies too, 2 wins. |

### The report

`--json` prints:

| Key | Meaning |
| --- | --- |
| `version` | `1`. |
| `lean` | The Lean version, from `lean-toolchain`. |
| `zodac` | The hash of the tool, as in `zodac.lock`. |
| `modules` | One module report per configured module, in config order. |
| `properties` | One entry per property file, in config order: its `file`, the `modules` it covers, its `source`, its listed `properties`, its `helpers` and its `problems`. |
| `approvals` | What the approvals were compared with: the `base` and its `commit`, the `approverList` used (`base`, `working-tree` or `none`), `notes`, and `problems` with property files the config no longer lists. Absent when step 4 was skipped. |

A module report is also what `<Module/Path>.report.json` holds:

```json
{
  "module": "Wallet.Money",
  "file": "src/money.theorem.ts",
  "source": "0b0f6a4f5f0c4c1c9d6b8f3f2a7e1d54",
  "mustProve": true,
  "proven": 1,
  "total": 2,
  "functions": [
    {
      "name": "low",
      "line": 3,
      "source": "5d1c2f7be0a94c3f8a6de1b2c4f79a03",
      "translation": { "status": "proven", "reasons": [] },
      "nodeComparison": { "status": "passed", "cases": 1000, "seed": 7, "nodes": ["v24.0.0", "v22.0.0"] },
      "constructs": ["minmax"]
    },
    {
      "name": "total",
      "line": 8,
      "source": "c81e0d93ab5f4427b6f0e2a91d3c7785",
      "translation": { "status": "unproven", "reasons": ["statement mismatch"] },
      "nodeComparison": { "status": "not-run" },
      "constructs": ["recursion:uncons", "uncons"]
    }
  ],
  "mutation": { "status": "not-run" }
}
```

- **`line`** is where `file` declares the function. A lifted lambda has the line of the function it was written in.
- **`source`** of a function is its `ast` hash in `zodac.lock`. The module's `source` is a hash over those of its functions.
- **`translation`** is `proven` only when `check-statements` proved the function. It is `not-checked` when the module, or one it imports, did not build. Anything else is `unproven`. Both come with the reasons.
- **`nodeComparison`** is the result `zodac drt --config` saved:

| Status | Meaning |
| --- | --- |
| `passed` | Lean and every Node version in `nodes` agreed on every case. With one version there, the result covers only that version. |
| `failed` | They disagreed on `disagreements` cases. |
| `not-run` | No saved result has a case for this function. |
| `stale` | The function, something it uses, or zodac changed after the run. `reason` says which, and the old counts are kept. |
| `not-compared-directly` | A lifted lambda. It is compared by running the functions in `through`. |

A failed, stale or missing comparison does not change the exit code of `verify`.

- **`mutation`** is the result `zodac mutate --config` saved:

| Status | Meaning |
| --- | --- |
| `scored` | `scores` holds one score for `rules` and one for `checks`, `survivors` every change no property noticed, with the registry's reason in `accepted` or `null`. An accepted survivor still counts as survived. `unjudged` gives, by name, the reason a listed property judged no change. Lines and columns are those of the source at the run. |
| `not-run` | There is no saved result. |
| `stale` | The module, a function it calls, a property file covering it or what that file rests on, its checks, the listed properties or zodac changed after the run. `reason` says which. |

- **`constructs`** lists, in this order, the constructs the function uses, read from its AST:

| Construct | The function |
| --- | --- |
| `recursion:union`, `recursion:uncons`, `recursion:countdown` | recurses in that form (the AST's `recursion.kind`) |
| `closure` | builds a function value |
| `apply` | calls a function value |
| `lambda` | is a lifted lambda, or the function one was lifted from |
| `generic` | has type parameters |
| `import` | calls a function of an imported module |
| `update` | uses record spread, `{ ...r, f: v }` |
| `array` | writes an array literal |
| `uncons` | calls `uncons` |
| `every`, `some` | calls `every` or `some` |
| `minmax` | calls `min` or `max` |

`helpers` lists the public theorems of a property file that its registry does not list, and is `null` when the file did not build. `problems` lists what is wrong with its registry, such as an approval that does not verify or an approved property that is gone. Any problem makes `verify` exit 1.

Each entry of a property file's `properties` keeps three facts apart, `tested`, `proof` and `approval`:

- **`tested`** is the result `zodac test --config` saved: `passed`, `failed` with the `counterexample`, or `not-tested` with the `reason`, each with `cases` (the inputs tried), `met` (those that met the assumptions) and the `seed`. `unreached` of a passed test lists the parts of the statement no input reached. It is `not-run` without a saved result for this property, and `stale` when the property file, its `inputs` file, a project file either imports (also from a workspace package or a Lake package in a directory, but not from an installed one), a module it covers, the build files of the Lean project or zodac changed after the run.
- **`proof`** is `proven`, `unproven` with the `reasons`, or `not-checked` when a covered module did not build.
- **`approval`** is `approved` with the `signer`, the `fingerprint` of the key, the `date`, the `lean` version it was approved under and the `process` (`full` or `before-process`), `awaiting` with the `reasons`, or `not-checked` when a covered module did not build.
- **`status`** is `proven` when the proof is accepted, else `tested` when the current source passed its test, else `stated`.

A failed test on the current source makes `verify` exit 1. A stale or missing test result does not change its exit code, and neither does any mutation result.

The printed summary shows, per module, the proven count, the Node comparison and the mutation result, and lists a function only where it is unproven, with its place in the TypeScript, or its comparison did not pass. When the comparisons are out of date because zodac changed, one line says so for all modules and names the command. For a module that was not checked, one line gives the reason in place of its unproven functions. Per property file it prints one line of counts and the file's problems, then only the properties that fail, each with the reason and the next step. A table then gives, per construct, the number of functions using it, how many are proven and the share, marking a share below 90%.

## `zodac drt --config <path> [--runs <n>] [--seed <n>]`

Compares every module with `node`, and with `node22` when it is on the `PATH`, on random inputs. The `nodes` of a saved result names the versions used, and a comparison with one version covers only that version. It goes on after a module disagrees, and saves the counts in `<Module/Path>.drt.json` beside the generated Lean, which `verify` then reports. The file is not committed. `--runs` defaults to 1000; without `--seed` a seed is picked and printed. A module that declares only types is skipped. Disagreeing cases are saved in `<Module/Path>.regressions.json` and replayed on the next run.

Exit codes: 0 when every case agrees, 1 when a case disagrees or a theorem file was rejected, 2 when the config is invalid, Zodac refuses the install ([installing.md](installing.md#what-zodac-checks)) or the tooling failed. The worst code of all modules counts. CI (`scripts/drt-ci.mjs`) runs `zodac drt --config zodac.config.json`, so its DRT targets are the config's modules.

## `zodac test --config <path> [--runs <n>] [--seed <n>]`

Makes the same comparison as `compile --check` and stops with exit 1 on a difference. Then it builds the property files and evaluates each listed property in Lean on random inputs, also after one fails. `--runs` defaults to 1000 and `--seed` to 20261222. It prints one line per property:

- `passed on N inputs, M met the assumptions`, followed by any parts of the statement no input reached.
- `FAILED on N inputs, M met the assumptions, counterexample <input>`, with the part that is false and its two sides.
- `not tested: <reason>`: fewer than 10% of the inputs met the assumptions, no input could be drawn, Lean cannot evaluate the statement, it passed its time limit without a counterexample, it ran out of stack, as a deep recursion on a large number does, or it could not read an input. This is never a pass. Lean cannot evaluate a statement whose `Decidable` instance rests on a `sorry` or on an axiom of the project.

In a conclusion about each item of a list, only an input with an item that meets the premises counts among the M.

A pass speaks of the inputs drawn, and these have limits:

- A list or map has at most 8 items, and at most 6 when an `inputs` file gives its items.
- A recursive union nests a few levels deep, and a `Nat` is at most 1,000.
- `--runs` can be as low as 1. `verify` therefore shows the smallest number of inputs a passed property was judged on.

A property that can fail only past these limits, such as at the ninth item, passes. Its proof does not have these limits.

It saves the results in `<Properties/Path>.properties.json` beside the property file. The file is not committed.

| Exit | When |
| --- | --- |
| 0 | No property has a counterexample. |
| 1 | A property has a counterexample, a theorem file was rejected, or a committed file differs. |
| 2 | The config is invalid or lists no property files, Zodac refuses the install ([installing.md](installing.md#what-zodac-checks)), a listed theorem does not exist, a property file does not build, or the tooling failed. |

## `zodac mutate --config <path> [--base <commit>] [--module <Module.Name>] [--runs <n>] [--seed <n>]`

Makes the same comparison first, then changes each module in small ways and counts the changes its properties notice. `--runs` defaults to 300 and `--seed` to 20261222.

- `--base <commit>` keeps only modules whose `zodac.lock` entries differ from that commit's `zodac.lock`. If the commit has no lock, it keeps every module.
- `--module <Module.Name>` keeps one module. With `--base`, a module must meet both.

A module whose covering property files list no property is printed as `no property covers it` and gets no score. For every other module it saves `<Module/Path>.mutation.json`, which is not committed, and prints:

- Two scores: `checks` for the functions the registry lists as checks and what only they reach, `rules` for all others. Each counts killed, survived, not tested (fewer than 30 inputs were judged by all properties together, also because no property reaches the changed function), invalid (Lean could not judge it, or could not confirm the counterexample it found) and rejected changes.
- Every survivor as `<file>:<line>:<column> <change>`. One the registry accepts is shown with its reason and still counts as survived. A reason names the function and the change, not the line, so it covers every identical change in that function.
- Every listed property that judged no change, with the reason.

A change that a property can judge on the unchanged module but not on the changed one counts as invalid, unless another property kills it.

When a change touches an assumption of a property or the check of a brand it uses, the property is also run on inputs drawn for the changed code.

When the property reaches a `range`, those inputs hold no int far from 0, unless an `inputs` file or a limit in the code gives one: a change can take away the bound that kept the `range` short. A change that only a large int shows can then survive.

Lean must be able to evaluate every listed property on the unchanged module: one that passes the time limit or runs out of stack stops the run with exit 2. `test` names such a property as not tested.

`mutate` has these limits:

- A module under a `node_modules` directory stops the run: Node does not run TypeScript there.
- A change on which one property crashes Lean or passes the time limit counts as invalid, also when another property would have killed it.
- A `#guard`, or a proof inside a definition, that fails on a changed module makes that change invalid. Move such lines to a file of their own.
- A changed `range` can take several GB of memory in Lean before the time limit of 20 seconds ends it.

`test` and `mutate` share these:

- A `range` whose length nothing in the code or the property limits can run out of memory, in Node or in Lean. Give it a limit.
- A hand-written subtype whose condition is not about an int, or divides by the value, stops the run with exit 2.
- A property file cannot import a Lake package in a directory: the run stops with `unknown module prefix`.

The proofs in a property file, and in the project files it imports, may not hold for a changed module. A property that needs one of their lemmas to be evaluated therefore judges no change, and is listed with that reason.

Last, it prints each listed property that killed nothing in any module its file covers and gives no `killsNothing` reason. If a covered module has no current result, it names that module instead.

| Exit | When |
| --- | --- |
| 0 | The run finished, with or without survivors, or there was nothing to run. |
| 1 | A property has a counterexample on the unchanged module, which stops the run, a theorem file was rejected, or a committed file differs. |
| 2 | The config is invalid, Zodac refuses the install ([installing.md](installing.md#what-zodac-checks)), the base cannot be read, or the tooling failed. |

## `zodac watch --config <path>`

Compiles on every save of a theorem file or the config, prints every diagnostic as `<file>:<line>:<column> <code> <message>`, and writes the generated files that changed. Each pass starts with the line `watch: start` and ends with `watch: done, <n> errors, <n> files written, <n> ms`. While a module is rejected, `zodac.lock` keeps its last contents. An invalid config or a failing Lean process is printed as an error of that pass, and the watch goes on. Only a refused install ([installing.md](installing.md#what-zodac-checks)) ends it, with exit code 2. It proves nothing: run `verify` for that.
