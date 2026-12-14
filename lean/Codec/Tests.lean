import Codec.Value

namespace Codec.Tests

open Semantics (Value)

private def check (label : String) (ok : Bool) : IO Unit :=
  unless ok do throw (IO.userError s!"Codec.Tests: {label}")

private def rendersTo (v : Value) (expected : String) : Bool :=
  match render v with
  | .ok s => s == expected
  | .error _ => false

private def rejectsRender (v : Value) : Bool :=
  match render v with
  | .ok _ => false
  | .error _ => true

private def rejectsParse (s : String) : Bool :=
  match parse s with
  | .ok _ => false
  | .error _ => true

private def roundTrips (input canonical : String) : Bool :=
  match parse input >>= render, parse canonical >>= render with
  | .ok a, .ok b => a == canonical && b == canonical
  | _, _ => false

private def vectors (key : String) : IO (Array Lean.Json) := do
  let path := "../packages/codec/tests/vectors.json"
  let text ← try IO.FS.readFile path catch e => throw (IO.userError s!"{path}: {e}")
  match Lean.Json.parse text >>= (·.getObjVal? key) >>= Lean.Json.getArr? with
  | .ok vs => pure vs
  | .error message => throw (IO.userError s!"{path}: {message}")

private def field (j : Lean.Json) (key : String) : IO String :=
  match j.getObjValAs? String key with
  | .ok s => pure s
  | .error message => throw (IO.userError s!"Codec.Tests: {message}")

#eval show IO Unit from do
  let valid ← vectors "valid"
  check "no valid vectors" (!valid.isEmpty)
  for v in valid do
    let input ← field v "input"
    check s!"valid vector {input}" (roundTrips input (← field v "canonical"))

#eval show IO Unit from do
  let invalid ← vectors "invalid"
  check "no invalid vectors" (!invalid.isEmpty)
  for v in invalid do
    let input ← field v "input"
    check s!"invalid vector {input} parsed" (rejectsParse input)

#eval show IO Unit from do
  check "bool renders" (rejectsRender (.bool true))
  check "nested bool renders" (rejectsRender (.array [.int 1, .bool false]))
  check "sorted keys"
    (rendersTo (.record [("b", .int 1), ("a", .int 2)]) "{\"a\":{\"$bigint\":\"2\"},\"b\":{\"$bigint\":\"1\"}}")
  check "duplicate field renders" (rejectsRender (.record [("a", .int 1), ("a", .int 2)]))
  check "$bigint field renders" (rejectsRender (.record [("$bigint", .int 1)]))
  check "empty field name renders" (rejectsRender (.record [("", .int 1)]))
  check "digit-first field name renders" (rejectsRender (.record [("1a", .int 1)]))
  check "negative" (rendersTo (.int (-15000)) "{\"$bigint\":\"-15000\"}")
  check "zero" (rendersTo (.int 0) "{\"$bigint\":\"0\"}")
  check "array order" (rendersTo (.array [.int 2, .int 1]) "[{\"$bigint\":\"2\"},{\"$bigint\":\"1\"}]")
  check "identifier key" (roundTrips "{\"_a1\":{\"$bigint\":\"1\"}}" "{\"_a1\":{\"$bigint\":\"1\"}}")
  check "nested" (roundTrips "[[],{\"x\":[{}]}]" "[[],{\"x\":[{}]}]")

#eval show IO Unit from do
  for s in ["{\"$bigint\":\"+5\"}", "{\"$bigint\":\"-\"}", "{\"$bigint\":\"1e3\"}", "{\"$bigint\":\" 1\"}",
      "{\"$bigint\":\"-007\"}", "{\"1a\":{\"$bigint\":\"1\"}}", "{\"\":{\"$bigint\":\"1\"}}",
      "{\"é\":{\"$bigint\":\"1\"}}", "[{\"$bigint\":\"1\"},true]", "{\"x\":{\"$bigint\":null}}", "{\"x\":"] do
    check s!"{s} parsed" (rejectsParse s)

end Codec.Tests
