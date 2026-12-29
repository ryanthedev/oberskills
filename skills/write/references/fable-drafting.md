# Fable Drafting

> **Claude-specific.** This file describes model-routing mechanics for Claude Code / the Agent tool. It is not portable to other hosts — skip it on any host without Claude subagent dispatch. Nothing else in this skill depends on it; the EDIT and REVIEW passes work on whatever model is running.

Drafting long-form or voiced prose from scratch is a different job than editing existing prose. Editing is mechanical — the core rules and kill-list are a checklist any capable model applies. Drafting rewards the strongest model available, because coherence over length and a held voice are where weaker models fall down first.


## When to route drafting to the top tier


| Situation | Draft on |
|-----------|----------|
| Short piece, edit-only, or a quick draft | The session model. Don't route. |
| Most creative / long-form / voiced drafting | The `opus` tier. A strong default at a fraction of the top tier's cost. Pair it with an explicit length instruction (below). |
| The genuinely hard, long, high-stakes piece where coherence over length is the bottleneck | The `fable` tier. Reserve it for this. |



## The pattern: draft strong, edit local

Keep drafting and editing on separate models. Draft on the strong model; run the humanizing EDIT pass on the session model (it's a checklist, not a reasoning task).

1. **Draft.** Dispatch a subagent on the chosen tier with the brief, the relevant `references/types.md` row for the piece's reader-job, and the voice profile if one applies. For copy, add the awareness stage from `references/copy.md`; for a named structure, the row from `references/shapes.md`. Ask for the draft only.
2. **Edit.** Take the returned draft and run this skill's normal EDIT pass on it (core rules → `references/surface-rules.md` → `references/deep-craft.md` for long pieces) on the session model. A model-written draft gets the developmental level (`references/edit-levels.md`).
3. **Return** the edited text.

