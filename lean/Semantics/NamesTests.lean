import Lean
import Semantics

/-! Fails the build unless the frontend's reserved lists equal the identifiers the `Semantics` modules declare, which a
user declaration would clash with under `open Semantics`, and Lean's tokens, which no declaration can have as a name. -/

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

/-- A name the frontend accepts: letters and digits joined by single underscores. -/
private def isSubsetName (s : String) : Bool :=
  isIdentifier s && s.toList.all (·.toNat < 128) && (s.splitOn "_").all (!·.isEmpty)

private def namesIn (file : String) : IO (Array String) := do
  let path := s!"../packages/frontend/src/{file}"
  let text ← try IO.FS.readFile path catch e => throw (IO.userError s!"{path}: {e}")
  match Json.parse text >>= fromJson? with
  | .ok names => pure names
  | .error message => throw (IO.userError s!"{path}: {message}")

#eval show MetaM Unit from do
  let sources := declaredNames (← getEnv)
  if sources.isEmpty then throwError "no constant is declared in a Semantics module: the module filter is wrong"
  let declared := sources.keys.toArray.qsort (· < ·)
  let reserved ← namesIn "semantics-names.json"
  let unreserved := declared.filter (!reserved.contains ·) |>.map fun s => s!"{s} ({sources.getD s .anonymous})"
  let undeclared := reserved.filter (!declared.contains ·)
  unless unreserved.isEmpty && undeclared.isEmpty do
    throwError "semantics-names.json differs from the Semantics modules: missing from the JSON {unreserved}, missing from Lean {undeclared}"
  unless declared == reserved do
    throwError "semantics-names.json is not sorted and free of duplicates: expected {declared}"

-- A token cannot be an identifier anywhere, so a declaration with its name does not parse.
#eval show MetaM Unit from do
  let tokens := (Parser.getTokenTable (← getEnv)).values.filter isSubsetName |>.qsort (· < ·)
  unless tokens.contains "theorem" do throwError "the token table has no `theorem`: it was read wrong"
  unless tokens == (← namesIn "lean-tokens.json") do
    throwError "lean-tokens.json differs from Lean's token table: expected {tokens}"

end Semantics.NamesTests
