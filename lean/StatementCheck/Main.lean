import StatementCheck.Check

/-!
`check-statements <ast.json> <Module.Name>`: checks every equivalence theorem in `<Module.Name>.Equiv`
against the AST and prints the verdicts as one line of JSON. Exit 0 when every function is proven,
1 otherwise, 2 on a usage, load, import or check error.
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

private unsafe def check (astPath moduleName : String) : IO (List StatementCheck.Verdict) := do
  let ast ← Ast.Module.load astPath
  let ns := moduleName.toName
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let env ← importModules #[{ module := ns ++ `Equiv }] {}
  let context : Core.Context := { fileName := "<check-statements>", fileMap := default }
  let (verdicts, _) ← (StatementCheck.checkModule ast ns ns).toIO context { env }
  return verdicts

unsafe def main (args : List String) : IO UInt32 := do
  let [astPath, moduleName] := args
    | IO.eprintln "usage: check-statements <ast.json> <Module.Name>"
      return 2
  try
    let verdicts ← check astPath moduleName
    IO.println (render moduleName verdicts)
    return if verdicts.all (·.status == "proven") then 0 else 1
  catch e =>
    IO.eprintln s!"check-statements: {e}"
    return 2
