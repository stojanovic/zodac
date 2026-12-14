import Lean
import Semantics.Core

/-! Reads the frontend's AST JSON, version 2, as `roadmap/zodac-1a-trust-chain.ast-schema.md` specifies. -/

namespace Ast

open Lean (Json)

inductive Ty where
  | int
  | record (name : String)
  | array (element : Ty)
  deriving Repr, BEq

/-- `Semantics.Expr` plus the types the translator writes: a `let`'s value type and a record's name. -/
inductive Expr where
  | int (n : Int)
  | var (x : String)
  | bin (op : Semantics.BinOp) (a b : Expr)
  | ite (c t e : Expr)
  | let_ (x : String) (type : Ty) (v body : Expr)
  | record (type : String) (fields : List (String × Expr))
  | field (r : Expr) (name : String)
  | call (f : String) (args : List Expr)
  | foldl (xs init : Expr) (acc item : String) (body : Expr)
  deriving Repr, Inhabited

mutual
def Expr.erase : Expr → Semantics.Expr
  | .int n => .int n
  | .var x => .var x
  | .bin op a b => .bin op a.erase b.erase
  | .ite c t e => .ite c.erase t.erase e.erase
  | .let_ x _ v body => .let_ x v.erase body.erase
  | .record _ fs => .record (Expr.eraseFields fs)
  | .field r name => .field r.erase name
  | .call f args => .call f (Expr.eraseArgs args)
  | .foldl xs init acc item body => .foldl xs.erase init.erase acc item body.erase
def Expr.eraseFields : List (String × Expr) → List (String × Semantics.Expr)
  | [] => []
  | (n, e) :: rest => (n, e.erase) :: Expr.eraseFields rest
def Expr.eraseArgs : List Expr → List Semantics.Expr
  | [] => []
  | e :: rest => e.erase :: Expr.eraseArgs rest
end

structure Field where
  name : String
  type : Ty
  deriving Repr

structure TypeDecl where
  name : String
  fields : List Field
  deriving Repr

structure Param where
  name : String
  type : Ty
  deriving Repr

structure Function where
  name : String
  params : List Param
  result : Ty
  body : Expr
  deriving Repr

structure Module where
  version : Nat
  source : String
  types : List TypeDecl
  functions : List Function
  deriving Repr

private def str (j : Json) (key : String) : Except String String := do
  (← j.getObjVal? key).getStr?

private def list (j : Json) (key : String) : Except String (List Json) := do
  return (← (← j.getObjVal? key).getArr?).toList

/-- A decimal integer in canonical form: no leading zeros, no `-0`. The value codec reads `$bigint` with it too. -/
def parseInt (s : String) : Except String Int :=
  let (negative, digits) := match s.toList with
    | '-' :: rest => (true, rest)
    | cs => (false, cs)
  let canonical := match digits with
    | ['0'] => !negative
    | d :: rest => d != '0' && d.isDigit && rest.all Char.isDigit
    | [] => false
  if canonical then
    let n : Int := digits.foldl (fun n c => n * 10 + (c.toNat - '0'.toNat)) 0
    pure (if negative then -n else n)
  else throw s!"non-canonical integer \"{s}\""

private def binOp (kind op : String) : Except String Semantics.BinOp :=
  match kind, op with
  | "bin", "add" => pure .add
  | "bin", "sub" => pure .sub
  | "bin", "mul" => pure .mul
  | "cmp", "lt" => pure .lt
  | "cmp", "le" => pure .le
  | "cmp", "gt" => pure .gt
  | "cmp", "ge" => pure .ge
  | "cmp", "eq" => pure .eq
  | "cmp", "ne" => pure .ne
  | _, _ => throw s!"unknown operator \"{op}\" for {kind}"

partial def Ty.fromJson? (j : Json) : Except String Ty := do
  match ← str j "kind" with
  | "int" => pure .int
  | "record" => return .record (← str j "name")
  | "array" => return .array (← Ty.fromJson? (← j.getObjVal? "element"))
  | k => throw s!"unknown type kind \"{k}\""

partial def exprFromJson? (j : Json) : Except String Expr := do
  let sub (key : String) : Except String Expr := do exprFromJson? (← j.getObjVal? key)
  match ← str j "kind" with
  | "int" => return .int (← parseInt (← str j "value"))
  | "var" => return .var (← str j "name")
  | kind@"bin" | kind@"cmp" => return .bin (← binOp kind (← str j "op")) (← sub "left") (← sub "right")
  | "if" => return .ite (← sub "cond") (← sub "then") (← sub "else")
  | "let" => return .let_ (← str j "name") (← Ty.fromJson? (← j.getObjVal? "type")) (← sub "value") (← sub "body")
  | "record" =>
    let type ← str j "type"
    let fields ← (← list j "fields").mapM fun f => do return (← str f "name", ← exprFromJson? (← f.getObjVal? "value"))
    return .record type fields
  | "field" => return .field (← sub "record") (← str j "name")
  | "call" => return .call (← str j "fn") (← (← list j "args").mapM exprFromJson?)
  | "fold" => return .foldl (← sub "array") (← sub "init") (← str j "acc") (← str j "item") (← sub "body")
  | k => throw s!"unknown expression kind \"{k}\""

private def typed (j : Json) : Except String (String × Ty) := do
  return (← str j "name", ← Ty.fromJson? (← j.getObjVal? "type"))

private def typeDeclFromJson? (j : Json) : Except String TypeDecl := do
  let fields ← (← list j "fields").mapM fun f => do
    let (name, type) ← typed f
    return ({ name, type } : Field)
  return { name := ← str j "name", fields }

private def functionFromJson? (j : Json) : Except String Function := do
  let params ← (← list j "params").mapM fun p => do
    let (name, type) ← typed p
    return ({ name, type } : Param)
  return {
    name := ← str j "name"
    params
    result := ← Ty.fromJson? (← j.getObjVal? "result")
    body := ← exprFromJson? (← j.getObjVal? "body") }

def Module.fromJson? (j : Json) : Except String Module := do
  let version ← (← j.getObjVal? "version").getNat?
  unless version == 2 do throw s!"unsupported AST version {version}"
  return {
    version
    source := ← str j "source"
    types := ← (← list j "types").mapM typeDeclFromJson?
    functions := ← (← list j "functions").mapM functionFromJson? }

def Module.load (path : System.FilePath) : IO Module := do
  let text ← try IO.FS.readFile path catch e => throw (IO.userError s!"{path}: {e}")
  match Lean.Json.parse text >>= Module.fromJson? with
  | .ok m => pure m
  | .error message => throw (IO.userError s!"{path}: {message}")

def Function.toFunDecl (f : Function) : Semantics.FunDecl := ⟨f.name, f.params.map (·.name), f.body.erase⟩

end Ast
