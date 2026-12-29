---
name: write
description: >-
  Drafts, edits, humanizes and reviews prose, from short messages and
  marketing copy to essays and technical explanations. Use for proofreading,
  voice matching, argument critique, clarity and style. For prompt wording use
  prompt. Excludes translation and code generation.
when_to_use: >-
  Rewrite this, make it sound like me, less robotic, proofread, review my
  argument, write landing page copy, tighten this draft, plain English.
---

# Write

**EDIT** returns the draft or revised text. **REVIEW** gives feedback and
leaves the original intact. If asked for both, separate findings from the
clean revision. Resolve files from this skill's directory.

## Choose the pass

| Scope | Pass | Focus |
|---|---|---|
| < 200 words, clear purpose | Quick | Preserve the point and fix local friction |
| Longer or unclear | Full | Check the reader's task, organization and evidence first |

For supplied text use `references/edit-levels.md` to set the ceiling before
changing anything. For a new draft begin at developmental depth.

- Identify the reader's job in `references/types.md`. At developmental depth
  choose an order from `references/shapes.md`.
- For a recommendation or explanation use `references/argument.md` during
  REVIEW or developmental EDIT. For sales copy use `references/copy.md`.
- For house style use `references/style-cards.md`. For difficult passages
  use `references/deep-craft.md`. Read `references/surface-rules.md` for
  wording and punctuation within the permitted depth.

## Voice

For a requested voice, prefer the supplied profile, then the named profile
in a user-configured private voice directory, then samples the user selected.
Resolve “me” only with an unambiguous match. If missing, ask for samples or
offer `voices/_template.md`. Keep profiles private. Borrow cadence and
syntax without importing personal details or anecdotes.

## Core rules

### 1. Lurch

Vary rhythm where the genre allows. The lint uses these editorial targets
for flexible prose. Shortest under five words. Longest over thirty.
Aim for 20 words between the shortest sentence and the longest.
Never three consecutive sentences within five words of each other.
If your sentences cluster within a 4-word range, rewrite.
Treat these as prompts to listen. Preserve clarity, quotations and parallel
steps even when the measurements disagree.

### 2. Spike

Give a difficult idea room. Compress familiar background.

### 3. Wander

Only in developmental edits of personal essays, memoir or narrative fiction,
try a detour that earns its return. Keep procedures and factual reports linear.

### 4. Shift Register

Only in conversational essays, dialogue or informal commentary, shift
between precise and casual language within the author's range. Keep formal,
technical and instructional prose consistent.

### 5. Get Specific

Use details from the source. Never invent specifics, including figures,
names, quotations, experiences or dates. Ask for missing evidence, mark a
gap visibly or narrow the claim.

## Final Edit Pass

Run `node scripts/prose-lint.mjs draft.md --level line --text` from this
skill directory or use Bun. Replace the file with `-` for stdin. Omit
`--text` for JSON. Match `--level` to proofread, copy, line or developmental.
Optional `--card plain` or `--card formal` adjusts rhythm or contractions.
Kill-word findings are advisory. Keep precise terms. Findings exit zero,
usage and read errors nonzero. Compare facts and commitments to the source.

## REVIEW

Give one complete review by default. Lead with the issue that changes what
the reader believes or does. Quote the passage, explain its effect and
offer a concrete fix or a question. Group related findings and skip empty
categories. Pause between groups only if the user opts into interactive
review. Offer an edit without applying it unasked.
