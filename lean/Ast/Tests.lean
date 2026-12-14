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
  "{\"version\": 2, \"source\": \"x.ts\", \"types\": [], \"functions\": [" ++
    "{\"name\": \"f\", \"params\": [], \"result\": {\"kind\": \"int\"}, \"body\": " ++ body ++ "}]}"

private def expectError (json : String) (message : String) : IO Unit :=
  match Lean.Json.parse json >>= Module.fromJson? with
  | .ok _ => throw (IO.userError s!"Ast.Tests: expected error {message}, got a module")
  | .error e => check s!"expected error {message}, got {e}" (e == message)

#eval show IO Unit from do
  let m ← Module.load "Golden/Purchase.ast.json"
  check "version" (m.version == 2)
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
    check "decideRequest typed lets"
      (request.body matches .let_ "committed" .int _ (.let_ "after" .int _ _))
    check "decideRequest record types"
      (request.body matches .let_ _ _ _ (.let_ _ _ _
        (.ite _ (.record "Totals" _) (.ite _ (.record "Totals" _) (.record "Totals" _)))))
  | fs => throw (IO.userError s!"Ast.Tests: expected 2 functions, got {fs.length}")

private def int1 := "{\"kind\": \"int\", \"value\": \"1\"}"

#eval show IO Unit from do
  expectError "{\"version\": 1, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 1"
  expectError "{\"version\": 3, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 3"
  expectError (withBody "{\"kind\": \"while\"}") "unknown expression kind \"while\""
  expectError (withBody "{\"kind\": \"int\", \"value\": \"007\"}") "non-canonical integer \"007\""
  expectError (withBody "{\"kind\": \"int\", \"value\": \"-0\"}") "non-canonical integer \"-0\""
  expectError
    (withBody "{\"kind\": \"bin\", \"op\": \"lt\", \"left\": {\"kind\": \"var\", \"name\": \"a\"}, \"right\": {\"kind\": \"var\", \"name\": \"b\"}}")
    "unknown operator \"lt\" for bin"
  -- A version 1 `let` or `record`, without its `type`, is rejected rather than read untyped.
  expectError (withBody s!"\{\"kind\": \"let\", \"name\": \"y\", \"value\": {int1}, \"body\": {int1}}")
    "property not found: type"
  expectError (withBody s!"\{\"kind\": \"let\", \"name\": \"y\", \"type\": \{\"kind\": \"bool\"}, \"value\": {int1}, \"body\": {int1}}")
    "unknown type kind \"bool\""
  expectError (withBody "{\"kind\": \"record\", \"fields\": []}") "property not found: type"
  expectError (withBody "{\"kind\": \"record\", \"type\": {\"kind\": \"int\"}, \"fields\": []}")
    "String expected"

#eval show IO Unit from do
  match Lean.Json.parse (withBody "{\"kind\": \"int\", \"value\": \"-120\"}") >>= Module.fromJson? with
  | .ok { functions := [f], .. } => check "negative int" (shape f.toFunDecl == shape ⟨"f", [], .int (-120)⟩)
  | _ => throw (IO.userError "Ast.Tests: -120 did not decode")

-- Erasing drops only the two annotations: names, operators, order and nesting all survive.
#eval show IO Unit from do
  let typed : Expr := .let_ "r" (.record "R") (.record "R" [("x", .int (-1)), ("y", .var "a")])
    (.foldl (.var "xs") (.field (.var "r") "x") "acc" "i"
      (.ite (.bin .lt (.var "acc") (.var "i")) (.call "g" [.var "acc", .int 0]) (.var "i")))
  let erased : Semantics.Expr := .let_ "r" (.record [("x", .int (-1)), ("y", .var "a")])
    (.foldl (.var "xs") (.field (.var "r") "x") "acc" "i"
      (.ite (.bin .lt (.var "acc") (.var "i")) (.call "g" [.var "acc", .int 0]) (.var "i")))
  check "erase" (toString (repr typed.erase) == toString (repr erased))

end Ast.Tests
