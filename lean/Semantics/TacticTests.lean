import Semantics

open Semantics

/-! `translation_equiv` on collection shapes the ledger sample does not reach: callbacks inside callbacks,
a sort that is not the whole result, and a fold whose callback calls an earlier function. -/

namespace TacticTests

structure P where
  id : Int
  score : Int
  deriving DecidableEq

instance : Encode P := ⟨fun r => .record [("id", encode r.id), ("score", encode r.score)]⟩

@[translation_simp ←] theorem P.encode__mk (id : Int) (score : Int) :
    encode (P.mk id score) = .record [("id", encode id), ("score", encode score)] := rfl

@[translation_simp] theorem P.field__id (r : P) : getField (encode r) "id" = .ok (encode r.id) := rfl

@[translation_simp] theorem P.field__score (r : P) : getField (encode r) "score" = .ok (encode r.score) := rfl

def doubledSum (xss : List (List Int)) : Int :=
  xss.foldl (fun total xs => total + (xs.map (fun x => x * 2)).foldl (fun s y => s + y) (0 : Int)) (0 : Int)

def doubledSum__ast : FunDecl where
  name := "doubledSum"
  params := ["xss"]
  body := .foldl (.var "xss") (.int 0) "total" "xs" (.bin .add (.var "total") (.foldl (.map (.var "xs") "x" (.bin .mul (.var "x") (.int 2))) (.int 0) "s" "y" (.bin .add (.var "s") (.var "y"))))

def table__doubledSum : Calls := extend noCalls doubledSum__ast

theorem doubledSum__correct (xss : List (List Int)) :
    table__doubledSum "doubledSum" [encode xss] = .ok (encode (doubledSum xss)) := by
  translation_equiv [table__doubledSum, doubledSum__ast, doubledSum]

def topTwo (ps : List P) : List P :=
  slice (sortBy (ps.filter (fun p => p.score > 0)) (fun p => 0 - p.score)) 0 2

def topTwo__ast : FunDecl where
  name := "topTwo"
  params := ["ps"]
  body := .slice (.sortBy (.filter (.var "ps") "p" (.bin .gt (.field (.var "p") "score") (.int 0))) "p" (.bin .sub (.int 0) (.field (.var "p") "score"))) (.int 0) (.int 2)

def table__topTwo : Calls := extend table__doubledSum topTwo__ast

theorem topTwo__correct (ps : List P) :
    table__topTwo "topTwo" [encode ps] = .ok (encode (topTwo ps)) := by
  translation_equiv [table__topTwo, topTwo__ast, topTwo]

def bump (p : P) : P := { id := p.id, score := p.score + 1 }

def bump__ast : FunDecl where
  name := "bump"
  params := ["p"]
  body := .record [("id", .field (.var "p") "id"), ("score", .bin .add (.field (.var "p") "score") (.int 1))]

def table__bump : Calls := extend table__topTwo bump__ast

theorem bump__correct (p : P) : table__bump "bump" [encode p] = .ok (encode (bump p)) := by
  translation_equiv [table__bump, bump__ast, bump]

def bumpedCount (ps : List P) : Int :=
  ((ps.map (fun p => bump p)).filter (fun p => p.score > 1)).length

def bumpedCount__ast : FunDecl where
  name := "bumpedCount"
  params := ["ps"]
  body := .length (.filter (.map (.var "ps") "p" (.call "bump" [.var "p"])) "p" (.bin .gt (.field (.var "p") "score") (.int 1)))

def table__bumpedCount : Calls := extend table__bump bumpedCount__ast

theorem bumpedCount__correct (ps : List P) :
    table__bumpedCount "bumpedCount" [encode ps] = .ok (encode (bumpedCount ps)) := by
  translation_equiv [table__bumpedCount, bumpedCount__ast, bumpedCount, bump__correct]

instance : EncodeNotNull P := ⟨fun r => by cases r <;> simp [P.encode__mk]⟩

/- The known limit: a callback that case-splits on a value computed inside it (here `elementAt`) proves only
when its fold is the whole result. Here the fold is an operand of `+`, so `rfl` must fix the step before
the split can happen, and the tactic leaves goals open. This example fails the build once a fix makes
`translation_equiv` close the goal: then replace it with a real `firstScores__correct`. -/
def firstScores (ps : List P) (n : Int) : Int :=
  ((range 0 n).foldl (fun s i => ((let p : Option P := elementAt ps i; (match p with | none => s | some p => s + p.score)) : Int)) (0 : Int)) + 1

def firstScores__ast : FunDecl where
  name := "firstScores"
  params := ["ps", "n"]
  body := .bin .add (.foldl (.range (.int 0) (.var "n")) (.int 0) "s" "i" (.let_ "p" (.elementAt (.var "ps") (.var "i")) (.ite (.bin .eq (.var "p") (.null)) (.var "s") (.bin .add (.var "s") (.field (.var "p") "score"))))) (.int 1)

def table__firstScores : Calls := extend table__bumpedCount firstScores__ast

example (ps : List P) (n : Int) :
    table__firstScores "firstScores" [encode ps, encode n] = .ok (encode (firstScores ps n)) ∨ True := by
  fail_if_success (left; translation_equiv [table__firstScores, firstScores__ast, firstScores]; done)
  exact .inr trivial

end TacticTests
