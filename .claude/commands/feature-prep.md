# Feature Prep

Use this command to prepare a feature or change before planning. Produces a structured intent brief based on Gary Klein's "Considerations in Communicating Intent" framework. It is the first of two commands for a larger feature: `/feature-prep`, then `/agent-plan`.

## Overview

This command interviews the user to extract a clear intent statement covering up to seven types of information. The output is a prep document in `roadmap/prep/` (gitignored), not a full roadmap. It focuses on **what** and **why**, not **how**.

## CHECKPOINT BEHAVIOR (CRITICAL)

⛔ **MANDATORY**: After completing EACH phase, you MUST:
1. STOP and present what you have so far
2. Ask the user to confirm, correct, or expand before proceeding
3. DO NOT proceed until the user explicitly confirms

⛔ **NEVER assume approval**. Wait for explicit user confirmation before moving to the next phase.

## Workflow

### Phase 1: Capture the raw idea

Ask the user: **"Describe the feature or change you have in mind. Include as much or as little detail as you want."**

Wait for their response. Do not proceed until you have it.

### Phase 2: Structure into Klein's framework

Take what the user provided and organize it into the applicable sections from Klein's seven types of information (see "Klein's Seven Types" below). For each section:

- Fill in what the user already provided
- Mark gaps clearly

Present the structured draft to the user. **STOP and wait for confirmation.**

### Phase 3: Interview for gaps

Regardless of how detailed the user's initial input was, ask targeted follow-up questions for **every section that is weak, missing, or ambiguous**. Ask questions one batch at a time (3-4 max per batch) using the AskUserQuestion tool when appropriate.

Key interviewing rules:
- Ask about what's missing, not what's already clear
- Frame questions in terms of the user's domain, not Klein's terminology
- If the user says "I don't know" or "not relevant", accept it and move on
- Adapt the depth of questioning to the complexity of the feature

After each batch of answers, update the draft and present it. **STOP and wait for confirmation.**

Repeat until the user confirms the intent is complete.

### Phase 4: Codebase exploration (optional)

After the intent draft is solid, ask the user:

**"Would you like me to explore the codebase to identify relevant areas and constraints before finalizing?"**

If yes:
- Explore the codebase to understand affected domains
- Add findings to the "Relevant Context" section using **high-level references** (e.g., "the value codec", "the statement checker"), not specific file paths
- Present findings and **STOP for confirmation**

If no, skip to Phase 5.

### Phase 4b: Impact analysis (only when Phase 4 ran)

Turn the exploration into a map of everything that has to change. This is the one part of the document where file paths and infrastructure belong.

Group by area of work, not by directory. For each area list:
- **Files** that need to change, with line numbers where a specific line is the change (a default value, a hardcoded branch)
- **Trust chain**: which links the change touches (subset rules, frontend, `eval`, elaborator, statement checker, gate, codec, DRT loops, lock file) and whether any of them is in the trusted base
- **What changes** in one phrase per entry
- **New** components that do not exist yet, marked as such

Also call out:
- Parts that look affected but are not, and why - this is as valuable as the list itself
- Existing code that already solves part of the problem, including dead or unreferenced code
- Test coverage gaps in the areas being changed
- Cross-cutting concerns: the JavaScript and Lean mismatch rules, published formats and diagnostic codes, verdict claims, generated Lean that property files are written against, adopter material that must stay out of this repo

Verify every path and line number before writing it down. A wrong reference is worse than a missing one.

Present the impact analysis and **STOP for confirmation.**

### Phase 5: Finalize and write

Write the final prep document to `roadmap/prep/`. Create the directory if it doesn't exist.

⚠️ **MANDATORY**: The filename MUST be descriptive and reflect the feature content.
- ✅ `subset-discriminated-unions.md`, `lock-file-callee-invalidation.md`
- ❌ Auto-generated names, generic names like `feature-1.md`

Tell the user: **"Prep document written to `roadmap/prep/<filename>`. Next, run `/agent-plan roadmap/prep/<filename>` to generate the implementation plan."**

## Klein's Seven Types of Information

The AI decides which sections are needed based on feature complexity. Simple features may only need 3-4 sections. All seven should be considered but not all are required.

### 1. Purpose of the task (the higher-level goals)
Why does this feature or change need to happen? What business or user problem does it solve? What is the broader context?

### 2. Objective of the task (an image of the desired outcome)
What does success look like? Describe the desired end state concretely. What will users experience? What will change in the system?

### 3. Sequence of steps in the plan
A high-level sequence of what needs to happen: not implementation steps, but logical phases. Only include this when purpose and objective alone are not sufficient to guide planning.

### 4. Rationale for the plan
Why this approach and not another? What alternatives were considered and why were they rejected? What trade-offs are being made?

### 5. Key decisions that may have to be made
What decisions remain open or will arise during implementation? What are the decision points and what factors should guide them?

### 6. Antigoals (what we are NOT trying to do)
What is explicitly out of scope? What might someone mistakenly think is part of this feature? What should be avoided?

### 7. Constraints and other considerations
Technical constraints, business rules, deadlines, dependencies on other teams/features, backward compatibility requirements, performance requirements, security considerations, what must stay trusted and what may only be tested.

## Output format

```markdown
# Feature Prep: [Feature Name]

**Date**: YYYY-MM-DD

## Purpose
[Why this needs to happen]

## Objective
[What success looks like: the desired end state]

## Sequence (if applicable)
[High-level logical phases]

## Rationale (if applicable)
[Why this approach, what alternatives were considered]

## Key Decisions
[Open decisions and decision factors]

## Antigoals
[What is explicitly out of scope or should be avoided]

## Constraints
[Technical, business, and other constraints]

## Relevant Context (if codebase explored)
[High-level references to affected areas of the system]

## Impact Analysis (if codebase explored)
[Everything that has to change, grouped by area of work. Files with line numbers, infrastructure, and what is new. Include what looks affected but is not, what already exists, and test coverage gaps.]

## Open Questions for Planning
[Unresolved ambiguities and questions that /agent-plan should address]
```

## Rules

- **No implementation details**: Do not include code, file paths, specific function names, or deployment concerns. That is the job of `/agent-plan`.
- **No assumptions**: If something is unclear, ask. Do not fill in gaps with guesses.
- **Adaptive depth**: Simple features get fewer sections. Do not force all seven types when they're not needed, but always consider all seven.
- **User's words**: Preserve the user's terminology and framing. Do not rewrite their intent in generic terms.
- **High-level codebase refs only, except in Impact Analysis**: Reference domains and services, not file paths, everywhere in the document. The Impact Analysis section is the exception: it exists to be specific, so paths, line numbers and infrastructure resources belong there and nowhere else.
- **Omit empty sections**: If a section is not applicable after discussion, omit it from the final document rather than writing "N/A".
