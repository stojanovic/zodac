# Formats of the phase 5 Lean programs

Built by `lake build check-properties property-run` in `lean/`. Run the binaries under `lean/.lake/build/bin/` directly from `lean/` with `LEAN_PATH=.lake/build/lib/lean`. The property module itself must be built first (`lake build <Module>`). Stack traces and Lean messages go to stderr.

## `check-properties <request.json>`

Request: `{"files":[{"module":M,"theorems":[full names],"print":bool}],"generated":[{"module":G,"ast":path}]}`. `print` is required. `generated` lists every configured module with an AST just compiled from the TypeScript: those functions are frozen by signature only.

One JSON line per file, in order:

`{"lean":"4.36.0","module":M,"theorems":[{"name","reasons":[..],"freeze","statement","items":[{"kind","name","text"}],"assumes":[{"name","text"}],"print"?,"notes"?}]}`

- `name` is the full name. `reasons` is empty when the theorem exists, its proof passes a separate kernel run and it uses approved axioms only. A missing name has `reasons` and no `freeze`.
- `freeze` is the text to hash. `statement` and `items` are its parts, for naming what moved.
- `assumes` lists every generated function, helper and type the theorem's assumptions reach, each with its own body only. It is **not** part of `freeze`.
- `print` is the statement and what it depends on, with neutral theorem names and no comments. `notes` are warnings that the printed form could mislead. Both only with `print: true`.
- A file that cannot be loaded or described prints `{"module":M,"error":text}`, and the others still run.

Exit 0: no reasons. 1: some theorem has reasons. 2: an error line, an empty `files`, or a bad request.

The caller must treat an empty `theorems` list as nothing checked, never as a pass.

## `property-run describe <Module>`

One line per public theorem: `{"theorem": short name, "statement", "spec": {"binders","hypotheses","types"}}` or `{"theorem","status":"untestable","reason"}`. `spec` uses the AST JSON's type and expression forms, plus the type `{"kind":"nat"}` and the terms `{"kind":"perm","left","right"}` and `{"kind":"other","text"}`.

## `property-run run <Module> <requests.jsonl>`

A request per line: `{"theorem": short name, "inputs": [[arg, ..], ..], "each"?: true}`, arguments in codec JSON.

A result per line: `{"theorem","status","inputs","held","failed","noPremise","invalid","firstInvalid"?,"hypotheses":[{"text","firstUnmet"}],"conjuncts":[{"text","reached"}],"derivedInstances","compileUs","runUs","reason"?,"counterexample"?:{"input","conjunct","sides"}}`.

- `status`: `tested`, `untested` (no input was judged), `untestable` (with `reason`) or `timeout` (with the `input`).
- `invalid` counts inputs Lean could not read, such as a value a brand's check refuses.
- With `each`, `cases` has one entry per input, in order: `{"outcome":"held"|"failed"|"no-premise"|"invalid","conjunct"?,"hypothesis"?,"sides"?}`. A `held` case shows the first conjunct that has sides, for example `"sides":"left {\"$bigint\":\"5\"}, right {\"$bigint\":\"5\"}"`.

Exit 0: every line written. 2: a load error, or the module lacks a requested theorem. 3: an evaluation passed the 20 s limit; its `timeout` line is the last one, and the caller starts a new process for the rest.

## `property-run mutate <job.json>`

Job: `{"modules":[{"module","file"}],"properties":{"module","file"},"inputs": requests file,"all": bool,"mutants":[{"id","module","fn"?,"ast"}]}`. `modules` are the covered modules in dependency order with their unchanged generated Lean files. `ast` is the mutant's AST; `fn` names the changed function, so theorems that cannot reach it are not run.

A line per mutant: `{"mutant","status","ms","elabMs","tested","evaluated":[..],"unaffected":[..],"skipped":[{"theorem","reason"}],"kills":[{"theorem","input","conjunct","sides","kernel"}],"reason"?}`.

- `status`: `killed`, `survived`, `untested` (no theorem was evaluated), `invalid` (the mutant or a property does not elaborate) or `timeout`.
- Every kill was confirmed by the kernel. `tested` counts judged inputs over all theorems.
- Use one process per changed module: about 1.7 GB each, and several modules in one process need far more.

## `translate --json (<ast.json> <Module>)+`

Prints one line per module and writes nothing: `{"module","definitions","equivalence","functions":[{"name","definition","statement"}]}`.

## `check-statements (<ast.json> <Module>)+`

One verdict line per module, in order. A module that cannot be loaded prints an error naming it, the others still run, and the exit code is 2.
