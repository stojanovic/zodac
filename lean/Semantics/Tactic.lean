import Semantics.Fuel
import Semantics.Splits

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

/- `List.foldl_append_eq_append` is left out of every `simp` here: it turns a loop that appends into `flatten`, and the
fold lemmas then find no fold. So is `Bool.forall_bool`: it splits a callee's theorem into one for `true` and one for
`false`, and neither matches a computed boolean. -/
set_option hygiene false in
macro_rules
  | `(tactic| translation_callbacks [$ts,*]) => `(tactic| (
      repeat ((first
        | (rw [Semantics.foldValues_encode _ _ ?_]; rotate_right; focus (intro _ _; translation_step [$ts,*]; done))
        | (rw [Semantics.mapValues_encode _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done))
        -- `simp` writes a boolean out, and `rfl` cannot tell from it that the step gives one.
        | (rw [Semantics.mapValues_encode (β := Bool) _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done))
        | (rw [Semantics.filterValues_encode _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done))
        | (rw [Semantics.sortValues_encode _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done))
        | (rw [Semantics.everyValues_encode _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done))
        | (rw [Semantics.anyValues_encode _ _ ?_]; rotate_right; focus (intro _; translation_step [$ts,*]; done))
        -- `rfl` cannot infer a step that differs for a null and a value.
        | (rw [Semantics.anyValues_encode_option _ _ _ ?_ ?_]; rotate_right 2
           focus (translation_step [$ts,*]; done)
           focus (intro _; translation_step [$ts,*]; done)))
        <;> try (conv => lhs; simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *]))))

/- A step goal `f (encode a) = .ok (encode (?g a))`: only its left side is simplified, so `simp` cannot
move terms across the equation before `rfl` fixes `?g`. The step's goal is always the last one `rw` adds,
so it is reached by position: a named hole would be shared by every turn of the loop. -/
set_option hygiene false in
macro_rules
  | `(tactic| translation_step [$ts,*]) => `(tactic| (
      try (conv => lhs; simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *])
      try translation_callbacks [$ts,*]
      try translation_decode_call [$ts,*]
      try rfl))

/- Closes the goals left after the callbacks: case splits, then `simp_all`, `omega` and `rfl`. Splitting
everything first is tried first; when a split loses what a case hypothesis says about a value matched
later (a `T | null` field narrowed and then compared), each split is followed by `simp_all`, so the case
hypothesis is rewritten into the goal before the next split. A goal still open at the end is tried once
more with the callee theorems, for a call that only a split exposed. -/
syntax "translation_close" "[" Lean.Parser.Tactic.simpLemma,* "]" "(" tactic ")" : tactic

/- What `translation_close` leaves open, with `grind` for the propositional steps left at the end: a value whose field the goal reads through its encoding is taken apart, and a
fold that starts from an untyped `[]` or `null` is matched with the definition's own. -/
syntax "translation_reads" "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic

set_option hygiene false in
macro_rules
  | `(tactic| translation_close [$ts,*] ($s)) => `(tactic| (
      $s
      all_goals (try simp_all [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool])
      -- Twice: `simp_all` can turn `.ok a = .ok v` into an equation to substitute.
      all_goals (try (subst_vars; simp_all [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool]))
      all_goals (try (subst_vars; simp_all [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool]))
      all_goals (try omega)
      all_goals (try rfl)
      all_goals (try (simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *]; done))
      all_goals (try (rw [Bool.eq_iff_iff]; simp +contextual; done))))

syntax "translation_equiv" "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic
/-- `translation_call d [ts]` proves `limit t "f" args = .ok v` for the function declared by `d`:
it unfolds the call into `d`'s body and continues as `translation_equiv [ts]`. -/
syntax "translation_call" ident "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic

/-- `translation_call d [ts] steps [g, …]`: as `translation_call d [ts]`, but first rewrites one callback
combinator per hint `g`, in order, with `g` as its Lean step. The translator passes the callbacks it
rendered, so a step that case-splits on a value it computes is proven with both sides known, instead of
`rfl` having to infer the step before the split. -/
syntax "translation_call" ident "[" Lean.Parser.Tactic.simpLemma,* "]" "steps" "[" term,* "]" : tactic
syntax "translation_hint" "[" Lean.Parser.Tactic.simpLemma,* "]" term : tactic
syntax "translation_finish" "[" Lean.Parser.Tactic.simpLemma,* "]" : tactic
/-- `translation_call d [ts] calls [c, …]`: before the rest, rewrites with each `c`, a callee's `__limit`
theorem given the Lean function each function-typed argument stands for (the lambda the translator
rendered). The hypothesis that the function value applies as that function is left as a goal, and closed
by unfolding `applyValue` into the lifted lambda's own theorem. -/
syntax "translation_call" ident "[" Lean.Parser.Tactic.simpLemma,* "]" "calls" "[" term,* "]" : tactic

set_option hygiene false in
macro_rules
  | `(tactic| translation_call $d:ident [$ts,*] calls [$cs,*]) => do
      let hints ← cs.getElems.mapM fun c => `(tactic| (
        first
          | rw [$c:term]
          | (translation_callbacks [$ts,*]; rw [$c:term])
        all_goals (try (intros; simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, Semantics.applyValue, $ts,*, *]; done))
        all_goals (try (intros; simp [translation_simp, translation_def, -List.foldl_append_eq_append, -Bool.forall_bool, Semantics.applyValue, $ts,*, *]; done))
        all_goals (try (intros; simp [translation_simp, translation_def, -List.foldl_append_eq_append, -Bool.forall_bool, Semantics.applyValue, $ts,*, *]; split <;> simp_all; done))))
      `(tactic| translation_own_limit (
        translation_calls [$ts,*]
        apply Semantics.limit_call $d (by rfl) (by rfl)
        simp only [List.zip_cons_cons, List.zip_nil_left, List.zip_nil_right, $ts,*]
        simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *]
        $[$hints:tactic]*
        translation_finish [$ts,*]))

set_option hygiene false in
macro_rules
  | `(tactic| translation_call $d:ident [$ts,*]) => `(tactic| translation_own_limit (
      translation_calls [$ts,*]
      apply Semantics.limit_call $d (by rfl) (by rfl)
      translation_equiv [$ts,*]))

set_option hygiene false in
macro_rules
  | `(tactic| translation_call $d:ident [$ts,*] steps [$gs,*]) => do
      let hints ← gs.getElems.mapM fun g => `(tactic| translation_hint [$ts,*] $g)
      `(tactic| translation_own_limit (
        translation_calls [$ts,*]
        apply Semantics.limit_call $d (by rfl) (by rfl)
        simp only [List.zip_cons_cons, List.zip_nil_left, List.zip_nil_right, $ts,*]
        simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *]
        $[$hints:tactic]*
        translation_finish [$ts,*]))

set_option hygiene false in
macro_rules
  | `(tactic| translation_hint [$ts,*] $g) => `(tactic| (
      first
        | ((first
            | rw [Semantics.foldValues_encode _ ($g) ?_]
            | rw [@Semantics.mapValues_encode _ _ _ (by infer_instance) _ ($g) ?_]
            | rw [Semantics.mapValues_encode _ ($g) ?_]
            | rw [Semantics.filterValues_encode _ ($g) ?_]
            | rw [Semantics.sortValues_encode _ ($g) ?_]
            | rw [Semantics.everyValues_encode _ ($g) ?_]
            | rw [Semantics.anyValues_encode _ ($g) ?_])
           rotate_right
           focus (intros; translation_finish [$ts,*]; done))
        -- A loop record that starts with a `null` or `[]` holds it untyped, and matches no `encode`.
        | translation_fold_start ((intros; translation_finish [$ts,*])) using $g
      try simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *]))

set_option hygiene false in
macro_rules
  | `(tactic| translation_equiv [$ts,*]) => `(tactic| (
      simp only [List.zip_cons_cons, List.zip_nil_left, List.zip_nil_right, $ts,*]
      simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *]
      translation_finish [$ts,*]))

set_option hygiene false in
macro_rules
  | `(tactic| translation_finish [$ts,*]) => `(tactic| (
      try (first
        | apply Semantics.foldValues_encode
        | (apply Semantics.foldValues_encode_start; rfl)
        | apply Semantics.mapValues_encode
        | apply Semantics.filterValues_encode
        | apply Semantics.sortValues_encode
        | apply Semantics.everyValues_encode
        | apply Semantics.anyValues_encode)
      all_goals intros
      all_goals (try simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *])
      all_goals translation_callbacks [$ts,*]
      all_goals (try simp [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*, *])
      all_goals (first
        | (translation_close [$ts,*] (repeat' split); done)
        | (translation_close [$ts,*] (repeat' (split <;> try simp_all [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool])); done)
        | rfl
        | (simp [Semantics.encode_list, Semantics.concatValues, Semantics.encode_none, Semantics.encode_some, bind, Except.bind, pure, Except.pure]; done)
        | (translation_reads [$ts,*]; done)
        -- Once the list it runs over is known, a `map` after a `filter` is the whole result too, and its step can branch.
        | ((first
            | apply Semantics.foldValues_encode
            | apply Semantics.mapValues_encode
            | apply Semantics.filterValues_encode
            | apply Semantics.sortValues_encode
            | apply Semantics.everyValues_encode
            | apply Semantics.anyValues_encode)
           intros
           translation_finish [$ts,*]
           done)
        | ((first
            | refine Semantics.mapValues_encode_of ?_ ?_
            | refine Semantics.foldValues_encode_of ?_ ?_)
           focus (congr 1; funext _; split <;> simp_all; done)
           intros
           translation_finish [$ts,*]
           done)
        | (translation_close [$ts,*] (repeat' (split <;> try simp_all [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool]))
           all_goals (try grind)
           -- One side of an `includes` can end as membership and the other as `any`.
           all_goals (try grind [List.any_eq_true])))))

set_option hygiene false in
macro_rules
  | `(tactic| translation_reads [$ts,*]) => `(tactic| (
      repeat' (first
        | translation_decode_call [$ts,*]
        | translation_split_read
        | translation_fold_start ((intros; translation_finish [$ts,*]))
        | split)
        <;> (try simp_all [translation_simp, -List.foldl_append_eq_append, -Bool.forall_bool, $ts,*])
        <;> (try translation_callbacks [$ts,*])
      all_goals (try translation_close [$ts,*] (repeat' split))
      all_goals (try grind)))

end Semantics
