import Semantics

open Semantics

-- (1) arithmetic
example : eval noCalls (.bin .add (.int 2) (.int 3)) [] = .ok (.int 5) := by rfl
example : eval noCalls (.bin .sub (.int 2) (.int 5)) [] = .ok (.int (-3)) := by rfl
example : eval noCalls (.bin .mul (.int 2) (.int 3)) [] = .ok (.int 6) := by rfl

-- (2) comparisons
example : eval noCalls (.bin .lt (.int 2) (.int 3)) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .lt (.int 3) (.int 3)) [] = .ok (.bool false) := by rfl
example : eval noCalls (.bin .le (.int 3) (.int 3)) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .le (.int 4) (.int 3)) [] = .ok (.bool false) := by rfl
example : eval noCalls (.bin .gt (.int 4) (.int 3)) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .gt (.int 3) (.int 3)) [] = .ok (.bool false) := by rfl
example : eval noCalls (.bin .ge (.int 3) (.int 3)) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .ge (.int 2) (.int 3)) [] = .ok (.bool false) := by rfl
example : eval noCalls (.bin .eq (.int 3) (.int 3)) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .eq (.int 2) (.int 3)) [] = .ok (.bool false) := by rfl
example : eval noCalls (.bin .ne (.int 2) (.int 3)) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .ne (.int 3) (.int 3)) [] = .ok (.bool false) := by rfl

-- (3) unbound variable
example : eval noCalls (.var "x") [] = .error "unbound x" := by rfl

-- (4) field access on a non-record
example : eval noCalls (.field (.int 1) "a") [] = .error "type error in field access" := by rfl

-- (5) if on a non-boolean
example : eval noCalls (.ite (.int 1) (.int 2) (.int 3)) [] = .error "type error in if" := by rfl

-- (6) only the chosen branch is evaluated
example : eval noCalls (.ite (.bin .lt (.int 1) (.int 2)) (.int 7) (.var "missing")) [] = .ok (.int 7) := by
  rfl

-- (7) let and shadowing
example : eval noCalls (.let_ "x" (.int 4) (.bin .mul (.var "x") (.var "x"))) [] = .ok (.int 16) := by rfl
example : eval noCalls (.let_ "x" (.int 4) (.let_ "x" (.int 9) (.var "x"))) [] = .ok (.int 9) := by rfl

-- (8) records
example :
    eval noCalls (.record [("a", .int 1), ("b", .bin .add (.int 1) (.int 1))]) [] =
      .ok (.record [("a", .int 1), ("b", .int 2)]) := by
  rfl
example : eval noCalls (.field (.record [("a", .int 1), ("b", .int 2)]) "b") [] = .ok (.int 2) := by rfl

-- (9) fold
example :
    eval noCalls (.foldl (.var "xs") (.int 0) "a" "x" (.bin .add (.var "a") (.var "x")))
      [("xs", .array [.int 1, .int 2, .int 3])] = .ok (.int 6) := by
  rfl
example :
    eval noCalls (.foldl (.var "xs") (.int 0) "a" "x" (.bin .add (.var "a") (.var "x")))
      [("xs", .int 5)] = .error "type error in fold" := by
  rfl

-- (10) call tables: unknown names, arity, recursion within the stack, and an exhausted stack
example : run 5 [⟨"d", ["p"], .var "p"⟩] "other" [] = .error "unknown function other" := by rfl
example : run 5 [⟨"d", ["p"], .var "p"⟩] "d" [] = .error "arity" := by rfl
example : run 0 [⟨"d", ["p"], .var "p"⟩] "d" [.int 1] = .error "stack exhausted" := by rfl
-- `down n` counts down to 0 and needs n + 1 frames.
def down : FunDecl :=
  ⟨"down", ["n"], .ite (.bin .le (.var "n") (.int 0)) (.int 0) (.call "down" [.bin .sub (.var "n") (.int 1)])⟩
example : run 4 [down] "down" [.int 3] = .ok (.int 0) := by rfl
example : run 3 [down] "down" [.int 3] = .error "stack exhausted" := by rfl
example : run 0 [down] "down" [.int (-1)] = .error "stack exhausted" := by rfl
-- (10b) function values: a closure applies its table function to its captures, then its arguments
def addK : FunDecl := ⟨"addK", ["k", "x"], .bin .add (.var "x") (.var "k")⟩
example : run 3 [addK] "addK" [.int 1, .int 2] = .ok (.int 3) := by rfl
example : eval (run 3 [addK]) (.apply (.closure "addK" ["k"]) [.int 5]) [("k", .int 10)] = .ok (.int 15) := by rfl
example : eval (run 3 [addK]) (.closure "addK" ["k"]) [("k", .int 10)] = .ok (.closure "addK" [.int 10]) := by rfl
example : eval (run 3 [addK]) (.apply (.int 1) []) [] = .error "type error in apply" := by rfl
-- (10c) every and some stop early; uncons; min and max
example : eval noCalls (.every (.var "xs") "x" (.bin .gt (.var "x") (.int 0))) [("xs", .array [.int 1, .int 0, .bool true])]
    = .ok (.bool false) := by rfl
example : eval noCalls (.any (.var "xs") "x" (.bin .gt (.var "x") (.int 0))) [("xs", .array [.int 1, .bool true])]
    = .ok (.bool true) := by rfl
example : eval noCalls (.every (.var "xs") "x" (.bin .gt (.var "x") (.int 0))) [("xs", .array [])] = .ok (.bool true) := by rfl
example : eval noCalls (.any (.var "xs") "x" (.bin .gt (.var "x") (.int 0))) [("xs", .array [])] = .ok (.bool false) := by rfl
example : eval noCalls (.uncons (.var "xs")) [("xs", .array [])] = .ok .null := by rfl
example : eval noCalls (.uncons (.var "xs")) [("xs", .array [.int 1, .int 2])]
    = .ok (.record [("head", .int 1), ("tail", .array [.int 2])]) := by rfl
example : eval noCalls (.bin .min (.int 3) (.int (-2))) [] = .ok (.int (-2)) := by rfl
example : eval noCalls (.bin .max (.int 3) (.int (-2))) [] = .ok (.int 3) := by rfl

-- (11) `&&` and `||` short-circuit: the right operand is never evaluated
example : eval noCalls (.and (.bool false) (.var "missing")) [] = .ok (.bool false) := by rfl
example : eval noCalls (.or (.bool true) (.var "missing")) [] = .ok (.bool true) := by rfl
example : eval noCalls (.and (.bool true) (.var "missing")) [] = .error "unbound missing" := by rfl
example : eval noCalls (.or (.bool false) (.var "missing")) [] = .error "unbound missing" := by rfl
example : eval noCalls (.not (.bool true)) [] = .ok (.bool false) := by rfl
example : eval noCalls (.not (.bool false)) [] = .ok (.bool true) := by rfl
example : eval noCalls (.not (.int 0)) [] = .error "type error in if" := by rfl
example : eval noCalls (.and (.int 1) (.bool true)) [] = .error "type error in if" := by rfl

-- (12) `/` and `%` truncate toward zero as JavaScript does; Lean's `/` would give -4
example : eval noCalls (.bin .div (.int (-7)) (.int 2)) [] = .ok (.int (-3)) := by rfl
example : eval noCalls (.bin .mod (.int (-7)) (.int 2)) [] = .ok (.int (-1)) := by rfl
example : eval noCalls (.bin .div (.int 7) (.int (-2))) [] = .ok (.int (-3)) := by rfl
example : eval noCalls (.bin .mod (.int 7) (.int (-2))) [] = .ok (.int 1) := by rfl
example : eval noCalls (.bin .div (.int (-7)) (.int (-2))) [] = .ok (.int 3) := by rfl
example : eval noCalls (.bin .mod (.int (-7)) (.int (-2))) [] = .ok (.int (-1)) := by rfl
example : eval noCalls (.bin .div (.int 0) (.int 5)) [] = .ok (.int 0) := by rfl
example : eval noCalls (.bin .div (.int 5) (.int 0)) [] = .error "division by zero" := by rfl
example : eval noCalls (.bin .mod (.int 5) (.int 0)) [] = .error "division by zero" := by rfl

-- (13) `===` on null, strings and booleans; records are never compared
example : eval noCalls (.bin .eq .null .null) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .eq (.int 1) .null) [] = .ok (.bool false) := by rfl
example : eval noCalls (.bin .ne (.int 1) .null) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .eq (.str "a") (.str "a")) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .eq (.str "a") (.str "b")) [] = .ok (.bool false) := by rfl
example : eval noCalls (.bin .ne (.bool true) (.bool false)) [] = .ok (.bool true) := by rfl
example : eval noCalls (.bin .eq (.record []) (.record [])) [] = .error "type error in binop" := by rfl
example : eval noCalls (.bin .eq (.int 1) (.str "1")) [] = .error "type error in binop" := by rfl
example : eval noCalls (.bin .lt (.str "a") (.str "b")) [] = .error "type error in binop" := by rfl

-- (14) literals
example : eval noCalls (.str "x") [] = .ok (.str "x") := by rfl
example : eval noCalls .null [] = .ok .null := by rfl
example : eval noCalls (.bool false) [] = .ok (.bool false) := by rfl

-- (15) the fixed tactic on an `Int` parameter and a strict comparison
namespace SemanticsTests

structure Pair where
  left : Int
  right : Int

instance : Encode Pair := ⟨fun r => .record [("left", encode r.left), ("right", encode r.right)]⟩

@[translation_simp] theorem Pair.encode__mk (left : Int) (right : Int) :
    encode (Pair.mk left right) = .record [("left", encode left), ("right", encode right)] := rfl

@[translation_simp] theorem Pair.field__left (r : Pair) : getField (encode r) "left" = .ok (encode r.left) := rfl

@[translation_simp] theorem Pair.field__right (r : Pair) : getField (encode r) "right" = .ok (encode r.right) := rfl

def swapSum (p : Pair) (k : Int) : Pair :=
  if p.left < k then { left := p.right, right := p.left } else { left := p.left + k, right := p.right }

def swapSum__ast : FunDecl where
  name := "swapSum"
  params := ["p", "k"]
  body := .ite (.bin .lt (.field (.var "p") "left") (.var "k")) (.record [("left", .field (.var "p") "right"), ("right", .field (.var "p") "left")]) (.record [("left", .bin .add (.field (.var "p") "left") (.var "k")), ("right", .field (.var "p") "right")])

def table : Table := [swapSum__ast]

theorem swapSum__limit (p : Pair) (k : Int) :
    limit table "swapSum" [encode p, encode k] = .ok (encode (swapSum p k)) := by
  translation_call swapSum__ast [swapSum__ast, swapSum]

theorem swapSum__correct (p : Pair) (k : Int) :
    Returns table "swapSum" [encode p, encode k] (encode (swapSum p k)) :=
  limit_ok.mp (swapSum__limit p k)

end SemanticsTests
