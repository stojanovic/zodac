import PropertyCheck.Check

/-!
`check-properties <request.json>`: checks, freezes and prints the theorems of property files.

Request: `{"files": [{"module": M, "theorems": [names], "print": bool}], "generated": [{"module": G, "ast": path}]}`.
A theorem name is a full name. `generated` lists every module whose functions may be named without their content.

Prints one line of JSON per file, in order: `{"module": M, "lean": version, "theorems": [{"name", "reasons", "freeze",
"statement", "items", "assumes", "print", "notes"}]}`. `freeze` is the text to hash. `reasons` is empty when the theorem
exists, the kernel accepts its proof and it uses approved axioms only; without a theorem there is nothing after it.
`assumes` holds the content of each generated function the statement assumes. `print` and `notes` are there when asked
for and `reasons` is empty. Comparing any of it with what was approved is the caller's part.

A file that cannot be loaded or described prints `{"module": M, "error": text}`, and the others are still checked. Exit 0
when every `reasons` is empty, 1 when one is not, 2 on a usage error or when a line holds an error.
-/

open Lean

namespace PropertyCheck

structure GeneratedModule where
  module : String
  ast : String
  deriving FromJson

structure FileRequest where
  module : String
  theorems : List String
  print : Bool
  deriving FromJson

structure Request where
  files : List FileRequest
  generated : List GeneratedModule
  deriving FromJson

private def generatedFunctions (modules : List GeneratedModule) : IO (Std.HashMap Name Name) := do
  let mut known : Std.HashMap Name Name := {}
  for g in modules do
    let m := g.module.toName
    for f in (← Ast.Module.load g.ast).functions do
      known := known.insert (.str m f.name) m
  return known

private def attempt (act : IO α) : IO (Except String α) := do
  try return .ok (← act) catch e => return .error (toString e)

/-- `printer` makes one from the file's environment, and is there when the file is to be printed. -/
private def fileJson (printer : Option (Environment → Printer)) (file : CheckedFile) : IO (List (String × Json)) := do
  let theorems ← file.theorems.zipIdx.mapM fun (t, i) => do
    let some d := t.description | return Json.mkObj [("name", t.name), ("reasons", toJson t.reasons)]
    let fields : List (String × Json) := [("name", t.name), ("reasons", toJson t.reasons), ("freeze", d.text), ("statement", d.statement),
      ("items", .arr (d.items.map fun i => .mkObj [("kind", i.kind), ("name", toString i.name), ("text", i.text)])),
      ("assumes", .arr (d.assumed.map fun (n, text) => .mkObj [("name", toString n), ("text", text)]))]
    let some printer := printer | return .mkObj fields
    unless t.reasons.isEmpty do return .mkObj fields
    -- A property that cannot be shown cannot be approved either, and says nothing of the others.
    let (text, notes) ← try printProperty (printer file.env) d t.name.toName s!"property_{i + 1}"
      catch e => pure ("", #[s!"it cannot be printed: {e}"])
    return .mkObj (fields ++ [("print", .str text), ("notes", toJson notes)])
  return [("lean", Lean.versionString), ("theorems", .arr theorems.toArray)]

private unsafe def run (request : Request) : IO UInt32 := do
  if request.files.isEmpty then throw (.userError "the request lists no files, so there is nothing to check")
  let generated ← generatedFunctions request.generated
  let session ← StatementCheck.Session.start
  let checked ← request.files.mapM fun f => do
    return (f, ← attempt (checkFile session generated f.module.toName f.theorems))
  -- Every verdict and every text to hash exists before the first extension is filled or initializer run.
  let printing ← if request.files.any (·.print) then some <$> printingToolchain else pure none
  let printer := printing.map fun toolchain env =>
    { toolchain, replayer := session.replayer, env, generated := request.generated.map (·.module.toName) : Printer }
  let mut code : UInt32 := 0
  for (f, result) in checked do
    let described ← attempt do
      let file ← IO.ofExcept result
      return (← fileJson (if f.print then printer else none) file, file.theorems.all (·.reasons.isEmpty))
    let (fields, fileCode) : List (String × Json) × UInt32 := match described with
      | .ok (fields, true) => (fields, 0)
      | .ok (fields, false) => (fields, 1)
      | .error e => ([("error", .str e)], 2)
    IO.println (Json.mkObj (("module", .str f.module) :: fields)).compress
    code := max code fileCode
  return code

end PropertyCheck

unsafe def PropertyCheck.main (args : List String) : IO UInt32 := do
  let [path] := args
    | IO.eprintln "usage: check-properties <request.json>"
      return 2
  try
    initSearchPath (← findSysroot)
    let request ← IO.ofExcept (Json.parse (← IO.FS.readFile path) >>= fromJson?)
    PropertyCheck.run request
  catch e =>
    IO.eprintln s!"check-properties: {e}"
    return 2
