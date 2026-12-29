# Evaluation sets

The opt-in `skill-eval` server runs isolated Claude Agent SDK sessions.
Configure the [stdio launcher](../README.md#optional-evaluation) and check
credentials and cost limits before a live run. Local validation and fixture
replay need no model credentials. The [evaluation guide](../skills/skill-craft/references/eval.md)
covers assertion design and pressure scenarios.

## Establish a baseline

Before creating a skill, call `run_eval` once per ID. For example, replace
the checkout prefix in this request with an absolute path.

```json
{
  "evals_path": "/checkout/evals/prompt/evals.json",
  "eval_id": "triage-prompt-review",
  "configurations": ["without_skill"],
  "runs": 2,
  "iteration": 1
}
```

Omit `skill_path`. The runner mounts no skill. The house format supplies
`skill_name`. An official array uses the containing directory name as the
fallback. With no path, output goes to `<evals-dir>/<skill_name>-workspace/`.
An explicit `workspace` overrides defaults. A supplied `skill_path` places
the default workspace beside that directory with a `-workspace` suffix.

The prompt regression tests a draft-only support workflow. It checks
concision, account grounding, escalation and publication permissions.
Fixture paths resolve relative to `evals.json`. The subject writes
`review.md` and `system-prompt.md` in its working directory, `outputs/`.
Artifact checks resolve from its parent. Regex matching is multiline.
For a whole-file exclusion, anchor at absolute start with `(?<![\s\S])`
before the negative lookahead. The offline replay test in
`mcp/test/run-eval.test.ts` exercises both passing and failing content.

## Compare in a new iteration

Set `skill_path` to the existing skill directory, increment `iteration` and
run `["with_skill", "without_skill"]` together. To compare revisions,
snapshot the previous directory before editing and use
`["with_skill", "old_skill"]` with `old_skill_path` pointing to that
snapshot. All configurations other than the standalone baseline require
an existing `skill_path`. Keep fixtures, run counts and model settings fixed.

Check each `iteration-N/<eval-id>/<config>/run-N/` for outputs, transcript,
metrics, timing and grading. Review `skill_invoked` for the skill-bearing
runs. For description changes, run `test_triggers` with `skill_path` and
the absolute `queries_path` for a set such as `write/trigger-queries.json`.

Call `aggregate_benchmark` with `iteration_dir` and `skill_name`. The
default comparison is `with_skill` minus `without_skill`. For snapshots
set `baseline_config` to `old_skill`. Compare the planned IDs to the
observed set and read the notes in `benchmark.json` and `benchmark.md`.

- A complete positive pass-rate difference yields `gates.skill_lift: true`.
  A tie or loss yields false.
- A single configuration, unmatched runs or missing or unreadable grades
  yield null `delta` and null `gates.skill_lift`. Markdown shows lift as
  n/a. Partial summaries cannot justify shipping.
- No readable grades returns an error. Disregard previous reports. Restore
  missing grades using `grade_run` with the original assertions and run
  directory, or repeat the matched runs in a fresh iteration. Aggregate
  again after repair.
