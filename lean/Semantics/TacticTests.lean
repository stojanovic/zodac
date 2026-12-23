import Semantics

open Semantics

/-! `translation_equiv` on collection shapes the ledger sample does not reach: callbacks inside callbacks,
a sort that is not the whole result, a fold whose callback calls an earlier function, and a callback that
case-splits on a value it computes. -/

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

instance : EncodeNotNull P := ⟨fun r => by cases r <;> simp [P.encode__mk]⟩

def doubledSum (xss : List (List Int)) : Int :=
  xss.foldl (fun total xs => total + (xs.map (fun x => x * 2)).foldl (fun s y => s + y) (0 : Int)) (0 : Int)

def doubledSum__ast : FunDecl where
  name := "doubledSum"
  params := ["xss"]
  body := .foldl (.var "xss") (.int 0) "total" "xs" (.bin .add (.var "total") (.foldl (.map (.var "xs") "x" (.bin .mul (.var "x") (.int 2))) (.int 0) "s" "y" (.bin .add (.var "s") (.var "y"))))

def topTwo (ps : List P) : List P :=
  slice (sortBy (ps.filter (fun p => p.score > 0)) (fun p => 0 - p.score)) 0 2

def topTwo__ast : FunDecl where
  name := "topTwo"
  params := ["ps"]
  body := .slice (.sortBy (.filter (.var "ps") "p" (.bin .gt (.field (.var "p") "score") (.int 0))) "p" (.bin .sub (.int 0) (.field (.var "p") "score"))) (.int 0) (.int 2)

def bump (p : P) : P := { id := p.id, score := p.score + 1 }

def bump__ast : FunDecl where
  name := "bump"
  params := ["p"]
  body := .record [("id", .field (.var "p") "id"), ("score", .bin .add (.field (.var "p") "score") (.int 1))]

def bumpedCount (ps : List P) : Int :=
  ((ps.map (fun p => bump p)).filter (fun p => p.score > 1)).length

def bumpedCount__ast : FunDecl where
  name := "bumpedCount"
  params := ["ps"]
  body := .length (.filter (.map (.var "ps") "p" (.call "bump" [.var "p"])) "p" (.bin .gt (.field (.var "p") "score") (.int 1)))

/-- A callback that case-splits on a value it computes (`elementAt`), inside an operand of `+`. Before the
per-step hint this proved only when the fold was the whole result. -/
def firstScores (ps : List P) (n : Int) : Int :=
  ((range 0 n).foldl (fun s i => ((let p : Option P := elementAt ps i; (match p with | none => s | some p => s + p.score)) : Int)) (0 : Int)) + 1

def firstScores__ast : FunDecl where
  name := "firstScores"
  params := ["ps", "n"]
  body := .bin .add (.foldl (.range (.int 0) (.var "n")) (.int 0) "s" "i" (.let_ "p" (.elementAt (.var "ps") (.var "i")) (.ite (.bin .eq (.var "p") (.null)) (.var "s") (.bin .add (.var "s") (.field (.var "p") "score"))))) (.int 1)

structure Q where
  amount : Int
  bonus : Option Int
  deriving DecidableEq

instance : Encode Q := ⟨fun r => .record [("amount", encode r.amount), ("bonus", encode r.bonus)]⟩

@[translation_simp ←] theorem Q.encode__mk (amount : Int) (bonus : Option Int) :
    encode (Q.mk amount bonus) = .record [("amount", encode amount), ("bonus", encode bonus)] := rfl

@[translation_simp] theorem Q.field__amount (r : Q) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

@[translation_simp] theorem Q.field__bonus (r : Q) : getField (encode r) "bonus" = .ok (encode r.bonus) := rfl

/-- What `v ?? fallback` erases to. -/
def coalesced (v fallback : Expr) : Expr := .ite (.bin .eq v .null) fallback v

/-- `??` on a field: no variable to case-split on. -/
def bonusOf (q : Q) : Int := q.bonus.getD 0

def bonusOf__ast : FunDecl where
  name := "bonusOf"
  params := ["q"]
  body := .ite (.bin .eq (.field (.var "q") "bonus") .null) (.int 0) (.field (.var "q") "bonus")

/-- `??` on a constant that holds a field, as an operand, with a computed fallback. -/
def withBonus (q : Q) : Int :=
  let bonus : Option Int := q.bonus
  q.amount - (bonus.getD (q.amount * 2))

def withBonus__ast : FunDecl where
  name := "withBonus"
  params := ["q"]
  body := .let_ "bonus" (.field (.var "q") "bonus") (.bin .sub (.field (.var "q") "amount") (.ite (.bin .eq (.var "bonus") .null) (.bin .mul (.field (.var "q") "amount") (.int 2)) (.var "bonus")))

/-- `??` on a field in a callback whose combinator is not the whole result. -/
def bonuses (qs : List Q) : Int :=
  (qs.foldl (fun s q => s + (q.bonus.getD 0)) (0 : Int)) + 1

def bonuses__ast : FunDecl where
  name := "bonuses"
  params := ["qs"]
  body := .bin .add (.foldl (.var "qs") (.int 0) "s" "q" (.bin .add (.var "s") (.ite (.bin .eq (.field (.var "q") "bonus") .null) (.int 0) (.field (.var "q") "bonus")))) (.int 1)

def table : Table :=
  [doubledSum__ast, topTwo__ast, bump__ast, bumpedCount__ast, firstScores__ast, bonusOf__ast, withBonus__ast, bonuses__ast]

theorem doubledSum__limit (xss : List (List Int)) :
    limit table "doubledSum" [encode xss] = .ok (encode (doubledSum xss)) := by
  translation_call doubledSum__ast [doubledSum__ast, doubledSum]

theorem topTwo__limit (ps : List P) :
    limit table "topTwo" [encode ps] = .ok (encode (topTwo ps)) := by
  translation_call topTwo__ast [topTwo__ast, topTwo]

theorem bump__limit (p : P) : limit table "bump" [encode p] = .ok (encode (bump p)) := by
  translation_call bump__ast [bump__ast, bump]

theorem bumpedCount__limit (ps : List P) :
    limit table "bumpedCount" [encode ps] = .ok (encode (bumpedCount ps)) := by
  translation_call bumpedCount__ast [bumpedCount__ast, bumpedCount, bump__limit]

/-- The step hint is the Lean callback the translator rendered, passed in the order the callbacks are
rewritten. With the step known, its goal can case-split before anything has to be unified. -/
theorem firstScores__limit (ps : List P) (n : Int) :
    limit table "firstScores" [encode ps, encode n] = .ok (encode (firstScores ps n)) := by
  translation_call firstScores__ast [firstScores__ast, firstScores]
    steps [fun s i => ((let p : Option P := elementAt ps i; (match p with | none => s | some p => s + p.score)) : Int)]

theorem bonusOf__limit (q : Q) : limit table "bonusOf" [encode q] = .ok (encode (bonusOf q)) := by
  translation_call bonusOf__ast [bonusOf__ast, bonusOf]

theorem withBonus__limit (q : Q) : limit table "withBonus" [encode q] = .ok (encode (withBonus q)) := by
  translation_call withBonus__ast [withBonus__ast, withBonus]

theorem bonuses__limit (qs : List Q) : limit table "bonuses" [encode qs] = .ok (encode (bonuses qs)) := by
  translation_call bonuses__ast [bonuses__ast, bonuses]

theorem firstScores__correct (ps : List P) (n : Int) :
    Returns table "firstScores" [encode ps, encode n] (encode (firstScores ps n)) :=
  limit_ok.mp (firstScores__limit ps n)

end TacticTests
