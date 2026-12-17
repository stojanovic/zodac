import Semantics

open Semantics

/-! `eval` on the collection forms, on the inputs the JavaScript standard library was run on. -/

namespace CollectionTests

def xs : Expr := .var "xs"
def env : Env := [("xs", .array [.int 10, .int 20, .int 30])]

-- elementAt: no negative-from-end; past the end is null
example : eval noCalls (.elementAt xs (.int (-1))) env = .ok .null := by rfl
example : eval noCalls (.elementAt xs (.int 3)) env = .ok .null := by rfl
example : eval noCalls (.elementAt xs (.int 0)) env = .ok (.int 10) := by rfl
example : eval noCalls (.elementAt xs (.int 2)) env = .ok (.int 30) := by rfl

-- slice: both bounds clamped to [0, length]; empty when start ≥ end
example : eval noCalls (.slice xs (.int (-5)) (.int 2)) env = .ok (.array [.int 10, .int 20]) := by rfl
example : eval noCalls (.slice xs (.int 1) (.int 99)) env = .ok (.array [.int 20, .int 30]) := by rfl
example : eval noCalls (.slice xs (.int 2) (.int 1)) env = .ok (.array []) := by rfl
example : eval noCalls (.slice xs (.int (-1)) (.int 3)) env = .ok (.array [.int 10, .int 20, .int 30]) := by rfl

-- range: empty when start ≥ end
example : eval noCalls (.range (.int 3) (.int 3)) [] = .ok (.array []) := by rfl
example : eval noCalls (.range (.int 5) (.int 2)) [] = .ok (.array []) := by rfl
example : eval noCalls (.range (.int (-2)) (.int 2)) [] = .ok (.array [.int (-2), .int (-1), .int 0, .int 1]) := by rfl

-- length, concat
example : eval noCalls (.length xs) env = .ok (.int 3) := by rfl
example : eval noCalls (.concat xs xs) env = .ok (.array [.int 10, .int 20, .int 30, .int 10, .int 20, .int 30]) := by rfl

-- map, filter
example : eval noCalls (.map xs "x" (.bin .add (.var "x") (.int 1))) env = .ok (.array [.int 11, .int 21, .int 31]) := by rfl
example : eval noCalls (.filter xs "x" (.bin .gt (.var "x") (.int 15))) env = .ok (.array [.int 20, .int 30]) := by rfl
example : eval noCalls (.filter xs "x" (.var "x")) env = .error "type error in filter" := by rfl

-- the ordered map: set keeps keys sorted, set on an existing key replaces, remove of a missing key is a no-op
def entry (k v : Int) : Value := .record [("key", .int k), ("value", .int v)]
def m0 : Expr := .mapSet (.mapSet (.mapSet .emptyMap (.int 5) (.int 50)) (.int 1) (.int 10)) (.int 3) (.int 30)
example : eval noCalls m0 [] = .ok (.array [entry 1 10, entry 3 30, entry 5 50]) := by rfl
example : eval noCalls (.mapSet m0 (.int 3) (.int 33)) [] = .ok (.array [entry 1 10, entry 3 33, entry 5 50]) := by rfl
example : eval noCalls (.mapRemove m0 (.int 4)) [] = .ok (.array [entry 1 10, entry 3 30, entry 5 50]) := by rfl
example : eval noCalls (.mapRemove m0 (.int 1)) [] = .ok (.array [entry 3 30, entry 5 50]) := by rfl
example : eval noCalls (.mapGet m0 (.int 3)) [] = .ok (.int 30) := by rfl
example : eval noCalls (.mapGet m0 (.int 2)) [] = .ok .null := by rfl
example : eval noCalls (.length m0) [] = .ok (.int 3) := by rfl

-- equals: records by field name, so key order does not matter; arrays element by element
def recShape : Shape := .record [("a", .scalar), ("b", .array .scalar)]
example : eval noCalls (.equals recShape (.record [("a", .int 1), ("b", .var "xs")]) (.record [("b", .var "xs"), ("a", .int 1)])) env
    = .ok (.bool true) := by rfl
example : eval noCalls (.equals (.array .scalar) xs (.concat xs xs)) env = .ok (.bool false) := by rfl
example : eval noCalls (.equals (.union "kind" [(.str "a", [("n", .scalar)]), (.str "b", [])])
    (.record [("kind", .str "a"), ("n", .int 1)]) (.record [("kind", .str "b")])) [] = .ok (.bool false) := by rfl
example : eval noCalls (.equals (.nullable (.array .scalar)) .null xs) env = .ok (.bool false) := by rfl

/-! `sortBy` goes through `List.mergeSort`, which uses well-founded recursion and does not reduce by `rfl`.
These checks run the compiled `eval` instead: `#guard` fails the build when its test is false, and adds no
declaration, so nothing here reaches a proof. -/

def ids : Result → List Int
  | .ok (.array vs) => vs.filterMap fun
    | .record fs => match fs.lookup "id" with
      | some (.int n) => some n
      | _ => none
    | _ => none
  | _ => []

def pairs : Env := [("ps", .array [
  .record [("id", .int 1), ("k", .int 2)], .record [("id", .int 2), ("k", .int 1)],
  .record [("id", .int 3), ("k", .int 2)], .record [("id", .int 4), ("k", .int 1)]])]

-- stable: ids 2 and 4 share key 1 and keep their order, as do 1 and 3
#guard ids (eval noCalls (.sortBy (.var "ps") "p" (.field (.var "p") "k")) pairs) == [2, 4, 1, 3]
-- descending by negating the key
#guard ids (eval noCalls (.sortBy (.var "ps") "p" (.bin .sub (.int 0) (.field (.var "p") "k"))) pairs) == [1, 3, 2, 4]

end CollectionTests
