import StatementCheck.Check

/-!
`check-statements (<ast.json> <Module.Name>)+`: checks every equivalence theorem in each `<Module.Name>.Equiv`
against its AST and prints one line of JSON verdicts per module, in the order given. A module that cannot be loaded,
imported or checked prints no line, only an error naming it, and the others are still checked. Exit 0 when every
function of every module is proven, 1 when one is not, 2 on a usage error or when a module printed no line.
-/

open Lean

private def quote (s : String) : String := (Json.str s).compress

/-- Rendered by hand because `Json` objects sort their keys and the output keeps the documented order. -/
private def render (moduleName : String) (verdicts : List StatementCheck.Verdict) : String :=
  let function (v : StatementCheck.Verdict) :=
    let reasons := ",".intercalate (v.reasons.map quote)
    "{\"name\":" ++ quote v.name ++ ",\"status\":" ++ quote v.status ++ ",\"reasons\":[" ++ reasons ++ "]}"
  let functions := ",".intercalate (verdicts.map function)
  "{\"module\":" ++ quote moduleName ++ ",\"functions\":[" ++ functions ++ "]}"

private def check (session : StatementCheck.Session) (astPath moduleName : String) : IO (List StatementCheck.Verdict) := do
  let ast ← Ast.Module.load astPath
  let ns := moduleName.toName
  let env ← session.importModule (ns ++ `Equiv)
  let context : Core.Context := { fileName := "<check-statements>", fileMap := default }
  let (verdicts, _) ← (StatementCheck.checkModuleWith session.replayer ast { defs := ns, theorems := ns }).toIO context { env }
  return verdicts

private def pairs : List String → Option (List (String × String))
  | [] => some []
  | astPath :: moduleName :: rest => (pairs rest).map ((astPath, moduleName) :: ·)
  | [_] => none

def StatementCheck.main (args : List String) : IO UInt32 := do
  let some targets@(_ :: _) := pairs args
    | IO.eprintln "usage: check-statements (<ast.json> <Module.Name>)+"
      return 2
  try
    initSearchPath (← findSysroot)
    let session ← StatementCheck.Session.start
    let mut code := 0
    for (astPath, moduleName) in targets do
      try
        let verdicts ← check session astPath moduleName
        IO.println (render moduleName verdicts)
        unless verdicts.all (·.status == "proven") do code := max code 1
      catch e =>
        IO.eprintln s!"check-statements: {moduleName}: {e}"
        code := 2
    return code
  catch e =>
    IO.eprintln s!"check-statements: {e}"
    return 2
