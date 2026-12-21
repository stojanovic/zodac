-- Generated from Golden/Ledger.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Golden.Ledger

open Semantics

structure Request where
  id : Int
  requester : Int
  amount : Int
  refund : Bool
  deriving DecidableEq

instance : Encode Request := ⟨fun r => .record [("id", encode r.id), ("requester", encode r.requester), ("amount", encode r.amount), ("refund", encode r.refund)]⟩

@[translation_simp ←] theorem Request.encode__mk (id : Int) (requester : Int) (amount : Int) (refund : Bool) :
    encode (Request.mk id requester amount refund) = .record [("id", encode id), ("requester", encode requester), ("amount", encode amount), ("refund", encode refund)] := rfl

@[translation_simp] theorem Request.field__id (r : Request) : getField (encode r) "id" = .ok (encode r.id) := rfl

@[translation_simp] theorem Request.field__requester (r : Request) : getField (encode r) "requester" = .ok (encode r.requester) := rfl

@[translation_simp] theorem Request.field__amount (r : Request) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

@[translation_simp] theorem Request.field__refund (r : Request) : getField (encode r) "refund" = .ok (encode r.refund) := rfl

instance : EncodeNotNull Request := ⟨fun r => by cases r <;> simp [Request.encode__mk]⟩

instance : EqualsEncode Request (.record [("id", .scalar), ("requester", .scalar), ("amount", .scalar), ("refund", .scalar)]) :=
  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, Request.encode__mk]⟩

structure KindTotals where
  purchases : Int
  refunds : Int
  deriving DecidableEq

instance : Encode KindTotals := ⟨fun r => .record [("purchases", encode r.purchases), ("refunds", encode r.refunds)]⟩

@[translation_simp ←] theorem KindTotals.encode__mk (purchases : Int) (refunds : Int) :
    encode (KindTotals.mk purchases refunds) = .record [("purchases", encode purchases), ("refunds", encode refunds)] := rfl

@[translation_simp] theorem KindTotals.field__purchases (r : KindTotals) : getField (encode r) "purchases" = .ok (encode r.purchases) := rfl

@[translation_simp] theorem KindTotals.field__refunds (r : KindTotals) : getField (encode r) "refunds" = .ok (encode r.refunds) := rfl

structure kindTotals__loop1 where
  purchases__loop1 : Int
  refunds__loop1 : Int
  deriving DecidableEq

instance : Encode kindTotals__loop1 := ⟨fun r => .record [("purchases__loop1", encode r.purchases__loop1), ("refunds__loop1", encode r.refunds__loop1)]⟩

theorem kindTotals__loop1.encode__mk (purchases__loop1 : Int) (refunds__loop1 : Int) :
    encode (kindTotals__loop1.mk purchases__loop1 refunds__loop1) = .record [("purchases__loop1", encode purchases__loop1), ("refunds__loop1", encode refunds__loop1)] := rfl

@[translation_simp] theorem kindTotals__loop1.field__purchases__loop1 (r : kindTotals__loop1) : getField (encode r) "purchases__loop1" = .ok (encode r.purchases__loop1) := rfl

@[translation_simp] theorem kindTotals__loop1.field__refunds__loop1 (r : kindTotals__loop1) : getField (encode r) "refunds__loop1" = .ok (encode r.refunds__loop1) := rfl

@[translation_def] def purchaseTotal (requests : List Request) : Int :=
  ((requests.filter (fun request => !request.refund)).map (fun request => request.amount)).foldl (fun total amount => total + amount) (0 : Int)

@[translation_def] def combinedPurchases (first : List Request) (second : List Request) : Int :=
  purchaseTotal (first ++ second)

@[translation_def] def kindTotals (requests : List Request) : KindTotals :=
  let purchases : Int := 0
  let refunds : Int := 0
  let loop1__state : kindTotals__loop1 := requests.foldl (fun loop1__state request => ((if request.refund then { purchases__loop1 := loop1__state.purchases__loop1, refunds__loop1 := loop1__state.refunds__loop1 + request.amount } else { purchases__loop1 := loop1__state.purchases__loop1 + request.amount, refunds__loop1 := loop1__state.refunds__loop1 }) : kindTotals__loop1)) ({ purchases__loop1 := purchases, refunds__loop1 := refunds } : kindTotals__loop1)
  let purchases : Int := loop1__state.purchases__loop1
  let refunds : Int := loop1__state.refunds__loop1
  { purchases := purchases, refunds := refunds }

@[translation_def] def spendByRequester (requests : List Request) : IntMap Int :=
  let spend : IntMap Int := IntMap.empty
  let spend : IntMap Int := requests.foldl (fun spend request => (let current : Option Int := IntMap.get spend request.requester; IntMap.set spend request.requester (match current with | none => request.amount | some current => current + request.amount))) spend
  spend

@[translation_def] def largestOtherSpend (requests : List Request) (requester : Int) : Option Int :=
  let others : IntMap Int := IntMap.remove (spendByRequester requests) requester
  if (others.length : Int) = 0 then
    none
  else
    some (others.foldl (fun largest entry => (if entry.2 > largest then entry.2 else largest)) (0 : Int))

@[translation_def] def byAmount (requests : List Request) : List Request :=
  sortBy requests (fun request => request.amount)

@[translation_def] def largestRequests (requests : List Request) (count : Int) : List Request :=
  slice (byAmount requests) ((requests.length : Int) - count) (requests.length : Int)

@[translation_def] def isSortedByAmount (requests : List Request) : Bool :=
  Decidable.decide (byAmount requests = requests)

@[translation_def] def spendOfFirst (requests : List Request) (count : Int) : Int :=
  let spent : Int := 0
  let spent : Int := (range 0 (requests.length : Int)).foldl (fun spent index => (if index < count then (let request : Option Request := elementAt requests index; (match request with | none => spent | some request => spent + request.amount)) else spent)) spent
  spent

def purchaseTotal__ast : FunDecl where
  name := "purchaseTotal"
  params := ["requests"]
  body := .foldl (.map (.filter (.var "requests") "request" (.not (.field (.var "request") "refund"))) "request" (.field (.var "request") "amount")) (.int 0) "total" "amount" (.bin .add (.var "total") (.var "amount"))

def table__purchaseTotal : Calls := extend noCalls purchaseTotal__ast

def combinedPurchases__ast : FunDecl where
  name := "combinedPurchases"
  params := ["first", "second"]
  body := .call "purchaseTotal" [.concat (.var "first") (.var "second")]

def table__combinedPurchases : Calls := extend table__purchaseTotal combinedPurchases__ast

def kindTotals__ast : FunDecl where
  name := "kindTotals"
  params := ["requests"]
  body := .let_ "purchases" (.int 0) (.let_ "refunds" (.int 0) (.let_ "loop1__state" (.foldl (.var "requests") (.record [("purchases__loop1", .var "purchases"), ("refunds__loop1", .var "refunds")]) "loop1__state" "request" (.ite (.field (.var "request") "refund") (.record [("purchases__loop1", .field (.var "loop1__state") "purchases__loop1"), ("refunds__loop1", .bin .add (.field (.var "loop1__state") "refunds__loop1") (.field (.var "request") "amount"))]) (.record [("purchases__loop1", .bin .add (.field (.var "loop1__state") "purchases__loop1") (.field (.var "request") "amount")), ("refunds__loop1", .field (.var "loop1__state") "refunds__loop1")]))) (.let_ "purchases" (.field (.var "loop1__state") "purchases__loop1") (.let_ "refunds" (.field (.var "loop1__state") "refunds__loop1") (.record [("purchases", .var "purchases"), ("refunds", .var "refunds")])))))

def table__kindTotals : Calls := extend table__combinedPurchases kindTotals__ast

def spendByRequester__ast : FunDecl where
  name := "spendByRequester"
  params := ["requests"]
  body := .let_ "spend" (.emptyMap) (.let_ "spend" (.foldl (.var "requests") (.var "spend") "spend" "request" (.let_ "current" (.mapGet (.var "spend") (.field (.var "request") "requester")) (.mapSet (.var "spend") (.field (.var "request") "requester") (.ite (.bin .eq (.var "current") (.null)) (.field (.var "request") "amount") (.bin .add (.var "current") (.field (.var "request") "amount")))))) (.var "spend"))

def table__spendByRequester : Calls := extend table__kindTotals spendByRequester__ast

def largestOtherSpend__ast : FunDecl where
  name := "largestOtherSpend"
  params := ["requests", "requester"]
  body := .let_ "others" (.mapRemove (.call "spendByRequester" [.var "requests"]) (.var "requester")) (.ite (.bin .eq (.length (.var "others")) (.int 0)) (.null) (.foldl (.var "others") (.int 0) "largest" "entry" (.ite (.bin .gt (.field (.var "entry") "value") (.var "largest")) (.field (.var "entry") "value") (.var "largest"))))

def table__largestOtherSpend : Calls := extend table__spendByRequester largestOtherSpend__ast

def byAmount__ast : FunDecl where
  name := "byAmount"
  params := ["requests"]
  body := .sortBy (.var "requests") "request" (.field (.var "request") "amount")

def table__byAmount : Calls := extend table__largestOtherSpend byAmount__ast

def largestRequests__ast : FunDecl where
  name := "largestRequests"
  params := ["requests", "count"]
  body := .slice (.call "byAmount" [.var "requests"]) (.bin .sub (.length (.var "requests")) (.var "count")) (.length (.var "requests"))

def table__largestRequests : Calls := extend table__byAmount largestRequests__ast

def isSortedByAmount__ast : FunDecl where
  name := "isSortedByAmount"
  params := ["requests"]
  body := .equals (.array (.record [("id", .scalar), ("requester", .scalar), ("amount", .scalar), ("refund", .scalar)])) (.call "byAmount" [.var "requests"]) (.var "requests")

def table__isSortedByAmount : Calls := extend table__largestRequests isSortedByAmount__ast

def spendOfFirst__ast : FunDecl where
  name := "spendOfFirst"
  params := ["requests", "count"]
  body := .let_ "spent" (.int 0) (.let_ "spent" (.foldl (.range (.int 0) (.length (.var "requests"))) (.var "spent") "spent" "index" (.ite (.bin .lt (.var "index") (.var "count")) (.let_ "request" (.elementAt (.var "requests") (.var "index")) (.ite (.bin .eq (.var "request") (.null)) (.var "spent") (.bin .add (.var "spent") (.field (.var "request") "amount")))) (.var "spent"))) (.var "spent"))

def table__spendOfFirst : Calls := extend table__isSortedByAmount spendOfFirst__ast

end Golden.Ledger
