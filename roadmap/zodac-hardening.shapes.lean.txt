-- Generated from Acceptance/Shapes.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.Shapes

open Semantics

structure R where
  x : Int

instance : Encode R := ⟨fun r => .record [("x", encode r.x)]⟩

@[translation_simp ←] theorem R.encode_mk (x : Int) :
    encode (R.mk x) = .record [("x", encode x)] := rfl

@[translation_simp] theorem R.field_x (r : R) : getField (encode r) "x" = .ok (encode r.x) := rfl

@[translation_def] def litCmp (a : Int) : Int :=
  if ((1 - 2) : Int) < 0 then
    a
  else
    0

@[translation_def] def foldCmp (xs : List Int) : Int :=
  if ((xs.foldl (fun acc i => acc - 1) (0 : Int)) : Int) < 0 then
    1
  else
    0

@[translation_def] def recvIte (c : Int) : Int :=
  ((if c < 0 then { x := 1 } else { x := 2 }) : R).x

@[translation_def] def recvLet (c : Int) : Int :=
  ((let y : Int := c; { x := y }) : R).x

@[translation_def] def recvFold (xs : List Int) : Int :=
  ((xs.foldl (fun a i => ((if a.x < i then { x := i } else { x := a.x }) : R)) ((if (0 : Int) < 1 then { x := 1 } else { x := 2 }) : R)) : R).x

def litCmp_ast : FunDecl where
  name := "litCmp"
  params := ["a"]
  body := .ite (.bin .lt (.bin .sub (.int 1) (.int 2)) (.int 0)) (.var "a") (.int 0)

def table_litCmp : Calls := extend noCalls litCmp_ast

def foldCmp_ast : FunDecl where
  name := "foldCmp"
  params := ["xs"]
  body := .ite (.bin .lt (.foldl (.var "xs") (.int 0) "acc" "i" (.bin .sub (.var "acc") (.int 1))) (.int 0)) (.int 1) (.int 0)

def table_foldCmp : Calls := extend table_litCmp foldCmp_ast

def recvIte_ast : FunDecl where
  name := "recvIte"
  params := ["c"]
  body := .field (.ite (.bin .lt (.var "c") (.int 0)) (.record [("x", .int 1)]) (.record [("x", .int 2)])) "x"

def table_recvIte : Calls := extend table_foldCmp recvIte_ast

def recvLet_ast : FunDecl where
  name := "recvLet"
  params := ["c"]
  body := .field (.let_ "y" (.var "c") (.record [("x", .var "y")])) "x"

def table_recvLet : Calls := extend table_recvIte recvLet_ast

def recvFold_ast : FunDecl where
  name := "recvFold"
  params := ["xs"]
  body := .field (.foldl (.var "xs") (.ite (.bin .lt (.int 0) (.int 1)) (.record [("x", .int 1)]) (.record [("x", .int 2)])) "a" "i" (.ite (.bin .lt (.field (.var "a") "x") (.var "i")) (.record [("x", .var "i")]) (.record [("x", .field (.var "a") "x")]))) "x"

def table_recvFold : Calls := extend table_recvLet recvFold_ast

end Acceptance.Shapes
