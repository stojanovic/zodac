import PropertyRun.Compile
import PropertyRun.Elab

/-! Evaluates one compiled theorem on a batch of inputs and reports what was checked: an input that could not be read,
missed a hypothesis or met no premise of the conclusion is counted, and never as one the theorem held for. -/

open Lean Meta

namespace PropertyRun

def emit (fields : List (String × Json)) : IO Unit := do
  IO.println (Json.mkObj fields).compress
  (← IO.getStdout).flush

def inMeta (env : Environment) (x : MetaM α) : IO α := do
  let context : Core.Context := { fileName := "<property-run>", fileMap := default, options := options, maxHeartbeats := 0 }
  return (← (x.run' {}).toIO context { env }).1

/-- A compiled check calls the readers, so their module is loaded beside the ones under test. -/
unsafe def load (modules : Array Name) : IO Environment := do
  -- One import uses the permission up, and a mutation run imports once per changed module.
  enableInitializersExecution
  importModules (loadExts := true) ((#[`PropertyRun.Decode] ++ modules).map fun module => { module }) options

structure Request where
  name : Name
  inputs : Array (Array Json)
  /-- Report every input, not only the counts. -/
  each : Bool := false

def Request.ofJson (j : Json) : Except String Request := do
  let inputs ← (← (← j.getObjVal? "inputs").getArr?).mapM (·.getArr?)
  let each ← match j.getObjVal? "each" with
    | .ok each => each.getBool?
    | .error _ => pure false
  return { name := (← j.getObjValAs? String "theorem").toName, inputs, each }

def readRequests (path : String) : IO (Array Request) := do
  let lines := (← IO.FS.lines path).filter (!·.isEmpty)
  lines.mapM fun line => IO.ofExcept (Json.parse line >>= Request.ofJson)

/-- The full names of the requested theorems, which must all be theorems that `belongs` accepts. -/
def resolve (env : Environment) (ns : Name) (belongs : Name → Bool) (requests : Array Request) : IO (Array (Name × Request)) := do
  let isTheorem (n : Name) := belongs n && env.find? n matches some (.thmInfo _)
  let found := requests.map fun r => (some (ns ++ r.name) |>.filter isTheorem, r)
  let absent := found.filterMap fun (n, r) => if n.isNone then some r.name.toString else none
  unless absent.isEmpty do throw (.userError s!"no theorem of the module has this name: {", ".intercalate absent.toList}")
  return found.filterMap fun (n, r) => n.map (·, r)

/-- For a built module, whose own theorems are the only ones a request may name. -/
def resolveIn (env : Environment) (module : Name) : Array Request → IO (Array (Name × Request)) :=
  resolve env module.getPrefix fun n => (env.getModuleIdxFor? n).any fun i => env.header.moduleNames[i.toNat]! == module

structure Tally where
  held : Nat := 0
  failed : Nat := 0
  /-- Inputs that met every hypothesis but no premise inside the conclusion. -/
  noPremise : Nat := 0
  /-- Inputs that could not be read, such as a value its brand's check rejects. -/
  invalid : Nat := 0
  firstInvalid : Option String := none
  notMet : Array Nat
  reached : Array Nat
  /-- With the length of its input as JSON. -/
  counterexample : Option (Nat × Json) := none
  cases : Array Json := #[]

private def bump (xs : Array Nat) (i : Nat) : Array Nat := xs.modify i (· + 1)

private def outcome (kind : String) (rest : List (String × Json) := []) : Json := .mkObj (("outcome", .str kind) :: rest)

/-- Every input runs, so the counterexample kept is the smallest of the batch and not the first. -/
private def step (c : Compiled) (each : Bool) (input : Array Json) (t : Tally) : Tally :=
  let shown (l : Leaf) : List (String × Json) := [("conjunct", .str (c.leaves[l.index]?.getD "")), ("sides", .str (l.sides ()))]
  -- By index: the items of a list can reach the conjuncts in another order than the statement has them.
  let parts (leaves : List Leaf) : Json := .arr <| (Array.range c.leaves.size).filterMap fun i =>
    (leaves.find? (·.index == i)).map fun l => .mkObj (shown l)
  let note (t : Tally) (case : Unit → Json) : Tally := if each then { t with cases := t.cases.push (case ()) } else t
  match c.check input with
  | .error e => note { t with invalid := t.invalid + 1, firstInvalid := t.firstInvalid <|> some e } fun _ => outcome "invalid"
  | .ok (.notMet i) =>
    note { t with notMet := bump t.notMet i } fun _ => outcome "no-premise" [("hypothesis", .str (c.hypotheses[i]?.getD ""))]
  | .ok (.checked []) => note { t with noPremise := t.noPremise + 1 } fun _ => outcome "no-premise"
  | .ok (.checked leaves@(first :: _)) =>
    -- Each item of a list gives the same conjunct again.
    let t := { t with reached := t.reached.mapIdx fun i n => if leaves.any (·.index == i) then n + 1 else n }
    match leaves.find? (fun (l : Leaf) => !l.held) with
    | none =>
      note { t with held := t.held + 1 } fun _ =>
        outcome "held" (("parts", parts leaves) :: shown ((leaves.find? (·.sides () != "")).getD first))
    | some l =>
      let size := (Json.arr input).compress.length
      let smaller := t.counterexample.all fun (n, _) => size < n
      let found := Json.mkObj (("input", .arr input) :: shown l)
      note { t with failed := t.failed + 1, counterexample := if smaller then some (size, found) else t.counterexample }
        fun _ => outcome "failed" (shown l)

/-- How many inputs are done, and what they came to. -/
private abbrev Progress := Nat × Tally

/-- Runs on its own thread, so the main thread can end the process when one theorem takes too long. -/
private def tally (c : Compiled) (r : Request) (progress : IO.Ref Progress) : IO Unit := do
  for input in r.inputs do
    let (done, t) ← progress.get
    let t := step c r.each input t
    progress.set (done + 1, t)

private def limitMs : Nat := 20000

/-- Past the time limit this ends the process, with a line that also holds what `partly` makes of the number of inputs
done and their tally: a counterexample found before the slow input still counts. -/
def evaluate (label : List (String × Json)) (c : Compiled) (r : Request) (partly : Nat → Tally → IO (List (String × Json))) :
    IO Tally := do
  let progress ← IO.mkRef ((0, { notMet := .replicate c.hypotheses.size 0, reached := .replicate c.leaves.size 0 }) : Progress)
  let task ← IO.asTask (prio := .dedicated) (tally c r progress)
  let start ← IO.monoMsNow
  while !(← IO.hasFinished task) do
    if (← IO.monoMsNow) - start > limitMs then
      let (done, t) ← progress.get
      let input := r.inputs[done]?.getD #[]
      emit (label ++ [("theorem", .str r.name.toString), ("status", .str "timeout"), ("input", .arr input)] ++ (← partly done t))
      IO.Process.exit 3
    IO.sleep 1
  IO.ofExcept task.get
  return (← progress.get).2

private def counts (c : Compiled) (inputs : Nat) (t : Tally) : List (String × Json) :=
  [("inputs", toJson inputs), ("held", toJson t.held), ("failed", toJson t.failed), ("noPremise", toJson t.noPremise),
    ("invalid", toJson t.invalid),
    ("hypotheses", .arr ((c.hypotheses.zip t.notMet).map fun (h, n) => Json.mkObj [("text", .str h), ("firstUnmet", toJson n)])),
    ("conjuncts", .arr ((c.leaves.zip t.reached).map fun (h, n) => Json.mkObj [("text", .str h), ("reached", toJson n)]))]
    ++ t.counterexample.toList.map (fun (_, j) => ("counterexample", j)) ++ t.firstInvalid.toList.map (("firstInvalid", .str ·))

unsafe def compileTheorem (env : Environment) (index : Nat) (name : Name) : IO (Except String Compiled) := do
  let some info := env.find? name | throw (.userError s!"no theorem has the name {name}")
  try return .ok (← inMeta env (compile (.mkSimple s!"_propertyRun{index}") info.type))
  catch e => return .error e.toString

/-- One line of a `run`. `tested` means that at least one input reached the conclusion. -/
unsafe def runTheorem (env : Environment) (index : Nat) (name : Name) (r : Request) : IO (List (String × Json)) := do
  let label := ("theorem", Json.str r.name.toString)
  let t0 ← IO.monoNanosNow
  match ← compileTheorem env index name with
  | .error e => return [label, ("status", .str "untestable"), ("reason", .str e)]
  | .ok c =>
    let t1 ← IO.monoNanosNow
    let t ← evaluate [] c r fun done t => pure (counts c done t)
    let t2 ← IO.monoNanosNow
    return [label, ("status", .str (if t.held + t.failed == 0 then "untested" else "tested"))] ++ counts c r.inputs.size t
      ++ [("derivedInstances", toJson c.derived), ("compileUs", toJson ((t1 - t0) / 1000)), ("runUs", toJson ((t2 - t1) / 1000))]
      ++ (if r.each then [("cases", .arr t.cases)] else [])

end PropertyRun
