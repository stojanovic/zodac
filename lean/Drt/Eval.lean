import Ast.Json
import Codec.Value

/-! Answers one DRT request line by running `eval` through the call table the equivalence theorems use. -/

namespace Drt

open Lean (Json)

def table (m : Ast.Module) : Semantics.Calls :=
  m.functions.foldl (fun calls f => Semantics.extend calls f.toFunDecl) Semantics.noCalls

private def request (line : String) : Except String (String × List Json) := do
  let j ← Json.parse line
  let .obj kvs := j | throw "expected an object"
  let function ← (← j.getObjVal? "function").getStr?
  let args ← (← j.getObjVal? "args").getArr?
  unless kvs.toList.length == 2 do throw "expected only the keys function and args"
  return (function, args.toList)

private def reply (key : String) (value : Json) : String := (Json.mkObj [(key, value)]).compress

def answer (m : Ast.Module) (line : String) : String :=
  let result : Except String Json := do
    let (function, args) ← (request line).mapError (s!"bad request: {·}")
    Codec.toJson (← table m function (← args.mapM Codec.fromJson))
  match result with
  | .ok value => reply "ok" value
  | .error message => reply "error" (.str message)

end Drt
