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
  "{\"version\": 6, \"source\": \"x.ts\", \"types\": [" ++ types ++ "], \"functions\": [" ++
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
  check "version" (m.version == 6)
  check "no imports" m.imports.isEmpty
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
    check "decideRequest" (shape request.toFunDecl == shape Golden.Purchase.decideRequest__ast)
    check "decideMonth" (shape month.toFunDecl == shape Golden.Purchase.decideMonth__ast)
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
  check "decision version" (m.version == 6)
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
      (apply matches .match_ "decision" "Decision" (some "kind") [(.str "approved", _), (.str "escalated", _)] (some _))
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
  expectError "{\"version\": 3, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 3"
  expectError "{\"version\": 4, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 4"
  expectError "{\"version\": 5, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 5"
  expectError "{\"version\": 7, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 7"
  expectError (withBody "{\"kind\": \"push\"}") "unknown expression kind \"push\""
  expectError (withBody (letType "{\"kind\": \"map\", \"value\": {\"kind\": \"int\"}}")) "unknown type kind \"map\""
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
    "match on \"x\": \"Flag\" is not a union or a choice declared before it"
  expectError (moduleWith "{\"kind\": \"record\", \"name\": \"Flag\", \"fields\": []}" (matchFlag s!"\{\"tag\": true, \"body\": {int1}}" "null"))
    "match on \"x\": \"Flag\" is not a union or a choice declared before it"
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

/-- Name, parameters and erased body of every function in `Golden/Ledger.ast.json`: the `body :=` terms of the
generated `Golden/Ledger.lean`, whose build proved them the erasure of this JSON. Together they use every
version 4 expression kind. -/
private def ledgerFunctions : List (String × List String × Semantics.Expr) := [
  ("purchaseTotal", ["requests"], .foldl (.map (.filter (.var "requests") "request" (.not (.field (.var "request") "refund"))) "request" (.field (.var "request") "amount")) (.int 0) "total" "amount" (.bin .add (.var "total") (.var "amount"))),
  ("combinedPurchases", ["first", "second"], .call "purchaseTotal" [.concat (.var "first") (.var "second")]),
  ("kindTotals", ["requests"], .let_ "purchases" (.int 0) (.let_ "refunds" (.int 0) (.let_ "loop1__state" (.foldl (.var "requests") (.record [("purchases__loop1", .var "purchases"), ("refunds__loop1", .var "refunds")]) "loop1__state" "request" (.ite (.field (.var "request") "refund") (.record [("purchases__loop1", .field (.var "loop1__state") "purchases__loop1"), ("refunds__loop1", .bin .add (.field (.var "loop1__state") "refunds__loop1") (.field (.var "request") "amount"))]) (.record [("purchases__loop1", .bin .add (.field (.var "loop1__state") "purchases__loop1") (.field (.var "request") "amount")), ("refunds__loop1", .field (.var "loop1__state") "refunds__loop1")]))) (.let_ "purchases" (.field (.var "loop1__state") "purchases__loop1") (.let_ "refunds" (.field (.var "loop1__state") "refunds__loop1") (.record [("purchases", .var "purchases"), ("refunds", .var "refunds")])))))),
  ("spendByRequester", ["requests"], .let_ "spend" (.emptyMap) (.let_ "spend" (.foldl (.var "requests") (.var "spend") "spend" "request" (.let_ "current" (.mapGet (.var "spend") (.field (.var "request") "requester")) (.mapSet (.var "spend") (.field (.var "request") "requester") (.ite (.bin .eq (.var "current") (.null)) (.field (.var "request") "amount") (.bin .add (.var "current") (.field (.var "request") "amount")))))) (.var "spend"))),
  ("largestOtherSpend", ["requests", "requester"], .let_ "others" (.mapRemove (.call "spendByRequester" [.var "requests"]) (.var "requester")) (.ite (.bin .eq (.length (.var "others")) (.int 0)) (.null) (.foldl (.var "others") (.int 0) "largest" "entry" (.ite (.bin .gt (.field (.var "entry") "value") (.var "largest")) (.field (.var "entry") "value") (.var "largest"))))),
  ("byAmount", ["requests"], .sortBy (.var "requests") "request" (.field (.var "request") "amount")),
  ("largestRequests", ["requests", "count"], .slice (.call "byAmount" [.var "requests"]) (.bin .sub (.length (.var "requests")) (.var "count")) (.length (.var "requests"))),
  ("isSortedByAmount", ["requests"], .equals (.array (.record [("id", .scalar), ("requester", .scalar), ("amount", .scalar), ("refund", .scalar)])) (.call "byAmount" [.var "requests"]) (.var "requests")),
  ("spendOfFirst", ["requests", "count"], .let_ "spent" (.int 0) (.let_ "spent" (.foldl (.range (.int 0) (.length (.var "requests"))) (.var "spent") "spent" "index" (.ite (.bin .lt (.var "index") (.var "count")) (.let_ "request" (.elementAt (.var "requests") (.var "index")) (.ite (.bin .eq (.var "request") (.null)) (.var "spent") (.bin .add (.var "spent") (.field (.var "request") "amount")))) (.var "spent"))) (.var "spent")))]

#eval show IO Unit from do
  let m ← Module.load "Golden/Ledger.ast.json"
  check "ledger version" (m.version == 6)
  check "ledger functions carry no version 5 keys" (m.functions.all fun f =>
    f.typeParams.isEmpty && f.recursion.isNone && f.lifted.isNone)
  check "ledger type names" (m.types.map TypeDecl.name == ["Request", "KindTotals", "kindTotals__loop1"])
  check "ledger function names" (m.functions.map (·.name) == ledgerFunctions.map (·.1))
  for (f, name, params, body) in m.functions.zip ledgerFunctions do
    check s!"ledger {name}" (shape f.toFunDecl == shape ⟨name, params, body⟩)
  check "ledger results" (m.functions.map (·.result) == [
    .int, .int, .record "KindTotals", .orderedMap .int, .nullable .int, .array (.record "Request"),
    .array (.record "Request"), .bool, .int])
  match m.functions.map (·.body) with
  | [_, _, _, spend, others, _, _, sorted, _] =>
    check "spendByRequester typed tree" (spend matches .let_ "spend" (.orderedMap .int) (.emptyMap .int) _)
    check "largestOtherSpend typed tree" (others matches
      .let_ "others" (.orderedMap .int) (.mapRemove _ _) (.ite (.bin .eq (.size _) _) .null (.foldl (.entries _) ..)))
    check "isSortedByAmount typed tree" (sorted matches .equals (.array (.record "Request")) _ _ _)
  | _ => throw (IO.userError "Ast.Tests: expected 9 Ledger functions")

private def varJson (x : String) : String := s!"\{\"kind\": \"var\", \"name\": \"{x}\"}"

private def equalsAt (type : String) : String :=
  s!"\{\"kind\": \"equals\", \"type\": {type}, \"left\": {varJson "x"}, \"right\": {varJson "y"}}"

private def shapeAt (types type : String) : IO Semantics.Shape := do
  match ← onlyBody (moduleWith types (equalsAt type)) with
  | .equals s (.var "x") (.var "y") => pure s
  | _ => throw (IO.userError "Ast.Tests: equals did not erase to .equals")

private def sameShape (a b : Semantics.Shape) : Bool :=
  toString (repr a) == toString (repr b)

private def recordR :=
  "{\"kind\": \"record\", \"name\": \"R\", \"fields\": [" ++
    "{\"name\": \"a\", \"type\": {\"kind\": \"int\"}}, {\"name\": \"b\", \"type\": {\"kind\": \"bool\"}}]}"

private def unionU :=
  "{\"kind\": \"union\", \"name\": \"U\", \"tag\": \"t\", \"variants\": [" ++
    "{\"fields\": [{\"name\": \"t\", \"type\": {\"kind\": \"literal\", \"value\": \"one\"}}, " ++
    "{\"name\": \"r\", \"type\": {\"kind\": \"record\", \"name\": \"R\"}}]}, " ++
    "{\"fields\": [{\"name\": \"t\", \"type\": {\"kind\": \"literal\", \"value\": \"two\"}}]}]}"

private def intType := "{\"kind\": \"int\"}"

-- Each row of the schema's shape table, from the declarations the module gives.
#eval show IO Unit from do
  let types := ", ".intercalate [recordR, unionU, flagUnion, "{\"kind\": \"brand\", \"name\": \"B\", \"base\": {\"kind\": \"int\"}, \"check\": null}"]
  let at_ (type : String) (expected : Semantics.Shape) : IO Unit := do
    let s ← shapeAt types type
    check s!"shape of {type}: {repr s}" (sameShape s expected)
  at_ intType .scalar
  at_ "{\"kind\": \"bool\"}" .scalar
  at_ "{\"kind\": \"brand\", \"name\": \"B\"}" .scalar
  at_ "{\"kind\": \"literal\", \"value\": \"one\"}" .scalar
  at_ "{\"kind\": \"library\", \"name\": \"NonZero\"}" .scalar
  at_ "{\"kind\": \"record\", \"name\": \"R\"}" (.record [("a", .scalar), ("b", .scalar)])
  at_ "{\"kind\": \"union\", \"name\": \"U\"}"
    (.union "t" [(.str "one", [("r", .record [("a", .scalar), ("b", .scalar)])]), (.str "two", [])])
  at_ "{\"kind\": \"union\", \"name\": \"Flag\"}" (.union "on" [(.bool true, []), (.bool false, [("n", .scalar)])])
  at_ s!"\{\"kind\": \"array\", \"element\": {intType}}" (.array .scalar)
  at_ "{\"kind\": \"nullable\", \"inner\": {\"kind\": \"record\", \"name\": \"R\"}}" (.nullable (.record [("a", .scalar), ("b", .scalar)]))
  at_ s!"\{\"kind\": \"result\", \"value\": {intType},\"error\": \{\"kind\": \"library\", \"name\": \"DivisionByZero\"}}"
    (.union "ok" [(.bool true, [("value", .scalar)]), (.bool false, [("error", .record [("kind", .scalar)])])])
  at_ "{\"kind\": \"library\", \"name\": \"DivisionByZero\"}" (.record [("kind", .scalar)])
  at_ s!"\{\"kind\": \"orderedMap\", \"value\": \{\"kind\": \"array\", \"element\": {intType}}}"
    (.array (.record [("key", .scalar), ("value", .array .scalar)]))
  at_ "{\"kind\": \"entry\", \"value\": {\"kind\": \"record\", \"name\": \"R\"}}"
    (.record [("key", .scalar), ("value", .record [("a", .scalar), ("b", .scalar)])])

-- The computed shape decides what `eval` compares: the tag first, then the fields of that variant, by name.
#eval show IO Unit from do
  let body ← onlyBody (moduleWith flagUnion (equalsAt "{\"kind\": \"union\", \"name\": \"Flag\"}"))
  let run (x y : Semantics.Value) : Option Bool := match Semantics.eval Semantics.noCalls body [("x", x), ("y", y)] with
    | .ok (.bool b) => some b
    | _ => none
  check "equals, same variant, keys in another order"
    (run (.record [("on", .bool false), ("n", .int 1)]) (.record [("n", .int 1), ("on", .bool false)]) == some true)
  check "equals, same variant, different field"
    (run (.record [("on", .bool false), ("n", .int 1)]) (.record [("on", .bool false), ("n", .int 2)]) == some false)
  check "equals, different variants" (run (.record [("on", .bool true)]) (.record [("on", .bool false), ("n", .int 1)]) == some false)
  check "equals, not a Flag value fails" (run (.int 1) (.int 1) == none)

#eval show IO Unit from do
  let nullableInt := s!"\{\"kind\": \"nullable\", \"inner\": {intType}}"
  expectError (withBody (letType s!"\{\"kind\": \"orderedMap\", \"value\": {nullableInt}}")) "nullable value type inside orderedMap"
  expectError (withBody (letType s!"\{\"kind\": \"entry\", \"value\": {nullableInt}}")) "nullable value type inside entry"
  expectError (withBody s!"\{\"kind\": \"emptyMap\", \"value\": {nullableInt}}") "nullable value type inside emptyMap"
  expectError (withBody (letType "{\"kind\": \"orderedMap\"}")) "property not found: value"
  expectError (withBody (equalsAt "{\"kind\": \"record\", \"name\": \"R\"}")) "equals at \"R\": not a record declared before it"
  expectError (moduleWith flagUnion (equalsAt "{\"kind\": \"record\", \"name\": \"Flag\"}"))
    "equals at \"Flag\": not a record declared before it"
  expectError (moduleWith recordR (equalsAt "{\"kind\": \"union\", \"name\": \"R\"}")) "equals at \"R\": not a union declared before it"
  expectError (withBody (equalsAt "{\"kind\": \"brand\", \"name\": \"B\"}")) "equals at \"B\": not a brand declared before it"
  -- A record whose field names the record itself resolves it among the declarations before it, so it fails instead of looping.
  expectError
    (moduleWith "{\"kind\": \"record\", \"name\": \"S\", \"fields\": [{\"name\": \"s\", \"type\": {\"kind\": \"record\", \"name\": \"S\"}}]}"
      (equalsAt "{\"kind\": \"record\", \"name\": \"S\"}"))
    "equals at \"S\": not a record declared before it"
  expectError
    (moduleWith "{\"kind\": \"union\", \"name\": \"V\", \"tag\": \"t\", \"variants\": [{\"fields\": [{\"name\": \"t\", \"type\": {\"kind\": \"int\"}}]}]}"
      (equalsAt "{\"kind\": \"union\", \"name\": \"V\"}"))
    "equals at \"V\": a variant has no literal tag field \"t\""
  expectError (withBody s!"\{\"kind\": \"equals\", \"left\": {varJson "x"}, \"right\": {varJson "y"}}") "property not found: type"
  expectError (withBody s!"\{\"kind\": \"slice\", \"array\": {varJson "x"}, \"start\": {int1}}") "property not found: end"
  expectError (withBody s!"\{\"kind\": \"sortBy\", \"array\": {varJson "x"}, \"key\": {int1}}") "property not found: item"

/-! Version 5. -/

/-- The parts of `Golden/CreditWallet/Wallet` that use the version 5 keys and kinds, with one generic import. -/
private def walletJson : String :=
  let template := r#"{"version": 6, "source": "wallet.theorem.ts",
  "imports": [{"source": "money.theorem.ts", "module": "Golden.Money",
    "types": [{"kind": "record", "name": "Pair", "typeParams": ["A", "B"], "fields": [
      {"name": "first", "type": {"kind": "typeVar", "name": "A"}}, {"name": "second", "type": {"kind": "typeVar", "name": "B"}}]}],
    "functions": [{"name": "sumBy", "typeParams": ["T"], "params": [
      {"name": "xs", "type": {"kind": "array", "element": {"kind": "typeVar", "name": "T"}}},
      {"name": "f", "type": {"kind": "function", "params": [{"kind": "typeVar", "name": "T"}], "result": $INT}}], "result": $INT}]}],
  "types": [
    {"kind": "record", "name": "Spend", "fields": [{"name": "day", "type": $INT}, {"name": "amount", "type": $INT}]},
    {"kind": "record", "name": "CycleInput", "fields": [{"name": "rules", "type": $INT}, {"name": "previousBalance", "type": $INT},
      {"name": "cycleLength", "type": $INT}, {"name": "activeFrom", "type": $INT}, {"name": "spends", "type": $SPENDS},
      {"name": "today", "type": $INT}]}],
  "functions": [
    {"name": "spendAmount", "params": [{"name": "s", "type": $ONE_SPEND}], "result": $INT,
      "body": {"kind": "field", "record": {"kind": "var", "name": "s"}, "name": "amount"}},
    {"name": "sumAmounts", "params": [{"name": "spends", "type": $SPENDS}], "result": $INT,
      "body": {"kind": "call", "fn": "sumBy", "args": [{"kind": "var", "name": "spends"}, {"kind": "closure", "fn": "spendAmount", "captures": []}]}},
    {"name": "countsAgainstCarry", "params": [{"name": "s", "type": $ONE_SPEND}, {"name": "lastDay", "type": $INT}], "result": $BOOL,
      "body": {"kind": "cmp", "op": "le", "left": {"kind": "field", "record": {"kind": "var", "name": "s"}, "name": "day"}, "right": {"kind": "var", "name": "lastDay"}}},
    {"name": "onOrBefore__lambda1", "params": [{"name": "lastDay", "type": $INT}, {"name": "s", "type": $ONE_SPEND}], "result": $BOOL,
      "lifted": {"parent": "onOrBefore", "captures": ["lastDay"]},
      "body": {"kind": "call", "fn": "countsAgainstCarry", "args": [{"kind": "var", "name": "s"}, {"kind": "var", "name": "lastDay"}]}},
    {"name": "onOrBefore", "params": [{"name": "lastDay", "type": $INT}], "result": $TEST,
      "body": {"kind": "closure", "fn": "onOrBefore__lambda1", "captures": ["lastDay"]}},
    {"name": "spentThrough", "params": [{"name": "spends", "type": $SPENDS}, {"name": "lastDay", "type": $INT}], "result": $INT,
      "body": {"kind": "let", "name": "callback__1", "type": $TEST, "value": {"kind": "call", "fn": "onOrBefore", "args": [{"kind": "var", "name": "lastDay"}]},
        "body": {"kind": "call", "fn": "sumAmounts", "args": [{"kind": "filter", "array": {"kind": "var", "name": "spends"}, "item": "item__1",
          "body": {"kind": "apply", "fn": {"kind": "var", "name": "callback__1"}, "args": [{"kind": "var", "name": "item__1"}]}}]}}},
    {"name": "unspentCarry", "params": [{"name": "carry", "type": $INT}, {"name": "spends", "type": $SPENDS}, {"name": "lastDay", "type": $INT}],
      "result": $INT, "recursion": {"kind": "uncons", "param": "spends"},
      "body": {"kind": "let", "name": "next", "type": {"kind": "nullable", "inner": {"kind": "uncons", "element": $ONE_SPEND}},
        "value": {"kind": "uncons", "array": {"kind": "var", "name": "spends"}},
        "body": {"kind": "ifNull", "value": {"kind": "var", "name": "next"}, "then": {"kind": "var", "name": "carry"},
          "else": {"kind": "let", "name": "left", "type": $INT,
            "value": {"kind": "if", "cond": {"kind": "call", "fn": "countsAgainstCarry", "args": [$HEAD, {"kind": "var", "name": "lastDay"}]},
              "then": {"kind": "bin", "op": "max", "left": {"kind": "int", "value": "0"},
                "right": {"kind": "bin", "op": "sub", "left": {"kind": "var", "name": "carry"}, "right": {"kind": "field", "record": $HEAD, "name": "amount"}}},
              "else": {"kind": "var", "name": "carry"}},
            "body": {"kind": "call", "fn": "unspentCarry", "args": [{"kind": "var", "name": "left"},
              {"kind": "field", "record": {"kind": "var", "name": "next"}, "name": "tail"}, {"kind": "var", "name": "lastDay"}]}}}}},
    {"name": "carriedOver", "params": [{"name": "previousBalance", "type": $INT}, {"name": "cap", "type": $INT}], "result": $INT,
      "body": {"kind": "if", "cond": {"kind": "cmp", "op": "le", "left": {"kind": "var", "name": "previousBalance"}, "right": {"kind": "int", "value": "0"}},
        "then": {"kind": "var", "name": "previousBalance"},
        "else": {"kind": "bin", "op": "min", "left": {"kind": "var", "name": "previousBalance"}, "right": {"kind": "var", "name": "cap"}}}},
    {"name": "withSpend", "params": [{"name": "i", "type": $CYCLE}, {"name": "s", "type": $ONE_SPEND}], "result": $CYCLE,
      "body": {"kind": "update", "record": {"kind": "var", "name": "i"}, "type": "CycleInput", "fields": [{"name": "spends", "value":
        {"kind": "concat", "left": {"kind": "field", "record": {"kind": "var", "name": "i"}, "name": "spends"},
          "right": {"kind": "array", "items": [{"kind": "var", "name": "s"}]}}}]}},
    {"name": "allOnTime", "params": [{"name": "i", "type": $CYCLE}], "result": $BOOL,
      "body": {"kind": "every", "array": {"kind": "field", "record": {"kind": "var", "name": "i"}, "name": "spends"}, "item": "s",
        "body": {"kind": "cmp", "op": "le", "left": {"kind": "field", "record": {"kind": "var", "name": "s"}, "name": "day"},
          "right": {"kind": "field", "record": {"kind": "var", "name": "i"}, "name": "today"}}}},
    {"name": "anyLarge", "params": [{"name": "spends", "type": $SPENDS}], "result": $BOOL,
      "body": {"kind": "some", "array": {"kind": "var", "name": "spends"}, "item": "s",
        "body": {"kind": "cmp", "op": "gt", "left": {"kind": "field", "record": {"kind": "var", "name": "s"}, "name": "amount"}, "right": {"kind": "int", "value": "100"}}}},
    {"name": "samePair", "params": [{"name": "a", "type": $PAIR}, {"name": "b", "type": $PAIR}], "result": $BOOL,
      "body": {"kind": "equals", "type": $PAIR, "left": {"kind": "var", "name": "a"}, "right": {"kind": "var", "name": "b"}}},
    {"name": "firstOf", "typeParams": ["T"], "params": [{"name": "xs", "type": {"kind": "array", "element": {"kind": "typeVar", "name": "T"}}}],
      "result": {"kind": "nullable", "inner": {"kind": "typeVar", "name": "T"}},
      "body": {"kind": "elementAt", "array": {"kind": "var", "name": "xs"}, "index": {"kind": "int", "value": "0"}}}]}"#
  let spend := r#"{"kind": "record", "name": "Spend"}"#
  [("$INT", r#"{"kind": "int"}"#), ("$BOOL", r#"{"kind": "bool"}"#),
    ("$SPENDS", r#"{"kind": "array", "element": "# ++ spend ++ "}"), ("$ONE_SPEND", spend),
    ("$CYCLE", r#"{"kind": "record", "name": "CycleInput"}"#),
    ("$TEST", r#"{"kind": "function", "params": ["# ++ spend ++ r#"], "result": {"kind": "bool"}}"#),
    ("$PAIR", r#"{"kind": "record", "name": "Pair", "args": [{"kind": "int"}, "# ++ spend ++ "]}"),
    ("$HEAD", r#"{"kind": "field", "record": {"kind": "var", "name": "next"}, "name": "head"}"#)].foldl
    (fun text (key, value) => text.replace key value) template

/-- The `body :=` terms of `Golden/CreditWallet/Wallet.lean` for the same functions, and the erasure of the rest. -/
private def walletFunctions : List (String × List String × Semantics.Expr) := [
  ("spendAmount", ["s"], .field (.var "s") "amount"),
  ("sumAmounts", ["spends"], .call "sumBy" [.var "spends", .closure "spendAmount" []]),
  ("countsAgainstCarry", ["s", "lastDay"], .bin .le (.field (.var "s") "day") (.var "lastDay")),
  ("onOrBefore__lambda1", ["lastDay", "s"], .call "countsAgainstCarry" [.var "s", .var "lastDay"]),
  ("onOrBefore", ["lastDay"], .closure "onOrBefore__lambda1" ["lastDay"]),
  ("spentThrough", ["spends", "lastDay"], .let_ "callback__1" (.call "onOrBefore" [.var "lastDay"]) (.call "sumAmounts" [.filter (.var "spends") "item__1" (.apply (.var "callback__1") [.var "item__1"])])),
  ("unspentCarry", ["carry", "spends", "lastDay"], .let_ "next" (.uncons (.var "spends")) (.ite (.bin .eq (.var "next") (.null)) (.var "carry") (.let_ "left" (.ite (.call "countsAgainstCarry" [.field (.var "next") "head", .var "lastDay"]) (.bin .max (.int 0) (.bin .sub (.var "carry") (.field (.field (.var "next") "head") "amount"))) (.var "carry")) (.call "unspentCarry" [.var "left", .field (.var "next") "tail", .var "lastDay"])))),
  ("carriedOver", ["previousBalance", "cap"], .ite (.bin .le (.var "previousBalance") (.int 0)) (.var "previousBalance") (.bin .min (.var "previousBalance") (.var "cap"))),
  ("withSpend", ["i", "s"], .record [("rules", .field (.var "i") "rules"), ("previousBalance", .field (.var "i") "previousBalance"), ("cycleLength", .field (.var "i") "cycleLength"), ("activeFrom", .field (.var "i") "activeFrom"), ("spends", .concat (.field (.var "i") "spends") (.array [.var "s"])), ("today", .field (.var "i") "today")]),
  ("allOnTime", ["i"], .every (.field (.var "i") "spends") "s" (.bin .le (.field (.var "s") "day") (.field (.var "i") "today"))),
  ("anyLarge", ["spends"], .any (.var "spends") "s" (.bin .gt (.field (.var "s") "amount") (.int 100))),
  ("samePair", ["a", "b"], .equals (.record [("first", .scalar), ("second", .record [("day", .scalar), ("amount", .scalar)])]) (.var "a") (.var "b")),
  ("firstOf", ["xs"], .elementAt (.var "xs") (.int 0))]

#eval show IO Unit from do
  let m ← match decode walletJson with
    | .ok m => pure m
    | .error e => throw (IO.userError s!"Ast.Tests: the wallet did not decode: {e}")
  check "wallet version" (m.version == 6)
  check "wallet function names" (m.functions.map (·.name) == walletFunctions.map (·.1))
  for (f, name, params, body) in m.functions.zip walletFunctions do
    check s!"wallet {name}" (shape f.toFunDecl == shape ⟨name, params, body⟩)
  match m.imports with
  | [i] =>
    check "import source and module" (i.source == "money.theorem.ts" && i.module == "Golden.Money")
    check "import generic record" (i.types matches [.generic ["A", "B"] (.record "Pair" [{ name := "first", .. }, { name := "second", .. }])])
    match i.functions with
    | [sumBy] =>
      check "signature" (sumBy.name == "sumBy" && sumBy.typeParams == ["T"] && sumBy.result == .int)
      check "signature types" (sumBy.params.map (·.type) == [.array (.typeVar "T"), .function [.typeVar "T"] .int])
    | _ => throw (IO.userError "Ast.Tests: expected one imported function")
  | _ => throw (IO.userError "Ast.Tests: expected one import")
  check "wallet types are its own" (m.types.map TypeDecl.name == ["Spend", "CycleInput"])
  let named (name : String) : IO Function := match m.functions.find? (·.name == name) with
    | some f => pure f
    | none => throw (IO.userError s!"Ast.Tests: no function {name}")
  check "lifted" ((← named "onOrBefore__lambda1").lifted matches some { parent := "onOrBefore", captures := ["lastDay"] })
  check "only the lambda is lifted" ((m.functions.filter (·.lifted.isSome)).map (·.name) == ["onOrBefore__lambda1"])
  check "recursion" ((← named "unspentCarry").recursion matches some { kind := .uncons, param := "spends" })
  check "only unspentCarry recurses" ((m.functions.filter (·.recursion.isSome)).map (·.name) == ["unspentCarry"])
  check "typeParams" ((← named "firstOf").typeParams == ["T"] && (← named "spendAmount").typeParams.isEmpty)
  check "function type" ((← named "onOrBefore").result == .function [.record "Spend"] .bool)
  check "type arguments" ((← named "samePair").params.map (·.type) == [.app (.record "Pair") [.int, .record "Spend"], .app (.record "Pair") [.int, .record "Spend"]])
  check "uncons type" ((← named "unspentCarry").body matches .let_ "next" (.nullable (.uncons (.record "Spend"))) (.uncons _) _)
  check "update keeps its declared fields" ((← named "withSpend").body matches
    .update "i" "CycleInput" ["rules", "previousBalance", "cycleLength", "activeFrom", "spends", "today"] [("spends", .concat _ (.array [_]))])

private def evalShown (e : Semantics.Expr) (env : Semantics.Env) : String :=
  match Semantics.eval Semantics.noCalls e env with
  | .ok v => toString (repr v)
  | .error message => s!"error: {message}"

private def shown (v : Semantics.Value) : String := toString (repr v)

-- An array literal erases to one-item arrays joined by `concat`, and evaluates to its items in order.
#eval show IO Unit from do
  let literal (n : Nat) : Expr := .array ((List.range n).map fun k => Expr.int (Int.ofNat k))
  check "array, no items" (same (literal 0).erase (.array []))
  check "array, one item" (same (literal 1).erase (.array [.int 0]))
  check "array, two items" (same (literal 2).erase (.concat (.array [.int 0]) (.array [.int 1])))
  check "array, three items" (same (literal 3).erase (.concat (.array [.int 0]) (.concat (.array [.int 1]) (.array [.int 2]))))
  for n in [0, 1, 2, 3, 7] do
    let expected := Semantics.Value.array ((List.range n).map fun k => Semantics.Value.int (Int.ofNat k))
    check s!"array of {n} items evaluates to them" (evalShown (literal n).erase [] == shown expected)

-- An update reads every field it does not override from its record, in declared order, whatever order the value holds.
#eval show IO Unit from do
  let update : Expr := .update "r" "R" ["a", "b", "c"] [("b", .int 9)]
  check "update" (same update.erase (.record [("a", .field (.var "r") "a"), ("b", .int 9), ("c", .field (.var "r") "c")]))
  check "update, nothing overridden" (same (Expr.update "r" "R" ["a"] []).erase (.record [("a", .field (.var "r") "a")]))
  check "update, everything overridden"
    (same (Expr.update "r" "R" ["a", "b"] [("a", .int 1), ("b", .int 2)]).erase (.record [("a", .int 1), ("b", .int 2)]))
  let r : Semantics.Value := .record [("c", .int 3), ("a", .int 1), ("b", .int 2)]
  check "update evaluates" (evalShown update.erase [("r", r)] == shown (.record [("a", .int 1), ("b", .int 9), ("c", .int 3)]))

#eval show IO Unit from do
  let run (e : Expr) (xs : List Int) : Option Bool :=
    match Semantics.eval Semantics.noCalls e.erase [("xs", .array (xs.map Semantics.Value.int))] with
    | .ok (.bool b) => some b
    | _ => none
  let positive : Expr := .bin .gt (.var "x") (.int 0)
  let every : Expr := .every (.var "xs") "x" positive
  let any : Expr := .any (.var "xs") "x" positive
  check "every erases" (same every.erase (.every (.var "xs") "x" (.bin .gt (.var "x") (.int 0))))
  check "some erases to any" (same any.erase (.any (.var "xs") "x" (.bin .gt (.var "x") (.int 0))))
  check "every" (run every [3, -1, 4] == some false && run every [3, 4] == some true && run every [] == some true)
  check "some" (run any [-3, 1] == some true && run any [-3, 0] == some false && run any [] == some false)
  check "closure, apply and uncons erase"
    (same (Expr.apply (.closure "f" ["a"]) [.uncons (.var "xs")]).erase (.apply (.closure "f" ["a"]) [.uncons (.var "xs")]))

private def updateJson (record type fields : String) : String :=
  s!"\{\"kind\": \"update\", \"record\": {record}, \"type\": \"{type}\", \"fields\": [{fields}]}"

private def setTo (name : String) : String := s!"\{\"name\": \"{name}\", \"value\": {int1}}"

#eval show IO Unit from do
  let body ← onlyBody (moduleWith recordR (updateJson (varJson "r") "R" (setTo "b")))
  check "update decodes" (same body (.record [("a", .field (.var "r") "a"), ("b", .int 1)]))
  let bad (fields : String) (shown : String) : IO Unit :=
    expectError (moduleWith recordR (updateJson (varJson "r") "R" fields))
      s!"update of \"R\": fields {shown} are not distinct fields of it in declared order"
  bad s!"{setTo "b"}, {setTo "a"}" "[b, a]"
  bad (setTo "z") "[z]"
  bad s!"{setTo "a"}, {setTo "a"}" "[a, a]"
  expectError (moduleWith recordR (updateJson s!"\{\"kind\": \"field\", \"record\": {varJson "q"}, \"name\": \"r\"}" "R" (setTo "a")))
    "update: its record is not a variable"
  expectError (withBody (updateJson (varJson "r") "R" (setTo "a"))) "update of \"R\": not a record declared before it"
  expectError (moduleWith flagUnion (updateJson (varJson "r") "Flag" (setTo "on")))
    "update of \"Flag\": not a record declared before it"
  expectError (withBody s!"\{\"kind\": \"array\"}") "property not found: items"
  expectError (withBody s!"\{\"kind\": \"closure\", \"fn\": \"f\"}") "property not found: captures"
  expectError (withBody s!"\{\"kind\": \"bin\", \"op\": \"pow\", \"left\": {int1}, \"right\": {int1}}") "unknown operator \"pow\" for bin"
  expectError (withBody s!"\{\"kind\": \"cmp\", \"op\": \"min\", \"left\": {int1}, \"right\": {int1}}") "unknown operator \"min\" for cmp"

private def treeUnion :=
  "{\"kind\": \"union\", \"name\": \"Tree\", \"tag\": \"t\", \"variants\": [" ++
    "{\"fields\": [{\"name\": \"t\", \"type\": {\"kind\": \"literal\", \"value\": \"leaf\"}}]}, " ++
    "{\"fields\": [{\"name\": \"t\", \"type\": {\"kind\": \"literal\", \"value\": \"node\"}}, " ++
    "{\"name\": \"children\", \"type\": {\"kind\": \"array\", \"element\": {\"kind\": \"union\", \"name\": \"Tree\"}}}]}]}"

private def pairRecord :=
  "{\"kind\": \"record\", \"name\": \"Pair\", \"typeParams\": [\"A\", \"B\"], \"fields\": [" ++
    "{\"name\": \"first\", \"type\": {\"kind\": \"typeVar\", \"name\": \"A\"}}, " ++
    "{\"name\": \"second\", \"type\": {\"kind\": \"array\", \"element\": {\"kind\": \"typeVar\", \"name\": \"B\"}}}]}"

-- A union may name itself in its variants and still decode; `equals` on it, the only place a shape is needed, is rejected.
#eval show IO Unit from do
  let tree := "{\"kind\": \"union\", \"name\": \"Tree\"}"
  let body ← onlyBody (moduleWith treeUnion (s!"\{\"kind\": \"match\", \"on\": \"x\", \"union\": \"Tree\", \"arms\": [\{\"tag\": \"leaf\", \"body\": {int1}}], \"default\": {int1}}"))
  check "a recursive union decodes" (same body (.ite (.bin .eq (.field (.var "x") "t") (.str "leaf")) (.int 1) (.int 1)))
  expectError (moduleWith treeUnion (equalsAt tree)) "equals at \"Tree\": a recursive union"
  expectError (moduleWith treeUnion (equalsAt s!"\{\"kind\": \"array\", \"element\": {tree}}")) "equals at \"Tree\": a recursive union"
  match decode (moduleWith s!"{recordR}, {treeUnion}" int1) with
  | .ok m =>
    check "resolve lets a union name itself" (((resolve "Tree" m.types).map (·.2.map TypeDecl.name)) == some ["R", "Tree"])
    check "resolve keeps a record out of its own fields" (((resolve "R" m.types).map (·.2.map TypeDecl.name)) == some [])
  | .error e => throw (IO.userError s!"Ast.Tests: did not decode: {e}")

-- A type argument is shaped where it is written, so it may name a type declared after the generic record.
#eval show IO Unit from do
  let pairOf (b : String) := s!"\{\"kind\": \"record\", \"name\": \"Pair\", \"args\": [{intType}, {b}]}"
  let s ← shapeAt s!"{pairRecord}, {recordR}" (pairOf "{\"kind\": \"record\", \"name\": \"R\"}")
  check "generic shape" (sameShape s (.record [("first", .scalar), ("second", .array (.record [("a", .scalar), ("b", .scalar)]))]))
  let u ← shapeAt "" s!"\{\"kind\": \"uncons\", \"element\": {intType}}"
  check "uncons shape" (sameShape u (.record [("head", .scalar), ("tail", .array .scalar)]))
  expectError (moduleWith pairRecord (equalsAt "{\"kind\": \"record\", \"name\": \"Pair\"}"))
    "equals at \"Pair\": 0 type arguments for 2 type parameters"
  expectError (moduleWith recordR (equalsAt s!"\{\"kind\": \"record\", \"name\": \"R\", \"args\": [{intType}]}"))
    "equals at \"R\": 1 type arguments for 0 type parameters"
  expectError (withBody (equalsAt "{\"kind\": \"typeVar\", \"name\": \"T\"}")) "equals at type parameter \"T\", whose shape is not known"
  expectError (withBody (equalsAt s!"\{\"kind\": \"function\", \"params\": [], \"result\": {intType}}")) "equals at a function type"
  -- Inside Pair's fields only A and B are bound: a type variable of the caller does not leak in.
  expectError (moduleWith pairRecord (equalsAt (pairOf "{\"kind\": \"typeVar\", \"name\": \"A\"}")))
    "equals at type parameter \"A\", whose shape is not known"

-- A key new in version 5 that is missing, empty or null reads as its empty value; `args: []` is a plain type.
#eval show IO Unit from do
  match decode (moduleWith s!"{recordR}, {pairRecord}" (letType "{\"kind\": \"record\", \"name\": \"R\", \"args\": []}")) with
  | .ok { types := [.record "R" _, .generic ["A", "B"] _], functions := [f], imports := [], .. } =>
    check "args: [] is a plain record" (f.body matches .let_ "y" (.record "R") _ _)
    check "missing function keys" (f.typeParams.isEmpty && f.recursion.isNone && f.lifted.isNone)
  | .ok _ => throw (IO.userError "Ast.Tests: unexpected module shape")
  | .error e => throw (IO.userError s!"Ast.Tests: did not decode: {e}")
  match decode (moduleWith "" (letType s!"\{\"kind\": \"function\", \"params\": [{intType}, \{\"kind\": \"typeVar\", \"name\": \"T\"}], \"result\": \{\"kind\": \"bool\"}}")) with
  | .ok { functions := [f], .. } => check "function type" (f.body matches .let_ _ (.function [.int, .typeVar "T"] .bool) _ _)
  | _ => throw (IO.userError "Ast.Tests: a function type did not decode")

/-- A module whose one function `f (n : Int) (xs : List Int)` carries `keys` before its body. -/
private def withKeys (keys : String) : String :=
  "{\"version\": 6, \"source\": \"x.ts\", \"types\": [], \"functions\": [{\"name\": \"f\", \"params\": [" ++
    "{\"name\": \"n\", \"type\": {\"kind\": \"int\"}}, {\"name\": \"xs\", \"type\": {\"kind\": \"array\", \"element\": {\"kind\": \"int\"}}}], " ++
    "\"result\": {\"kind\": \"int\"}, " ++ keys ++ "\"body\": " ++ int1 ++ "}]}"

#eval show IO Unit from do
  let only (json : String) : IO Function := match decode json with
    | .ok { functions := [f], .. } => pure f
    | .ok _ => throw (IO.userError "Ast.Tests: expected one function")
    | .error e => throw (IO.userError s!"Ast.Tests: did not decode: {e}")
  check "null recursion and lifted" ((← only (withKeys "\"recursion\": null, \"lifted\": null, ")) matches { recursion := none, lifted := none, .. })
  check "countdown" ((← only (withKeys "\"recursion\": {\"kind\": \"countdown\", \"param\": \"n\"}, ")).recursion matches
    some { kind := .countdown, param := "n" })
  check "uncons recursion" ((← only (withKeys "\"recursion\": {\"kind\": \"uncons\", \"param\": \"xs\"}, ")).recursion matches
    some { kind := .uncons, param := "xs" })
  check "lifted with one capture" ((← only (withKeys "\"lifted\": {\"parent\": \"g\", \"captures\": [\"n\"]}, ")).lifted matches
    some { parent := "g", captures := ["n"] })
  check "typeParams" ((← only (withKeys "\"typeParams\": [\"T\", \"U\"], ")).typeParams == ["T", "U"])
  expectError (withKeys "\"recursion\": {\"kind\": \"mutual\", \"param\": \"n\"}, ") "unknown recursion kind \"mutual\""
  expectError (withKeys "\"recursion\": {\"kind\": \"countdown\", \"param\": \"m\"}, ") "recursion on \"m\", which is not a parameter"
  expectError (withKeys "\"recursion\": {\"kind\": \"countdown\", \"param\": \"xs\"}, ")
    "recursion on \"xs\": a countdown recursion cannot decrease a parameter of its type"
  expectError (withKeys "\"recursion\": {\"kind\": \"uncons\", \"param\": \"n\"}, ")
    "recursion on \"n\": a uncons recursion cannot decrease a parameter of its type"
  expectError (withKeys "\"recursion\": {\"kind\": \"union\", \"param\": \"xs\"}, ")
    "recursion on \"xs\": a union recursion cannot decrease a parameter of its type"
  expectError (withKeys "\"lifted\": {\"parent\": \"g\", \"captures\": [\"xs\"]}, ")
    "lambda lifted from \"g\": captures [xs] are not its first parameters"
  expectError (withKeys "\"lifted\": {\"parent\": \"g\", \"captures\": [\"n\", \"xs\", \"z\"]}, ")
    "lambda lifted from \"g\": captures [n, xs, z] are not its first parameters"
  expectError (moduleWith "{\"kind\": \"brand\", \"name\": \"B\", \"typeParams\": [\"T\"], \"base\": {\"kind\": \"int\"}, \"check\": null}" int1)
    "brand \"B\" has type parameters"

private def importOf (module types functions : String) : String :=
  s!"\{\"source\": \"{module}.theorem.ts\", \"module\": \"{module}\", \"types\": [{types}], \"functions\": [{functions}]}"

private def withImports (imports types body : String) : String :=
  "{\"version\": 6, \"source\": \"x.ts\", \"imports\": [" ++ imports ++ "], \"types\": [" ++ types ++ "], \"functions\": [" ++
    "{\"name\": \"f\", \"params\": [], \"result\": {\"kind\": \"int\"}, \"body\": " ++ body ++ "}]}"

private def recordWith (name field type : String) : String :=
  s!"\{\"kind\": \"record\", \"name\": \"{name}\", \"fields\": [\{\"name\": \"{field}\", \"type\": {type}}]}"

private def signature (name : String) : String :=
  s!"\{\"name\": \"{name}\", \"params\": [], \"result\": {intType}}"

-- Names resolve in the module's own declarations and in its imports; each import sees the imports before it.
#eval show IO Unit from do
  let money := importOf "Money" (recordWith "Money" "cents" intType) ""
  let wallet := importOf "Wallet" (recordWith "Purse" "money" "{\"kind\": \"record\", \"name\": \"Money\"}") (signature "g")
  let own := recordWith "Account" "purse" "{\"kind\": \"record\", \"name\": \"Purse\"}"
  let money1 : Semantics.Shape := .record [("cents", .scalar)]
  let s ← match decode (withImports s!"{money}, {wallet}" own (equalsAt "{\"kind\": \"record\", \"name\": \"Account\"}")) with
    | .ok { functions := [f], imports := [_, _], .. } => match f.toFunDecl.body with
      | .equals s _ _ => pure s
      | _ => throw (IO.userError "Ast.Tests: equals did not erase to .equals")
    | _ => throw (IO.userError "Ast.Tests: the imports did not decode")
  check "shape through two imports" (sameShape s (.record [("purse", .record [("money", money1)])]))
  let body ← match decode (withImports money "" (updateJson (varJson "m") "Money" (setTo "cents"))) with
    | .ok { functions := [f], .. } => pure f.toFunDecl.body
    | _ => throw (IO.userError "Ast.Tests: an update of an imported record did not decode")
  check "update of an imported record" (same body (.record [("cents", .int 1)]))
  expectError (withImports money (recordWith "Money" "cents" intType) int1) "type \"Money\" is declared more than once"
  expectError (withImports s!"{money}, {importOf "Other" (recordWith "Money" "x" intType) ""}" "" int1)
    "type \"Money\" is declared more than once"
  expectError (withImports (importOf "Lib" "" (signature "f")) "" int1) "function \"f\" is declared more than once"
  expectError (withImports (importOf "Lib" "" s!"{signature "g"}, {signature "g"}") "" int1) "function \"g\" is declared more than once"
  expectError (withImports "{\"source\": \"a.ts\", \"module\": \"A\", \"types\": []}" "" int1) "property not found: functions"

private def choiceOf (values : String) : String := s!"\{\"kind\": \"choice\", \"name\": \"Flag\", \"values\": [{values}]}"

-- A match on a choice compares the variable itself, with the exact text of each value.
#eval show IO Unit from do
  let choice := choiceOf "\"all\", \"in-progress\", \"\""
  let arm (tag : String) := s!"\{\"tag\": {tag}, \"body\": {int1}}"
  let body ← onlyBody (moduleWith choice (matchFlag (arm "\"in-progress\"") (varJson "y")))
  check "match on a choice" (same body (.ite (.bin .eq (.var "x") (.str "in-progress")) (.int 1) (.var "y")))
  let covered ← onlyBody (moduleWith choice (matchFlag s!"{arm "\"all\""}, {arm "\"\""}" "null"))
  check "match on a choice, no default" (same covered (.ite (.bin .eq (.var "x") (.str "all")) (.int 1) (.int 1)))
  expectError (moduleWith choice (matchFlag (arm "\"other\"") int1)) "match on \"x\": Ast.Tag.str \"other\" is not a value of \"Flag\""
  expectError (moduleWith choice (matchFlag (arm "true") int1)) "match on \"x\": Ast.Tag.bool true is not a value of \"Flag\""

#eval show IO Unit from do
  expectError (moduleWith (choiceOf "") int1) "choice \"Flag\" has fewer than two values"
  expectError (moduleWith (choiceOf "\"all\"") int1) "choice \"Flag\" has fewer than two values"
  expectError (moduleWith (choiceOf "\"a\", \"b\", \"a\"") int1) "choice \"Flag\" lists \"a\" more than once"
  expectError (moduleWith (choiceOf "\"a\", 1") int1) "String expected"
  expectError (moduleWith "{\"kind\": \"choice\", \"name\": \"Flag\", \"typeParams\": [\"T\"], \"values\": [\"a\", \"b\"]}" int1)
    "choice \"Flag\" has type parameters"
  expectError (moduleWith "{\"kind\": \"choice\", \"name\": \"Flag\"}" int1) "property not found: values"

-- Both kinds of text compare by value under `equals`.
#eval show IO Unit from do
  let shapeAt (types type : String) : IO Semantics.Expr := onlyBody (moduleWith types (equalsAt type))
  check "equals at an id" (same (← shapeAt "" "{\"kind\": \"text\"}") (.equals .scalar (.var "x") (.var "y")))
  check "equals at a choice"
    (same (← shapeAt (choiceOf "\"a\", \"b\"") "{\"kind\": \"choice\", \"name\": \"Flag\"}") (.equals .scalar (.var "x") (.var "y")))
  expectError (withBody (equalsAt "{\"kind\": \"choice\", \"name\": \"Flag\"}")) "equals at \"Flag\": not a choice declared before it"

end Ast.Tests
