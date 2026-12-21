-- Generated from Golden/Ledger.ast.json by `lake exe translate`. Do not edit.
import Golden.Ledger

namespace Golden.Ledger

open Semantics

theorem purchaseTotal__limit (requests : List Request) :
    limit table "purchaseTotal" [encode requests] = .ok (encode (purchaseTotal requests)) := by
  translation_call purchaseTotal__ast [purchaseTotal__ast, purchaseTotal]

theorem purchaseTotal__correct (requests : List Request) :
    Returns table "purchaseTotal" [encode requests] (encode (purchaseTotal requests)) :=
  limit_ok.mp (purchaseTotal__limit requests)

theorem combinedPurchases__limit (first : List Request) (second : List Request) :
    limit table "combinedPurchases" [encode first, encode second] = .ok (encode (combinedPurchases first second)) := by
  translation_call combinedPurchases__ast [combinedPurchases__ast, combinedPurchases, purchaseTotal__limit]

theorem combinedPurchases__correct (first : List Request) (second : List Request) :
    Returns table "combinedPurchases" [encode first, encode second] (encode (combinedPurchases first second)) :=
  limit_ok.mp (combinedPurchases__limit first second)

theorem kindTotals__limit (requests : List Request) :
    limit table "kindTotals" [encode requests] = .ok (encode (kindTotals requests)) := by
  translation_call kindTotals__ast [kindTotals__ast, kindTotals, ← kindTotals__loop1.encode__mk]

theorem kindTotals__correct (requests : List Request) :
    Returns table "kindTotals" [encode requests] (encode (kindTotals requests)) :=
  limit_ok.mp (kindTotals__limit requests)

theorem spendByRequester__limit (requests : List Request) :
    limit table "spendByRequester" [encode requests] = .ok (encode (spendByRequester requests)) := by
  translation_call spendByRequester__ast [spendByRequester__ast, spendByRequester, Semantics.encode_emptyMap (V := Int)]

theorem spendByRequester__correct (requests : List Request) :
    Returns table "spendByRequester" [encode requests] (encode (spendByRequester requests)) :=
  limit_ok.mp (spendByRequester__limit requests)

theorem largestOtherSpend__limit (requests : List Request) (requester : Int) :
    limit table "largestOtherSpend" [encode requests, encode requester] = .ok (encode (largestOtherSpend requests requester)) := by
  translation_call largestOtherSpend__ast [largestOtherSpend__ast, largestOtherSpend, spendByRequester__limit]

theorem largestOtherSpend__correct (requests : List Request) (requester : Int) :
    Returns table "largestOtherSpend" [encode requests, encode requester] (encode (largestOtherSpend requests requester)) :=
  limit_ok.mp (largestOtherSpend__limit requests requester)

theorem byAmount__limit (requests : List Request) :
    limit table "byAmount" [encode requests] = .ok (encode (byAmount requests)) := by
  translation_call byAmount__ast [byAmount__ast, byAmount]

theorem byAmount__correct (requests : List Request) :
    Returns table "byAmount" [encode requests] (encode (byAmount requests)) :=
  limit_ok.mp (byAmount__limit requests)

theorem largestRequests__limit (requests : List Request) (count : Int) :
    limit table "largestRequests" [encode requests, encode count] = .ok (encode (largestRequests requests count)) := by
  translation_call largestRequests__ast [largestRequests__ast, largestRequests, byAmount__limit]

theorem largestRequests__correct (requests : List Request) (count : Int) :
    Returns table "largestRequests" [encode requests, encode count] (encode (largestRequests requests count)) :=
  limit_ok.mp (largestRequests__limit requests count)

theorem isSortedByAmount__limit (requests : List Request) :
    limit table "isSortedByAmount" [encode requests] = .ok (encode (isSortedByAmount requests)) := by
  translation_call isSortedByAmount__ast [isSortedByAmount__ast, isSortedByAmount, byAmount__limit]

theorem isSortedByAmount__correct (requests : List Request) :
    Returns table "isSortedByAmount" [encode requests] (encode (isSortedByAmount requests)) :=
  limit_ok.mp (isSortedByAmount__limit requests)

theorem spendOfFirst__limit (requests : List Request) (count : Int) :
    limit table "spendOfFirst" [encode requests, encode count] = .ok (encode (spendOfFirst requests count)) := by
  translation_call spendOfFirst__ast [spendOfFirst__ast, spendOfFirst]

theorem spendOfFirst__correct (requests : List Request) (count : Int) :
    Returns table "spendOfFirst" [encode requests, encode count] (encode (spendOfFirst requests count)) :=
  limit_ok.mp (spendOfFirst__limit requests count)

end Golden.Ledger
