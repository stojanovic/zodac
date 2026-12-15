import Semantics.Core

/-!
The fixed tactic that proves every generated equivalence theorem. The generator passes the
function's call table, its AST constant, its definition, and the equivalence theorems of the
functions it calls.
The fold rewrite applies wherever a fold sits in the goal, not only when the whole goal is one.
-/

namespace Semantics

syntax "translation_equiv" "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic

set_option hygiene false in
macro_rules
  | `(tactic| translation_equiv [$ts,*]) => `(tactic| (
      simp only [Semantics.extend, $ts,*]
      simp [translation_simp, $ts,*]
      try (apply Semantics.foldlM_encode; intro _ _; simp [translation_simp, $ts,*])
      all_goals (repeat (
        rw [Semantics.foldlM_encode _ ?g ?h]
        case h => intro _ _; simp [translation_simp, $ts,*]; try rfl))
      all_goals (try simp [translation_simp, $ts,*])
      all_goals (repeat' split)
      all_goals (try simp_all [translation_simp])
      all_goals (try (subst_vars; simp_all [translation_simp]))
      all_goals (try omega)
      all_goals (try rfl)))

end Semantics
