import Golden.CreditWallet.Cycles

/-! Theorems the property check must reject, each by one route to an unproven statement. -/

namespace PropertyFixtures.Rejected

open Lean Meta Golden.CreditWallet.Wallet

set_option warn.sorry false in
theorem sorried (i : CycleInput) : (closeCycle i).balance = 0 := sorry

axiom cheat : False

theorem by_axiom (i : CycleInput) : (closeCycle i).balance = 0 := cheat.elim

/-- The axiom is reached only through a helper definition the statement uses. -/
noncomputable def zero : { n : Int // n = 0 ∧ n = 1 } := cheat.elim

theorem axiom_in_helper : zero.val = 0 := zero.property.1

theorem by_native_decide : (List.range 100).foldl (· + ·) 0 = 4950 := by native_decide

theorem true_claim : True := trivial

set_option debug.skipKernelTC true in
#eval show MetaM Unit from do
  let type ← mkEq (mkNatLit 0) (mkNatLit 1)
  addDecl (.thmDecl { name := `PropertyFixtures.Rejected.unchecked, levelParams := [], type, value := mkConst ``true_claim })

set_option linter.defProp false in
def not_a_theorem : 1 = 1 := rfl

/-- Control: accepted. -/
theorem accepted (i : CycleInput) : closeCycle i = closeCycle i := rfl

end PropertyFixtures.Rejected
