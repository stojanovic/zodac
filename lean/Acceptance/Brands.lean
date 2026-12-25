-- Generated from Acceptance/Brands.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.Brands

open Semantics

abbrev Percent := { n : Int // (0 ≤ n) ∧ (n ≤ 100) }

abbrev Outside := { n : Int // (n < 0) ∨ (n > 100) }

abbrev AtMost := { n : Int // ¬(n > 100) }

abbrev Slot := { n : Int // (n = 0) ∨ (((n ≥ 10) ∧ ¬(n > 40)) ∧ (n ≠ 13)) }

structure Booking where
  slot : Slot
  share : Percent
  deriving DecidableEq

instance : Encode Booking := ⟨fun r => .record [("slot", encode r.slot), ("share", encode r.share)]⟩

@[translation_simp ←] theorem Booking.encode__mk (slot : Slot) (share : Percent) :
    encode (Booking.mk slot share) = .record [("slot", encode slot), ("share", encode share)] := rfl

@[translation_simp] theorem Booking.field__slot (r : Booking) : getField (encode r) "slot" = .ok (encode r.slot) := rfl

@[translation_simp] theorem Booking.field__share (r : Booking) : getField (encode r) "share" = .ok (encode r.share) := rfl

instance : EncodeNotNull Booking := ⟨fun r => by cases r <;> simp [Booking.encode__mk]⟩

@[translation_def] def percent (n : Int) : Option Percent :=
  if h : (0 ≤ n) ∧ (n ≤ 100) then
    some ⟨n, h⟩
  else
    none

@[translation_def] def outside (n : Int) : Option Outside :=
  if h : (n < 0) ∨ (n > 100) then
    some ⟨n, h⟩
  else
    none

@[translation_def] def atMost (n : Int) : Option AtMost :=
  if h : ¬(n > 100) then
    some ⟨n, h⟩
  else
    none

@[translation_def] def slot (n : Int) : Option Slot :=
  if h : (n = 0) ∨ (((n ≥ 10) ∧ ¬(n > 40)) ∧ (n ≠ 13)) then
    some ⟨n, h⟩
  else
    none

@[translation_def] def shareOf (total : Int) (share : Percent) : Int :=
  total * share.val

@[translation_def] def booking (n : Int) (share : Percent) : Option Booking :=
  let found : Option Slot := slot n
  match found with
  | none => none
  | some found => some { slot := found, share := share }

@[translation_def] def bookedShare (total : Int) (booked : Booking) : Int :=
  (total * booked.share.val) + booked.slot.val

def percent__ast : FunDecl where
  name := "percent"
  params := ["n"]
  body := .ite (.and (.bin .le (.int 0) (.var "n")) (.bin .le (.var "n") (.int 100))) (.var "n") (.null)

def outside__ast : FunDecl where
  name := "outside"
  params := ["n"]
  body := .ite (.or (.bin .lt (.var "n") (.int 0)) (.bin .gt (.var "n") (.int 100))) (.var "n") (.null)

def atMost__ast : FunDecl where
  name := "atMost"
  params := ["n"]
  body := .ite (.not (.bin .gt (.var "n") (.int 100))) (.var "n") (.null)

def slot__ast : FunDecl where
  name := "slot"
  params := ["n"]
  body := .ite (.or (.bin .eq (.var "n") (.int 0)) (.and (.and (.bin .ge (.var "n") (.int 10)) (.not (.bin .gt (.var "n") (.int 40)))) (.bin .ne (.var "n") (.int 13)))) (.var "n") (.null)

def shareOf__ast : FunDecl where
  name := "shareOf"
  params := ["total", "share"]
  body := .bin .mul (.var "total") (.var "share")

def booking__ast : FunDecl where
  name := "booking"
  params := ["n", "share"]
  body := .let_ "found" (.call "slot" [.var "n"]) (.ite (.bin .eq (.var "found") (.null)) (.null) (.record [("slot", .var "found"), ("share", .var "share")]))

def bookedShare__ast : FunDecl where
  name := "bookedShare"
  params := ["total", "booked"]
  body := .bin .add (.bin .mul (.var "total") (.field (.var "booked") "share")) (.field (.var "booked") "slot")

/-- Every function of this module. -/
def table : Table := [percent__ast, outside__ast, atMost__ast, slot__ast, shareOf__ast, booking__ast, bookedShare__ast]

end Acceptance.Brands
