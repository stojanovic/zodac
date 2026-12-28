-- Generated from Acceptance/TagChecks.ast.json by `lake exe translate`. Do not edit.
import Acceptance.TagChecks

namespace Acceptance.TagChecks

open Semantics

theorem isAll__limit (s : Scope) :
    limit table "isAll" [encode s] = .ok (encode (isAll s)) := by
  cases s <;> translation_call isAll__ast [isAll__ast, isAll]

theorem isAll__correct (s : Scope) :
    Returns table "isAll" [encode s] (encode (isAll s)) :=
  limit_ok.mp (isAll__limit s)

theorem notAll__limit (s : Scope) :
    limit table "notAll" [encode s] = .ok (encode (notAll s)) := by
  cases s <;> translation_call notAll__ast [notAll__ast, notAll]

theorem notAll__correct (s : Scope) :
    Returns table "notAll" [encode s] (encode (notAll s)) :=
  limit_ok.mp (notAll__limit s)

theorem andFlag__limit (s : Scope) (b : Bool) :
    limit table "andFlag" [encode s, .bool b] = .ok (encode (andFlag s b)) := by
  cases s <;> translation_call andFlag__ast [andFlag__ast, andFlag]

theorem andFlag__correct (s : Scope) (b : Bool) :
    Returns table "andFlag" [encode s, encode b] (encode (andFlag s b)) :=
  limit_ok.mp (andFlag__limit s b)

theorem orFlag__limit (s : Scope) (b : Bool) :
    limit table "orFlag" [encode s, .bool b] = .ok (encode (orFlag s b)) := by
  cases s <;> translation_call orFlag__ast [orFlag__ast, orFlag]

theorem orFlag__correct (s : Scope) (b : Bool) :
    Returns table "orFlag" [encode s, encode b] (encode (orFlag s b)) :=
  limit_ok.mp (orFlag__limit s b)

theorem readsVariant__limit (s : Scope) (id : Int) :
    limit table "readsVariant" [encode s, encode id] = .ok (encode (readsVariant s id)) := by
  cases s <;> translation_call readsVariant__ast [readsVariant__ast, readsVariant]

theorem readsVariant__correct (s : Scope) (id : Int) :
    Returns table "readsVariant" [encode s, encode id] (encode (readsVariant s id)) :=
  limit_ok.mp (readsVariant__limit s id)

theorem throughField__limit (h : Hold) :
    limit table "throughField" [encode h] = .ok (encode (throughField h)) := by
  translation_call throughField__ast [throughField__ast, throughField]

theorem throughField__correct (h : Hold) :
    Returns table "throughField" [encode h] (encode (throughField h)) :=
  limit_ok.mp (throughField__limit h)

theorem throughTwo__limit (f : File) (n : Int) :
    limit table "throughTwo" [encode f, encode n] = .ok (encode (throughTwo f n)) := by
  translation_call throughTwo__ast [throughTwo__ast, throughTwo]

theorem throughTwo__correct (f : File) (n : Int) :
    Returns table "throughTwo" [encode f, encode n] (encode (throughTwo f n)) :=
  limit_ok.mp (throughTwo__limit f n)

theorem throughFieldIf__limit (h : Hold) :
    limit table "throughFieldIf" [encode h] = .ok (encode (throughFieldIf h)) := by
  translation_call throughFieldIf__ast [throughFieldIf__ast, throughFieldIf]

theorem throughFieldIf__correct (h : Hold) :
    Returns table "throughFieldIf" [encode h] (encode (throughFieldIf h)) :=
  limit_ok.mp (throughFieldIf__limit h)

theorem guard__limit (s : Scope) (t : Status) :
    limit table "guard" [encode s, encode t] = .ok (encode (guard s t)) := by
  cases s <;> cases t <;> translation_call guard__ast [guard__ast, guard]

theorem guard__correct (s : Scope) (t : Status) :
    Returns table "guard" [encode s, encode t] (encode (guard s t)) :=
  limit_ok.mp (guard__limit s t)

theorem mixed__limit (f : File) (n : Int) :
    limit table "mixed" [encode f, encode n] = .ok (encode (mixed f n)) := by
  translation_call mixed__ast [mixed__ast, mixed]

theorem mixed__correct (f : File) (n : Int) :
    Returns table "mixed" [encode f, encode n] (encode (mixed f n)) :=
  limit_ok.mp (mixed__limit f n)

theorem nullAndTag__limit (s : Option Scope) :
    limit table "nullAndTag" [encode s] = .ok (encode (nullAndTag s)) := by
  cases s <;> translation_call nullAndTag__ast [nullAndTag__ast, nullAndTag]

theorem nullAndTag__correct (s : Option Scope) :
    Returns table "nullAndTag" [encode s] (encode (nullAndTag s)) :=
  limit_ok.mp (nullAndTag__limit s)

theorem retested__limit (s : Scope) (b : Bool) :
    limit table "retested" [encode s, .bool b] = .ok (encode (retested s b)) := by
  cases s <;> translation_call retested__ast [retested__ast, retested]

theorem retested__correct (s : Scope) (b : Bool) :
    Returns table "retested" [encode s, encode b] (encode (retested s b)) :=
  limit_ok.mp (retested__limit s b)

theorem countMedical__limit (holds : List Hold) :
    limit table "countMedical" [encode holds] = .ok (encode (countMedical holds)) := by
  translation_call countMedical__ast [countMedical__ast, countMedical]
    steps [(fun (h : Hold) => ((let union__read : Scope := h.scope; (match union__read with | .all => false | .category _ => false | .medical _ => true)) && (let union__read : Status := h.status; (match union__read with | .active => true | .lifted _ => false)) : Bool))]

theorem countMedical__correct (holds : List Hold) :
    Returns table "countMedical" [encode holds] (encode (countMedical holds)) :=
  limit_ok.mp (countMedical__limit holds)

theorem anyOf__limit (holds : List Hold) (id : Int) :
    limit table "anyOf" [encode holds, encode id] = .ok (encode (anyOf holds id)) := by
  translation_call anyOf__ast [anyOf__ast, anyOf]

theorem anyOf__correct (holds : List Hold) (id : Int) :
    Returns table "anyOf" [encode holds, encode id] (encode (anyOf holds id)) :=
  limit_ok.mp (anyOf__limit holds id)

theorem loopTag__limit (holds : List Hold) :
    limit table "loopTag" [encode holds] = .ok (encode (loopTag holds)) := by
  translation_call loopTag__ast [loopTag__ast, loopTag, ← loopTag__loop1.encode__mk]
    steps [(fun (loop1__state : loopTag__loop1) (h : Hold) => (((let loop1__join1 : loopTag__loop1 := (if (let union__read : Status := h.status; (match union__read with | .active => false | .lifted _ => true)) || (h.rank > 3) then { total__loop1 := loop1__state.total__loop1 + h.rank, seen__loop1 := loop1__state.seen__loop1 } else { total__loop1 := loop1__state.total__loop1, seen__loop1 := loop1__state.seen__loop1 }); (let total : Int := loop1__join1.total__loop1; (let seen : Bool := loop1__join1.seen__loop1; (let union__read : Scope := h.scope; (match union__read with | .all => { total__loop1 := total, seen__loop1 := true } | .category _ => { total__loop1 := total, seen__loop1 := seen } | .medical _ => { total__loop1 := total, seen__loop1 := seen }))))) : loopTag__loop1) : loopTag__loop1))]

theorem loopTag__correct (holds : List Hold) :
    Returns table "loopTag" [encode holds] (encode (loopTag holds)) :=
  limit_ok.mp (loopTag__limit holds)

theorem compareTwo__limit (a : Scope) (b : Scope) :
    limit table "compareTwo" [encode a, encode b] = .ok (encode (compareTwo a b)) := by
  cases a <;> cases b <;> translation_call compareTwo__ast [compareTwo__ast, compareTwo]

theorem compareTwo__correct (a : Scope) (b : Scope) :
    Returns table "compareTwo" [encode a, encode b] (encode (compareTwo a b)) :=
  limit_ok.mp (compareTwo__limit a b)

theorem passedOn__limit (s : Scope) (n : Int) :
    limit table "passedOn" [encode s, encode n] = .ok (encode (passedOn s n)) := by
  translation_call passedOn__ast [passedOn__ast, passedOn, isAll__limit]

theorem passedOn__correct (s : Scope) (n : Int) :
    Returns table "passedOn" [encode s, encode n] (encode (passedOn s n)) :=
  limit_ok.mp (passedOn__limit s n)

theorem treeHasLeft__limit (t : Tree) :
    limit table "treeHasLeft" [encode t] = .ok (encode (treeHasLeft t)) := by
  translation_call treeHasLeft__ast [treeHasLeft__ast, treeHasLeft]

theorem treeHasLeft__correct (t : Tree) :
    Returns table "treeHasLeft" [encode t] (encode (treeHasLeft t)) :=
  limit_ok.mp (treeHasLeft__limit t)

theorem depth__limit (t : Tree) :
    limit table "depth" [encode t] = .ok (encode (depth t)) := by
  induction t <;> translation_call depth__ast [depth__ast, depth]

theorem depth__correct (t : Tree) :
    Returns table "depth" [encode t] (encode (depth t)) :=
  limit_ok.mp (depth__limit t)

theorem boolTag__limit (s : Switch) (n : Int) :
    limit table "boolTag" [encode s, encode n] = .ok (encode (boolTag s n)) := by
  cases s <;> translation_call boolTag__ast [boolTag__ast, boolTag]

theorem boolTag__correct (s : Switch) (n : Int) :
    Returns table "boolTag" [encode s, encode n] (encode (boolTag s n)) :=
  limit_ok.mp (boolTag__limit s n)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem countdown__limit (n : Int) (s : Scope) :
    limit table "countdown" [encode n, encode s] = .ok (encode (countdown n s)) := by
  fun_induction countdown n s <;> (try simp +zetaDelta only at *) <;>
    (try cases s) <;> translation_call countdown__ast [countdown__ast]

theorem countdown__correct (n : Int) (s : Scope) :
    Returns table "countdown" [encode n, encode s] (encode (countdown n s)) :=
  limit_ok.mp (countdown__limit n s)

end Acceptance.TagChecks
