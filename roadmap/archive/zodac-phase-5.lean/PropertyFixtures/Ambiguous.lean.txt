/-! Pairs of statements that differ only in whether a word is a name or part of the frozen form's own syntax. -/

def x0 : Int := -5
def «#0» : Int := -5
def «5» : String := "5"
def «forall» (_ _ : Prop) : Prop := True
def Text (_ : String) : Prop := True

namespace PropertyFixtures.Ambiguous

theorem variable_bound : (∀ n : Int, n * 0 = 0) ∧ x0 = x0 ∧ «#0» = «#0» := ⟨Int.mul_zero, rfl, rfl⟩
theorem variable_x0 : (∀ _ : Int, x0 * 0 = 0) ∧ x0 = x0 ∧ «#0» = «#0» := ⟨fun _ => rfl, rfl, rfl⟩
theorem variable_quoted : (∀ _ : Int, «#0» * 0 = 0) ∧ x0 = x0 ∧ «#0» = «#0» := ⟨fun _ => rfl, rfl, rfl⟩

theorem binder_kept : «forall» True True ∧ ∀ _ : True, True := ⟨trivial, fun _ => trivial⟩
theorem binder_named : «forall» True True ∧ «forall» True True := ⟨trivial, trivial⟩

theorem literal_text : Text "5" ∧ «5» = «5» := ⟨trivial, rfl⟩
theorem literal_named : Text «5» ∧ «5» = «5» := ⟨trivial, rfl⟩

end PropertyFixtures.Ambiguous
