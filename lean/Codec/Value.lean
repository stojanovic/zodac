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
  | .bool b => pure (.bool b)
  | .str s => pure (.str s)
  | .null => pure .null
  | .array items => return .arr (← items.toArray.mapM toJson)
  | .record fields => do
    checkNames (fields.map (·.1))
    return Json.mkObj (← fields.mapM fun (k, v) => return (k, ← toJson v))
  | .closure f [] => do
    if f.isEmpty then throw "a function value with an empty name"
    return Json.mkObj [("$fn", .str f)]
  -- Captured values would have to cross as JavaScript closure state, which has no JSON form.
  | .closure f _ => throw s!"the function value {f} captured values, so it has no JSON form"

partial def fromJson (j : Json) : Except String Value := do
  match j with
  | .str s => return .str s
  | .null => return .null
  | .bool b => return .bool b
  | .arr items => return .array (← items.toList.mapM fromJson)
  | .obj kvs =>
    let pairs := kvs.toList
    if pairs.any (·.1 == "$bigint") then
      match pairs with
      | [(_, .str s)] => return .int (← Ast.parseInt s)
      | [_] => throw "$bigint must be a string"
      | _ => throw "$bigint object with other keys"
    if pairs.any (·.1 == "$fn") then
      match pairs with
      | [(_, .str "")] => throw "$fn must name a function"
      | [(_, .str f)] => return .closure f []
      | [_] => throw "$fn must be a string"
      | _ => throw "$fn object with other keys"
    checkNames (pairs.map (·.1))
    return .record (← pairs.mapM fun (k, v) => return (k, ← fromJson v))
  | _ => throw s!"not a runtime value: {j.compress}"

/-- `Json.compress` writes tab, backspace and form feed as `\u0009`, `\u0008`, `\u000c`; JavaScript's canonical
text uses `\t`, `\b`, `\f`. Every backslash in compressed output starts an escape, so pairs are copied whole. -/
private def shortEscapes : List Char → List Char
  | '\\' :: 'u' :: '0' :: '0' :: '0' :: '9' :: rest => '\\' :: 't' :: shortEscapes rest
  | '\\' :: 'u' :: '0' :: '0' :: '0' :: '8' :: rest => '\\' :: 'b' :: shortEscapes rest
  | '\\' :: 'u' :: '0' :: '0' :: '0' :: 'c' :: rest => '\\' :: 'f' :: shortEscapes rest
  | '\\' :: c :: rest => '\\' :: c :: shortEscapes rest
  | c :: rest => c :: shortEscapes rest
  | [] => []

def render (v : Value) : Except String String :=
  (toJson v).map fun j => String.ofList (shortEscapes j.compress.toList)

private def hexDigit? (c : Char) : Option Nat :=
  if c.isDigit then some (c.toNat - '0'.toNat)
  else if 'a' ≤ c && c ≤ 'f' then some (c.toNat - 'a'.toNat + 10)
  else if 'A' ≤ c && c ≤ 'F' then some (c.toNat - 'A'.toNat + 10)
  else none

private def codeUnit? (digits : List Char) : Option Nat :=
  digits.foldlM (fun n c => return n * 16 + (← hexDigit? c)) 0

private def isLow (unit : Nat) : Bool := 0xDC00 ≤ unit && unit ≤ 0xDFFF

/-- Scans raw JSON text. Outside a string a backslash is already a syntax error, so this only adds rejections. -/
private def hasLoneSurrogate : List Char → Bool
  | '\\' :: 'u' :: a :: b :: c :: d :: rest =>
    match codeUnit? [a, b, c, d] with
    | some unit =>
      if 0xD800 ≤ unit && unit ≤ 0xDBFF then
        match rest with
        | '\\' :: 'u' :: e :: f :: g :: h :: after =>
          if (codeUnit? [e, f, g, h]).any isLow then hasLoneSurrogate after else true
        | _ => true
      else isLow unit || hasLoneSurrogate rest
    | none => hasLoneSurrogate rest
  | '\\' :: _ :: rest => hasLoneSurrogate rest
  | _ :: rest => hasLoneSurrogate rest
  | [] => false

-- `Lean.Json.parse` decodes an unpaired surrogate escape to a replacement character, where the TypeScript codec rejects it.
def parse (s : String) : Except String Value := do
  if hasLoneSurrogate s.toList then throw "a string with a lone surrogate escape"
  Lean.Json.parse s >>= fromJson

end Codec
