-- Generated from Acceptance/Shapes.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.Shapes

open Semantics

structure R where
  x : Int
  deriving DecidableEq

instance : Encode R := ⟨fun r => .record [("x", encode r.x)]⟩

@[translation_simp ←] theorem R.encode__mk (x : Int) :
    encode (R.mk x) = .record [("x", encode x)] := rfl

@[translation_simp] theorem R.field__x (r : R) : getField (encode r) "x" = .ok (encode r.x) := rfl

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

def litCmp__ast : FunDecl where
  name := "litCmp"
  params := ["a"]
  body := .ite (.bin .lt (.bin .sub (.int 1) (.int 2)) (.int 0)) (.var "a") (.int 0)

def table__litCmp : Calls := extend noCalls litCmp__ast

def foldCmp__ast : FunDecl where
  name := "foldCmp"
  params := ["xs"]
  body := .ite (.bin .lt (.foldl (.var "xs") (.int 0) "acc" "i" (.bin .sub (.var "acc") (.int 1))) (.int 0)) (.int 1) (.int 0)

def table__foldCmp : Calls := extend table__litCmp foldCmp__ast

def recvIte__ast : FunDecl where
  name := "recvIte"
  params := ["c"]
  body := .field (.ite (.bin .lt (.var "c") (.int 0)) (.record [("x", .int 1)]) (.record [("x", .int 2)])) "x"

def table__recvIte : Calls := extend table__foldCmp recvIte__ast

def recvLet__ast : FunDecl where
  name := "recvLet"
  params := ["c"]
  body := .field (.let_ "y" (.var "c") (.record [("x", .var "y")])) "x"

def table__recvLet : Calls := extend table__recvIte recvLet__ast

def recvFold__ast : FunDecl where
  name := "recvFold"
  params := ["xs"]
  body := .field (.foldl (.var "xs") (.ite (.bin .lt (.int 0) (.int 1)) (.record [("x", .int 1)]) (.record [("x", .int 2)])) "a" "i" (.ite (.bin .lt (.field (.var "a") "x") (.var "i")) (.record [("x", .var "i")]) (.record [("x", .field (.var "a") "x")]))) "x"

def table__recvFold : Calls := extend table__recvLet recvFold__ast

end Acceptance.Shapes
