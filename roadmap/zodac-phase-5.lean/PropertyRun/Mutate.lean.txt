import PropertyRun.Evaluate
import PropertyRun.Literal

/-! Evaluates the theorems of a property file against mutants of the generated modules below it. -/

open Lean Meta

namespace PropertyRun

structure Source where
  module : Name
  text : String

private def source (j : Json) : IO Source := do
  let file ← IO.ofExcept (j.getObjValAs? String "file")
  return { module := (← IO.ofExcept (j.getObjValAs? String "module")).toName, text := ← IO.FS.readFile file }

/-- What a property file imports besides the generated modules. -/
structure Helpers where
  /-- Modules no mutant can change, loaded as built. -/
  built : Array Name := #[]
  /-- Modules that rest on a generated one, in dependency order: like the property file, they are read again. -/
  sources : Array Source := #[]

private partial def helpersOf (generated : Array Name) (properties : Source) : IO Helpers := do
  let imported := (← parseImports' properties.text properties.module.toString).imports.map (·.module)
  let ((), _, helpers) ← (imported.forM (discard <| visit ·)).run ({}, {})
  return helpers
where
  /-- Whether a module rests on a generated one. A generated module's proofs are left out, as its text without them is. -/
  visit (m : Name) : StateT (NameMap Bool × Helpers) IO Bool := do
    if generated.contains m then return true
    if [`Init, `Std, `Lean, `Semantics, `Translate].contains m.getRoot then return false
    if generated.contains m.getPrefix && m.getString! == "Equiv" then return false
    if let some known := (← get).1.find? m then return known
    let mut isWritten := false
    for i in (← readModuleData (← findOLean m)).1.imports do
      if ← visit i.module then isWritten := true
    let helpers := (← get).2
    let next ← if isWritten then do
        let file := modToFilePath "." m "lean"
        unless ← file.pathExists do
          throw (.userError s!"{properties.module} imports {m}, which rests on a generated module, and its source is not at {file}")
        pure { helpers with sources := helpers.sources.push { module := m, text := ← IO.FS.readFile file } }
      else pure { helpers with built := helpers.built.push m }
    modify fun (known, _) => (known.insert m isWritten, next)
    return isWritten

structure Job where
  /-- In dependency order, each with its unchanged generated text. -/
  modules : Array Source
  properties : Source
  helpers : Helpers := {}
  requests : Array Request
  /-- Evaluate every theorem instead of stopping at the first counterexample. -/
  all : Bool

def Job.ofJson (j : Json) : IO Job := do
  let modules ← (← IO.ofExcept (j.getObjVal? "modules" >>= (·.getArr?))).mapM source
  let properties ← source (← IO.ofExcept (j.getObjVal? "properties"))
  return {
    modules, properties
    helpers := ← helpersOf (modules.map (·.module)) properties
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

/-- `targets` are the changed function and the types changed with it. -/
private unsafe def attack (job : Job) (id : Json) (targets : List Name) (env : Environment) : IO Attack := do
  let ns := job.properties.module.getPrefix
  for target in targets do
    unless env.contains target do throw (.userError s!"the changed {target} does not exist")
  let mut a : Attack := {}
  let added (n : Name) := (env.getModuleIdxFor? n).isNone
  for ((name, r), index) in (← resolve env ns added job.requests).zipIdx do
    let label := r.name.toString
    let skip (reason : String) : Json := .mkObj [("theorem", .str label), ("reason", .str reason)]
    if let (some info, false) := (env.find? name, targets.isEmpty) then
      let reached := reachable env info.type.getUsedConstantsAsSet
      unless targets.any reached.contains do
        a := { a with unaffected := a.unaffected.push label }
        continue
    match ← compileTheorem env index name with
    | .error e => a := { a with skipped := a.skipped.push (skip e) }
    | .ok c =>
      let before := a
      let judge (t : Tally) : IO Attack := do
        if t.invalid > 0 && t.held + t.failed + t.noPremise + t.notMet.sum == 0 then
          return { a with skipped := a.skipped.push (skip s!"no input could be read: {t.firstInvalid.getD ""}") }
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
  -- A mutant that changes a type or an assumption has more inputs, drawn for the changed code.
  let job ← match mutant.getObjValAs? String "inputs" with
    | .ok own => do
      let more ← readRequests own
      let inputs (r : Request) := (more.filter (·.name == r.name)).flatMap (·.inputs)
      pure { job with requests := job.requests.map fun r => { r with inputs := r.inputs ++ inputs r } }
    | .error _ => pure job
  let module := (← IO.ofExcept (mutant.getObjValAs? String "module")).toName
  let named (key : String) := (mutant.getObjValAs? String key).toOption.toList
  let types := (mutant.getObjValAs? (List String) "types").toOption.getD []
  let targets := (named "fn" ++ types).map (Name.str module)
  let some at_ := job.modules.findIdx? (·.module == module) | throw (.userError s!"unknown module {module}")
  let base ← match bases[at_]? with
    | some env => pure env
    | none => load (#[`Semantics] ++ job.helpers.built ++ (job.modules.extract 0 at_).map (·.module))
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
      let mut stated : Except String Environment := .ok mutated
      for s in job.helpers.sources.push job.properties do
        if let .ok env := stated then stated ← elaborate env s.module.toString s.text .statements
      match stated with
      | .error e => done "invalid" [("reason", .str s!"a property no longer elaborates: {e}")]
      | .ok env =>
        let elabMs := (← IO.monoMsNow) - t0
        let a ← attack job id targets env
        let status := if !a.kills.isEmpty then "killed" else if a.evaluated.isEmpty then "untested" else "survived"
        done status (("elabMs", toJson elabMs) :: a.fields)

end PropertyRun
