import Ast.Json
import Golden.Purchase

namespace Ast.Tests

open Ast

private def check (label : String) (ok : Bool) : IO Unit :=
  unless ok do throw (IO.userError s!"Ast.Tests: {label}")

-- `FunDecl` has no `Repr`, so its fields are compared through the tuple's.
private def shape (d : Semantics.FunDecl) : String :=
  toString (repr (d.name, d.params, d.body))

private def withBody (body : String) : String :=
  "{\"version\": 1, \"source\": \"x.ts\", \"types\": [], \"functions\": [" ++
    "{\"name\": \"f\", \"params\": [], \"result\": {\"kind\": \"int\"}, \"body\": " ++ body ++ "}]}"

private def expectError (json : String) (message : String) : IO Unit :=
  match Lean.Json.parse json >>= Module.fromJson? with
  | .ok _ => throw (IO.userError s!"Ast.Tests: expected error {message}, got a module")
  | .error e => check s!"expected error {message}, got {e}" (e == message)

#eval show IO Unit from do
  let m ← Module.load "Golden/Purchase.ast.json"
  check "version" (m.version == 1)
  check "source" (m.source == "examples/golden/src/purchase.theorem.ts")
  let types := m.types.map fun t => (t.name, t.fields.map fun f => (f.name, f.type))
  check "types" (types == [
    ("Limits", [("autoApprove", .int), ("hard", .int)]),
    ("Totals", [("approved", .int), ("escalated", .int), ("rejected", .int)]),
    ("Request", [("id", .int), ("amount", .int)])])
  match m.functions with
  | [request, month] =>
    check "decideRequest" (shape request.toFunDecl == shape Golden.Purchase.decideRequest_ast)
    check "decideMonth" (shape month.toFunDecl == shape Golden.Purchase.decideMonth_ast)
    check "decideMonth requests type"
      (month.params.map (·.type) == [.record "Limits", .record "Totals", .array (.record "Request")])
  | fs => throw (IO.userError s!"Ast.Tests: expected 2 functions, got {fs.length}")

#eval show IO Unit from do
  expectError "{\"version\": 2, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 2"
  expectError (withBody "{\"kind\": \"while\"}") "unknown expression kind \"while\""
  expectError (withBody "{\"kind\": \"int\", \"value\": \"007\"}") "non-canonical integer \"007\""
  expectError (withBody "{\"kind\": \"int\", \"value\": \"-0\"}") "non-canonical integer \"-0\""
  expectError
    (withBody "{\"kind\": \"bin\", \"op\": \"lt\", \"left\": {\"kind\": \"var\", \"name\": \"a\"}, \"right\": {\"kind\": \"var\", \"name\": \"b\"}}")
    "unknown operator \"lt\" for bin"

#eval show IO Unit from do
  match Lean.Json.parse (withBody "{\"kind\": \"int\", \"value\": \"-120\"}") >>= Module.fromJson? with
  | .ok { functions := [f], .. } => check "negative int" (shape f.toFunDecl == shape ⟨"f", [], .int (-120)⟩)
  | _ => throw (IO.userError "Ast.Tests: -120 did not decode")

end Ast.Tests
