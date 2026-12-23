import PropertyRun.Evaluate
import PropertyRun.Literal

/-! Evaluates the theorems of a property file against mutants of the generated modules below it. -/

open Lean Meta

namespace PropertyRun

structure Source where
  module : Name
  text : String

structure Job where
  /-- In dependency order, each with its unchanged generated text. -/
  modules : Array Source
  properties : Source
  requests : Array Request
  /-- Evaluate every theorem instead of stopping at the first counterexample. -/
  all : Bool

private def source (j : Json) : IO Source := do
  let file ← IO.ofExcept (j.getObjValAs? String "file")
  return { module := (← IO.ofExcept (j.getObjValAs? String "module")).toName, text := ← IO.FS.readFile file }

def Job.ofJson (j : Json) : IO Job := do
  return {
    modules := ← (← IO.ofExcept (j.getObjVal? "modules" >>= (·.getArr?))).mapM source
    properties := ← source (← IO.ofExcept (j.getObjVal? "properties"))
    requests := ← readRequests (← IO.ofExcept (j.getObjValAs? String "inputs"))
    all := (j.getObjValAs? Bool "all").toOption.getD false }

private structure Attack where
  kills : Array Json := #[]
  skipped : Array Json := #[]
  /-- Theorems that do not reach the changed function: they say the same of the mutant as before. -/
  unaffected : Array String := #[]
  /-- Theorems at least one input was judged by. -/
  evaluated : Array String := #[]
  tested : Nat := 0

private def Attack.fields (a : Attack) : List (String × Json) :=
  [("tested", toJson a.tested), ("evaluated", toJson a.evaluated), ("unaffected", toJson a.unaffected),
    ("skipped", .arr a.skipped), ("kills", .arr a.kills)]

/-- The same input as a literal term, decided by the kernel, so a kill does not rest on the compiler or the readers. -/
private def kernelVerdict (env : Environment) (name : Name) (found : Json) : IO (Option Bool) := do
  let input := ((found.getObjVal? "input") >>= (·.getArr?)).toOption.getD #[]
  let some info := env.find? name | return none
  try inMeta env (kernelDecides info.type input) catch _ => return none

private unsafe def attack (job : Job) (id : Json) (target : Option Name) (env : Environment) : IO Attack := do
  let ns := job.properties.module.getPrefix
  if let some target := target then
    unless env.contains target do throw (.userError s!"the changed function {target} does not exist")
  let mut a : Attack := {}
  let added (n : Name) := (env.getModuleIdxFor? n).isNone
  for ((name, r), index) in (← resolve env ns added job.requests).zipIdx do
    let label := r.name.toString
    let skip (reason : String) : Json := .mkObj [("theorem", .str label), ("reason", .str reason)]
    if let (some info, some target) := (env.find? name, target) then
      unless (reachable env info.type.getUsedConstantsAsSet).contains target do
        a := { a with unaffected := a.unaffected.push label }
        continue
    match ← compileTheorem env index name with
    | .error e => a := { a with skipped := a.skipped.push (skip e) }
    | .ok c =>
      let before := a
      let judge (t : Tally) : IO Attack := do
        let a := if t.held + t.failed == 0 then before
          else { before with tested := before.tested + t.held + t.failed, evaluated := before.evaluated.push label }
        let some (_, found) := t.counterexample | return a
        let kernel ← kernelVerdict env name found
        if kernel == some true then
          return { a with skipped := a.skipped.push (skip "the kernel finds the statement true at the counterexample") }
        return { a with kills := a.kills.push ((Json.mkObj [("theorem", .str label), ("kernel", toJson kernel)]).mergeObj found) }
      let t ← evaluate [("mutant", id)] c { r with each := false } fun _ t => return (← judge t).fields
      a ← judge t
      unless job.all || a.kills.isEmpty do break
  return a

/-- The environments mutants start from: everything before the changed module, by its place in the job. -/
abbrev Bases := Std.HashMap Nat Environment

/-- One mutant's line. `survived` means that some theorem judged at least one input and none failed; a mutant that no
theorem judged is `untested`. -/
unsafe def runMutant (job : Job) (bases : Bases) (mutant : Json) : IO (List (String × Json) × Bases) := do
  let t0 ← IO.monoMsNow
  let id := (mutant.getObjVal? "id").toOption.getD .null
  let module := (← IO.ofExcept (mutant.getObjValAs? String "module")).toName
  let target := (mutant.getObjValAs? String "fn").toOption.map (Name.str module)
  let some at_ := job.modules.findIdx? (·.module == module) | throw (.userError s!"unknown module {module}")
  let base ← match bases[at_]? with
    | some env => pure env
    | none => load (#[`Semantics] ++ (job.modules.extract 0 at_).map (·.module))
  let bases := bases.insert at_ base
  let done (status : String) (rest : List (String × Json)) : IO (List (String × Json) × Bases) := do
    return ([("mutant", id), ("status", .str status), ("ms", toJson ((← IO.monoMsNow) - t0))] ++ rest, bases)
  match (mutant.getObjVal? "ast") >>= Ast.Module.fromJson? with
  | .error e => done "invalid" [("reason", .str e)]
  | .ok ast =>
    let changed : Source := { module, text := Translate.renderDefs ast module.toString }
    let mut defs : Except String Environment := .ok base
    for s in #[changed] ++ job.modules.extract (at_ + 1) job.modules.size do
      if let .ok env := defs then defs ← elaborate env s.module.toString s.text .definitions
    match defs with
    | .error e => done "invalid" [("reason", .str e)]
    | .ok mutated =>
      match ← elaborate mutated job.properties.module.toString job.properties.text .statements with
      | .error e => done "invalid" [("reason", .str s!"a property no longer elaborates: {e}")]
      | .ok env =>
        let elabMs := (← IO.monoMsNow) - t0
        let a ← attack job id target env
        let status := if !a.kills.isEmpty then "killed" else if a.evaluated.isEmpty then "untested" else "survived"
        done status (("elabMs", toJson elabMs) :: a.fields)

end PropertyRun
