-- Generated from Acceptance/Brands.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Brands

namespace Acceptance.Brands

open Semantics

theorem percent__limit (n : Int) :
    limit table "percent" [encode n] = .ok (encode (percent n)) := by
  translation_call percent__ast [percent__ast, percent]

theorem percent__correct (n : Int) :
    Returns table "percent" [encode n] (encode (percent n)) :=
  limit_ok.mp (percent__limit n)

theorem outside__limit (n : Int) :
    limit table "outside" [encode n] = .ok (encode (outside n)) := by
  translation_call outside__ast [outside__ast, outside]

theorem outside__correct (n : Int) :
    Returns table "outside" [encode n] (encode (outside n)) :=
  limit_ok.mp (outside__limit n)

theorem atMost__limit (n : Int) :
    limit table "atMost" [encode n] = .ok (encode (atMost n)) := by
  translation_call atMost__ast [atMost__ast, atMost]

theorem atMost__correct (n : Int) :
    Returns table "atMost" [encode n] (encode (atMost n)) :=
  limit_ok.mp (atMost__limit n)

theorem slot__limit (n : Int) :
    limit table "slot" [encode n] = .ok (encode (slot n)) := by
  translation_call slot__ast [slot__ast, slot]

theorem slot__correct (n : Int) :
    Returns table "slot" [encode n] (encode (slot n)) :=
  limit_ok.mp (slot__limit n)

theorem shareOf__limit (total : Int) (share : Percent) :
    limit table "shareOf" [encode total, encode share.val] = .ok (encode (shareOf total share)) := by
  translation_call shareOf__ast [shareOf__ast, shareOf]

theorem shareOf__correct (total : Int) (share : Percent) :
    Returns table "shareOf" [encode total, encode share] (encode (shareOf total share)) :=
  limit_ok.mp (shareOf__limit total share)

theorem booking__limit (n : Int) (share : Percent) :
    limit table "booking" [encode n, encode share.val] = .ok (encode (booking n share)) := by
  translation_call booking__ast [booking__ast, booking, slot__limit]

theorem booking__correct (n : Int) (share : Percent) :
    Returns table "booking" [encode n, encode share] (encode (booking n share)) :=
  limit_ok.mp (booking__limit n share)

theorem bookedShare__limit (total : Int) (booked : Booking) :
    limit table "bookedShare" [encode total, encode booked] = .ok (encode (bookedShare total booked)) := by
  translation_call bookedShare__ast [bookedShare__ast, bookedShare]

theorem bookedShare__correct (total : Int) (booked : Booking) :
    Returns table "bookedShare" [encode total, encode booked] (encode (bookedShare total booked)) :=
  limit_ok.mp (bookedShare__limit total booked)

end Acceptance.Brands
