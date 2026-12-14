import Drt.Eval

namespace Drt.Tests

private def expect (m : Ast.Module) (line expected : String) : IO Unit := do
  let got := Drt.answer m line
  unless got == expected do throw (IO.userError s!"Drt.Tests: {line}\n  expected {expected}\n  got      {got}")

private def expectPrefix (m : Ast.Module) (line expected : String) : IO Unit := do
  let got := Drt.answer m line
  unless got.startsWith expected do
    throw (IO.userError s!"Drt.Tests: {line}\n  expected a reply starting {expected}\n  got {got}")

private def int (n : Int) : String := s!"\{\"$bigint\":\"{n}\"}"

private def limits := s!"\{\"autoApprove\":{int 25000},\"hard\":{int 100000}}"

private def totals (approved escalated rejected : Int) : String :=
  s!"\{\"approved\":{int approved},\"escalated\":{int escalated},\"rejected\":{int rejected}}"

private def request (id amount : Int) : String := s!"\{\"id\":{int id},\"amount\":{int amount}}"

private def call (function : String) (args : List String) : String :=
  s!"\{\"function\": \"{function}\", \"args\": [{", ".intercalate args}]}"

private def ok (approved escalated rejected : Int) : String := s!"\{\"ok\":{totals approved escalated rejected}}"

#eval show IO Unit from do
  let m ← Ast.Module.load "Golden/Purchase.ast.json"
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 4000])
    "{\"ok\":{\"approved\":{\"$bigint\":\"24000\"},\"escalated\":{\"$bigint\":\"0\"},\"rejected\":{\"$bigint\":\"0\"}}}"
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 5000]) (ok 25000 0 0)
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 5001]) (ok 20000 5001 0)
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 80000]) (ok 20000 80000 0)
  expect m (call "decideRequest" [limits, totals 20000 0 0, request 1 80001]) (ok 20000 0 80001)
  expect m (call "decideRequest" [limits, totals (-7) 0 0, request 1 (-3)]) (ok (-10) 0 0)
  -- decideMonth reaches decideRequest only if the table adds functions in source order.
  expect m (call "decideMonth" [limits, totals 20000 0 0, s!"[{request 1 4000}, {request 2 4000}]"])
    (ok 24000 4000 0)
  expect m (call "decideMonth" [limits, totals 5 6 7, "[]"]) (ok 5 6 7)
  -- drt-eval passes each line with its line ending.
  expect m (call "decideMonth" [limits, totals 5 6 7, "[]"] ++ "\n") (ok 5 6 7)
  expect m (call "decideMonth" [limits, totals 5 6 7, "[]"] ++ "\r\n") (ok 5 6 7)

#eval show IO Unit from do
  let m ← Ast.Module.load "Golden/Purchase.ast.json"
  expect m (call "nope" []) "{\"error\":\"unknown function nope\"}"
  expect m (call "decideRequest" [limits, totals 20000 0 0]) "{\"error\":\"arity\"}"
  expect m (call "decideRequest" [limits, totals 20000 0 0, s!"\{\"id\":{int 1}}"]) "{\"error\":\"unbound amount\"}"
  expect m (call "decideRequest" [limits, totals 0 0 0, "{\"$bigint\":\"007\"}"])
    "{\"error\":\"non-canonical integer \\\"007\\\"\"}"
  expectPrefix m "{\"function\": 3}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"nope\"}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"nope\", \"args\": {}}" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"nope\", \"args\": [], \"extra\": 1}" "{\"error\":\"bad request:"
  expectPrefix m "[\"nope\", []]" "{\"error\":\"bad request:"
  expectPrefix m "{\"function\": \"nope\", \"args\": []" "{\"error\":\"bad request:"

end Drt.Tests
