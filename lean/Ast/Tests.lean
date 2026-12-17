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
  "{\"version\": 4, \"source\": \"x.ts\", \"types\": [" ++ types ++ "], \"functions\": [" ++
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
  check "version" (m.version == 4)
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
  check "decision version" (m.version == 4)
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
  expectError "{\"version\": 3, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 3"
  expectError "{\"version\": 5, \"source\": \"x.ts\", \"types\": [], \"functions\": []}"
    "unsupported AST version 5"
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
  check "ledger version" (m.version == 4)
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

end Ast.Tests
