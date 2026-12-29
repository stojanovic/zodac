import PropertyRun.Describe
import PropertyRun.Mutate

/-!
`property-run describe <Module.Name>` prints each theorem's binders and hypotheses, one JSON line per theorem.
`property-run run <Module.Name> <requests.jsonl>` evaluates theorems of a built module on inputs. A request is
`{"theorem": name, "inputs": [[arg, ..], ..], "each": bool}`; with `each`, its line also lists every input's outcome.
`property-run mutate <job.json>` renders each mutant's AST, elaborates it with everything downstream of it, and
evaluates the same theorems on the same inputs. One JSON line per theorem or mutant.

Exit 0 when every line was written, 2 on a usage or load error or when the module lacks a requested theorem, 3 when an
evaluation passed the time limit: the line before the exit names the input, and the caller starts a new process for the
rest.
-/

open Lean Meta PropertyRun

/-- The module's own theorems in source order, without the ones Lean generates and without private ones. -/
private def theoremsOf (env : Environment) (module : Name) : IO (Array Name) := do
  let some idx := env.getModuleIdx? module | throw (IO.userError s!"module {module} is not loaded")
  let names := env.header.moduleData[idx]!.constNames.filter fun n =>
    (env.find? n matches some (.thmInfo _)) && !n.isInternalDetail && !isPrivateName n
  inMeta env do
    let placed ← names.filterMapM fun n => return (← findDeclarationRanges? n).map fun r => (r.range.pos.line, n)
    return (placed.qsort (·.1 < ·.1)).map (·.2)

private unsafe def describeModule (module : Name) : IO Unit := do
  let env ← load #[module]
  for name in ← theoremsOf env module do
    let some info := env.find? name | continue
    let short := name.replacePrefix module.getPrefix .anonymous
    try
      let j ← inMeta env (describe info.type)
      let text ← inMeta env do return (← ppExpr info.type).pretty 160
      emit [("theorem", .str short.toString), ("statement", .str text), ("spec", j)]
    catch e => emit [("theorem", .str short.toString), ("status", .str "untestable"), ("reason", .str e.toString)]

private unsafe def run (module : Name) (path : String) : IO Unit := do
  let env ← load #[module]
  let requests ← resolveIn env module (← readRequests path)
  for ((name, r), index) in requests.zipIdx do emit (← runTheorem env index name r)

private unsafe def mutate (path : String) : IO Unit := do
  let j ← IO.ofExcept (Json.parse (← IO.FS.readFile path))
  let job ← Job.ofJson j
  let mut bases : Bases := {}
  for mutant in ← IO.ofExcept (j.getObjVal? "mutants" >>= (·.getArr?)) do
    let (line, loaded) ← runMutant job bases mutant
    bases := loaded
    emit line

unsafe def PropertyRun.main (args : List String) : IO UInt32 := do
  try
    initSearchPath (← findSysroot)
    match args with
    | ["describe", module] => describeModule module.toName
    | ["run", module, path] => run module.toName path
    | ["mutate", path] => mutate path
    | _ =>
      IO.eprintln "usage: property-run describe <Module.Name> | run <Module.Name> <requests.jsonl> | mutate <job.json>"
      return 2
    return 0
  catch e =>
    IO.eprintln s!"property-run: {e}"
    return 2
