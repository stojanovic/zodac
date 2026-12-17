import Semantics

open Semantics

/-! The generated `EqualsEncode` and `EncodeNotNull` instances on each kind of field type: scalars and a
checked brand, a union, a list of records, and nullable, result and ordered-map fields. -/

namespace EqualsTests

structure R where
  id : Int
  ok : Bool
  c : { n : Int // n > 0 }
  deriving DecidableEq

instance : Encode R := ⟨fun r => .record [("id", encode r.id), ("ok", encode r.ok), ("c", encode r.c)]⟩

@[translation_simp ←] theorem R.encode__mk (id : Int) (ok : Bool) (c : { n : Int // n > 0 }) :
    encode (R.mk id ok c) = .record [("id", encode id), ("ok", encode ok), ("c", encode c)] := rfl

instance : EqualsEncode R (.record [("id", .scalar), ("ok", .scalar), ("c", .scalar)]) :=
  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, R.encode__mk]⟩

instance : EncodeNotNull R := ⟨fun r => by cases r <;> simp [R.encode__mk]⟩

inductive U where
  | one (n : Int)
  | two
  deriving DecidableEq

instance : Encode U := ⟨fun
  | .one n => .record [("kind", .str "one"), ("n", encode n)]
  | .two => .record [("kind", .str "two")]⟩

@[translation_simp] theorem U.encode__one (n : Int) : encode (U.one n) = .record [("kind", .str "one"), ("n", encode n)] := rfl

@[translation_simp] theorem U.encode__two : encode U.two = .record [("kind", .str "two")] := rfl

instance : EqualsEncode U (.union "kind" [(.str "one", [("n", .scalar)]), (.str "two", [])]) :=
  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, U.encode__one, U.encode__two]⟩

instance : EncodeNotNull U := ⟨fun r => by cases r <;> simp [U.encode__one, U.encode__two]⟩

structure S where
  rs : List R
  n : Int
  deriving DecidableEq

instance : Encode S := ⟨fun r => .record [("rs", encode r.rs), ("n", encode r.n)]⟩

@[translation_simp ←] theorem S.encode__mk (rs : List R) (n : Int) :
    encode (S.mk rs n) = .record [("rs", encode rs), ("n", encode n)] := rfl

instance : EqualsEncode S (.record [("rs", .array (.record [("id", .scalar), ("ok", .scalar), ("c", .scalar)])), ("n", .scalar)]) :=
  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, S.encode__mk]⟩

structure W where
  u : Option U
  m : IntMap Int
  r : Except U R
  deriving DecidableEq

instance : Encode W := ⟨fun r => .record [("u", encode r.u), ("m", encode r.m), ("r", encode r.r)]⟩

@[translation_simp ←] theorem W.encode__mk (u : Option U) (m : IntMap Int) (r : Except U R) :
    encode (W.mk u m r) = .record [("u", encode u), ("m", encode m), ("r", encode r)] := rfl

instance : EqualsEncode W (.record [("u", .nullable (.union "kind" [(.str "one", [("n", .scalar)]), (.str "two", [])])), ("m", .array (.record [("key", .scalar), ("value", .scalar)])), ("r", .union "ok" [(.bool true, [("value", .record [("id", .scalar), ("ok", .scalar), ("c", .scalar)])]), (.bool false, [("error", .union "kind" [(.str "one", [("n", .scalar)]), (.str "two", [])])])])]) :=
  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, W.encode__mk]⟩

-- `equals` through `eval`, on each type above: the generic lemma finds the instance.
example (a b : List S) : equalsValue (.array (.record [("rs", .array (.record [("id", .scalar), ("ok", .scalar), ("c", .scalar)])), ("n", .scalar)])) (encode a) (encode b) = .ok (.bool (decide (a = b))) := by
  simp [translation_simp]

-- A record compared with `null`, as `ifNull` does after `elementAt`.
example (r : R) : binop .eq (encode r) .null = .ok (encode false) := by simp [translation_simp]

end EqualsTests
