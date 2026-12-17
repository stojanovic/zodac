import Semantics.Core

/-!
The fixed tactic that proves every generated equivalence theorem. The generator passes the
function's call table, its AST constant, its definition, and the equivalence theorems of the
functions it calls.

A callback combinator (fold, map, filter, sortBy) is proven in one of two ways:
- when it is the whole goal, its lemma is applied, so the translated callback fixes the step and the
  step's goal can case-split on anything the callback matches on;
- anywhere else, its lemma is rewritten with the step left open (`?g`), and the step's goal must close
  by `simp` and `rfl`, which also fixes `?g`. Callbacks inside callbacks go through the same loop.
-/

namespace Semantics

syntax "translation_callbacks" "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic
syntax "translation_step" "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic

set_option hygiene false in
macro_rules
  | `(tactic| translation_callbacks [$ts,*]) => `(tactic| (
      repeat ((first
        | (rw [Semantics.foldValues_encode _ _ ?_]; rotate_right; focus (intro _ _; translation_step [$ts,*]; done))
        | (rw [Semantics.mapValues_encode _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done))
        | (rw [Semantics.filterValues_encode _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done))
        | (rw [Semantics.sortValues_encode _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done)))
        <;> try (conv => lhs; simp [translation_simp, $ts,*]))))

/- A step goal `f (encode a) = .ok (encode (?g a))`: only its left side is simplified, so `simp` cannot
move terms across the equation before `rfl` fixes `?g`. The step's goal is always the last one `rw` adds,
so it is reached by position: a named hole would be shared by every turn of the loop. -/
set_option hygiene false in
macro_rules
  | `(tactic| translation_step [$ts,*]) => `(tactic| (
      try (conv => lhs; simp [translation_simp, $ts,*])
      try translation_callbacks [$ts,*]
      try rfl))

syntax "translation_equiv" "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic

set_option hygiene false in
macro_rules
  | `(tactic| translation_equiv [$ts,*]) => `(tactic| (
      simp only [Semantics.extend, $ts,*]
      simp [translation_simp, $ts,*]
      try (first
        | apply Semantics.foldValues_encode
        | apply Semantics.mapValues_encode
        | apply Semantics.filterValues_encode
        | apply Semantics.sortValues_encode)
      all_goals intros
      all_goals (try simp [translation_simp, $ts,*])
      all_goals translation_callbacks [$ts,*]
      all_goals (try simp [translation_simp, $ts,*])
      all_goals (repeat' split)
      all_goals (try simp_all [translation_simp])
      all_goals (try (subst_vars; simp_all [translation_simp]))
      all_goals (try omega)
      all_goals (try rfl)))

end Semantics
