import Translate.Render

/-! `lake exe translate <ast.json> <Module.Name> <outDir>` writes `<outDir>/P.lean` and
`<outDir>/P/Equiv.lean`, where `P` is the module name with `.` replaced by `/`. -/

open Translate

def main (args : List String) : IO UInt32 := do
  match args with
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
    IO.eprintln "usage: translate <ast.json> <Module.Name> <outDir>"
    return 2
