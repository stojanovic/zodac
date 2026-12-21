import Lean

/-! A simp attribute must be registered in a module imported before its first use. -/

register_simp_attr translation_simp

/-- Every definition the translator generates carries this, so a business property's proof can unfold
"the generated code" without naming each function: a refactor that adds a helper needs no proof edit. -/
register_simp_attr translation_def

/-- The lemmas a generated type's `EqualsEncode` instance is proven with: shape comparison unfolded one level. -/
register_simp_attr equals_simp
