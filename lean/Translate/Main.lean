import Translate.Render

/-! `lake exe translate <ast.json> <Module.Name> <outDir>` writes `<outDir>/P.lean` and
`<outDir>/P/Equiv.lean`, where `P` is the module name with `.` replaced by `/`.

`lake exe translate --json (<ast.json> <Module.Name>)+` writes nothing. It prints one line of JSON per module: the text
of both files, and each function's definition and statement. -/

open Translate Lean

private def rendered (astPath moduleName : String) : IO Json := do
  let m ← Ast.Module.load astPath
  let functions ← IO.ofExcept (functionTexts m)
  return Json.mkObj [("module", moduleName), ("definitions", renderDefs m moduleName), ("equivalence", renderEquiv m moduleName),
    ("functions", .arr (functions.map fun f =>
      Json.mkObj [("name", f.name), ("definition", f.definition), ("statement", f.statement)]).toArray)]

private def printAll : List String → IO UInt32
  | [] => return 0
  | astPath :: moduleName :: rest => do
    IO.println (← rendered astPath moduleName).compress
    printAll rest
  | [_] => do
    IO.eprintln "usage: translate --json (<ast.json> <Module.Name>)+"
    return 2

def main (args : List String) : IO UInt32 := do
  match args with
  | "--json" :: targets@(_ :: _) =>
    try printAll targets
    catch e =>
      IO.eprintln e
      return 1
  | [astPath, moduleName, outDir] =>
    try
      let m ← Ast.Module.load astPath
      let base := System.FilePath.mk outDir / Translate.modulePath moduleName
      IO.FS.createDirAll base
      IO.FS.writeFile (base.addExtension "lean") (renderDefs m moduleName)
      IO.FS.writeFile (base / "Equiv.lean") (renderEquiv m moduleName)
      return 0
    catch e =>
      IO.eprintln e
      return 1
  | _ =>
    IO.eprintln "usage: translate <ast.json> <Module.Name> <outDir>, or translate --json (<ast.json> <Module.Name>)+"
    return 2
