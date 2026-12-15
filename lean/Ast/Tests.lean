import Ast.Json
import Golden.Purchase

namespace Ast.Tests

open Ast

private def check (label : String) (ok : Bool) : IO Unit :=
  unless ok do throw (IO.userError s!"Ast.Tests: {label}")

-- `FunDecl` has no `Repr`, so its fields are compared through the tuple's.
private def shape (d : Semantics.FunDecl) : String :=
  toString (repr (d.name, d.params, d.body))

private def same (a b : Semantics.Expr) : Bool :=
  toString (repr a) == toString (repr b)

private def moduleWith (types body : String) : String :=
  "{\"version\": 3, \"source\": \"x.ts\", \"types\": [" ++ types ++ "], \"functions\": [" ++
    "{\"name\": \"f\", \"params\": [], \"result\": {\"kind\": \"int\"}, \"body\": " ++ body ++ "}]}"

private def withBody (body : String) : String := moduleWith "" body

private def decode (json : String) : Except String Module :=
  Lean.Json.parse json >>= Module.fromJson?

private def expectError (json : String) (message : String) : IO Unit :=
  match decode json with
  | .ok _ => throw (IO.userError s!"Ast.Tests: expected error {message}, got a module")
  | .error e => check s!"expected error {message}, got {e}" (e == message)

private def onlyBody (json : String) : IO Semantics.Expr :=
  match decode json with
  | .ok { functions := [f], .. } => pure f.toFunDecl.body
  | .ok _ => throw (IO.userError "Ast.Tests: expected one function")
  | .error e => throw (IO.userError s!"Ast.Tests: did not decode: {e}")

#eval show IO Unit from do
  let m ← Module.load "Golden/Purchase.ast.json"
  check "version" (m.version == 3)
  check "source" (m.source == "examples/golden/src/purchase.theorem.ts")
  let types := m.types.map fun
    | .record name fields => some (name, fields.map fun f => (f.name, f.type))
    | _ => none
  check "types" (types == [
    some ("Limits", [("autoApprove", .int), ("hard", .int)]),
    some ("Totals", [("approved", .int), ("escalated", .int), ("rejected", .int)]),
    some ("Request", [("id", .int), ("amount", .int)])])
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

/-- Name, parameters and erased body of every function in `Golden/Decision.ast.json`. Each body is the
`body :=` term the translator must emit for it, so a reader change that alters an erased AST fails here. -/
private def decisionFunctions : List (String × List String × Semantics.Expr) := [
  ("cents", ["n"], .ite (.bin .gt (.var "n") (.int 0)) (.var "n") (.null)),
  ("validate", ["raw"], .let_ "amount" (.call "cents" [.field (.var "raw") "amount"]) (.ite (.bin .eq (.var "amount") (.null)) (.record [("ok", .bool false), ("error", .record [("kind", .str "nonPositiveAmount"), ("amount", .field (.var "raw") "amount")])]) (.record [("ok", .bool true), ("value", .record [("id", .field (.var "raw") "id"), ("amount", .var "amount"), ("waived", .field (.var "raw") "waived")])]))),
  ("decide", ["limits", "totals", "request"], .let_ "after" (.bin .add (.bin .add (.field (.var "totals") "approved") (.field (.var "totals") "escalated")) (.field (.var "request") "amount")) (.let_ "overAutoApprove" (.and (.bin .gt (.var "after") (.field (.var "limits") "autoApprove")) (.not (.field (.var "request") "waived"))) (.ite (.not (.var "overAutoApprove")) (.record [("kind", .str "approved"), ("amount", .field (.var "request") "amount")]) (.ite (.bin .le (.var "after") (.field (.var "limits") "hard")) (.record [("kind", .str "escalated"), ("amount", .field (.var "request") "amount")]) (.record [("kind", .str "rejected"), ("amount", .field (.var "request") "amount"), ("excess", .bin .sub (.var "after") (.field (.var "limits") "hard"))]))))),
  ("apply", ["totals", "decision"], .ite (.bin .eq (.field (.var "decision") "kind") (.str "approved")) (.record [("approved", .bin .add (.field (.var "totals") "approved") (.field (.var "decision") "amount")), ("escalated", .field (.var "totals") "escalated"), ("rejected", .field (.var "totals") "rejected")]) (.ite (.bin .eq (.field (.var "decision") "kind") (.str "escalated")) (.record [("approved", .field (.var "totals") "approved"), ("escalated", .bin .add (.field (.var "totals") "escalated") (.field (.var "decision") "amount")), ("rejected", .field (.var "totals") "rejected")]) (.record [("approved", .field (.var "totals") "approved"), ("escalated", .field (.var "totals") "escalated"), ("rejected", .bin .add (.field (.var "totals") "rejected") (.field (.var "decision") "amount"))]))),
  ("largestRejected", ["largest", "decision"], .ite (.bin .eq (.field (.var "decision") "kind") (.str "rejected")) (.let_ "current" (.ite (.bin .eq (.var "largest") (.null)) (.field (.var "decision") "amount") (.var "largest")) (.ite (.bin .gt (.field (.var "decision") "amount") (.var "current")) (.field (.var "decision") "amount") (.var "current"))) (.var "largest")),
  ("budgetUsedBasisPoints", ["limits", "totals"], .bin .div (.bin .mul (.bin .add (.field (.var "totals") "approved") (.field (.var "totals") "escalated")) (.int 10000)) (.field (.var "limits") "hard")),
  ("averageAmount", ["total", "count"], .ite (.bin .eq (.var "count") (.int 0)) (.record [("ok", .bool false), ("error", .record [("kind", .str "divisionByZero")])]) (.record [("ok", .bool true), ("value", .bin .div (.var "total") (.var "count"))])),
  ("requestAmount", ["result"], .ite (.field (.var "result") "ok") (.field (.field (.var "result") "value") "amount") (.int 0))]

#eval show IO Unit from do
  let m ← Module.load "Golden/Decision.ast.json"
  check "decision version" (m.version == 3)
  check "decision source" (m.source == "examples/golden/src/decision.theorem.ts")
  check "decision function names" (m.functions.map (·.name) == decisionFunctions.map (·.1))
  for (f, name, params, body) in m.functions.zip decisionFunctions do
    check s!"decision {name}" (shape f.toFunDecl == shape ⟨name, params, body⟩)
  check "decision results" (m.functions.map (·.result) == [
    .nullable (.brand "Cents"), .result (.record "Request") (.union "RequestError"), .union "Decision",
    .record "Totals", .nullable (.brand "Cents"), .int, .result .int (.library "DivisionByZero"), .int])
  check "decision type names" (m.types.map TypeDecl.name ==
    ["Cents", "RequestId", "Limits", "Totals", "RawRequest", "Request", "RequestError", "Decision"])
  match m.types with
  | [.brand _ .int (some ("n", cents)), .brand _ .int none, .record _ limits, _, _, .record _ request,
      .union _ "kind" [[_, _]], .union _ "kind" decision] =>
    check "Cents predicate" (same cents.erase (.bin .gt (.var "n") (.int 0)))
    check "Limits field types" (limits.map (·.type) == [.int, .library "NonZero"])
    check "Request field types" (request.map (·.type) == [.brand "RequestId", .brand "Cents", .bool])
    check "Decision variants" (decision.map (·.map fun f => (f.name, f.type)) == [
      [("kind", .literal (.str "approved")), ("amount", .brand "Cents")],
      [("kind", .literal (.str "escalated")), ("amount", .brand "Cents")],
      [("kind", .literal (.str "rejected")), ("amount", .brand "Cents"), ("excess", .int)]])
  | _ => throw (IO.userError "Ast.Tests: Decision types did not decode as declared")
  match m.functions.map (·.body) with
  | [_, validate, _, apply, _, _, _, _] =>
    check "validate typed tree" (validate matches .let_ "amount" (.nullable (.brand "Cents")) _ (.ifNull _ (.err _) (.ok _)))
    check "apply typed tree"
      (apply matches .match_ "decision" "Decision" "kind" [(.str "approved", _), (.str "escalated", _)] (some _))
  | _ => throw (IO.userError "Ast.Tests: expected 8 Decision functions")

private def int1 := "{\"kind\": \"int\", \"value\": \"1\"}"

private def flagUnion :=
  "{\"kind\": \"union\", \"name\": \"Flag\", \"tag\": \"on\", \"variants\": [" ++
    "{\"fields\": [{\"name\": \"on\", \"type\": {\"kind\": \"literal\", \"value\": true}}]}, " ++
    "{\"fields\": [{\"name\": \"on\", \"type\": {\"kind\": \"literal\", \"value\": false}}, " ++
    "{\"name\": \"n\", \"type\": {\"kind\": \"int\"}}]}]}"

private def matchFlag (arms default : String) : String :=
  "{\"kind\": \"match\", \"on\": \"x\", \"union\": \"Flag\", \"arms\": [" ++ arms ++ "], \"default\": " ++ default ++ "}"

private def letType (type : String) : String :=
  s!"\{\"kind\": \"let\", \"name\": \"y\", \"type\": {type}, \"value\": {int1}, \"body\": {int1}}"

#eval show IO Unit from do
  expectError "{\"version\": 1, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 1"
  expectError "{\"version\": 2, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 2"
  expectError (withBody "{\"kind\": \"while\"}") "unknown expression kind \"while\""
  expectError (withBody "{\"kind\": \"int\", \"value\": \"007\"}") "non-canonical integer \"007\""
  expectError (withBody "{\"kind\": \"int\", \"value\": \"-0\"}") "non-canonical integer \"-0\""
  expectError
    (withBody "{\"kind\": \"bin\", \"op\": \"lt\", \"left\": {\"kind\": \"var\", \"name\": \"a\"}, \"right\": {\"kind\": \"var\", \"name\": \"b\"}}")
    "unknown operator \"lt\" for bin"
  expectError (withBody s!"\{\"kind\": \"divide\", \"op\": \"add\", \"left\": {int1}, \"right\": {int1}}")
    "unknown operator \"add\" for divide"
  -- A version 1 `let` or `record`, without its `type`, is rejected rather than read untyped.
  expectError (withBody s!"\{\"kind\": \"let\", \"name\": \"y\", \"value\": {int1}, \"body\": {int1}}")
    "property not found: type"
  expectError (withBody (letType "{\"kind\": \"string\"}")) "unknown type kind \"string\""
  expectError (withBody (letType "{\"kind\": \"library\", \"name\": \"Money\"}")) "unknown library type \"Money\""
  expectError (withBody (letType "{\"kind\": \"nullable\", \"inner\": {\"kind\": \"nullable\", \"inner\": {\"kind\": \"int\"}}}"))
    "nullable type inside a nullable type"
  expectError (withBody (letType "{\"kind\": \"literal\", \"value\": 1}")) "tag 1 is not a string or a boolean"
  expectError (withBody "{\"kind\": \"record\", \"fields\": []}") "property not found: type"
  expectError (withBody "{\"kind\": \"record\", \"type\": {\"kind\": \"int\"}, \"fields\": []}")
    "String expected"
  expectError (withBody "{\"kind\": \"bool\", \"value\": \"true\"}") "Bool expected"
  -- A version 2 type declaration has no `kind`.
  expectError (moduleWith "{\"name\": \"R\", \"fields\": []}" int1) "property not found: kind"
  expectError (moduleWith "{\"kind\": \"enum\", \"name\": \"E\"}" int1) "unknown type declaration kind \"enum\""
  expectError (withBody (matchFlag s!"\{\"tag\": true, \"body\": {int1}}" "null"))
    "match on \"x\": \"Flag\" is not a union declared before it"
  expectError (moduleWith "{\"kind\": \"record\", \"name\": \"Flag\", \"fields\": []}" (matchFlag s!"\{\"tag\": true, \"body\": {int1}}" "null"))
    "match on \"x\": \"Flag\" is not a union declared before it"
  expectError (moduleWith flagUnion (matchFlag "" "null")) "match on \"x\" has no arms and no default"
  expectError (moduleWith flagUnion (matchFlag s!"\{\"tag\": 1, \"body\": {int1}}" "null"))
    "tag 1 is not a string or a boolean"
  expectError
    (moduleWith flagUnion s!"\{\"kind\": \"match\", \"on\": \"x\", \"union\": \"Flag\", \"arms\": [\{\"tag\": true, \"body\": {int1}}]}")
    "property not found: default"

#eval show IO Unit from do
  let body ← onlyBody (withBody "{\"kind\": \"int\", \"value\": \"-120\"}")
  check "negative int" (same body (.int (-120)))

-- A boolean tag is compared as `.bool`, the tag field comes from the union, and with no default the last arm is untested.
#eval show IO Unit from do
  let n := "{\"kind\": \"field\", \"record\": {\"kind\": \"var\", \"name\": \"x\"}, \"name\": \"n\"}"
  let body ← onlyBody (moduleWith flagUnion (matchFlag s!"\{\"tag\": true, \"body\": {int1}}, \{\"tag\": false, \"body\": {n}}" "null"))
  check "boolean match" (same body (.ite (.bin .eq (.field (.var "x") "on") (.bool true)) (.int 1) (.field (.var "x") "n")))
  let run (x : Semantics.Value) : String := match Semantics.eval Semantics.noCalls body [("x", x)] with
    | .ok v => toString (repr v)
    | .error e => e
  check "boolean match, true variant" (run (.record [("on", .bool true)]) == toString (repr (Semantics.Value.int 1)))
  check "boolean match, false variant"
    (run (.record [("on", .bool false), ("n", .int 5)]) == toString (repr (Semantics.Value.int 5)))

-- Erasing drops only the annotations: names, operators, order and nesting all survive.
#eval show IO Unit from do
  let typed : Expr := .let_ "r" (.record "R") (.record "R" [("x", .int (-1)), ("y", .var "a")])
    (.foldl (.var "xs") (.field (.var "r") "x") "acc" "i"
      (.ite (.bin .lt (.var "acc") (.var "i")) (.call "g" [.var "acc", .int 0]) (.var "i")))
  let erased : Semantics.Expr := .let_ "r" (.record [("x", .int (-1)), ("y", .var "a")])
    (.foldl (.var "xs") (.field (.var "r") "x") "acc" "i"
      (.ite (.bin .lt (.var "acc") (.var "i")) (.call "g" [.var "acc", .int 0]) (.var "i")))
  check "erase" (same typed.erase erased)

#eval show IO Unit from do
  let typed : Expr := .let_ "q" (.result .int (.library "DivisionByZero")) (.divide .mod (.var "a") (.var "b"))
    (.matchResult "q" (.or (.bool true) (.not (.var "c"))) (.coalesce (.var "n") (.cast "Cents" (.bin .mod (.int 7) (.int (-2))))))
  let erased : Semantics.Expr := .let_ "q"
    (.ite (.bin .eq (.var "b") (.int 0)) (.record [("ok", .bool false), ("error", .record [("kind", .str "divisionByZero")])])
      (.record [("ok", .bool true), ("value", .bin .mod (.var "a") (.var "b"))]))
    (.ite (.field (.var "q") "ok") (.or (.bool true) (.not (.var "c")))
      (.ite (.bin .eq (.var "n") .null) (.bin .mod (.int 7) (.int (-2))) (.var "n")))
  check "erase result, divide, coalesce, cast" (same typed.erase erased)

-- Arms are tested in order; a default is the final else, and without one the last arm is.
#eval show IO Unit from do
  let tag : Semantics.Expr := .field (.var "x") "t"
  let test (v : String) : Semantics.Expr := .bin .eq tag (.str v)
  let arms : List (Tag × Expr) := [(.str "a", .int 1), (.str "b", .int 2), (.str "c", .int 3)]
  check "match, no default" (same (Expr.match_ "x" "U" "t" arms none).erase
    (.ite (test "a") (.int 1) (.ite (test "b") (.int 2) (.int 3))))
  check "match, default" (same (Expr.match_ "x" "U" "t" (arms.take 2) (some (.int 9))).erase
    (.ite (test "a") (.int 1) (.ite (test "b") (.int 2) (.int 9))))
  check "match, one arm" (same (Expr.match_ "x" "U" "t" [(.str "a", .int 1)] none).erase (.int 1))
  check "match, only a default" (same (Expr.match_ "x" "U" "t" [] (some (.int 9))).erase (.int 9))
  check "match, nothing to run fails in eval"
    ((Semantics.eval Semantics.noCalls (Expr.match_ "x" "U" "t" [] none).erase [("x", .null)]) matches .error _)

end Ast.Tests
