import Ast.Json

/-! Runtime values to and from the canonical JSON the TypeScript codec in `packages/codec` writes. -/

namespace Codec

open Lean (Json)
open Semantics (Value)

private def isIdent (s : String) : Bool :=
  match s.toList with
  | c :: rest => (c.isAlpha || c == '_') && rest.all fun c => c.isAlphanum || c == '_'
  | [] => false

private def checkNames (names : List String) : Except String Unit := do
  if let some bad := names.find? (!isIdent ·) then throw s!"field name \"{bad}\" is not an identifier"
  -- `Json.mkObj` keeps one entry per key, so a duplicate would vanish instead of failing.
  if names.eraseDups.length != names.length then throw "duplicate field name"

partial def toJson : Value → Except String Json
  | .int n => pure (Json.mkObj [("$bigint", .str (toString n))])
  | .bool _ => throw "booleans are not runtime values"
  | .array items => return .arr (← items.toArray.mapM toJson)
  | .record fields => do
    checkNames (fields.map (·.1))
    return Json.mkObj (← fields.mapM fun (k, v) => return (k, ← toJson v))

partial def fromJson (j : Json) : Except String Value := do
  match j with
  | .arr items => return .array (← items.toList.mapM fromJson)
  | .obj kvs =>
    let pairs := kvs.toList
    if pairs.any (·.1 == "$bigint") then
      match pairs with
      | [(_, .str s)] => return .int (← Ast.parseInt s)
      | [_] => throw "$bigint must be a string"
      | _ => throw "$bigint object with other keys"
    checkNames (pairs.map (·.1))
    return .record (← pairs.mapM fun (k, v) => return (k, ← fromJson v))
  | _ => throw s!"not a runtime value: {j.compress}"

def render (v : Value) : Except String String := (toJson v).map Lean.Json.compress

def parse (s : String) : Except String Value := Lean.Json.parse s >>= fromJson

end Codec
