import Drt.Eval

namespace Drt.Tests

private def expect (m : List Ast.Module) (line expected : String) : IO Unit := do
  match Drt.answer (.of m) line with
  | .ok got => unless got == expected do throw (IO.userError s!"Drt.Tests: {line}\n  expected {expected}\n  got      {got}")
  | .error message => throw (IO.userError s!"Drt.Tests: {line}\n  expected {expected}\n  got the harness error {message}")

private def expectPrefix (m : List Ast.Module) (line expected : String) : IO Unit := do
  match Drt.answer (.of m) line with
  | .ok got =>
    unless got.startsWith expected do
      throw (IO.userError s!"Drt.Tests: {line}\n  expected a reply starting {expected}\n  got {got}")
  | .error message => throw (IO.userError s!"Drt.Tests: {line}\n  expected a reply starting {expected}\n  got the harness error {message}")

/-- A harness error, not a reply: drt-eval stops instead of comparing a value the theorems do not cover. -/
private def expectRejected (m : List Ast.Module) (line expected : String) : IO Unit := do
  match Drt.answer (.of m) line with
  | .ok got => throw (IO.userError s!"Drt.Tests: {line}\n  expected the harness error {expected}\n  got the reply {got}")
  | .error message =>
    unless message == expected do
      throw (IO.userError s!"Drt.Tests: {line}\n  expected the harness error {expected}\n  got the harness error {message}")

private def check (label : String) (ok : Bool) : IO Unit :=
  unless ok do throw (IO.userError s!"Drt.Tests: {label}")

private def int (n : Int) : String := s!"\{\"$bigint\":\"{n}\"}"

private def str (s : String) : String := s!"\"{s}\""

private def obj (pairs : List (String × String)) : String :=
  "{" ++ ", ".intercalate (pairs.map fun (k, v) => s!"\"{k}\": {v}") ++ "}"

private def limits := s!"\{\"autoApprove\":{int 25000},\"hard\":{int 100000}}"

private def totals (approved escalated rejected : Int) : String :=
  s!"\{\"approved\":{int approved},\"escalated\":{int escalated},\"rejected\":{int rejected}}"

private def request (id amount : Int) : String := s!"\{\"id\":{int id},\"amount\":{int amount}}"

private def call (function : String) (args : List String) : String :=
  s!"\{\"function\": \"{function}\", \"args\": [{", ".intercalate args}]}"

private def ok (approved escalated rejected : Int) : String := s!"\{\"ok\":{totals approved escalated rejected}}"

#eval show IO Unit from do
  let m := [← Ast.Module.load "Golden/Purchase.ast.json"]
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 4000])
    "{\"ok\":{\"approved\":{\"$bigint\":\"24000\"},\"escalated\":{\"$bigint\":\"0\"},\"rejected\":{\"$bigint\":\"0\"}}}"
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 5000]) (ok 25000 0 0)
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 5001]) (ok 20000 5001 0)
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 80000]) (ok 20000 80000 0)
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 80001]) (ok 20000 0 80001)
  expect m (call "decideRequest" [limits, totals (-7) 0 0, request 1 (-3)]) (ok (-10) 0 0)
  -- decideMonth reaches decideRequest through the module's table.
  expect m (call "decideMonth" [limits, totals 20000 0 0, s!"[{request 1 4000}, {request 2 4000}]"])
    (ok 24000 4000 0)
  expect m (call "decideMonth" [limits, totals 5 6 7, "[]"]) (ok 5 6 7)
  -- drt-eval passes each line with its line ending.
  expect m (call "decideMonth" [limits, totals 5 6 7, "[]"] ++ "\n") (ok 5 6 7)
  expect m (call "decideMonth" [limits, totals 5 6 7, "[]"] ++ "\r\n") (ok 5 6 7)

#eval show IO Unit from do
  let m := [← Ast.Module.load "Golden/Purchase.ast.json"]
  expect m (call "nope" []) "{\"error\":\"unknown function nope\"}"
  expect m (call "decideRequest" [limits, totals 20000 0 0]) "{\"error\":\"arity\"}"
  expect m (call "decideRequest" [limits, totals 0 0 0, "{\"$bigint\":\"007\"}"])
    "{\"error\":\"non-canonical integer \\\"007\\\"\"}"
  expectPrefix m "{\"function\": 3}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"nope\"}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"nope\", \"args\": {}}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"nope\", \"args\": [], \"extra\": 1}" "{\"error\":\"bad request:"
  expectPrefix m "[\"nope\", []]" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"nope\", \"args\": []" "{\"error\":\"bad request:"

-- Arrays: every element must match, and an index names the bad one.
#eval show IO Unit from do
  let m := [← Ast.Module.load "Golden/Purchase.ast.json"]
  expectRejected m (call "decideRequest" [limits, totals 20000 0 0, s!"\{\"id\":{int 1}}"])
    "decideRequest: parameter request: missing field amount"
  expectRejected m (call "decideMonth" [limits, totals 0 0 0, s!"[{request 1 4000}, true]"])
    "decideMonth: parameter requests: element 1: expected a Request record, got the boolean true"
  expectRejected m (call "decideMonth" [limits, totals 0 0 0, s!"[{request 1 4000}, {obj [("id", int 2)]}]"])
    "decideMonth: parameter requests: element 1: missing field amount"
  expectRejected m (call "decideMonth" [limits, totals 0 0 0, request 1 4000])
    "decideMonth: parameter requests: expected an array, got a record with keys [amount, id]"

private def decisionLimits (autoApprove hard : Int) : String := obj [("autoApprove", int autoApprove), ("hard", int hard)]

private def raw (id amount : Int) (waived : Bool) : String :=
  obj [("id", int id), ("amount", int amount), ("waived", toString waived)]

private def decision (kind : String) (amount : Int) : String := obj [("kind", str kind), ("amount", int amount)]

private def rejected (amount excess : Int) : String :=
  obj [("kind", str "rejected"), ("amount", int amount), ("excess", int excess)]

private def okOf (value : String) : String := obj [("ok", "true"), ("value", value)]

private def errOf (error : String) : String := obj [("ok", "false"), ("error", error)]

-- The golden decision module's real argument shapes pass the check and reach `eval`.
#eval show IO Unit from do
  let m := [← Ast.Module.load "Golden/Decision.ast.json"]
  expect m (call "cents" [int 5]) (s!"\{\"ok\":{int 5}}")
  expect m (call "cents" [int 0]) "{\"ok\":null}"
  expectPrefix m (call "validate" [raw 1 4000 false]) "{\"ok\":{"
  expectPrefix m (call "validate" [raw (-4) 0 true]) "{\"ok\":{"
  expectPrefix m (call "decide" [decisionLimits 25000 100000, totals 20000 0 0, raw 1 4000 false]) "{\"ok\":{"
  expectPrefix m (call "decide" [decisionLimits 25000 (-1), totals 20000 0 0, raw (-9) 1 true]) "{\"ok\":{"
  expect m (call "apply" [totals 1 2 3, decision "approved" 4]) (ok 5 2 3)
  expect m (call "apply" [totals 1 2 3, decision "escalated" 4]) (ok 1 6 3)
  expect m (call "apply" [totals 1 2 3, rejected 4 (-8)]) (ok 1 2 7)
  expect m (call "largestRejected" ["null", rejected 4 0]) (s!"\{\"ok\":{int 4}}")
  expect m (call "largestRejected" [int 9, decision "approved" 4]) (s!"\{\"ok\":{int 9}}")
  expect m (call "budgetUsedBasisPoints" [decisionLimits 0 100000, totals 20000 0 0]) (s!"\{\"ok\":{int 2000}}")
  expect m (call "averageAmount" [int 7, int 0]) "{\"ok\":{\"error\":{\"kind\":\"divisionByZero\"},\"ok\":false}}"
  expect m (call "averageAmount" [int (-7), int 2]) (s!"\{\"ok\":\{\"ok\":true,\"value\":{int (-3)}}}")
  expect m (call "requestAmount" [okOf (raw 1 4000 false)]) (s!"\{\"ok\":{int 4000}}")
  expect m (call "requestAmount" [errOf (decision "nonPositiveAmount" (-3))]) (s!"\{\"ok\":{int 0}}")

-- One rejection per rule, each naming the function, the parameter, and what was wrong.
#eval show IO Unit from do
  let m := [← Ast.Module.load "Golden/Decision.ast.json"]
  -- int and bool
  expectRejected m (call "averageAmount" ["true", int 1])
    "averageAmount: parameter total: expected an int, got the boolean true"
  expectRejected m (call "validate" [obj [("id", int 1), ("amount", int 5), ("waived", int 1)]])
    "validate: parameter raw: field waived: expected a boolean, got the int 1"
  -- nullable: null passes, anything else must be the inner type
  expectRejected m (call "largestRejected" ["true", rejected 4 0])
    "largestRejected: parameter largest: expected an int, got the boolean true"
  expectRejected m (call "largestRejected" [int 0, rejected 4 0])
    "largestRejected: parameter largest: the int 0 fails the Cents check"
  -- records: no missing key, no extra key, and a record at all
  expectRejected m (call "decide" [obj [("autoApprove", int 1)], totals 0 0 0, raw 1 4000 false])
    "decide: parameter limits: missing field hard"
  expectRejected m (call "decide" [obj [("autoApprove", int 1), ("hard", int 2), ("soft", int 3)], totals 0 0 0, raw 1 4000 false])
    "decide: parameter limits: extra field soft"
  expectRejected m (call "budgetUsedBasisPoints" [int 1, totals 0 0 0])
    "budgetUsedBasisPoints: parameter limits: expected a Limits record, got the int 1"
  -- unions: the tag picks the variant, and the keys must be exactly that variant's
  expectRejected m (call "apply" [totals 0 0 0, obj [("kind", str "approved"), ("amount", int 4), ("excess", int 1)]])
    "apply: parameter decision: extra field excess"
  expectRejected m (call "apply" [totals 0 0 0, decision "rejected" 4])
    "apply: parameter decision: missing field excess"
  expectRejected m (call "apply" [totals 0 0 0, decision "pending" 4])
    "apply: parameter decision: field kind: the string \"pending\" names no Decision variant"
  expectRejected m (call "apply" [totals 0 0 0, obj [("kind", "true"), ("amount", int 4)]])
    "apply: parameter decision: field kind: the boolean true names no Decision variant"
  expectRejected m (call "apply" [totals 0 0 0, obj [("amount", int 4)]])
    "apply: parameter decision: missing tag field kind"
  expectRejected m (call "apply" [totals 0 0 0, "[]"])
    "apply: parameter decision: expected a Decision record, got an array"
  expectRejected m (call "apply" [totals 0 0 0, decision "approved" 0])
    "apply: parameter decision: field amount: the int 0 fails the Cents check"
  -- results: exactly {ok: true, value} or {ok: false, error}
  expectRejected m (call "requestAmount" [obj [("ok", "true"), ("error", decision "nonPositiveAmount" 0)]])
    "requestAmount: parameter result: missing field value"
  expectRejected m (call "requestAmount" [obj [("ok", "false"), ("value", raw 1 4000 false)]])
    "requestAmount: parameter result: missing field error"
  expectRejected m (call "requestAmount" [obj [("ok", "true"), ("value", raw 1 4000 false), ("error", decision "nonPositiveAmount" 0)]])
    "requestAmount: parameter result: extra field error"
  expectRejected m (call "requestAmount" [obj [("ok", int 1), ("value", raw 1 4000 false)]])
    "requestAmount: parameter result: field ok: expected a boolean, got the int 1"
  expectRejected m (call "requestAmount" [obj [("value", raw 1 4000 false)]])
    "requestAmount: parameter result: missing field ok"
  expectRejected m (call "requestAmount" [okOf (raw 1 0 false)])
    "requestAmount: parameter result: field value: field amount: the int 0 fails the Cents check"
  expectRejected m (call "requestAmount" [errOf (decision "approved" 3)])
    "requestAmount: parameter result: field error: field kind: the string \"approved\" names no RequestError variant"
  expectRejected m (call "requestAmount" [int 3])
    "requestAmount: parameter result: expected a result record, got the int 3"
  -- NonZero
  expectRejected m (call "decide" [decisionLimits 25000 0, totals 0 0 0, raw 1 4000 false])
    "decide: parameter limits: field hard: expected a non-zero int, got the int 0"
  -- an unchecked brand is its base; a checked brand is its base and its predicate
  expectRejected m (call "decide" [decisionLimits 1 2, totals 0 0 0, obj [("id", "null"), ("amount", int 5), ("waived", "false")]])
    "decide: parameter request: field id: expected an int, got null"
  expectRejected m (call "decide" [decisionLimits 1 2, totals 0 0 0, raw 1 (-5) false])
    "decide: parameter request: field amount: the int -5 fails the Cents check"
  expectRejected m (call "decide" [decisionLimits 1 2, totals 0 0 0, obj [("id", int 1), ("amount", "true"), ("waived", "false")]])
    "decide: parameter request: field amount: expected an int, got the boolean true"
  -- the first bad parameter is the one reported, even when an earlier one is fine
  expectRejected m (call "decide" [decisionLimits 1 2, int 0, raw 1 0 false])
    "decide: parameter totals: expected a Totals record, got the int 0"

private def fn (name : String) (params : List Ast.Param) : Ast.Function :=
  { name, params, result := .int, body := .int 0 }

/-- Shapes no golden function takes, and malformed declarations that must fail rather than loop or pass. -/
private def handmade : Ast.Module :=
  { version := 3
    source := "handmade"
    types := [.brand "Loop" (.brand "Loop") none, .brand "Unbound" .int (some ("n", .var "m")),
      .brand "Numeric" .int (some ("n", .var "n"))]
    functions := [
      fn "divisionByZero" [⟨"e", .library "DivisionByZero"⟩],
      fn "division" [⟨"r", .result .int (.library "DivisionByZero")⟩],
      fn "unknownLibrary" [⟨"x", .library "Other"⟩],
      fn "loop" [⟨"x", .brand "Loop"⟩],
      fn "unbound" [⟨"x", .brand "Unbound"⟩],
      fn "numeric" [⟨"x", .brand "Numeric"⟩],
      fn "undeclared" [⟨"x", .record "Missing"⟩],
      fn "brandAsRecord" [⟨"x", .record "Numeric"⟩],
      fn "map" [⟨"m", .orderedMap .int⟩],
      fn "flags" [⟨"m", .orderedMap .bool⟩],
      fn "entry" [⟨"e", .entry .int⟩]] }

#eval show IO Unit from do
  let m := [handmade]
  expect m (call "divisionByZero" [obj [("kind", str "divisionByZero")]]) (s!"\{\"ok\":{int 0}}")
  expect m (call "division" [errOf (obj [("kind", str "divisionByZero")])]) (s!"\{\"ok\":{int 0}}")
  expect m (call "division" [okOf (int 0)]) (s!"\{\"ok\":{int 0}}")
  expectRejected m (call "divisionByZero" [obj [("kind", str "overflow")]])
    "divisionByZero: parameter e: field kind: expected the string \"divisionByZero\", got the string \"overflow\""
  expectRejected m (call "divisionByZero" [obj [("kind", str "divisionByZero"), ("by", int 0)]])
    "divisionByZero: parameter e: extra field by"
  expectRejected m (call "divisionByZero" [obj []])
    "divisionByZero: parameter e: missing field kind"
  expectRejected m (call "divisionByZero" [str "divisionByZero"])
    "divisionByZero: parameter e: expected a DivisionByZero record, got the string \"divisionByZero\""
  expectRejected m (call "division" [errOf (obj [("kind", str "other")])])
    "division: parameter r: field error: field kind: expected the string \"divisionByZero\", got the string \"other\""
  expectRejected m (call "unknownLibrary" [int 1]) "unknownLibrary: parameter x: unknown library type Other"
  expectRejected m (call "loop" [int 1]) "loop: parameter x: Loop is not a brand declared before its use"
  expectRejected m (call "unbound" [int 1]) "unbound: parameter x: the Unbound check failed: unbound m"
  expectRejected m (call "numeric" [int 1]) "numeric: parameter x: the Numeric check gave the int 1, not a boolean"
  expectRejected m (call "undeclared" [obj []]) "undeclared: parameter x: Missing is not a record declared before its use"
  expectRejected m (call "brandAsRecord" [obj []])
    "brandAsRecord: parameter x: Numeric is not a record declared before its use"

private def entryOf (key : Int) (value : String) : String := obj [("key", int key), ("value", value)]

private def mapOf (entries : List (Int × String)) : String :=
  "[" ++ ", ".intercalate (entries.map fun (k, v) => entryOf k v) ++ "]"

-- An ordered map is an array of {key, value} entries with strictly increasing int keys.
#eval show IO Unit from do
  let m := [handmade]
  let zero := s!"\{\"ok\":{int 0}}"
  expect m (call "map" ["[]"]) zero
  expect m (call "map" [mapOf [(1, int 10)]]) zero
  expect m (call "map" [mapOf [(-5, int 10), (-1, int 0), (3, int (-7))]]) zero
  expect m (call "flags" [mapOf [(0, "true"), (1, "false")]]) zero
  expect m (call "entry" [entryOf 4 (int 9)]) zero
  expectRejected m (call "map" [mapOf [(1, int 10), (5, int 20), (3, int 30)]])
    "map: parameter m: element 2: key 3 is not greater than the key 5 before it"
  expectRejected m (call "map" [mapOf [(2, int 10), (2, int 20)]])
    "map: parameter m: element 1: key 2 is not greater than the key 2 before it"
  expectRejected m (call "map" [mapOf [(-1, int 10), (-3, int 20)]])
    "map: parameter m: element 1: key -3 is not greater than the key -1 before it"
  expectRejected m (call "map" [s!"[{entryOf 1 (int 10)}, {obj [("key", int 2)]}]"])
    "map: parameter m: element 1: missing field value"
  expectRejected m (call "map" [s!"[{obj [("key", int 1), ("value", int 10), ("extra", int 0)]}]"])
    "map: parameter m: element 0: extra field extra"
  expectRejected m (call "map" [s!"[{obj [("key", str "a"), ("value", int 10)]}]"])
    "map: parameter m: element 0: field key: expected an int, got the string \"a\""
  expectRejected m (call "map" [mapOf [(1, int 10), (2, "true")]])
    "map: parameter m: element 1: field value: expected an int, got the boolean true"
  expectRejected m (call "flags" [mapOf [(1, int 1)]])
    "flags: parameter m: element 0: field value: expected a boolean, got the int 1"
  expectRejected m (call "map" [s!"[{int 1}]"])
    "map: parameter m: element 0: expected a map entry record, got the int 1"
  expectRejected m (call "map" [entryOf 1 (int 10)])
    "map: parameter m: expected an ordered map array, got a record with keys [key, value]"
  expectRejected m (call "entry" [obj [("value", int 1)]]) "entry: parameter e: missing field key"
  expectRejected m (call "entry" ["[]"]) "entry: parameter e: expected a map entry record, got an array"

private def ledgerRequest (id requester amount : Int) (refund : Bool) : String :=
  obj [("id", int id), ("requester", int requester), ("amount", int amount), ("refund", toString refund)]

-- Every ledger function's parameters: arrays of requests and int counts pass the check and reach `eval`.
#eval show IO Unit from do
  let m := [← Ast.Module.load "Golden/Ledger.ast.json"]
  let requests := s!"[{ledgerRequest 1 7 300 false}, {ledgerRequest 2 8 50 true}, {ledgerRequest 3 7 (-20) false}]"
  let okInt := fun (n : Int) => s!"\{\"ok\":{int n}}"
  expect m (call "purchaseTotal" [requests]) (okInt 280)
  expect m (call "purchaseTotal" ["[]"]) (okInt 0)
  expect m (call "combinedPurchases" [requests, "[]"]) (okInt 280)
  expectPrefix m (call "kindTotals" [requests]) "{\"ok\":{"
  expectPrefix m (call "spendByRequester" [requests]) "{\"ok\":["
  expectPrefix m (call "largestOtherSpend" [requests, int 7]) "{\"ok\":"
  expectPrefix m (call "byAmount" [requests]) "{\"ok\":["
  expectPrefix m (call "largestRequests" [requests, int 2]) "{\"ok\":["
  expectPrefix m (call "largestRequests" [requests, int (-1)]) "{\"ok\":["
  expectPrefix m (call "isSortedByAmount" [requests]) "{\"ok\":"
  expect m (call "spendOfFirst" [requests, int 2]) (okInt 350)
  expectRejected m (call "spendOfFirst" [requests, "true"])
    "spendOfFirst: parameter count: expected an int, got the boolean true"
  expectRejected m (call "purchaseTotal" [s!"[{ledgerRequest 1 7 300 false}, {request 2 50}]"])
    "purchaseTotal: parameter requests: element 1: missing field requester"

private def down : Ast.Function :=
  { name := "down", params := [⟨"n", .int⟩], result := .int
    body := .ite (.bin .gt (.var "n") (.int 0)) (.call "down" [.bin .sub (.var "n") (.int 1)]) (.int 0) }

/-- Two functions of one name, a recursive one, and one that never returns. -/
private def calling : Ast.Module :=
  { version := 4
    source := "calling"
    types := []
    functions := [{ fn "twice" [⟨"x", .int⟩] with body := .int 1 }, { fn "twice" [⟨"x", .bool⟩] with body := .int 2 },
      down, { fn "forever" [⟨"x", .int⟩] with body := .call "forever" [.var "x"] }] }

-- The table answers a name with its first function, and the argument check reads the same one.
#eval show IO Unit from do
  let m := [calling]
  expect m (call "twice" [int 5]) (s!"\{\"ok\":{int 1}}")
  expectRejected m (call "twice" ["true"]) "twice: parameter x: expected an int, got the boolean true"

-- A call may reach any function of the table, itself included, until `callDepth` frames are in use: `down n`
-- takes `n + 1`.
#eval show IO Unit from do
  let m := [calling]
  check "call depth" (Drt.callDepth == 10000)
  expect m (call "down" [int 0]) (s!"\{\"ok\":{int 0}}")
  expect m (call "down" [int (Drt.callDepth - 1)]) (s!"\{\"ok\":{int 0}}")
  expect m (call "down" [int Drt.callDepth]) "{\"error\":\"stack exhausted\"}"
  expect m (call "forever" [int 1]) "{\"error\":\"stack exhausted\"}"

-- A function value that captured values has no JSON form, and the argument check names a function value.
#eval show IO Unit from do
  let closure : Semantics.Value := .closure "f" [.int 1]
  check "closure renders" (match Codec.toJson closure with
    | .error e => e == "the function value f captured values, so it has no JSON form"
    | .ok _ => false)
  let scope : Drt.Scope := { types := [], calls := Drt.calls [calling], functions := Drt.table [calling] }
  check "closure as an int" (match Drt.conforms scope .int closure with
    | .error e => e == "expected an int, got the function value f"
    | .ok _ => false)
  check "captured closure as a function" (match Drt.conforms scope (.function [.int] .int) closure with
    | .error e => e == "the function value f captured values"
    | .ok _ => false)

-- A generic record or union argument is checked with its type arguments in place of its type parameters.
#eval show IO Unit from do
  let pair : Ast.TypeDecl := .generic ["T"] (.record "Pair" [⟨"a", .typeVar "T"⟩, ⟨"b", .typeVar "T"⟩])
  let opt : Ast.TypeDecl := .generic ["T"] (.union "Opt" "kind"
    [[⟨"kind", .literal (.str "some")⟩, ⟨"value", .typeVar "T"⟩], [⟨"kind", .literal (.str "none")⟩]])
  let scope : Drt.Scope := { types := [pair, opt], calls := Semantics.noCalls, functions := [] }
  let pairInt : Ast.Ty := .app (.record "Pair") [.int]
  check "generic record accepted" (Drt.conforms scope pairInt (.record [("a", .int 1), ("b", .int 2)]) matches .ok _)
  check "generic record field checked at its argument" (match Drt.conforms scope pairInt (.record [("a", .int 1), ("b", .bool true)]) with
    | .error e => e == "field b: expected an int, got the boolean true"
    | .ok _ => false)
  check "generic record wrong arity" (match Drt.conforms scope (.app (.record "Pair") [.int, .int]) (.record [("a", .int 1), ("b", .int 2)]) with
    | .error e => e == "Pair takes 1 type arguments, not 2"
    | .ok _ => false)
  let optBool : Ast.Ty := .app (.union "Opt") [.bool]
  check "generic union accepted" (Drt.conforms scope optBool (.record [("kind", .str "some"), ("value", .bool false)]) matches .ok _)
  check "generic union field checked at its argument" (match Drt.conforms scope optBool (.record [("kind", .str "some"), ("value", .int 3)]) with
    | .error e => e == "field value: expected a boolean, got the int 3"
    | .ok _ => false)

private def int1 : Ast.Ty := .function [.int] .int

private def double : Ast.Function :=
  { name := "double", params := [⟨"x", .int⟩], result := .int, body := .bin .mul (.var "x") (.int 2) }

/-- A lambda lifted out of `adder`: its capture `n` first, then its own parameter. -/
private def addN : Ast.Function :=
  { name := "addN", params := [⟨"n", .int⟩, ⟨"x", .int⟩], result := .int, body := .bin .add (.var "n") (.var "x")
    lifted := some { parent := "adder", captures := ["n"] } }

/-- Functions that take and return function values. -/
private def higher : Ast.Module :=
  { version := 5
    source := "higher"
    types := []
    functions := [double, addN, down,
      { fn "adder" [⟨"n", .int⟩] with result := int1, body := .closure "addN" ["n"] },
      { fn "doubler" [] with result := int1, body := .closure "double" [] },
      { fn "countdown" [] with result := int1, body := .closure "down" [] },
      { fn "applyTwice" [⟨"f", int1⟩, ⟨"x", .int⟩] with body := .apply (.var "f") [.apply (.var "f") [.var "x"]] },
      { fn "identity" [⟨"x", .typeVar "T"⟩] with typeParams := ["T"], body := .int 0 },
      { fn "pairs" [⟨"x", .app (.record "Pair") [.int]⟩] with body := .int 0 }] }

private def thenCall (function : String) (args : List String) (lists : List (List String)) : String :=
  let arrays := lists.map fun l => "[" ++ ", ".intercalate l ++ "]"
  s!"\{\"function\": \"{function}\", \"args\": [{", ".intercalate args}], \"then\": [{", ".intercalate arrays}]}"

private def fnRef (name : String) : String := s!"\{\"$fn\":\"{name}\"}"

-- `then` applies the returned function value to each argument list, in order, and replies with their results.
#eval show IO Unit from do
  let m := [higher]
  expect m (thenCall "adder" [int 5] [[int 1], [int (-7)], [int 0]]) s!"\{\"ok\":[{int 6},{int (-2)},{int 5}]}"
  expect m (thenCall "doubler" [] [[int 21]]) s!"\{\"ok\":[{int 42}]}"
  expect m (thenCall "adder" [int 5] []) "{\"ok\":[]}"
  -- Without `then`, a closure that captured nothing crosses by name and one that captured values cannot cross.
  expect m (call "doubler" []) s!"\{\"ok\":{fnRef "double"}}"
  expect m (call "adder" [int 5]) "{\"error\":\"the function value addN captured values, so it has no JSON form\"}"
  -- The first failing application is the reply, as the first throw is in Node.
  expect m (thenCall "adder" [int 5] [[int 1], [int 1, int 2], ["true"]]) "{\"error\":\"arity\"}"
  expect m (thenCall "adder" [int 5] [["true"], [int 1, int 2]]) "{\"error\":\"type error in binop\"}"
  expect m (thenCall "double" [int 5] [[int 1]]) "{\"error\":\"type error in apply\"}"
  expect m (thenCall "double" [int 5] []) "{\"error\":\"type error in apply\"}"
  expect m (thenCall "nope" [] [[int 1]]) "{\"error\":\"unknown function nope\"}"
  expect m (thenCall "adder" [int 5] [["{\"$bigint\":\"007\"}"]]) "{\"error\":\"non-canonical integer \\\"007\\\"\"}"
  -- Each application starts with the full call depth.
  expect m (thenCall "countdown" [] [[int (Drt.callDepth - 1)], [int (Drt.callDepth - 1)]]) s!"\{\"ok\":[{int 0},{int 0}]}"
  expect m (thenCall "countdown" [] [[int Drt.callDepth]]) "{\"error\":\"stack exhausted\"}"
  expectPrefix m "{\"function\": \"adder\", \"args\": [], \"then\": null}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"adder\", \"args\": [], \"then\": {}}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"adder\", \"args\": [], \"then\": [1]}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"adder\", \"args\": [], \"then\": [[]], \"extra\": 1}" "{\"error\":\"bad request:"

-- A function-typed parameter takes a function value naming a table function of its arity; a type parameter, anything.
#eval show IO Unit from do
  let m := [higher]
  expect m (call "applyTwice" [fnRef "double", int 3]) s!"\{\"ok\":{int 12}}"
  expectRejected m (call "applyTwice" [fnRef "nope", int 3])
    "applyTwice: parameter f: the function value nope names no function of the table"
  expectRejected m (call "applyTwice" [fnRef "addN", int 3])
    "applyTwice: parameter f: the function value addN takes 2 parameters, not 1"
  expectRejected m (call "applyTwice" [fnRef "doubler", int 3])
    "applyTwice: parameter f: the function value doubler takes 0 parameters, not 1"
  expectRejected m (call "applyTwice" [int 1, int 3]) "applyTwice: parameter f: expected a function value, got the int 1"
  expectRejected m (call "applyTwice" ["null", int 3]) "applyTwice: parameter f: expected a function value, got null"
  expectRejected m (call "applyTwice" [obj [("fn", str "double")], int 3])
    "applyTwice: parameter f: expected a function value, got a record with keys [fn]"
  expectRejected m (call "applyTwice" [int 3, fnRef "double"])
    "applyTwice: parameter f: expected a function value, got the int 3"
  for x in [int 1, "true", "null", str "s", "[]", obj [], fnRef "double", fnRef "nope"] do
    expect m (call "identity" [x]) s!"\{\"ok\":{int 0}}"
  expectRejected m (call "pairs" [obj []]) "pairs: parameter x: Pair is not a generic record declared before its use"

private def amount (fieldName : String) : Ast.TypeDecl := .record "Amount" [⟨fieldName, .int⟩]

private def lib : Ast.Module :=
  { version := 5, source := "lib.ts", types := [amount "cents"], functions := [double] }

/-- Imports `lib`, whose types it reads and whose `double` it calls. -/
private def app : Ast.Module :=
  { version := 5
    source := "app.ts"
    types := []
    imports := [
      { source := "lib.ts"
        module := "./lib"
        types := lib.types
        functions := [{ name := "double", params := [⟨"x", .int⟩], result := .int }] }]
    functions := [
      { fn "total" [⟨"a", .record "Amount"⟩] with body := .call "double" [.field (.var "a") "cents"] },
      { fn "twiceBy" [⟨"f", int1⟩] with result := int1, body := .closure "double" [] }] }

/-- An unrelated module with its own `Amount`, and a `double` that `lib` listed first shadows. -/
private def other : Ast.Module :=
  { version := 5
    source := "other.ts"
    types := [amount "dollars"]
    functions := [{ fn "dollars" [⟨"a", .record "Amount"⟩] with body := .field (.var "a") "dollars" },
      { fn "double" [⟨"x", .bool⟩] with body := .int 0 }] }

-- The table is every module's functions in the order the files are given; each argument is checked in the types
-- of the module that declares its function.
#eval show IO Unit from do
  check "table order" ((Drt.table [lib, app, other]).map (·.name) == ["double", "total", "twiceBy", "dollars", "double"])
  let m := [lib, app]
  expect m (call "total" [obj [("cents", int 4)]]) s!"\{\"ok\":{int 8}}"
  expect m (call "double" [int 4]) s!"\{\"ok\":{int 8}}"
  expectRejected m (call "total" [obj [("dollars", int 4)]]) "total: parameter a: missing field cents"
  expect m (thenCall "twiceBy" [fnRef "double"] [[int 5]]) s!"\{\"ok\":[{int 10}]}"
  -- Without its import's file the module still reads the imported types, but its call has no function to reach.
  expect [app] (call "total" [obj [("cents", int 4)]]) "{\"error\":\"unknown function double\"}"
  expectRejected [app] (call "twiceBy" [fnRef "double"])
    "twiceBy: parameter f: the function value double names no function of the table"
  let m := [lib, app, other]
  expect m (call "dollars" [obj [("dollars", int 3)]]) s!"\{\"ok\":{int 3}}"
  expectRejected m (call "dollars" [obj [("cents", int 3)]]) "dollars: parameter a: missing field dollars"
  expect m (call "double" [int 4]) s!"\{\"ok\":{int 8}}"
  expectRejected m (call "double" ["true"]) "double: parameter x: expected an int, got the boolean true"
  expect [other, lib] (call "double" ["true"]) s!"\{\"ok\":{int 0}}"

-- An id is any string, and fixed text only a value its declaration lists.
#eval show IO Unit from do
  let scope : Drt.Scope := { types := [.choice "State" ["open", "in-progress"], .brand "WorkerId" .text none], calls := Semantics.noCalls, functions := [] }
  let fails (type : Ast.Ty) (v : Semantics.Value) (message : String) : Bool := match Drt.conforms scope type v with
    | .error e => e == message
    | .ok _ => false
  check "id accepted" (Drt.conforms scope .text (.str "") matches .ok _)
  check "branded id accepted" (Drt.conforms scope (.brand "WorkerId") (.str "w1") matches .ok _)
  check "id refused" (fails .text (.int 1) "expected a string, got the int 1")
  check "fixed text accepted" (Drt.conforms scope (.choice "State") (.str "in-progress") matches .ok _)
  check "unknown fixed text refused" (fails (.choice "State") (.str "closed") "expected a value of State, got the string \"closed\"")
  check "null refused" (fails (.choice "State") .null "expected a value of State, got null")
  check "undeclared choice refused" (fails (.choice "Other") (.str "open") "Other is not a choice declared before its use")

/-- Runs `serve` on `input` and returns what it wrote to stdout and stderr, in order, and its exit code. -/
private def serveOn (m : List Ast.Module) (input : String) : IO (String × UInt32) := do
  let stdin := IO.FS.Stream.ofBuffer (← IO.mkRef { data := input.toUTF8 })
  IO.FS.withIsolatedStreams (do Drt.serve m stdin (← IO.getStdout))

-- A mismatch stops the process with exit 3 before any later line is answered, so Node fails the run.
#eval show IO Unit from do
  let m := [← Ast.Module.load "Golden/Decision.ast.json"]
  let good := call "cents" [int 5]
  let reply := s!"\{\"ok\":{int 5}}"
  let (out, code) ← serveOn m s!"{good}\n{call "cents" ["true"]}\n{good}\n"
  let stopped := s!"{reply}\ndrt-eval: cents: parameter n: expected an int, got the boolean true\n"
  unless code == 3 && out == stopped do
    throw (IO.userError s!"Drt.Tests: serve\n  expected exit 3 and {stopped}\n  got exit {code} and {out}")
  let (out, code) ← serveOn m s!"{good}\n\n{good}\n"
  unless code == 0 && out == s!"{reply}\n{reply}\n" do
    throw (IO.userError s!"Drt.Tests: serve\n  expected exit 0 and two replies\n  got exit {code} and {out}")

end Drt.Tests
