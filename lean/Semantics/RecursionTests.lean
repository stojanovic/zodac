import Semantics

open Semantics

/-! Recursion in the renderer's style: a recursive union, the tail from `uncons`, and a bigint countdown.
Each `__limit` theorem is proven by induction following the Lean definition; `translation_call` rewrites
the recursive calls with the induction hypotheses in context. -/

namespace RecursionTests

/-- `type Tier = { kind: 'flat'; rate: bigint } | { kind: 'split'; first: Tier; rest: Tier }` -/
inductive Tier where
  | flat (rate : Int)
  | split (first : Tier) (rest : Tier)
  deriving DecidableEq

/-- A recursive union encodes through a recursive function, not an anonymous instance. -/
def Tier.toValue : Tier → Value
  | .flat rate => .record [("kind", .str "flat"), ("rate", encode rate)]
  | .split first rest => .record [("kind", .str "split"), ("first", Tier.toValue first), ("rest", Tier.toValue rest)]

instance : Encode Tier := ⟨Tier.toValue⟩

@[translation_simp] theorem Tier.encode__flat (rate : Int) :
    encode (Tier.flat rate) = .record [("kind", .str "flat"), ("rate", encode rate)] := rfl

@[translation_simp] theorem Tier.encode__split (first : Tier) (rest : Tier) :
    encode (Tier.split first rest) = .record [("kind", .str "split"), ("first", encode first), ("rest", encode rest)] := rfl

instance : EncodeNotNull Tier := ⟨fun t => by cases t <;> nofun⟩

/-- `function tierTotal(t: Tier): bigint` — a switch on the tag, recursing on both halves. -/
@[translation_def] def tierTotal (t : Tier) : Int :=
  match t with
  | .flat rate => rate
  | .split first rest => tierTotal first + tierTotal rest

def tierTotal__ast : FunDecl where
  name := "tierTotal"
  params := ["t"]
  body := .ite (.bin .eq (.field (.var "t") "kind") (.str "flat")) (.field (.var "t") "rate") (.bin .add (.call "tierTotal" [.field (.var "t") "first"]) (.call "tierTotal" [.field (.var "t") "rest"]))

/-- `function sumAll(xs: readonly bigint[]): bigint { const u = uncons(xs); if (u === null) return 0n;
return u.head + sumAll(u.tail) }`, rendered as a list match so Lean sees the recursion is structural. -/
@[translation_def] def sumAll (xs : List Int) : Int :=
  match xs with
  | [] => 0
  | head :: tail => head + sumAll tail

def sumAll__ast : FunDecl where
  name := "sumAll"
  params := ["xs"]
  body := .let_ "u" (.uncons (.var "xs")) (.ite (.bin .eq (.var "u") .null) (.int 0) (.bin .add (.field (.var "u") "head") (.call "sumAll" [.field (.var "u") "tail"])))

/-- `function triangle(n: bigint): bigint { if (n <= 0n) return 0n; return n + triangle(n - 1n) }`:
the guard is the checked base case, and the measure is `n.toNat`. -/
@[translation_def] def triangle (n : Int) : Int :=
  if n ≤ 0 then 0 else n + triangle (n - 1)
termination_by n.toNat
decreasing_by omega

def triangle__ast : FunDecl where
  name := "triangle"
  params := ["n"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.int 0) (.bin .add (.var "n") (.call "triangle" [.bin .sub (.var "n") (.int 1)]))

/-- A caller of a recursive function inside a callback. -/
@[translation_def] def tierTotals (ts : List Tier) : List Int :=
  ts.map (fun t => tierTotal t)

def tierTotals__ast : FunDecl where
  name := "tierTotals"
  params := ["ts"]
  body := .map (.var "ts") "t" (.call "tierTotal" [.var "t"])

def table : Table := [tierTotal__ast, sumAll__ast, triangle__ast, tierTotals__ast]

theorem tierTotal__limit (t : Tier) :
    limit table "tierTotal" [encode t] = .ok (encode (tierTotal t)) := by
  induction t <;> translation_call tierTotal__ast [tierTotal__ast, tierTotal]

theorem tierTotal__correct (t : Tier) :
    Returns table "tierTotal" [encode t] (encode (tierTotal t)) :=
  limit_ok.mp (tierTotal__limit t)

theorem sumAll__limit (xs : List Int) :
    limit table "sumAll" [encode xs] = .ok (encode (sumAll xs)) := by
  induction xs <;> translation_call sumAll__ast [sumAll__ast, sumAll]

theorem sumAll__correct (xs : List Int) :
    Returns table "sumAll" [encode xs] (encode (sumAll xs)) :=
  limit_ok.mp (sumAll__limit xs)

/-- A well-founded definition is unfolded once per case (`rw [triangle]`), never by `simp`, which would
unfold it forever. -/
theorem triangle__limit (n : Int) :
    limit table "triangle" [encode n] = .ok (encode (triangle n)) := by
  induction n using triangle.induct <;> rw [triangle] <;> translation_call triangle__ast [triangle__ast]

theorem triangle__correct (n : Int) :
    Returns table "triangle" [encode n] (encode (triangle n)) :=
  limit_ok.mp (triangle__limit n)

theorem tierTotals__limit (ts : List Tier) :
    limit table "tierTotals" [encode ts] = .ok (encode (tierTotals ts)) := by
  translation_call tierTotals__ast [tierTotals__ast, tierTotals, tierTotal__limit]

theorem tierTotals__correct (ts : List Tier) :
    Returns table "tierTotals" [encode ts] (encode (tierTotals ts)) :=
  limit_ok.mp (tierTotals__limit ts)

end RecursionTests
