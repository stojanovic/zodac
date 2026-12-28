import Semantics.Core

/-!
Fuel. `run m t` gives every call `m` frames of stack. Two facts make the fuel invisible in proofs:

- more fuel never changes a result (`run_mono`), so `Returns` is the same as "returns with some fuel";
- `limit t` is the call table with unbounded stack, and a call returns `v` under `limit t` exactly when
  it `Returns v` (`limit_ok`). `limit_call` unfolds a call under `limit t` into its body, so an
  equivalence proof runs under `limit t` like a proof over a table without fuel, and recursive calls
  rewrite with the callee's own theorem or an induction hypothesis.

Both facts come from one induction over `eval` (`eval_approx`): if `eval` succeeds under one call table,
it succeeds with the same value under a family of tables that agrees with it on every successful call.
-/

namespace Semantics

theorem bind_ok {ε α β : Type} {x : Except ε α} {f : α → Except ε β} {v : β} :
    (x >>= f) = .ok v ↔ ∃ a, x = .ok a ∧ f a = .ok v := by
  cases x <;> simp [bind, Except.bind]

theorem pure_ok {ε α : Type} {a v : α} : (pure a : Except ε α) = .ok v ↔ a = v := by
  simp [pure, Except.pure]

/-- A notion of "for enough fuel": closed under conjunction and implication, and true of what always holds. -/
structure Upward (Q : (Nat → Prop) → Prop) : Prop where
  of : ∀ {P : Nat → Prop}, (∀ m, P m) → Q P
  and : ∀ {P R : Nat → Prop}, Q P → Q R → Q fun m => P m ∧ R m
  mono : ∀ {P R : Nat → Prop}, Q P → (∀ m, P m → R m) → Q R

theorem Eventually.upward : Upward Eventually where
  of h := ⟨0, fun m _ => h m⟩
  and := fun ⟨a, ha⟩ ⟨b, hb⟩ => ⟨max a b, fun m hm => ⟨ha m (by omega), hb m (by omega)⟩⟩
  mono := fun ⟨a, ha⟩ h => ⟨a, fun m hm => h m (ha m hm)⟩

theorem from_upward (k : Nat) : Upward fun P => ∀ m, k ≤ m → P m where
  of h := fun m _ => h m
  and := fun hp hr m hm => ⟨hp m hm, hr m hm⟩
  mono := fun hp h m hm => h m (hp m hm)

section Approx

variable {Q : (Nat → Prop) → Prop} (hQ : Upward Q)

include hQ in
theorem q_bind {ε α β : Type} {x : Nat → Except ε α} {k : Nat → α → Except ε β} {a : α} {v : β}
    (hx : Q fun m => x m = .ok a) (hk : Q fun m => k m a = .ok v) : Q fun m => (x m >>= k m) = .ok v :=
  hQ.mono (hQ.and hx hk) fun m ⟨h1, h2⟩ => by rw [h1]; exact h2

include hQ in
theorem q_const {ε α : Type} {x : Except ε α} {v : α} (h : x = .ok v) : Q fun _ => x = .ok v :=
  hQ.of fun _ => h

include hQ in
theorem q_step {γ : Type} {g : Value → Result} {f : Nat → Value → Result}
    (h : ∀ x r, g x = .ok r → Q fun m => f m x = .ok r) {K : Value → Except String γ} {x : Value} {r : γ}
    (hk : (g x >>= K) = .ok r) : Q fun m => (f m x >>= K) = .ok r := by
  obtain ⟨w, hw, hk⟩ := bind_ok.mp hk
  exact q_bind hQ (h x w hw) (q_const hQ hk)

include hQ in
theorem q_foldlM {ε α β : Type} {g : β → α → Except ε β} {f : Nat → β → α → Except ε β}
    (h : ∀ b a r, g b a = .ok r → Q fun m => f m b a = .ok r) :
    ∀ (xs : List α) (b r : β), xs.foldlM g b = .ok r → Q fun m => xs.foldlM (f m) b = .ok r
  | [], b, r, hr => q_const hQ hr
  | x :: xs, b, r, hr => by
    simp only [List.foldlM_cons] at hr ⊢
    obtain ⟨b', hb', hr⟩ := bind_ok.mp hr
    exact q_bind hQ (h b x b' hb') (q_foldlM h xs b' r hr)

theorem q_choose {c : Value} {tL eL : Unit → Result} {tM eM : Nat → Unit → Result} {v : Value}
    (ht : tL () = .ok v → Q fun m => tM m () = .ok v) (he : eL () = .ok v → Q fun m => eM m () = .ok v)
    (h : choose c tL eL = .ok v) : Q fun m => choose c (tM m) (eM m) = .ok v := by
  match c, h with
  | .bool true, h => exact ht h
  | .bool false, h => exact he h

variable {L : Calls} {F : Nat → Calls}

theorem q_applyValue (hLF : ∀ f args v, L f args = .ok v → Q fun m => F m f args = .ok v)
    {fv : Value} {args : List Value} {v : Value} (h : applyValue L fv args = .ok v) :
    Q fun m => applyValue (F m) fv args = .ok v := by
  match fv, h with
  | .closure f caps, h => exact hLF f _ v h

variable (hLF : ∀ f args v, L f args = .ok v → Q fun m => F m f args = .ok v)

section Combinators
variable {g : Value → Result} {f : Nat → Value → Result} (hg : ∀ x r, g x = .ok r → Q fun m => f m x = .ok r)

include hQ hg

theorem q_mapValues {xs v : Value} (h : mapValues g xs = .ok v) : Q fun m => mapValues (f m) xs = .ok v := by
  match xs, h with
  | .array vs, h =>
    simp only [mapValues] at h ⊢
    obtain ⟨r, hr, h⟩ := bind_ok.mp h
    refine q_bind hQ (q_foldlM hQ (fun acc x r hr => ?_) vs [] r hr) (q_const hQ h)
    exact q_step hQ hg hr

theorem q_filterValues {xs v : Value} (h : filterValues g xs = .ok v) : Q fun m => filterValues (f m) xs = .ok v := by
  match xs, h with
  | .array vs, h =>
    simp only [filterValues] at h ⊢
    obtain ⟨r, hr, h⟩ := bind_ok.mp h
    refine q_bind hQ (q_foldlM hQ (fun acc x r hr => ?_) vs [] r hr) (q_const hQ h)
    exact q_step hQ hg hr

theorem q_sortValues {xs v : Value} (h : sortValues g xs = .ok v) : Q fun m => sortValues (f m) xs = .ok v := by
  match xs, h with
  | .array vs, h =>
    simp only [sortValues] at h ⊢
    obtain ⟨r, hr, h⟩ := bind_ok.mp h
    refine q_bind hQ (q_foldlM hQ (fun acc x r hr => ?_) vs [] r hr) (q_const hQ h)
    exact q_step hQ hg hr

theorem q_everyValues {xs v : Value} (h : everyValues g xs = .ok v) : Q fun m => everyValues (f m) xs = .ok v := by
  match xs, h with
  | .array vs, h =>
    simp only [everyValues] at h ⊢
    obtain ⟨r, hr, h⟩ := bind_ok.mp h
    refine q_bind hQ (q_foldlM hQ (fun acc x r hr => ?_) vs true r hr) (q_const hQ h)
    match acc, hr with
    | false, hr => exact q_const hQ hr
    | true, hr => exact q_step hQ hg hr

theorem q_anyValues {xs v : Value} (h : anyValues g xs = .ok v) : Q fun m => anyValues (f m) xs = .ok v := by
  match xs, h with
  | .array vs, h =>
    simp only [anyValues] at h ⊢
    obtain ⟨r, hr, h⟩ := bind_ok.mp h
    refine q_bind hQ (q_foldlM hQ (fun acc x r hr => ?_) vs false r hr) (q_const hQ h)
    match acc, hr with
    | true, hr => exact q_const hQ hr
    | false, hr => exact q_step hQ hg hr

end Combinators

include hQ in
theorem q_foldValues {g : Value → Value → Result} {f : Nat → Value → Value → Result}
    (hg : ∀ a x r, g a x = .ok r → Q fun m => f m a x = .ok r) {xs i v : Value}
    (h : foldValues g xs i = .ok v) : Q fun m => foldValues (f m) xs i = .ok v := by
  match xs, h with
  | .array vs, h => exact q_foldlM hQ hg vs i v h

/- One case per `eval` form: split the successful run into its parts, and rebuild it under `F m`. -/
include hQ hLF
-- `evalFields_approx` and `evalArgs_approx` use `hLF` only through `eval_approx`.
set_option linter.unusedSectionVars false in
mutual
theorem eval_approx : ∀ (e : Expr) (env : Env) (v : Value), eval L e env = .ok v → Q fun m => eval (F m) e env = .ok v
  | .int n, env, v, h => q_const hQ h
  | .var x, env, v, h => q_const hQ h
  | .str s, env, v, h => q_const hQ h
  | .null, env, v, h => q_const hQ h
  | .bool b, env, v, h => q_const hQ h
  | .emptyMap, env, v, h => q_const hQ h
  | .bin op a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy) (q_const hQ h))
  | .ite c t e, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx c env x hx) (q_choose (eval_approx t env v) (eval_approx e env v) h)
  | .let_ x e body, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx e env a ha) (eval_approx body _ v h)
  | .record fs, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (evalFields_approx fs env a ha) (q_const hQ h)
  | .field r name, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx r env a ha) (q_const hQ h)
  | .call f args, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (evalArgs_approx args env a ha) (hLF f a v h)
  | .foldl xs init acc item body, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h; obtain ⟨b, hb, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx xs env a ha) (q_bind hQ (eval_approx init env b hb)
      (q_foldValues hQ (fun p x r hr => eval_approx body _ r hr) h))
  | .and a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_choose (eval_approx b env v) (q_const hQ) h)
  | .or a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_choose (q_const hQ) (eval_approx b env v) h)
  | .not a, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_choose (q_const hQ) (q_const hQ) h)
  | .map xs item body, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx xs env a ha) (q_mapValues hQ (fun x r hr => eval_approx body _ r hr) h)
  | .filter xs item body, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx xs env a ha) (q_filterValues hQ (fun x r hr => eval_approx body _ r hr) h)
  | .sortBy xs item key, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx xs env a ha) (q_sortValues hQ (fun x r hr => eval_approx key _ r hr) h)
  | .every xs item body, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx xs env a ha) (q_everyValues hQ (fun x r hr => eval_approx body _ r hr) h)
  | .any xs item body, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx xs env a ha) (q_anyValues hQ (fun x r hr => eval_approx body _ r hr) h)
  | .concat a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy) (q_const hQ h))
  | .length a, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_const hQ h)
  | .uncons a, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_const hQ h)
  | .array items, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨a, ha, h⟩ := bind_ok.mp h
    exact q_bind hQ (evalArgs_approx items env a ha) (q_const hQ h)
  | .elementAt a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy) (q_const hQ h))
  | .slice a b c, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h; obtain ⟨z, hz, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy)
      (q_bind hQ (eval_approx c env z hz) (q_const hQ h)))
  | .range a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy) (q_const hQ h))
  | .equals s a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy) (q_const hQ h))
  | .mapGet a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy) (q_const hQ h))
  | .mapSet a b c, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h; obtain ⟨z, hz, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy)
      (q_bind hQ (eval_approx c env z hz) (q_const hQ h)))
  | .mapRemove a b, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx a env x hx) (q_bind hQ (eval_approx b env y hy) (q_const hQ h))
  | .closure f caps, env, v, h => by
    simp only [eval] at h ⊢
    exact q_const hQ h
  | .apply fn args, env, v, h => by
    simp only [eval] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx fn env x hx) (q_bind hQ (evalArgs_approx args env y hy)
      (q_applyValue hLF h))
theorem evalFields_approx : ∀ (fs : List (String × Expr)) (env : Env) (v : List (String × Value)),
    evalFields L fs env = .ok v → Q fun m => evalFields (F m) fs env = .ok v
  | [], env, v, h => q_const hQ h
  | (n, e) :: rest, env, v, h => by
    simp only [evalFields] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx e env x hx) (q_bind hQ (evalFields_approx rest env y hy) (q_const hQ h))
theorem evalArgs_approx : ∀ (es : List Expr) (env : Env) (v : List Value),
    evalArgs L es env = .ok v → Q fun m => evalArgs (F m) es env = .ok v
  | [], env, v, h => q_const hQ h
  | e :: rest, env, v, h => by
    simp only [evalArgs] at h ⊢
    obtain ⟨x, hx, h⟩ := bind_ok.mp h; obtain ⟨y, hy, h⟩ := bind_ok.mp h
    exact q_bind hQ (eval_approx e env x hx) (q_bind hQ (evalArgs_approx rest env y hy) (q_const hQ h))
end

end Approx

/-- More fuel never changes a result: a call that returns `v` with `k` frames returns `v` with more. -/
theorem run_mono (t : Table) : ∀ (k : Nat) (f : String) (args : List Value) (v : Value),
    run k t f args = .ok v → ∀ m, k ≤ m → run m t f args = .ok v
  | 0, f, args, v, h => by simp [run] at h
  | k + 1, f, args, v, h => by
    intro m hm
    obtain ⟨m, rfl⟩ : ∃ j, m = j + 1 := ⟨m - 1, by omega⟩
    simp only [run] at h ⊢
    split at h
    · split at h
      · rename_i hl
        simp only [hl, ↓reduceIte]
        exact eval_approx (from_upward k) (fun f a v h => run_mono t k f a v h) _ _ _ h m (by omega)
      · simp at h
    · simp at h

/-- `t'` holds every function of `t`, unchanged: an importing module's table extends each import's. -/
def Table.Extends (t t' : Table) : Prop := ∀ f d, t.find f = some d → t'.find f = some d

/-- A module's table is its imports' tables followed by its own functions. -/
theorem Table.extends_append (t u : Table) : t.Extends (t ++ u) := by
  intro f d h
  simp only [Table.find] at h ⊢
  simp [List.find?_append, h]

/-- A table that joins several holds each of them when every name of it is found with the same body. -/
theorem Table.extends_of {t t' : Table} (h : (t.map fun d => t'.find d.name) = t.map fun d => t.find d.name) : t.Extends t' := by
  intro f d hd
  have mem := List.mem_of_find?_eq_some hd
  have name : d.name = f := by simpa using List.find?_some hd
  have same := (List.map_inj_left.mp h) d mem
  rw [name] at same
  rw [same, hd]

/-- A call that returns under a table returns the same under any table extending it. -/
theorem run_extend {t t' : Table} (ht : t.Extends t') : ∀ (k : Nat) (f : String) (args : List Value) (v : Value),
    run k t f args = .ok v → ∀ m, k ≤ m → run m t' f args = .ok v
  | 0, f, args, v, h => by simp [run] at h
  | k + 1, f, args, v, h => by
    intro m hm
    obtain ⟨m, rfl⟩ : ∃ j, m = j + 1 := ⟨m - 1, by omega⟩
    simp only [run] at h ⊢
    split at h
    · rename_i d hd
      rw [ht f d hd]
      split at h
      · rename_i hl
        simp only [hl, ↓reduceIte]
        exact eval_approx (from_upward k) (fun f a v h => run_extend ht k f a v h) _ _ _ h m (by omega)
      · simp at h
    · simp at h

theorem returns_unique {t : Table} {f : String} {args : List Value} {v w : Value}
    (hv : Returns t f args v) (hw : Returns t f args w) : v = w := by
  obtain ⟨a, ha⟩ := hv
  obtain ⟨b, hb⟩ := hw
  have := (ha (max a b) (by omega)).symm.trans (hb (max a b) (by omega))
  simpa using this

theorem returns_of_run {t : Table} {f : String} {args : List Value} {v : Value} {k : Nat}
    (h : run k t f args = .ok v) : Returns t f args v :=
  ⟨k, run_mono t k f args v h⟩

open Classical in
/-- Calls with unbounded stack. Not computable; proofs run under it, statements never mention it. -/
noncomputable def limit (t : Table) : Calls := fun f args =>
  if h : ∃ v, Returns t f args v then .ok (Classical.choose h) else .error "no result"

theorem limit_ok {t : Table} {f : String} {args : List Value} {v : Value} :
    limit t f args = .ok v ↔ Returns t f args v := by
  unfold limit
  constructor
  · intro h
    split at h
    · rename_i hex
      simp at h
      exact h ▸ Classical.choose_spec hex
    · simp at h
  · intro h
    have hex : ∃ v, Returns t f args v := ⟨v, h⟩
    simp only [hex, ↓reduceDIte]
    exact congrArg Except.ok (returns_unique (Classical.choose_spec hex) h)

theorem limit_extend {t t' : Table} (ht : t.Extends t') {f : String} {args : List Value} {v : Value}
    (h : limit t f args = .ok v) : limit t' f args = .ok v := by
  obtain ⟨n, hn⟩ := limit_ok.mp h
  exact limit_ok.mpr ⟨n, run_extend ht n f args v (hn n (Nat.le_refl n))⟩

theorem eval_limit {t : Table} {e : Expr} {env : Env} {v : Value} (h : eval (limit t) e env = .ok v) :
    Eventually fun m => eval (run m t) e env = .ok v :=
  eval_approx Eventually.upward (fun _ _ _ h => limit_ok.mp h) e env v h

/-- Unfolds a call under `limit t` into the callee's body: how an equivalence proof starts. -/
theorem limit_call {t : Table} {f : String} {args : List Value} {v : Value} (d : FunDecl)
    (hd : t.find f = some d) (hl : args.length = d.params.length)
    (h : eval (limit t) d.body (d.params.zip args) = .ok v) : limit t f args = .ok v := by
  apply limit_ok.mpr
  obtain ⟨n, hn⟩ := eval_limit h
  refine ⟨n + 1, fun m hm => ?_⟩
  obtain ⟨j, rfl⟩ : ∃ j, m = j + 1 := ⟨m - 1, by omega⟩
  simp only [run, hd, hl, beq_self_eq_true, ↓reduceIte]
  exact hn j (by omega)

/-- The value a call returns under `limit t` (`null` if it returns none). It names a returned function
value without an existential, so a lemma about applying it can be a rewrite rule. -/
noncomputable def resultOf (t : Table) (f : String) (args : List Value) : Value :=
  match limit t f args with
  | .ok v => v
  | .error _ => .null

theorem resultOf_eq {t : Table} {f : String} {args : List Value} {v : Value} (h : limit t f args = .ok v) :
    resultOf t f args = v := by
  simp [resultOf, h]

/-- Applying a function value under `limit t`, as `Applies` states it. -/
theorem limit_apply {t : Table} {fn : Value} {args : List Value} {v : Value} :
    applyValue (limit t) fn args = .ok v ↔ Applies t fn args v := by
  constructor
  · intro h
    match fn, h with
    | .closure f caps, h =>
      obtain ⟨n, hn⟩ := limit_ok.mp h
      exact ⟨n, fun m hm => hn m hm⟩
  · intro ⟨n, hn⟩
    have := hn n (Nat.le_refl n)
    match fn, this with
    | .closure f caps, h1 => exact limit_ok.mpr ⟨n, fun m hm => hn m hm⟩

end Semantics
