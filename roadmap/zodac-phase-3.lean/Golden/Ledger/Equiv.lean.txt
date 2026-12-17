-- Generated from Golden/Ledger.ast.json by `lake exe translate`. Do not edit.
import Golden.Ledger

namespace Golden.Ledger

open Semantics

theorem purchaseTotal__correct (requests : List Request) :
    table__purchaseTotal "purchaseTotal" [encode requests] = .ok (encode (purchaseTotal requests)) := by
  translation_equiv [table__purchaseTotal, purchaseTotal__ast, purchaseTotal]

theorem combinedPurchases__correct (first : List Request) (second : List Request) :
    table__combinedPurchases "combinedPurchases" [encode first, encode second] = .ok (encode (combinedPurchases first second)) := by
  translation_equiv [table__combinedPurchases, combinedPurchases__ast, combinedPurchases, purchaseTotal__correct]

theorem kindTotals__correct (requests : List Request) :
    table__kindTotals "kindTotals" [encode requests] = .ok (encode (kindTotals requests)) := by
  translation_equiv [table__kindTotals, kindTotals__ast, kindTotals, ← kindTotals__loop1.encode__mk]

theorem spendByRequester__correct (requests : List Request) :
    table__spendByRequester "spendByRequester" [encode requests] = .ok (encode (spendByRequester requests)) := by
  translation_equiv [table__spendByRequester, spendByRequester__ast, spendByRequester, Semantics.encode_emptyMap (V := Int)]

theorem largestOtherSpend__correct (requests : List Request) (requester : Int) :
    table__largestOtherSpend "largestOtherSpend" [encode requests, encode requester] = .ok (encode (largestOtherSpend requests requester)) := by
  translation_equiv [table__largestOtherSpend, largestOtherSpend__ast, largestOtherSpend, spendByRequester__correct]

theorem byAmount__correct (requests : List Request) :
    table__byAmount "byAmount" [encode requests] = .ok (encode (byAmount requests)) := by
  translation_equiv [table__byAmount, byAmount__ast, byAmount]

theorem largestRequests__correct (requests : List Request) (count : Int) :
    table__largestRequests "largestRequests" [encode requests, encode count] = .ok (encode (largestRequests requests count)) := by
  translation_equiv [table__largestRequests, largestRequests__ast, largestRequests, byAmount__correct]

theorem table__largestRequests__skip (fn : String) (args : List Value) (other : (fn == "largestRequests") = false) :
    table__largestRequests fn args = table__byAmount fn args := by
  simp [table__largestRequests, extend, largestRequests__ast, other]

theorem isSortedByAmount__correct (requests : List Request) :
    table__isSortedByAmount "isSortedByAmount" [encode requests] = .ok (encode (isSortedByAmount requests)) := by
  translation_equiv [table__isSortedByAmount, isSortedByAmount__ast, isSortedByAmount, byAmount__correct, table__largestRequests__skip]

theorem spendOfFirst__correct (requests : List Request) (count : Int) :
    table__spendOfFirst "spendOfFirst" [encode requests, encode count] = .ok (encode (spendOfFirst requests count)) := by
  translation_equiv [table__spendOfFirst, spendOfFirst__ast, spendOfFirst]

end Golden.Ledger
