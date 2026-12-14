import Semantics.Core

/-!
The fixed tactic that proves every generated equivalence theorem. The generator passes the
function's call table, its AST constant, its definition, and the equivalence theorems of the
functions it calls.
-/

namespace Semantics

syntax "translation_equiv" "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic

set_option hygiene false in
macro_rules
  | `(tactic| translation_equiv [$ts,*]) => `(tactic| (
      simp only [Semantics.extend, $ts,*]
      simp [translation_simp, $ts,*]
      try (apply Semantics.foldlM_encode; intro _ _; simp [translation_simp, $ts,*])
      all_goals (repeat' split)
      all_goals (try simp_all [translation_simp])
      all_goals (try omega)))

end Semantics
