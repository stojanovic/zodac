import Semantics.Attr

/-!
The meaning of the subset: runtime values, the AST, and a total interpreter.

Every value in a proof stays in `encode x` form: the lemmas below are stated over `encode`, so
`simp` never has to unfold an encoded record or list before a callee's correctness theorem can match it.
-/

namespace Semantics

inductive Value where
  | int (n : Int)
  | bool (b : Bool)
  | record (fields : List (String × Value))
  | array (items : List Value)
  | str (s : String)
  | null
  deriving Repr, Inhabited

inductive BinOp where
  | add | sub | mul | div | mod | lt | le | gt | ge | eq | ne
  deriving Repr, DecidableEq

/-- What `equals` compares, read from the AST type of its operands: records field by field by name,
arrays element by element, a union by its tag and then the fields of the variant that tag names. -/
inductive Shape where
  | scalar
  | record (fields : List (String × Shape))
  | array (element : Shape)
  | nullable (inner : Shape)
  /-- Each variant is its tag value and its fields other than the tag. -/
  | union (tag : String) (variants : List (Value × List (String × Shape)))
  deriving Repr, Inhabited

inductive Expr where
  | int (n : Int)
  | var (x : String)
  | bin (op : BinOp) (a b : Expr)
  | ite (c t e : Expr)
  | let_ (x : String) (v body : Expr)
  | record (fields : List (String × Expr))
  | field (r : Expr) (name : String)
  | call (f : String) (args : List Expr)
  | foldl (xs init : Expr) (acc item : String) (body : Expr)
  | str (s : String)
  | null
  | bool (b : Bool)
  | and (a b : Expr)
  | or (a b : Expr)
  | not (a : Expr)
  | map (xs : Expr) (item : String) (body : Expr)
  | filter (xs : Expr) (item : String) (body : Expr)
  | concat (a b : Expr)
  | length (xs : Expr)
  | elementAt (xs i : Expr)
  | slice (xs start stop : Expr)
  | range (start stop : Expr)
  | sortBy (xs : Expr) (item : String) (key : Expr)
  | equals (shape : Shape) (a b : Expr)
  | emptyMap
  | mapGet (m k : Expr)
  | mapSet (m k v : Expr)
  | mapRemove (m k : Expr)
  deriving Repr, Inhabited

abbrev Env := List (String × Value)
abbrev Result := Except String Value
abbrev Calls := String → List Value → Result

def lookup (env : List (String × Value)) (x : String) : Result :=
  match env.lookup x with
  | some v => .ok v
  | none => .error s!"unbound {x}"

def getField : Value → String → Result
  | .record fs, name => lookup fs name
  | _, _ => .error "type error in field access"

/-- JavaScript's `===` on the values the subset compares: integers, booleans, tags, and anything against `null`.
Records and arrays are never compared with `===`, so they have no answer; `equals` compares them by shape. -/
def same : Value → Value → Option Bool
  | .int a, .int b => some (decide (a = b))
  | .bool a, .bool b => some (a == b)
  | .str a, .str b => some (a == b)
  | .null, .null => some true
  | .null, _ => some false
  | _, .null => some false
  | _, _ => none

def binop : BinOp → Value → Value → Result
  | .add, .int a, .int b => .ok (.int (a + b))
  | .sub, .int a, .int b => .ok (.int (a - b))
  | .mul, .int a, .int b => .ok (.int (a * b))
  -- JavaScript truncates toward zero; Lean's `/` and `%` on `Int` do not.
  | .div, .int a, .int b => if b = 0 then .error "division by zero" else .ok (.int (a.tdiv b))
  | .mod, .int a, .int b => if b = 0 then .error "division by zero" else .ok (.int (a.tmod b))
  | .eq, a, b => match same a b with
    | some r => .ok (.bool r)
    | none => .error "type error in binop"
  | .ne, a, b => match same a b with
    | some r => .ok (.bool !r)
    | none => .error "type error in binop"
  | .lt, .int a, .int b => .ok (.bool (decide (a < b)))
  | .le, .int a, .int b => .ok (.bool (decide (a ≤ b)))
  | .gt, .int a, .int b => .ok (.bool (decide (a > b)))
  | .ge, .int a, .int b => .ok (.bool (decide (a ≥ b)))
  | _, _, _ => .error "type error in binop"

/-- The branch an `if` takes. Branches are thunks, so only the chosen one is evaluated. -/
def choose : Value → (Unit → Result) → (Unit → Result) → Result
  | .bool true, t, _ => t ()
  | .bool false, _, e => e ()
  | _, _, _ => .error "type error in if"

/-! The standard library's collection functions. `eval` runs them on lists of values and generated code
runs them on typed lists, so each lemma below is one naturality fact. -/

/-- The element at index `i`, or `none` when `i < 0` or `i ≥ length`. No negative-from-end. -/
def elementAt (xs : List α) (i : Int) : Option α :=
  if i < 0 then none else xs[i.toNat]?

/-- `start` and `stop` clamped to `[0, length]`; empty when `start ≥ stop`. No negative-from-end. -/
def slice (xs : List α) (start stop : Int) : List α :=
  let clamp (i : Int) : Nat := (max 0 (min i xs.length)).toNat
  (xs.drop (clamp start)).take (clamp stop - clamp start)

/-- `start, start + 1, …, stop - 1`; empty when `start ≥ stop`. -/
def range (start stop : Int) : List Int :=
  (List.range (stop - start).toNat).map (fun (i : Nat) => start + (i : Int))

/-- A stable sort, ascending by an integer key. -/
def sortBy (xs : List α) (key : α → Int) : List α :=
  xs.mergeSort (fun a b => decide (key a ≤ key b))

/-- The standard library's `OrderedMap<V>`: entries sorted by key, each key once. Its operations keep it so. -/
abbrev IntMap (V : Type) := List (Int × V)

def IntMap.empty : IntMap V := []

def IntMap.get : IntMap V → Int → Option V
  | [], _ => none
  | (k', v) :: rest, k => if k' = k then some v else IntMap.get rest k

def IntMap.set : IntMap V → Int → V → IntMap V
  | [], k, v => [(k, v)]
  | (k', v') :: rest, k, v =>
    if k < k' then (k, v) :: (k', v') :: rest
    else if k = k' then (k, v) :: rest
    else (k', v') :: IntMap.set rest k v

def IntMap.remove (m : IntMap V) (k : Int) : IntMap V :=
  m.filter (fun e => e.1 != k)

/-! The collection forms of `eval`, on values. Callbacks can fail, so each threads `Except`.
`map` and `filter` go through `foldlM`: `List.mapM_map` is a simp lemma and would rewrite a `mapM` form
before a lemma here could match it. -/

def foldValues (f : Value → Value → Result) : Value → Value → Result
  | .array vs, init => vs.foldlM f init
  | _, _ => .error "type error in fold"

def mapStep (f : Value → Result) (acc : List Value) (v : Value) : Except String (List Value) := do
  pure (acc ++ [← f v])

def mapValues (f : Value → Result) : Value → Result
  | .array vs => do pure (.array (← vs.foldlM (mapStep f) []))
  | _ => .error "type error in map"

def keepIf (p : Value → Result) (acc : List Value) (v : Value) : Except String (List Value) := do
  match ← p v with
  | .bool true => pure (acc ++ [v])
  | .bool false => pure acc
  | _ => throw "type error in filter"

def filterValues (p : Value → Result) : Value → Result
  | .array vs => do pure (.array (← vs.foldlM (keepIf p) []))
  | _ => .error "type error in filter"

def keyed (key : Value → Result) (acc : List (Int × Value)) (v : Value) : Except String (List (Int × Value)) := do
  match ← key v with
  | .int k => pure (acc ++ [(k, v)])
  | _ => throw "type error in sortBy"

def sortValues (key : Value → Result) : Value → Result
  | .array vs => do pure (.array ((sortBy (← vs.foldlM (keyed key) []) (·.1)).map (·.2)))
  | _ => .error "type error in sortBy"

def concatValues : Value → Value → Result
  | .array a, .array b => .ok (.array (a ++ b))
  | _, _ => .error "type error in concat"

def lengthValue : Value → Result
  | .array a => .ok (.int a.length)
  | _ => .error "type error in length"

def elementAtValue : Value → Value → Result
  | .array a, .int i => .ok ((elementAt a i).getD .null)
  | _, _ => .error "type error in elementAt"

def sliceValue : Value → Value → Value → Result
  | .array a, .int s, .int e => .ok (.array (slice a s e))
  | _, _, _ => .error "type error in slice"

def rangeValue : Value → Value → Result
  | .int s, .int e => .ok (.array ((range s e).map Value.int))
  | _, _ => .error "type error in range"

def itemsEq (eq : Value → Value → Option Bool) : List Value → List Value → Option Bool
  | [], [] => some true
  | [], _ :: _ | _ :: _, [] => some false
  | a :: as, b :: bs => do pure ((← eq a b) && (← itemsEq eq as bs))

mutual
/-- Structural equality by shape. `none` is a type error: the values do not have the shape. -/
def valueEq : Shape → Value → Value → Option Bool
  | .scalar, a, b => same a b
  | .record fs, .record xs, .record ys => fieldsEq fs xs ys
  | .array s, .array xs, .array ys => itemsEq (valueEq s) xs ys
  | .nullable _, .null, .null => some true
  | .nullable _, .null, _ => some false
  | .nullable _, _, .null => some false
  | .nullable s, a, b => valueEq s a b
  | .union tag vs, .record xs, .record ys => do
      let ta ← xs.lookup tag
      let tb ← ys.lookup tag
      if ← same ta tb then variantEq ta vs xs ys else pure false
  | _, _, _ => none
def fieldsEq : List (String × Shape) → List (String × Value) → List (String × Value) → Option Bool
  | [], _, _ => some true
  | (n, s) :: rest, xs, ys => do
      pure ((← valueEq s (← xs.lookup n) (← ys.lookup n)) && (← fieldsEq rest xs ys))
def variantEq (t : Value) :
    List (Value × List (String × Shape)) → List (String × Value) → List (String × Value) → Option Bool
  | [], _, _ => none
  | (v, fs) :: rest, xs, ys => do
      if ← same t v then fieldsEq fs xs ys else variantEq t rest xs ys
end

def equalsValue (s : Shape) (a b : Value) : Result :=
  match valueEq s a b with
  | some r => .ok (.bool r)
  | none => .error "type error in equals"

/-- An ordered map's entry as JavaScript holds it: `{ key, value }`. -/
def entryValue (e : Int × Value) : Value := .record [("key", .int e.1), ("value", e.2)]

def entryOf (v : Value) : Except String (Int × Value) := do
  match ← getField v "key" with
  | .int k => pure (k, ← getField v "value")
  | _ => throw "type error in map entry"

def entriesOf : List Value → Except String (List (Int × Value))
  | [] => .ok []
  | v :: rest => do pure ((← entryOf v) :: (← entriesOf rest))

def mapGetValue : Value → Value → Result
  | .array vs, .int k => do pure ((IntMap.get (← entriesOf vs) k).getD .null)
  | _, _ => .error "type error in get"

def mapSetValue : Value → Value → Value → Result
  | .array vs, .int k, v => do pure (.array ((IntMap.set (← entriesOf vs) k v).map entryValue))
  | _, _, _ => .error "type error in set"

def mapRemoveValue : Value → Value → Result
  | .array vs, .int k => do pure (.array ((IntMap.remove (← entriesOf vs) k).map entryValue))
  | _, _ => .error "type error in remove"

mutual
def eval (calls : Calls) : Expr → Env → Result
  | .int n, _ => .ok (.int n)
  | .var x, env => lookup env x
  | .bin op a b, env => do binop op (← eval calls a env) (← eval calls b env)
  | .ite c t e, env => do choose (← eval calls c env) (fun _ => eval calls t env) (fun _ => eval calls e env)
  | .let_ x v body, env => do eval calls body ((x, ← eval calls v env) :: env)
  | .record fs, env => do pure (.record (← evalFields calls fs env))
  | .field r name, env => do getField (← eval calls r env) name
  | .call f args, env => do calls f (← evalArgs calls args env)
  | .foldl xs init acc item body, env => do
      foldValues (fun a v => eval calls body ((item, v) :: (acc, a) :: env)) (← eval calls xs env) (← eval calls init env)
  | .str s, _ => .ok (.str s)
  | .null, _ => .ok .null
  | .bool b, _ => .ok (.bool b)
  -- `&&`, `||` and `!` go through `choose`, so the right operand runs only when JavaScript would run it.
  | .and a b, env => do choose (← eval calls a env) (fun _ => eval calls b env) (fun _ => pure (.bool false))
  | .or a b, env => do choose (← eval calls a env) (fun _ => pure (.bool true)) (fun _ => eval calls b env)
  | .not a, env => do choose (← eval calls a env) (fun _ => pure (.bool false)) (fun _ => pure (.bool true))
  | .map xs item body, env => do mapValues (fun v => eval calls body ((item, v) :: env)) (← eval calls xs env)
  | .filter xs item body, env => do filterValues (fun v => eval calls body ((item, v) :: env)) (← eval calls xs env)
  | .concat a b, env => do concatValues (← eval calls a env) (← eval calls b env)
  | .length xs, env => do lengthValue (← eval calls xs env)
  | .elementAt xs i, env => do elementAtValue (← eval calls xs env) (← eval calls i env)
  | .slice xs start stop, env => do sliceValue (← eval calls xs env) (← eval calls start env) (← eval calls stop env)
  | .range start stop, env => do rangeValue (← eval calls start env) (← eval calls stop env)
  | .sortBy xs item key, env => do sortValues (fun v => eval calls key ((item, v) :: env)) (← eval calls xs env)
  | .equals s a b, env => do equalsValue s (← eval calls a env) (← eval calls b env)
  | .emptyMap, _ => .ok (.array [])
  | .mapGet m k, env => do mapGetValue (← eval calls m env) (← eval calls k env)
  | .mapSet m k v, env => do mapSetValue (← eval calls m env) (← eval calls k env) (← eval calls v env)
  | .mapRemove m k, env => do mapRemoveValue (← eval calls m env) (← eval calls k env)
def evalFields (calls : Calls) : List (String × Expr) → Env → Except String (List (String × Value))
  | [], _ => .ok []
  | (n, e) :: rest, env => do pure ((n, ← eval calls e env) :: (← evalFields calls rest env))
def evalArgs (calls : Calls) : List Expr → Env → Except String (List Value)
  | [], _ => .ok []
  | e :: rest, env => do pure ((← eval calls e env) :: (← evalArgs calls rest env))
end

structure FunDecl where
  name : String
  params : List String
  body : Expr

def noCalls : Calls := fun f _ => .error s!"unknown function {f}"

/-- Adds one function to the functions it may call. Calls reach only functions added earlier,
so recursion cannot be expressed and every evaluation terminates. -/
def extend (rest : Calls) (d : FunDecl) : Calls := fun f args =>
  if f == d.name then
    if args.length == d.params.length then eval rest d.body (d.params.zip args) else .error "arity"
  else rest f args

class Encode (α : Type) where
  encode : α → Value
export Encode (encode)

instance : Encode Int := ⟨.int⟩
instance : Encode Bool := ⟨.bool⟩
instance [Encode α] : Encode (List α) := ⟨fun xs => .array (xs.map encode)⟩
/-- A `T | null` value: JavaScript holds the value itself, or `null`. -/
instance [Encode α] : Encode (Option α) := ⟨fun | none => .null | some a => encode a⟩
/-- A checked brand is its base value at run time. -/
instance [Encode α] {p : α → Prop} : Encode (Subtype p) := ⟨fun x => encode x.val⟩
/-- `Result<T, E>` as the standard library builds it: `{ ok: true, value }` or `{ ok: false, error }`. -/
instance [Encode ε] [Encode α] : Encode (Except ε α) :=
  ⟨fun | .ok a => .record [("ok", .bool true), ("value", encode a)] | .error e => .record [("ok", .bool false), ("error", encode e)]⟩
/-- An ordered map's entry: `{ key, value }`. An `IntMap V` is a list of them. -/
instance [Encode V] : Encode (Int × V) := ⟨fun e => .record [("key", encode e.1), ("value", encode e.2)]⟩

-- Generated types derive `DecidableEq`, so `equals` renders as `decide (a = b)`; a `Result` field needs this.
deriving instance DecidableEq for Except

attribute [translation_simp] eval evalFields evalArgs lookup List.lookup bind Except.bind pure Except.pure equalsValue

/-- Not `translation_simp`: a list stays in `encode xs` form so the collection lemmas below can match it. -/
theorem encode_list [Encode α] (xs : List α) : encode xs = .array (xs.map encode) := rfl
@[translation_simp] theorem encode_bool (b : Bool) : encode b = .bool b := rfl
@[translation_simp] theorem encode_intLit (n : Int) : (Value.int n) = encode n := rfl
@[translation_simp] theorem binop_add (a b : Int) : binop .add (encode a) (encode b) = .ok (encode (a + b)) := rfl
@[translation_simp] theorem binop_sub (a b : Int) : binop .sub (encode a) (encode b) = .ok (encode (a - b)) := rfl
@[translation_simp] theorem binop_mul (a b : Int) : binop .mul (encode a) (encode b) = .ok (encode (a * b)) := rfl
@[translation_simp] theorem binop_lt (a b : Int) : binop .lt (encode a) (encode b) = .ok (encode (decide (a < b))) := rfl
@[translation_simp] theorem binop_le (a b : Int) : binop .le (encode a) (encode b) = .ok (encode (decide (a ≤ b))) := rfl
@[translation_simp] theorem binop_gt (a b : Int) : binop .gt (encode a) (encode b) = .ok (encode (decide (a > b))) := rfl
@[translation_simp] theorem binop_ge (a b : Int) : binop .ge (encode a) (encode b) = .ok (encode (decide (a ≥ b))) := rfl
@[translation_simp] theorem binop_eq (a b : Int) : binop .eq (encode a) (encode b) = .ok (encode (decide (a = b))) := rfl
@[translation_simp] theorem binop_ne (a b : Int) : binop .ne (encode a) (encode b) = .ok (encode (decide (a ≠ b))) := by
  simp [binop, same, encode]
@[translation_simp] theorem binop_div (a b : Int) (h : b ≠ 0) : binop .div (encode a) (encode b) = .ok (encode (a.tdiv b)) := by
  simp [binop, encode, h]
@[translation_simp] theorem binop_mod (a b : Int) (h : b ≠ 0) : binop .mod (encode a) (encode b) = .ok (encode (a.tmod b)) := by
  simp [binop, encode, h]
@[translation_simp] theorem encode_none [Encode α] : encode (none : Option α) = .null := rfl
@[translation_simp] theorem encode_some [Encode α] (a : α) : encode (some a) = encode a := rfl
@[translation_simp] theorem encode_subtype [Encode α] {p : α → Prop} (x : Subtype p) : encode x = encode x.val := rfl
@[translation_simp] theorem encode_ok [Encode ε] [Encode α] (a : α) :
    encode (Except.ok a : Except ε α) = .record [("ok", .bool true), ("value", encode a)] := rfl
@[translation_simp] theorem encode_error [Encode ε] [Encode α] (e : ε) :
    encode (Except.error e : Except ε α) = .record [("ok", .bool false), ("error", encode e)] := rfl
@[translation_simp] theorem encode_strLit (s : String) : (Value.str s) = .str s := rfl
@[translation_simp] theorem binop_eq_null_int (n : Int) : binop .eq (encode n) .null = .ok (encode false) := rfl
@[translation_simp] theorem binop_eq_null_null : binop .eq .null .null = .ok (encode true) := rfl
@[translation_simp] theorem binop_eq_str (a b : String) : binop .eq (.str a) (.str b) = .ok (encode (a == b)) := rfl
@[translation_simp] theorem binop_ne_str (a b : String) : binop .ne (.str a) (.str b) = .ok (encode (!(a == b))) := rfl
@[translation_simp] theorem choose_bool (b : Bool) (t e : Unit → Result) :
    choose (.bool b) t e = if b = true then t () else e () := by
  cases b <;> rfl

@[translation_simp] theorem ite_valueBool (p : Prop) [Decidable p] (a b : Bool) :
    (if p then Value.bool a else Value.bool b) = Value.bool (if p then a else b) := by
  split <;> rfl

/-- The standard library's checked non-zero brand: the only divisor `/` and `%` accept. -/
abbrev NonZero := { n : Int // n ≠ 0 }

/-- The error the standard library's `divide` and `remainder` return. -/
inductive DivisionByZero where
  | divisionByZero
  deriving DecidableEq
instance : Encode DivisionByZero := ⟨fun | .divisionByZero => .record [("kind", .str "divisionByZero")]⟩
@[translation_simp] theorem encode_divisionByZero :
    encode DivisionByZero.divisionByZero = .record [("kind", .str "divisionByZero")] := rfl

@[translation_simp] theorem binop_div_nonZero (a : Int) (b : NonZero) :
    binop .div (encode a) (encode b.val) = .ok (encode (a.tdiv b.val)) := by
  simp [binop, encode, b.property]
@[translation_simp] theorem binop_mod_nonZero (a : Int) (b : NonZero) :
    binop .mod (encode a) (encode b.val) = .ok (encode (a.tmod b.val)) := by
  simp [binop, encode, b.property]

@[translation_simp] theorem choose_decide (p : Prop) [Decidable p] (t e : Unit → Result) :
    choose (.bool (decide p)) t e = if p then t () else e () := by
  by_cases h : p <;> simp [choose, h]

@[translation_simp] theorem choose_true (t e : Unit → Result) : choose (.bool true) t e = t () := rfl
@[translation_simp] theorem choose_false (t e : Unit → Result) : choose (.bool false) t e = e () := rfl
@[translation_simp] theorem getField_record (fs : List (String × Value)) (n : String) :
    getField (.record fs) n = lookup fs n := rfl
@[translation_simp] theorem ite_encode {α : Type} [Encode α] (p : Prop) [Decidable p] (a b : α) :
    (if p then encode a else encode b) = encode (if p then a else b) := by
  split <;> rfl
@[translation_simp] theorem ite_ok (p : Prop) [Decidable p] (a b : Value) :
    (if p then (Except.ok a : Result) else Except.ok b) = Except.ok (if p then a else b) := by
  split <;> rfl

/-- `let x = v; x`, which a loop leaves when the function returns its only accumulator. Applied before
`eval` unfolds, so a fold that is the whole result stays the whole goal. -/
@[translation_simp ↓] theorem eval_let_self (calls : Calls) (x : String) (v : Expr) (env : Env) :
    eval calls (.let_ x v (.var x)) env = eval calls v env := by
  simp only [eval, lookup, List.lookup, beq_self_eq_true, bind, Except.bind]
  cases eval calls v env <;> rfl

/-- A fold over encoded values agrees with `List.foldl` when its step agrees on every pair. -/
theorem foldlM_encode {α β : Type} [Encode α] [Encode β] (f : Value → Value → Result) (g : β → α → β)
    (h : ∀ b a, f (encode b) (encode a) = .ok (encode (g b a))) :
    ∀ (xs : List α) (b : β), (xs.map encode).foldlM f (encode b) = .ok (encode (xs.foldl g b)) := by
  intro xs
  induction xs with
  | nil => intro b; rfl
  | cons x xs ih => intro b; simp only [List.map, List.foldlM, h, bind, Except.bind, List.foldl]; exact ih _

/-! Collection lemmas. The callback forms (fold, map, filter, sortBy) take the step's agreement as a
hypothesis and are applied by `translation_equiv`; the rest are `translation_simp`. -/

theorem foldValues_encode {α β : Type} [Encode α] [Encode β] (f : Value → Value → Result) (g : β → α → β)
    (h : ∀ b a, f (encode b) (encode a) = .ok (encode (g b a))) (xs : List α) (b : β) :
    foldValues f (encode xs) (encode b) = .ok (encode (xs.foldl g b)) :=
  foldlM_encode f g h xs b

/-- `Encode β` is implicit, not an instance argument: the step's goal fixes `β` only when `rfl` solves it. -/
theorem mapValues_encode {α β : Type} [Encode α] {_ : Encode β} (f : Value → Result) (g : α → β)
    (h : ∀ a, f (encode a) = .ok (encode (g a))) (xs : List α) :
    mapValues f (encode xs) = .ok (encode (xs.map g)) := by
  have step : ∀ (ys : List α) (acc : List β),
      (ys.map encode).foldlM (mapStep f) (acc.map encode) = .ok ((acc ++ ys.map g).map encode) := by
    intro ys
    induction ys with
    | nil => intro acc; simp; rfl
    | cons y ys ih =>
      intro acc
      have e : mapStep f (acc.map encode) (encode y) = .ok ((acc ++ [g y]).map encode) := by
        simp [mapStep, h, bind, Except.bind, pure, Except.pure]
      simp only [List.map_cons, List.foldlM_cons, e, bind, Except.bind]
      rw [ih]; simp
  have hs := step xs []
  simp only [List.map_nil, List.nil_append] at hs
  show (do pure (.array (← (xs.map encode).foldlM (mapStep f) [])) : Result) = _
  rw [hs]; rfl

theorem filterValues_encode {α : Type} [Encode α] (p : Value → Result) (g : α → Bool)
    (h : ∀ a, p (encode a) = .ok (.bool (g a))) (xs : List α) :
    filterValues p (encode xs) = .ok (encode (xs.filter g)) := by
  have step : ∀ (ys : List α) (acc : List α),
      (ys.map encode).foldlM (keepIf p) (acc.map encode) = .ok ((acc ++ ys.filter g).map encode) := by
    intro ys
    induction ys with
    | nil => intro acc; simp; rfl
    | cons y ys ih =>
      intro acc
      cases hg : g y
      · have e : keepIf p (acc.map encode) (encode y) = .ok (acc.map encode) := by
          simp [keepIf, h, hg, bind, Except.bind, pure, Except.pure]
        simp only [List.map_cons, List.foldlM_cons, e, bind, Except.bind]
        rw [ih]; simp [List.filter, hg]
      · have e : keepIf p (acc.map encode) (encode y) = .ok ((acc ++ [y]).map encode) := by
          simp [keepIf, h, hg, bind, Except.bind, pure, Except.pure]
        simp only [List.map_cons, List.foldlM_cons, e, bind, Except.bind]
        rw [ih]; simp [List.filter, hg]
  have hs := step xs []
  simp only [List.map_nil, List.nil_append] at hs
  show (do pure (.array (← (xs.map encode).foldlM (keepIf p) [])) : Result) = _
  rw [hs]; rfl

theorem sortValues_encode {α : Type} [Encode α] (key : Value → Result) (k : α → Int)
    (h : ∀ a, key (encode a) = .ok (encode (k a))) (xs : List α) :
    sortValues key (encode xs) = .ok (encode (sortBy xs k)) := by
  have step : ∀ (ys : List α) (acc : List (Int × Value)),
      (ys.map encode).foldlM (keyed key) acc = .ok (acc ++ ys.map (fun a => (k a, encode a))) := by
    intro ys
    induction ys with
    | nil => intro acc; simp; rfl
    | cons y ys ih =>
      intro acc
      have e : keyed key acc (encode y) = .ok (acc ++ [(k y, encode y)]) := by
        simp only [keyed, h, bind, Except.bind, pure, Except.pure]; rfl
      simp only [List.map_cons, List.foldlM_cons, e, bind, Except.bind]
      rw [ih]; simp
  have hs := step xs []
  simp only [List.nil_append] at hs
  have hm : (sortBy xs k).map (fun a => (k a, encode a))
      = sortBy (xs.map (fun a => (k a, encode a))) (·.1) := by
    simp only [sortBy]
    exact List.map_mergeSort (fun _ _ _ _ => rfl)
  show (do pure (.array ((sortBy (← (xs.map encode).foldlM (keyed key) []) (·.1)).map (·.2))) : Result) = _
  simp only [hs, bind, Except.bind, pure, Except.pure, ← hm, List.map_map]
  rfl

@[translation_simp] theorem concatValues_encode [Encode α] (xs ys : List α) :
    concatValues (encode xs) (encode ys) = .ok (encode (xs ++ ys)) := by
  simp [concatValues, encode_list]

@[translation_simp] theorem lengthValue_encode [Encode α] (xs : List α) :
    lengthValue (encode xs) = .ok (encode (xs.length : Int)) := by
  simp [lengthValue, encode_list]; rfl

theorem elementAt_map (f : α → β) (xs : List α) (i : Int) : elementAt (xs.map f) i = (elementAt xs i).map f := by
  unfold elementAt; split <;> simp

@[translation_simp] theorem elementAtValue_encode [Encode α] (xs : List α) (i : Int) :
    elementAtValue (encode xs) (encode i) = .ok (encode (elementAt xs i)) := by
  show Except.ok ((elementAt (xs.map encode) i).getD .null) = _
  rw [elementAt_map]
  cases elementAt xs i <;> rfl

theorem slice_map (f : α → β) (xs : List α) (s e : Int) : slice (xs.map f) s e = (slice xs s e).map f := by
  simp [slice, List.map_drop, List.map_take]

@[translation_simp] theorem sliceValue_encode [Encode α] (xs : List α) (s e : Int) :
    sliceValue (encode xs) (encode s) (encode e) = .ok (encode (slice xs s e)) := by
  show Except.ok (Value.array (slice (xs.map encode) s e)) = _
  rw [slice_map]; rfl

@[translation_simp] theorem rangeValue_encode (s e : Int) :
    rangeValue (encode s) (encode e) = .ok (encode (range s e)) := rfl

/-! `equals`: `EqualsEncode α s` says that comparing two encodings by shape `s` is `decide (a = b)`.
Instance search builds it for brands, lists, entries, options and results from their parts. A generated
type adds its own instance, proven by `cases` on both sides and `simp [equals_simp, <its encode lemmas>]`. -/

class EqualsEncode (α : Type) [Encode α] [DecidableEq α] (s : Shape) : Prop where
  valueEq_encode : ∀ a b : α, valueEq s (encode a) (encode b) = some (decide (a = b))

/-- A value that is never `null` at run time: what `T | null` needs to tell `some a` from `none`. -/
class EncodeNotNull (α : Type) [Encode α] : Prop where
  ne_null : ∀ a : α, encode a ≠ .null

attribute [equals_simp] encode_bool encode_subtype Subtype.ext_iff Bool.decide_and Option.bind_some List.lookup fieldsEq variantEq

@[translation_simp, equals_simp] theorem valueEq_encode [Encode α] [DecidableEq α] {s : Shape} [h : EqualsEncode α s]
    (a b : α) : valueEq s (encode a) (encode b) = some (decide (a = b)) :=
  h.valueEq_encode a b

theorem valueEq_int (a b : Int) : valueEq .scalar (encode a) (encode b) = some (decide (a = b)) := rfl
@[translation_simp, equals_simp] theorem valueEq_bool (a b : Bool) : valueEq .scalar (.bool a) (.bool b) = some (decide (a = b)) := by
  cases a <;> cases b <;> rfl
@[equals_simp] theorem valueEq_record (fs : List (String × Shape)) (xs ys : List (String × Value)) :
    valueEq (.record fs) (.record xs) (.record ys) = fieldsEq fs xs ys := rfl
@[equals_simp] theorem valueEq_union (tag : String) (vs : List (Value × List (String × Shape))) (xs ys : List (String × Value)) :
    valueEq (.union tag vs) (.record xs) (.record ys) = (do
      let ta ← xs.lookup tag
      let tb ← ys.lookup tag
      if ← same ta tb then variantEq ta vs xs ys else pure false) := rfl
@[equals_simp] theorem same_str (a b : String) : same (.str a) (.str b) = some (a == b) := rfl
@[equals_simp] theorem same_bool (a b : Bool) : same (.bool a) (.bool b) = some (a == b) := rfl

@[translation_simp] theorem binop_eq_null [Encode α] [EncodeNotNull α] (a : α) :
    binop .eq (encode a) .null = .ok (encode false) := by
  have := EncodeNotNull.ne_null a
  cases h : encode a <;> simp_all [binop, same] <;> rfl

instance : EqualsEncode Int .scalar := ⟨valueEq_int⟩
instance : EqualsEncode Bool .scalar := ⟨valueEq_bool⟩
instance [Encode α] [DecidableEq α] {p : α → Prop} [EqualsEncode α s] : EqualsEncode (Subtype p) s :=
  ⟨fun a b => by
    show valueEq s (encode a.val) (encode b.val) = _
    rw [valueEq_encode]; simp [Subtype.ext_iff]⟩

instance [Encode α] [DecidableEq α] [EqualsEncode α s] : EqualsEncode (List α) (.array s) :=
  ⟨fun xs ys => by
    show itemsEq (valueEq s) (xs.map encode) (ys.map encode) = _
    induction xs generalizing ys with
    | nil => cases ys <;> rfl
    | cons x xs ih =>
      cases ys with
      | nil => rfl
      | cons y ys => simp [itemsEq, valueEq_encode, ih, Bool.decide_and]⟩

instance [Encode V] [DecidableEq V] [EqualsEncode V s] : EqualsEncode (Int × V) (.record [("key", .scalar), ("value", s)]) :=
  ⟨fun a b => by
    obtain ⟨ka, va⟩ := a
    obtain ⟨kb, vb⟩ := b
    show fieldsEq [("key", .scalar), ("value", s)] [("key", .int ka), ("value", encode va)]
      [("key", .int kb), ("value", encode vb)] = _
    simp [fieldsEq, List.lookup, valueEq, same, valueEq_encode, Prod.mk.injEq, Bool.decide_and]⟩

instance [Encode α] [DecidableEq α] [EqualsEncode α s] [EncodeNotNull α] : EqualsEncode (Option α) (.nullable s) :=
  ⟨fun x y => by
    cases x with
    | none => cases y with
      | none => rfl
      | some b =>
        have := EncodeNotNull.ne_null b
        show valueEq (.nullable s) .null (encode b) = _; unfold valueEq; split <;> simp_all
    | some a => cases y with
      | none =>
        have := EncodeNotNull.ne_null a
        show valueEq (.nullable s) (encode a) .null = _; unfold valueEq; split <;> simp_all
      | some b =>
        have := EncodeNotNull.ne_null a
        have := EncodeNotNull.ne_null b
        show valueEq (.nullable s) (encode a) (encode b) = _
        unfold valueEq; split <;> simp_all [valueEq_encode]⟩

instance [Encode ε] [Encode α] [DecidableEq ε] [DecidableEq α] [EqualsEncode α s] [EqualsEncode ε t] :
    EqualsEncode (Except ε α) (.union "ok" [(.bool true, [("value", s)]), (.bool false, [("error", t)])]) :=
  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, encode_ok, encode_error, same, valueEq_encode]⟩

instance : EqualsEncode DivisionByZero (.record [("kind", .scalar)]) :=
  ⟨fun a b => by cases a <;> cases b <;> rfl⟩

instance : EncodeNotNull Int := ⟨fun _ => nofun⟩
instance : EncodeNotNull Bool := ⟨fun _ => nofun⟩
instance [Encode α] : EncodeNotNull (List α) := ⟨fun _ => nofun⟩
instance [Encode V] : EncodeNotNull (Int × V) := ⟨fun _ => nofun⟩
instance [Encode α] {p : α → Prop} [EncodeNotNull α] : EncodeNotNull (Subtype p) := ⟨fun a => EncodeNotNull.ne_null a.val⟩
instance [Encode ε] [Encode α] : EncodeNotNull (Except ε α) := ⟨fun a => by cases a <;> nofun⟩
instance : EncodeNotNull DivisionByZero := ⟨fun a => by cases a; nofun⟩

@[translation_simp] theorem field_key [Encode V] (e : Int × V) : getField (encode e) "key" = .ok (encode e.1) := rfl
@[translation_simp] theorem field_value [Encode V] (e : Int × V) : getField (encode e) "value" = .ok (encode e.2) := rfl

theorem entriesOf_encode [Encode V] (m : IntMap V) :
    entriesOf (m.map encode) = .ok (m.map (fun e => (e.1, encode e.2))) := by
  induction m with
  | nil => rfl
  | cons e rest ih =>
    show (do pure ((← entryOf (encode e)) :: (← entriesOf (rest.map encode))) : Except String _) = _
    rw [ih]; rfl

theorem IntMap.get_map (f : α → β) (m : IntMap α) (k : Int) :
    IntMap.get (m.map (fun e => (e.1, f e.2))) k = (IntMap.get m k).map f := by
  induction m with
  | nil => rfl
  | cons e rest ih => simp only [List.map, IntMap.get]; split <;> simp_all

theorem IntMap.set_map (f : α → β) (m : IntMap α) (k : Int) (v : α) :
    IntMap.set (m.map (fun e => (e.1, f e.2))) k (f v) = (IntMap.set m k v).map (fun e => (e.1, f e.2)) := by
  induction m with
  | nil => rfl
  | cons e rest ih =>
    simp only [List.map, IntMap.set]
    split
    · rfl
    · split
      · rfl
      · simp [ih]

theorem IntMap.remove_map (f : α → β) (m : IntMap α) (k : Int) :
    IntMap.remove (m.map (fun e => (e.1, f e.2))) k = (IntMap.remove m k).map (fun e => (e.1, f e.2)) := by
  simp [IntMap.remove, List.filter_map, Function.comp_def]

/-- `IntMap.empty` has no type to infer from `.array []`; the generated proof names `V` when the function uses `emptyMap()`. -/
theorem encode_emptyMap {V : Type} [Encode V] : (Value.array []) = encode (IntMap.empty : IntMap V) := rfl

@[translation_simp] theorem mapGetValue_encode [Encode V] (m : IntMap V) (k : Int) :
    mapGetValue (encode m) (encode k) = .ok (encode (IntMap.get m k)) := by
  show (do pure ((IntMap.get (← entriesOf (m.map encode)) k).getD .null) : Result) = _
  rw [entriesOf_encode]
  show Except.ok ((IntMap.get (m.map (fun e => (e.1, encode e.2))) k).getD .null) = _
  rw [IntMap.get_map]
  cases IntMap.get m k <;> rfl

@[translation_simp] theorem mapSetValue_encode [Encode V] (m : IntMap V) (k : Int) (v : V) :
    mapSetValue (encode m) (encode k) (encode v) = .ok (encode (IntMap.set m k v)) := by
  show (do pure (Value.array ((IntMap.set (← entriesOf (m.map encode)) k (encode v)).map entryValue)) : Result) = _
  rw [entriesOf_encode]
  show Except.ok (Value.array ((IntMap.set (m.map (fun e => (e.1, encode e.2))) k (encode v)).map entryValue)) = _
  rw [IntMap.set_map, List.map_map]
  rfl

@[translation_simp] theorem mapRemoveValue_encode [Encode V] (m : IntMap V) (k : Int) :
    mapRemoveValue (encode m) (encode k) = .ok (encode (IntMap.remove m k)) := by
  show (do pure (Value.array ((IntMap.remove (← entriesOf (m.map encode)) k).map entryValue)) : Result) = _
  rw [entriesOf_encode]
  show Except.ok (Value.array ((IntMap.remove (m.map (fun e => (e.1, encode e.2))) k).map entryValue)) = _
  rw [IntMap.remove_map, List.map_map]
  rfl

end Semantics
