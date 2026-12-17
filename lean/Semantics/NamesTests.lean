import Lean
import Semantics

/-! Fails the build unless the identifiers the `Semantics` modules declare equal the frontend's reserved list:
a user declaration with one of these names would clash with it under `open Semantics`. -/

namespace Semantics.NamesTests

open Lean Meta

/-- The first component after `Semantics.`, or the root name of a constant declared outside the namespace. -/
private def clashName (n : Name) : String :=
  match n.components with
  | root :: next :: _ => (if root == `Semantics then next else root).toString (escape := false)
  | [root] => root.toString (escape := false)
  | [] => ""

/-- Syntax kinds such as `tacticTranslation_equiv[_]` are constants too, but no user name can equal one. -/
private def isIdentifier (s : String) : Bool :=
  match s.toList with
  | c :: rest => (c.isAlpha || c == '_') && rest.all fun c => c.isAlphanum || c == '_'
  | [] => false

/-- Each reserved name, with one constant that reserves it. -/
private def declaredNames (env : Environment) : Std.HashMap String Name := Id.run do
  let mut names : Std.HashMap String Name := {}
  for (m, data) in env.header.moduleNames.zip env.header.moduleData do
    unless (`Semantics).isPrefixOf m do continue
    for n in data.constNames do
      let name := clashName n
      -- `isInternalDetail`, not `isInternal`: a `simp` here realizes equation lemmas such as `List.lookup.eq_1`.
      unless n.isInternalDetail || isPrivateName n || !isIdentifier name do
        names := names.insertIfNew name n
  return names

private def reservedNames : IO (Array String) := do
  let path := "../packages/frontend/src/semantics-names.json"
  let text ← try IO.FS.readFile path catch e => throw (IO.userError s!"{path}: {e}")
  match Json.parse text >>= fromJson? with
  | .ok names => pure names
  | .error message => throw (IO.userError s!"{path}: {message}")

#eval show MetaM Unit from do
  let sources := declaredNames (← getEnv)
  if sources.isEmpty then throwError "no constant is declared in a Semantics module: the module filter is wrong"
  let declared := sources.keys.toArray.qsort (· < ·)
  let reserved ← reservedNames
  let unreserved := declared.filter (!reserved.contains ·) |>.map fun s => s!"{s} ({sources.getD s .anonymous})"
  let undeclared := reserved.filter (!declared.contains ·)
  unless unreserved.isEmpty && undeclared.isEmpty do
    throwError "semantics-names.json differs from the Semantics modules: missing from the JSON {unreserved}, missing from Lean {undeclared}"
  unless declared == reserved do
    throwError "semantics-names.json is not sorted and free of duplicates: expected {declared}"

end Semantics.NamesTests
