-- Generated from the credit wallet golden cases (golden.json). Do not edit.
import Golden.CreditWallet.Wallet

namespace Golden.CreditWallet.GoldenCases

open Golden.CreditWallet.Rules
open Golden.CreditWallet.Wallet

-- full cycle, nothing spent, carry expires
def case0 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [], today := 20 }
example : isValid case0 = true := by decide
example : closeCycle case0 = { carried := 5000, grant := 10000, spent := 0, expired := 5000, balance := 10000 } := by decide
example : canSpend case0 1 = true := by decide

-- partial cycle rounds down
def case1 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 1,
    spends := [], today := 20 }
example : isValid case1 = true := by decide
example : closeCycle case1 = { carried := 5000, grant := 9666, spent := 0, expired := 5000, balance := 9666 } := by decide
example : canSpend case1 1 = true := by decide

-- tiny grant rounds to zero
def case2 : CycleInput :=
  { rules := { cycleGrant := 1, carryOverCap := 5000, carryOverLastDay := some 0,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 3, activeFrom := 1,
    spends := [], today := 2 }
example : isValid case2 = true := by decide
example : closeCycle case2 = { carried := 5000, grant := 0, spent := 0, expired := 5000, balance := 0 } := by decide
example : canSpend case2 1 = false := by decide

-- carry capped
def case3 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 9999, cycleLength := 30, activeFrom := 0,
    spends := [], today := 20 }
example : isValid case3 = true := by decide
example : closeCycle case3 = { carried := 5000, grant := 10000, spent := 0, expired := 5000, balance := 10000 } := by decide
example : canSpend case3 1 = true := by decide

-- carry under cap
def case4 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 3000, cycleLength := 30, activeFrom := 0,
    spends := [], today := 20 }
example : isValid case4 = true := by decide
example : closeCycle case4 = { carried := 3000, grant := 10000, spent := 0, expired := 3000, balance := 10000 } := by decide
example : canSpend case4 1 = true := by decide

-- debt carries in full
def case5 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := (-7000), cycleLength := 30, activeFrom := 0,
    spends := [], today := 20 }
example : isValid case5 = true := by decide
example : closeCycle case5 = { carried := (-7000), grant := 10000, spent := 0, expired := 0, balance := 3000 } := by decide
example : canSpend case5 1 = true := by decide

-- zero balance carries nothing
def case6 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 0, cycleLength := 30, activeFrom := 0,
    spends := [], today := 20 }
example : isValid case6 = true := by decide
example : closeCycle case6 = { carried := 0, grant := 10000, spent := 0, expired := 0, balance := 10000 } := by decide
example : canSpend case6 1 = true := by decide

-- spend before last day uses carry
def case7 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [{ day := 2, amount := 1000 }], today := 20 }
example : isValid case7 = true := by decide
example : closeCycle case7 = { carried := 5000, grant := 10000, spent := 1000, expired := 4000, balance := 10000 } := by decide
example : canSpend case7 1 = true := by decide

-- spend on last day uses carry
def case8 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [{ day := 9, amount := 5000 }], today := 20 }
example : isValid case8 = true := by decide
example : closeCycle case8 = { carried := 5000, grant := 10000, spent := 5000, expired := 0, balance := 10000 } := by decide
example : canSpend case8 1 = true := by decide

-- spend day after last day does not
def case9 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [{ day := 10, amount := 5000 }], today := 20 }
example : isValid case9 = true := by decide
example : closeCycle case9 = { carried := 5000, grant := 10000, spent := 5000, expired := 5000, balance := 5000 } := by decide
example : canSpend case9 1 = true := by decide

-- today on last day: nothing expired yet
def case10 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [], today := 9 }
example : isValid case10 = true := by decide
example : closeCycle case10 = { carried := 5000, grant := 10000, spent := 0, expired := 0, balance := 15000 } := by decide
example : canSpend case10 1 = true := by decide

-- today day after last day: carry expired
def case11 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [], today := 10 }
example : isValid case11 = true := by decide
example : closeCycle case11 = { carried := 5000, grant := 10000, spent := 0, expired := 5000, balance := 10000 } := by decide
example : canSpend case11 1 = true := by decide

-- no last day: never expires
def case12 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := none,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [], today := 20 }
example : isValid case12 = true := by decide
example : closeCycle case12 = { carried := 5000, grant := 10000, spent := 0, expired := 0, balance := 15000 } := by decide
example : canSpend case12 1 = true := by decide

-- spends exceed carry before last day
def case13 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [{ day := 0, amount := 3000 }, { day := 5, amount := 4000 }], today := 20 }
example : isValid case13 = true := by decide
example : closeCycle case13 = { carried := 5000, grant := 10000, spent := 7000, expired := 0, balance := 8000 } := by decide
example : canSpend case13 1 = true := by decide

-- overdraft refused
def case14 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 0, cycleLength := 30, activeFrom := 0,
    spends := [{ day := 1, amount := 10000 }], today := 20 }
example : isValid case14 = true := by decide
example : closeCycle case14 = { carried := 0, grant := 10000, spent := 10000, expired := 0, balance := 0 } := by decide
example : canSpend case14 1 = false := by decide

-- overdraft within limit
def case15 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := true, overdraftLimit := 500 },
    previousBalance := 0, cycleLength := 30, activeFrom := 0,
    spends := [{ day := 1, amount := 10000 }], today := 20 }
example : isValid case15 = true := by decide
example : closeCycle case15 = { carried := 0, grant := 10000, spent := 10000, expired := 0, balance := 0 } := by decide
example : canSpend case15 500 = true := by decide

-- overdraft over limit
def case16 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := true, overdraftLimit := 500 },
    previousBalance := 0, cycleLength := 30, activeFrom := 0,
    spends := [{ day := 1, amount := 10000 }], today := 20 }
example : isValid case16 = true := by decide
example : closeCycle case16 = { carried := 0, grant := 10000, spent := 10000, expired := 0, balance := 0 } := by decide
example : canSpend case16 501 = false := by decide

-- zero spend refused
def case17 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 30, activeFrom := 0,
    spends := [], today := 20 }
example : isValid case17 = true := by decide
example : closeCycle case17 = { carried := 5000, grant := 10000, spent := 0, expired := 5000, balance := 10000 } := by decide
example : canSpend case17 0 = false := by decide

-- one-day cycle
def case18 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 5000, carryOverLastDay := some 0,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 8000, cycleLength := 1, activeFrom := 0,
    spends := [], today := 0 }
example : isValid case18 = true := by decide
example : closeCycle case18 = { carried := 5000, grant := 10000, spent := 0, expired := 0, balance := 15000 } := by decide
example : canSpend case18 1 = true := by decide

-- largest values
def case19 : CycleInput :=
  { rules := { cycleGrant := 1000000000, carryOverCap := 1000000000, carryOverLastDay := some 9,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 1000000000, cycleLength := 400, activeFrom := 399,
    spends := [], today := 399 }
example : isValid case19 = true := by decide
example : closeCycle case19 = { carried := 1000000000, grant := 2500000, spent := 0, expired := 1000000000, balance := 2500000 } := by decide
example : canSpend case19 1 = true := by decide

-- random 1
def case20 : CycleInput :=
  { rules := { cycleGrant := 3000, carryOverCap := 5500, carryOverLastDay := some 12,
               overdraftAllowed := false, overdraftLimit := 2250 },
    previousBalance := 8500, cycleLength := 19, activeFrom := 0,
    spends := [{ day := 3, amount := 1000 }, { day := 18, amount := 250 }, { day := 7, amount := 0 }, { day := 1, amount := 3500 }], today := 17 }
example : isValid case20 = true := by decide
example : closeCycle case20 = { carried := 5500, grant := 3000, spent := 4750, expired := 1000, balance := 2750 } := by decide
example : canSpend case20 4250 = false := by decide

-- random 2
def case21 : CycleInput :=
  { rules := { cycleGrant := 500, carryOverCap := 6250, carryOverLastDay := some 4,
               overdraftAllowed := false, overdraftLimit := 0 },
    previousBalance := 6250, cycleLength := 23, activeFrom := 0,
    spends := [], today := 16 }
example : isValid case21 = true := by decide
example : closeCycle case21 = { carried := 6250, grant := 500, spent := 0, expired := 6250, balance := 500 } := by decide
example : canSpend case21 3750 = false := by decide

-- random 3
def case22 : CycleInput :=
  { rules := { cycleGrant := 8250, carryOverCap := 8500, carryOverLastDay := some 0,
               overdraftAllowed := true, overdraftLimit := 250 },
    previousBalance := 3250, cycleLength := 27, activeFrom := 0,
    spends := [{ day := 21, amount := 1500 }], today := 23 }
example : isValid case22 = true := by decide
example : closeCycle case22 = { carried := 3250, grant := 8250, spent := 1500, expired := 3250, balance := 6750 } := by decide
example : canSpend case22 2750 = true := by decide

-- random 4
def case23 : CycleInput :=
  { rules := { cycleGrant := 4500, carryOverCap := 5750, carryOverLastDay := some 2,
               overdraftAllowed := false, overdraftLimit := 1500 },
    previousBalance := (-3000), cycleLength := 7, activeFrom := 4,
    spends := [{ day := 4, amount := 1000 }], today := 0 }
example : isValid case23 = true := by decide
example : closeCycle case23 = { carried := (-3000), grant := 1928, spent := 1000, expired := 0, balance := (-2072) } := by decide
example : canSpend case23 3000 = false := by decide

-- random 5
def case24 : CycleInput :=
  { rules := { cycleGrant := 4500, carryOverCap := 3000, carryOverLastDay := some 1,
               overdraftAllowed := false, overdraftLimit := 500 },
    previousBalance := (-7750), cycleLength := 17, activeFrom := 10,
    spends := [{ day := 15, amount := 1250 }, { day := 8, amount := 2000 }, { day := 10, amount := 3500 }], today := 3 }
example : isValid case24 = true := by decide
example : closeCycle case24 = { carried := (-7750), grant := 1852, spent := 6750, expired := 0, balance := (-12648) } := by decide
example : canSpend case24 1000 = false := by decide

-- random 6
def case25 : CycleInput :=
  { rules := { cycleGrant := 0, carryOverCap := 2750, carryOverLastDay := some 15,
               overdraftAllowed := true, overdraftLimit := 1000 },
    previousBalance := 250, cycleLength := 20, activeFrom := 0,
    spends := [{ day := 16, amount := 1250 }], today := 11 }
example : isValid case25 = true := by decide
example : closeCycle case25 = { carried := 250, grant := 0, spent := 1250, expired := 0, balance := (-1000) } := by decide
example : canSpend case25 250 = false := by decide

-- random 7
def case26 : CycleInput :=
  { rules := { cycleGrant := 7000, carryOverCap := 4500, carryOverLastDay := none,
               overdraftAllowed := false, overdraftLimit := 750 },
    previousBalance := (-5750), cycleLength := 28, activeFrom := 0,
    spends := [{ day := 10, amount := 0 }, { day := 11, amount := 500 }, { day := 27, amount := 1250 }], today := 16 }
example : isValid case26 = true := by decide
example : closeCycle case26 = { carried := (-5750), grant := 7000, spent := 1750, expired := 0, balance := (-500) } := by decide
example : canSpend case26 3000 = false := by decide

-- random 8
def case27 : CycleInput :=
  { rules := { cycleGrant := 7250, carryOverCap := 9750, carryOverLastDay := some 6,
               overdraftAllowed := true, overdraftLimit := 1000 },
    previousBalance := 5750, cycleLength := 28, activeFrom := 26,
    spends := [{ day := 14, amount := 4750 }, { day := 10, amount := 3000 }, { day := 24, amount := 2250 }], today := 9 }
example : isValid case27 = true := by decide
example : closeCycle case27 = { carried := 5750, grant := 517, spent := 10000, expired := 5750, balance := (-9483) } := by decide
example : canSpend case27 3750 = false := by decide

-- random 9
def case28 : CycleInput :=
  { rules := { cycleGrant := 8750, carryOverCap := 1750, carryOverLastDay := some 9,
               overdraftAllowed := true, overdraftLimit := 250 },
    previousBalance := 3250, cycleLength := 28, activeFrom := 6,
    spends := [{ day := 7, amount := 750 }, { day := 16, amount := 3250 }], today := 25 }
example : isValid case28 = true := by decide
example : closeCycle case28 = { carried := 1750, grant := 6875, spent := 4000, expired := 1000, balance := 3625 } := by decide
example : canSpend case28 4750 = false := by decide

-- random 10
def case29 : CycleInput :=
  { rules := { cycleGrant := 6750, carryOverCap := 1000, carryOverLastDay := some 2,
               overdraftAllowed := true, overdraftLimit := 1750 },
    previousBalance := (-8000), cycleLength := 8, activeFrom := 2,
    spends := [{ day := 4, amount := 2250 }], today := 4 }
example : isValid case29 = true := by decide
example : closeCycle case29 = { carried := (-8000), grant := 5062, spent := 2250, expired := 0, balance := (-5188) } := by decide
example : canSpend case29 4750 = false := by decide

-- random 11
def case30 : CycleInput :=
  { rules := { cycleGrant := 10000, carryOverCap := 750, carryOverLastDay := some 9,
               overdraftAllowed := true, overdraftLimit := 1500 },
    previousBalance := 5500, cycleLength := 14, activeFrom := 0,
    spends := [{ day := 6, amount := 2250 }, { day := 11, amount := 3750 }, { day := 2, amount := 4500 }, { day := 4, amount := 500 }], today := 3 }
example : isValid case30 = true := by decide
example : closeCycle case30 = { carried := 750, grant := 10000, spent := 11000, expired := 0, balance := (-250) } := by decide
example : canSpend case30 250 = true := by decide

-- random 12
def case31 : CycleInput :=
  { rules := { cycleGrant := 7750, carryOverCap := 5750, carryOverLastDay := none,
               overdraftAllowed := true, overdraftLimit := 2000 },
    previousBalance := (-1250), cycleLength := 24, activeFrom := 0,
    spends := [{ day := 3, amount := 3000 }], today := 13 }
example : isValid case31 = true := by decide
example : closeCycle case31 = { carried := (-1250), grant := 7750, spent := 3000, expired := 0, balance := 3500 } := by decide
example : canSpend case31 1500 = true := by decide

-- random 13
def case32 : CycleInput :=
  { rules := { cycleGrant := 1250, carryOverCap := 8750, carryOverLastDay := none,
               overdraftAllowed := false, overdraftLimit := 250 },
    previousBalance := (-5000), cycleLength := 21, activeFrom := 0,
    spends := [{ day := 9, amount := 3500 }, { day := 0, amount := 250 }, { day := 0, amount := 500 }], today := 10 }
example : isValid case32 = true := by decide
example : closeCycle case32 = { carried := (-5000), grant := 1250, spent := 4250, expired := 0, balance := (-8000) } := by decide
example : canSpend case32 250 = false := by decide

-- random 14
def case33 : CycleInput :=
  { rules := { cycleGrant := 3000, carryOverCap := 1500, carryOverLastDay := some 10,
               overdraftAllowed := true, overdraftLimit := 1250 },
    previousBalance := 9750, cycleLength := 31, activeFrom := 18,
    spends := [], today := 8 }
example : isValid case33 = true := by decide
example : closeCycle case33 = { carried := 1500, grant := 1258, spent := 0, expired := 0, balance := 2758 } := by decide
example : canSpend case33 4000 = true := by decide

-- random 15
def case34 : CycleInput :=
  { rules := { cycleGrant := 5000, carryOverCap := 750, carryOverLastDay := some 17,
               overdraftAllowed := true, overdraftLimit := 250 },
    previousBalance := (-3750), cycleLength := 24, activeFrom := 0,
    spends := [{ day := 15, amount := 2750 }], today := 20 }
example : isValid case34 = true := by decide
example : closeCycle case34 = { carried := (-3750), grant := 5000, spent := 2750, expired := 0, balance := (-1500) } := by decide
example : canSpend case34 2750 = false := by decide

-- random 16
def case35 : CycleInput :=
  { rules := { cycleGrant := 5000, carryOverCap := 1250, carryOverLastDay := some 13,
               overdraftAllowed := false, overdraftLimit := 2000 },
    previousBalance := 9750, cycleLength := 27, activeFrom := 18,
    spends := [{ day := 8, amount := 4750 }, { day := 13, amount := 4500 }, { day := 25, amount := 4750 }, { day := 23, amount := 2750 }], today := 1 }
example : isValid case35 = true := by decide
example : closeCycle case35 = { carried := 1250, grant := 1666, spent := 16750, expired := 0, balance := (-13834) } := by decide
example : canSpend case35 3500 = false := by decide

-- random 17
def case36 : CycleInput :=
  { rules := { cycleGrant := 6000, carryOverCap := 250, carryOverLastDay := some 0,
               overdraftAllowed := false, overdraftLimit := 2250 },
    previousBalance := (-9250), cycleLength := 3, activeFrom := 0,
    spends := [], today := 1 }
example : isValid case36 = true := by decide
example : closeCycle case36 = { carried := (-9250), grant := 6000, spent := 0, expired := 0, balance := (-3250) } := by decide
example : canSpend case36 250 = false := by decide

-- random 18
def case37 : CycleInput :=
  { rules := { cycleGrant := 2000, carryOverCap := 4250, carryOverLastDay := some 8,
               overdraftAllowed := false, overdraftLimit := 750 },
    previousBalance := 6500, cycleLength := 11, activeFrom := 5,
    spends := [], today := 6 }
example : isValid case37 = true := by decide
example : closeCycle case37 = { carried := 4250, grant := 1090, spent := 0, expired := 0, balance := 5340 } := by decide
example : canSpend case37 2750 = true := by decide

-- random 19
def case38 : CycleInput :=
  { rules := { cycleGrant := 2750, carryOverCap := 0, carryOverLastDay := none,
               overdraftAllowed := true, overdraftLimit := 750 },
    previousBalance := 750, cycleLength := 3, activeFrom := 1,
    spends := [{ day := 2, amount := 4750 }, { day := 2, amount := 2750 }], today := 2 }
example : isValid case38 = true := by decide
example : closeCycle case38 = { carried := 0, grant := 1833, spent := 7500, expired := 0, balance := (-5667) } := by decide
example : canSpend case38 250 = false := by decide

-- random 20
def case39 : CycleInput :=
  { rules := { cycleGrant := 4750, carryOverCap := 9500, carryOverLastDay := some 0,
               overdraftAllowed := true, overdraftLimit := 2000 },
    previousBalance := 5750, cycleLength := 5, activeFrom := 3,
    spends := [{ day := 0, amount := 1000 }, { day := 3, amount := 3500 }], today := 2 }
example : isValid case39 = true := by decide
example : closeCycle case39 = { carried := 5750, grant := 1900, spent := 4500, expired := 4750, balance := (-1600) } := by decide
example : canSpend case39 3000 = false := by decide

end Golden.CreditWallet.GoldenCases
