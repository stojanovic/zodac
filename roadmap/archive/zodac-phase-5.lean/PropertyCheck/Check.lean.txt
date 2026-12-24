import PropertyCheck.Print
import Ast.Json

/-! Checks and describes the theorems of property files, any number of files in one process. -/

open Lean

namespace PropertyCheck

/-- A theorem of one file. A `reason` says why it is not proven; `description` is `none` when there is no theorem. -/
structure Checked where
  /-- As the caller wrote it. -/
  name : String
  reasons : List String
  description : Option Description := none

structure CheckedFile where
  env : Environment
  theorems : List Checked

private def checkTheorem (session : StatementCheck.Session) (scope : Scope) (name : String) : IO Checked := do
  let thm := name.toName
  unless scope.env.find? thm matches some (.thmInfo _) do
    return { name, reasons := [if scope.env.contains thm then "not a theorem" else "missing theorem"] }
  let context : Core.Context := { fileName := "<check-properties>", fileMap := default, maxHeartbeats := 0 }
  let act : MetaM Checked := do
    let unapproved := session.replayer.unapprovedAxioms scope.env thm
    let axioms := if unapproved.isEmpty then [] else [s!"unapproved axioms: {", ".intercalate (unapproved.map toString)}"]
    let kernel := if ← session.replayer.proves scope.env thm then [] else ["proof does not pass the kernel"]
    return { name, reasons := axioms ++ kernel, description := ← describe scope thm }
  return (← act.toIO context { env := scope.env }).1

/-- `generated` gives each AST function's constant and the module it must be declared in. The module is loaded without
environment extensions, and starting from the session's toolchain. -/
def checkFile (session : StatementCheck.Session) (generated : Std.HashMap Name Name) (module : Name) (theorems : List String) :
    IO CheckedFile := do
  let env ← session.importModule module
  return { env, theorems := ← theorems.mapM (checkTheorem session { env, replayer := session.replayer, generated }) }

/-- The toolchain with its notation, for printing only. Filling its extensions runs the toolchain's own initializers. -/
unsafe def printingToolchain : IO Environment := do
  enableInitializersExecution
  StatementCheck.withToolchainPath (importModules (loadExts := true) StatementCheck.toolchainImports {})

end PropertyCheck
