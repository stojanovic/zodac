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
  check "true" (rendersTo (.bool true) "true")
  check "string" (rendersTo (.str "a") "\"a\"")
  check "null" (rendersTo .null "null")
  check "nested bool" (rendersTo (.array [.int 1, .bool false]) "[{\"$bigint\":\"1\"},false]")
  check "string with a quote" (roundTrips "\"a\\\"b\"" "\"a\\\"b\"")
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
  check "surrogate pair decodes to one scalar"
    (match parse "\"\\ud83d\\ude00\"" with
      | .ok (.str s) => s == "😀"
      | _ => false)
  check "escaped backslash before ud800 decodes to text"
    (match parse "\"\\\\ud800\"" with
      | .ok (.str s) => s == "\\ud800"
      | _ => false)

-- A function value crosses by name alone: `{"$fn": name}` is a closure that captured nothing.
#eval show IO Unit from do
  check "closure renders" (rendersTo (.closure "double" []) "{\"$fn\":\"double\"}")
  check "nested closure renders"
    (rendersTo (.record [("g", .closure "g" []), ("a", .null)]) "{\"a\":null,\"g\":{\"$fn\":\"g\"}}")
  check "closure with captures renders" (rejectsRender (.closure "addN" [.int 1]))
  check "closure with a closure capture renders" (rejectsRender (.closure "f" [.closure "g" []]))
  check "closure with an empty name renders" (rejectsRender (.closure "" []))
  check "closure inside an array with captures renders" (rejectsRender (.array [.int 1, .closure "f" [.null]]))
  check "$fn parses to a closure"
    (match parse "{\"$fn\":\"double\"}" with
      | .ok (.closure "double" []) => true
      | _ => false)
  check "$fn names the tag, not the value"
    (match parse "{\"$fn\":\"$bigint\"}" with
      | .ok (.closure "$bigint" []) => true
      | _ => false)
  check "nested $fn parses to a closure"
    (match parse "[{\"x\":{\"$fn\":\"f\"}}]" with
      | .ok (.array [.record [("x", .closure "f" [])]]) => true
      | _ => false)

#eval show IO Unit from do
  for s in ["{\"$fn\":1}", "{\"$fn\":\"\"}", "{\"$fn\":null}", "{\"$fn\":[\"f\"]}", "{\"$fn\":{\"$fn\":\"f\"}}",
      "{\"$fn\":\"f\",\"g\":null}", "{\"g\":null,\"$fn\":\"f\"}", "{\"$bigint\":\"1\",\"$fn\":\"f\"}"] do
    check s!"{s} parsed" (rejectsParse s)

#eval show IO Unit from do
  for s in ["{\"$bigint\":\"+5\"}", "{\"$bigint\":\"-\"}", "{\"$bigint\":\"1e3\"}", "{\"$bigint\":\" 1\"}",
      "{\"$bigint\":\"-007\"}", "{\"1a\":{\"$bigint\":\"1\"}}", "{\"\":{\"$bigint\":\"1\"}}",
      "{\"é\":{\"$bigint\":\"1\"}}", "[{\"$bigint\":\"1\"},1]", "{\"x\":{\"$bigint\":null}}", "{\"x\":",
      "{\"$bigint\":true}", "[true,null,\"a\",0]", "{\"ok\":true,\"value\":1.5}"] do
    check s!"{s} parsed" (rejectsParse s)

end Codec.Tests
