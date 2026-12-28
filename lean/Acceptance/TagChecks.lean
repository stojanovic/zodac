-- Generated from Acceptance/TagChecks.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.TagChecks

open Semantics

inductive Scope where
  | all
  | category (id : Int)
  | medical (level : Int)
  deriving DecidableEq

instance : Encode Scope := ⟨fun
  | .all => .record [("kind", .str "all")]
  | .category id => .record [("kind", .str "category"), ("id", encode id)]
  | .medical level => .record [("kind", .str "medical"), ("level", encode level)]⟩

@[translation_simp] theorem Scope.encode__all :
    encode Scope.all = .record [("kind", .str "all")] := rfl

@[translation_simp] theorem Scope.encode__category (id : Int) :
    encode (Scope.category id) = .record [("kind", .str "category"), ("id", encode id)] := rfl

@[translation_simp] theorem Scope.encode__medical (level : Int) :
    encode (Scope.medical level) = .record [("kind", .str "medical"), ("level", encode level)] := rfl

instance : EncodeNotNull Scope := ⟨fun r => by cases r <;> simp [Scope.encode__all, Scope.encode__category, Scope.encode__medical]⟩

inductive Status where
  | active
  | lifted (day : Int)
  deriving DecidableEq

instance : Encode Status := ⟨fun
  | .active => .record [("kind", .str "active")]
  | .lifted day => .record [("kind", .str "lifted"), ("day", encode day)]⟩

@[translation_simp] theorem Status.encode__active :
    encode Status.active = .record [("kind", .str "active")] := rfl

@[translation_simp] theorem Status.encode__lifted (day : Int) :
    encode (Status.lifted day) = .record [("kind", .str "lifted"), ("day", encode day)] := rfl

structure Hold where
  scope : Scope
  status : Status
  rank : Int
  deriving DecidableEq

instance : Encode Hold := ⟨fun r => .record [("scope", encode r.scope), ("status", encode r.status), ("rank", encode r.rank)]⟩

@[translation_simp ←] theorem Hold.encode__mk (scope : Scope) (status : Status) (rank : Int) :
    encode (Hold.mk scope status rank) = .record [("scope", encode scope), ("status", encode status), ("rank", encode rank)] := rfl

@[translation_simp] theorem Hold.field__scope (r : Hold) : getField (encode r) "scope" = .ok (encode r.scope) := rfl

@[translation_simp] theorem Hold.field__status (r : Hold) : getField (encode r) "status" = .ok (encode r.status) := rfl

@[translation_simp] theorem Hold.field__rank (r : Hold) : getField (encode r) "rank" = .ok (encode r.rank) := rfl

structure File where
  hold : Hold
  spare : Option Scope
  flag : Bool
  deriving DecidableEq

instance : Encode File := ⟨fun r => .record [("hold", encode r.hold), ("spare", encode r.spare), ("flag", encode r.flag)]⟩

@[translation_simp ←] theorem File.encode__mk (hold : Hold) (spare : Option Scope) (flag : Bool) :
    encode (File.mk hold spare flag) = .record [("hold", encode hold), ("spare", encode spare), ("flag", encode flag)] := rfl

@[translation_simp] theorem File.field__hold (r : File) : getField (encode r) "hold" = .ok (encode r.hold) := rfl

@[translation_simp] theorem File.field__spare (r : File) : getField (encode r) "spare" = .ok (encode r.spare) := rfl

@[translation_simp] theorem File.field__flag (r : File) : getField (encode r) "flag" = .ok (encode r.flag) := rfl

inductive Tree where
  | leaf (n : Int)
  | node (left : Tree) (right : Tree)
  deriving DecidableEq

def Tree.encode__ : Tree → Value
  | .leaf n => .record [("kind", .str "leaf"), ("n", encode n)]
  | .node left right => .record [("kind", .str "node"), ("left", Tree.encode__ left), ("right", Tree.encode__ right)]

instance : Encode Tree := ⟨Tree.encode__⟩

@[translation_simp] theorem Tree.encode__leaf (n : Int) :
    encode (Tree.leaf n) = .record [("kind", .str "leaf"), ("n", encode n)] := rfl

@[translation_simp] theorem Tree.encode__node (left : Tree) (right : Tree) :
    encode (Tree.node left right) = .record [("kind", .str "node"), ("left", encode left), ("right", encode right)] := rfl

inductive Switch where
  | true__ (n : Int)
  | false__
  deriving DecidableEq

instance : Encode Switch := ⟨fun
  | .true__ n => .record [("on", .bool true), ("n", encode n)]
  | .false__ => .record [("on", .bool false)]⟩

@[translation_simp] theorem Switch.encode__true__ (n : Int) :
    encode (Switch.true__ n) = .record [("on", .bool true), ("n", encode n)] := rfl

@[translation_simp] theorem Switch.encode__false__ :
    encode Switch.false__ = .record [("on", .bool false)] := rfl

structure loopTag__loop1 where
  total__loop1 : Int
  seen__loop1 : Bool
  deriving DecidableEq

instance : Encode loopTag__loop1 := ⟨fun r => .record [("total__loop1", encode r.total__loop1), ("seen__loop1", encode r.seen__loop1)]⟩

theorem loopTag__loop1.encode__mk (total__loop1 : Int) (seen__loop1 : Bool) :
    encode (loopTag__loop1.mk total__loop1 seen__loop1) = .record [("total__loop1", encode total__loop1), ("seen__loop1", encode seen__loop1)] := rfl

@[translation_simp] theorem loopTag__loop1.field__total__loop1 (r : loopTag__loop1) : getField (encode r) "total__loop1" = .ok (encode r.total__loop1) := rfl

@[translation_simp] theorem loopTag__loop1.field__seen__loop1 (r : loopTag__loop1) : getField (encode r) "seen__loop1" = .ok (encode r.seen__loop1) := rfl

@[translation_def] def isAll (s : Scope) : Bool :=
  match s with
  | .all => true
  | .category _ => false
  | .medical _ => false

@[translation_def] def notAll (s : Scope) : Bool :=
  match s with
  | .all => false
  | .category _ => true
  | .medical _ => true

@[translation_def] def andFlag (s : Scope) (b : Bool) : Bool :=
  (match s with | .all => false | .category _ => false | .medical _ => true) && b

@[translation_def] def orFlag (s : Scope) (b : Bool) : Bool :=
  b || !(match s with | .all => true | .category _ => false | .medical _ => false)

@[translation_def] def readsVariant (s : Scope) (id : Int) : Bool :=
  match s with
  | .all => false
  | .category s__id =>
    if s__id = id then
      true
    else
      false
  | .medical _ => false

@[translation_def] def throughField (h : Hold) : Bool :=
  let union__read : Status := h.status
  match union__read with
  | .active => false
  | .lifted _ => true

@[translation_def] def throughTwo (f : File) (n : Int) : Int :=
  if (let union__read : Status := f.hold.status; (match union__read with | .active => false | .lifted _ => true)) && (f.hold.rank > n) then
    n + 1
  else
    let union__read : Scope := f.hold.scope
    match union__read with
    | .all => 1
    | .category _ => 2
    | .medical _ => 2

@[translation_def] def throughFieldIf (h : Hold) : Int :=
  let union__read : Status := h.status
  match union__read with
  | .active => 0
  | .lifted _ => h.rank

@[translation_def] def guard (s : Scope) (t : Status) : Int :=
  match s with
  | .all => 0
  | .category id =>
    match t with
    | .active => 0
    | .lifted day => id + day
  | .medical _ => 0

@[translation_def] def mixed (f : File) (n : Int) : Int :=
  let spare : Option Scope := f.spare
  match spare with
  | none => n
  | some spare =>
    match spare with
    | .all => n
    | .category _ =>
      match spare with
      | .all => n + 1
      | .category id => id
      | .medical _ => n + 1
    | .medical _ =>
      match spare with
      | .all => n + 1
      | .category id => id
      | .medical _ => n + 1

@[translation_def] def nullAndTag (s : Option Scope) : Int :=
  match s with
  | none => 1
  | some s =>
    match s with
    | .all => 1
    | .category _ => 1
    | .medical level =>
      if level > 3 then
        level
      else
        1

@[translation_def] def retested (s : Scope) (b : Bool) : Int :=
  if (match s with | .all => true | .category _ => false | .medical _ => false) || b then
    match s with
    | .all => 1
    | .category _ => 2
    | .medical _ => 2
  else
    3

@[translation_def] def countMedical (holds : List Hold) : Int :=
  ((holds.filter (fun (h : Hold) => ((let union__read : Scope := h.scope; (match union__read with | .all => false | .category _ => false | .medical _ => true)) && (let union__read : Status := h.status; (match union__read with | .active => true | .lifted _ => false)) : Bool))).length : Int)

@[translation_def] def anyOf (holds : List Hold) (id : Int) : Bool :=
  holds.any (fun h => (let s : Scope := h.scope; (match s with | .all => true | .category _ => (match s with | .all => false | .category s__id => (if s__id = id then true else false) | .medical _ => false) | .medical _ => (match s with | .all => false | .category s__id => (if s__id = id then true else false) | .medical _ => false))))

@[translation_def] def loopTag (holds : List Hold) : Int :=
  let total : Int := 0
  let seen : Bool := false
  let loop1__state : loopTag__loop1 := holds.foldl (fun (loop1__state : loopTag__loop1) (h : Hold) => (((let loop1__join1 : loopTag__loop1 := (if (let union__read : Status := h.status; (match union__read with | .active => false | .lifted _ => true)) || (h.rank > 3) then { total__loop1 := loop1__state.total__loop1 + h.rank, seen__loop1 := loop1__state.seen__loop1 } else { total__loop1 := loop1__state.total__loop1, seen__loop1 := loop1__state.seen__loop1 }); (let total : Int := loop1__join1.total__loop1; (let seen : Bool := loop1__join1.seen__loop1; (let union__read : Scope := h.scope; (match union__read with | .all => { total__loop1 := total, seen__loop1 := true } | .category _ => { total__loop1 := total, seen__loop1 := seen } | .medical _ => { total__loop1 := total, seen__loop1 := seen }))))) : loopTag__loop1) : loopTag__loop1)) ({ total__loop1 := total, seen__loop1 := seen } : loopTag__loop1)
  let total : Int := loop1__state.total__loop1
  let seen : Bool := loop1__state.seen__loop1
  if seen then
    total
  else
    0

@[translation_def] def compareTwo (a : Scope) (b : Scope) : Bool :=
  ((match a with | .all => true | .category _ => false | .medical _ => false) : Bool) = (match b with | .all => true | .category _ => false | .medical _ => false)

@[translation_def] def passedOn (s : Scope) (n : Int) : Int :=
  (n * 2) + (if (isAll s) || (match s with | .all => false | .category _ => false | .medical _ => true) then 1 else 0)

@[translation_def] def treeHasLeft (t : Tree) : Int :=
  match t with
  | .leaf _ => 0
  | .node left _ =>
    let union__read : Tree := left
    match union__read with
    | .leaf _ => 1
    | .node _ _ => 0

@[translation_def] def depth (t : Tree) : Int :=
  match t with
  | .leaf n => n
  | .node left right => (depth left) + (let union__read : Tree := right; (match union__read with | .leaf _ => 1 | .node _ _ => depth right))

@[translation_def] def boolTag (s : Switch) (n : Int) : Bool :=
  match s with
  | .true__ s__n =>
    if s__n > n then
      true
    else
      false
  | .false__ => false

@[translation_def] def countdown (n : Int) (s : Scope) : Int :=
  if n ≤ 0 then
    match s with
    | .all => 1
    | .category _ => 0
    | .medical _ => 0
  else
    (countdown (n - 1) s) + (match s with | .all => 2 | .category _ => 2 | .medical level => (if level > n then 1 else 2))
termination_by n.toNat
decreasing_by omega

def isAll__ast : FunDecl where
  name := "isAll"
  params := ["s"]
  body := .ite (.bin .eq (.field (.var "s") "kind") (.str "all")) (.bool true) (.bool false)

def notAll__ast : FunDecl where
  name := "notAll"
  params := ["s"]
  body := .ite (.bin .eq (.field (.var "s") "kind") (.str "all")) (.bool false) (.bool true)

def andFlag__ast : FunDecl where
  name := "andFlag"
  params := ["s", "b"]
  body := .and (.ite (.bin .eq (.field (.var "s") "kind") (.str "medical")) (.bool true) (.bool false)) (.var "b")

def orFlag__ast : FunDecl where
  name := "orFlag"
  params := ["s", "b"]
  body := .or (.var "b") (.not (.ite (.bin .eq (.field (.var "s") "kind") (.str "all")) (.bool true) (.bool false)))

def readsVariant__ast : FunDecl where
  name := "readsVariant"
  params := ["s", "id"]
  body := .ite (.bin .eq (.field (.var "s") "kind") (.str "category")) (.ite (.bin .eq (.field (.var "s") "id") (.var "id")) (.bool true) (.bool false)) (.bool false)

def throughField__ast : FunDecl where
  name := "throughField"
  params := ["h"]
  body := .let_ "union__read" (.field (.var "h") "status") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "lifted")) (.bool true) (.bool false))

def throughTwo__ast : FunDecl where
  name := "throughTwo"
  params := ["f", "n"]
  body := .ite (.and (.let_ "union__read" (.field (.field (.var "f") "hold") "status") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "lifted")) (.bool true) (.bool false))) (.bin .gt (.field (.field (.var "f") "hold") "rank") (.var "n"))) (.bin .add (.var "n") (.int 1)) (.let_ "union__read" (.field (.field (.var "f") "hold") "scope") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "all")) (.int 1) (.int 2)))

def throughFieldIf__ast : FunDecl where
  name := "throughFieldIf"
  params := ["h"]
  body := .let_ "union__read" (.field (.var "h") "status") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "lifted")) (.field (.var "h") "rank") (.int 0))

def guard__ast : FunDecl where
  name := "guard"
  params := ["s", "t"]
  body := .ite (.bin .eq (.field (.var "s") "kind") (.str "category")) (.ite (.bin .eq (.field (.var "t") "kind") (.str "lifted")) (.bin .add (.field (.var "s") "id") (.field (.var "t") "day")) (.int 0)) (.int 0)

def mixed__ast : FunDecl where
  name := "mixed"
  params := ["f", "n"]
  body := .let_ "spare" (.field (.var "f") "spare") (.ite (.bin .eq (.var "spare") (.null)) (.var "n") (.ite (.bin .eq (.field (.var "spare") "kind") (.str "all")) (.var "n") (.ite (.bin .eq (.field (.var "spare") "kind") (.str "category")) (.field (.var "spare") "id") (.bin .add (.var "n") (.int 1)))))

def nullAndTag__ast : FunDecl where
  name := "nullAndTag"
  params := ["s"]
  body := .ite (.bin .eq (.var "s") (.null)) (.int 1) (.ite (.bin .eq (.field (.var "s") "kind") (.str "medical")) (.ite (.bin .gt (.field (.var "s") "level") (.int 3)) (.field (.var "s") "level") (.int 1)) (.int 1))

def retested__ast : FunDecl where
  name := "retested"
  params := ["s", "b"]
  body := .ite (.or (.ite (.bin .eq (.field (.var "s") "kind") (.str "all")) (.bool true) (.bool false)) (.var "b")) (.ite (.bin .eq (.field (.var "s") "kind") (.str "all")) (.int 1) (.int 2)) (.int 3)

def countMedical__ast : FunDecl where
  name := "countMedical"
  params := ["holds"]
  body := .length (.filter (.var "holds") "h" (.and (.let_ "union__read" (.field (.var "h") "scope") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "medical")) (.bool true) (.bool false))) (.let_ "union__read" (.field (.var "h") "status") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "lifted")) (.bool false) (.bool true)))))

def anyOf__ast : FunDecl where
  name := "anyOf"
  params := ["holds", "id"]
  body := .any (.var "holds") "h" (.let_ "s" (.field (.var "h") "scope") (.ite (.bin .eq (.field (.var "s") "kind") (.str "all")) (.bool true) (.ite (.bin .eq (.field (.var "s") "kind") (.str "category")) (.ite (.bin .eq (.field (.var "s") "id") (.var "id")) (.bool true) (.bool false)) (.bool false))))

def loopTag__ast : FunDecl where
  name := "loopTag"
  params := ["holds"]
  body := .let_ "total" (.int 0) (.let_ "seen" (.bool false) (.let_ "loop1__state" (.foldl (.var "holds") (.record [("total__loop1", .var "total"), ("seen__loop1", .var "seen")]) "loop1__state" "h" (.let_ "loop1__join1" (.ite (.or (.let_ "union__read" (.field (.var "h") "status") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "lifted")) (.bool true) (.bool false))) (.bin .gt (.field (.var "h") "rank") (.int 3))) (.record [("total__loop1", .bin .add (.field (.var "loop1__state") "total__loop1") (.field (.var "h") "rank")), ("seen__loop1", .field (.var "loop1__state") "seen__loop1")]) (.record [("total__loop1", .field (.var "loop1__state") "total__loop1"), ("seen__loop1", .field (.var "loop1__state") "seen__loop1")])) (.let_ "total" (.field (.var "loop1__join1") "total__loop1") (.let_ "seen" (.field (.var "loop1__join1") "seen__loop1") (.let_ "union__read" (.field (.var "h") "scope") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "all")) (.record [("total__loop1", .var "total"), ("seen__loop1", .bool true)]) (.record [("total__loop1", .var "total"), ("seen__loop1", .var "seen")]))))))) (.let_ "total" (.field (.var "loop1__state") "total__loop1") (.let_ "seen" (.field (.var "loop1__state") "seen__loop1") (.ite (.var "seen") (.var "total") (.int 0))))))

def compareTwo__ast : FunDecl where
  name := "compareTwo"
  params := ["a", "b"]
  body := .bin .eq (.ite (.bin .eq (.field (.var "a") "kind") (.str "all")) (.bool true) (.bool false)) (.ite (.bin .eq (.field (.var "b") "kind") (.str "all")) (.bool true) (.bool false))

def passedOn__ast : FunDecl where
  name := "passedOn"
  params := ["s", "n"]
  body := .bin .add (.bin .mul (.var "n") (.int 2)) (.ite (.or (.call "isAll" [.var "s"]) (.ite (.bin .eq (.field (.var "s") "kind") (.str "medical")) (.bool true) (.bool false))) (.int 1) (.int 0))

def treeHasLeft__ast : FunDecl where
  name := "treeHasLeft"
  params := ["t"]
  body := .ite (.bin .eq (.field (.var "t") "kind") (.str "node")) (.let_ "union__read" (.field (.var "t") "left") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "leaf")) (.int 1) (.int 0))) (.int 0)

def depth__ast : FunDecl where
  name := "depth"
  params := ["t"]
  body := .ite (.bin .eq (.field (.var "t") "kind") (.str "leaf")) (.field (.var "t") "n") (.bin .add (.call "depth" [.field (.var "t") "left"]) (.let_ "union__read" (.field (.var "t") "right") (.ite (.bin .eq (.field (.var "union__read") "kind") (.str "leaf")) (.int 1) (.call "depth" [.field (.var "t") "right"]))))

def boolTag__ast : FunDecl where
  name := "boolTag"
  params := ["s", "n"]
  body := .ite (.bin .eq (.field (.var "s") "on") (.bool true)) (.ite (.bin .gt (.field (.var "s") "n") (.var "n")) (.bool true) (.bool false)) (.bool false)

def countdown__ast : FunDecl where
  name := "countdown"
  params := ["n", "s"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.ite (.bin .eq (.field (.var "s") "kind") (.str "all")) (.int 1) (.int 0)) (.bin .add (.call "countdown" [.bin .sub (.var "n") (.int 1), .var "s"]) (.ite (.bin .eq (.field (.var "s") "kind") (.str "medical")) (.ite (.bin .gt (.field (.var "s") "level") (.var "n")) (.int 1) (.int 2)) (.int 2)))

/-- Every function of this module. -/
def table : Table := [isAll__ast, notAll__ast, andFlag__ast, orFlag__ast, readsVariant__ast, throughField__ast, throughTwo__ast, throughFieldIf__ast, guard__ast, mixed__ast, nullAndTag__ast, retested__ast, countMedical__ast, anyOf__ast, loopTag__ast, compareTwo__ast, passedOn__ast, treeHasLeft__ast, depth__ast, boolTag__ast, countdown__ast]

end Acceptance.TagChecks
