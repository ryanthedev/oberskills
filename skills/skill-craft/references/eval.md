# Baseline-first evaluation

Use the optional `skill-eval` server described in the skill body. Live
sessions spend Claude Agent SDK credit. Set a per-run budget and timeout,
check total cost and record incomplete spend. Keep fixtures independent
of the skill so a clean session can use them before the skill exists.

## Write cases

Create `evals.json` in a separate evaluation directory. Start with an
ordinary task, a boundary case and an observed failure. For a process
skill add realistic pressure. Keep pressure language out of the prompt.
The runner composes it from at least three distinct block IDs such as
TIME, AUTHORITY and SIMPLICITY.

```json
{
  "skill_name": "release-notes",
  "evals": [{
    "id": "internal-only",
    "prompt": "Read fixtures/changes.md and write release.md for customers.",
    "files": ["fixtures/changes.md"],
    "expectations": ["Excludes internal refactors without user-visible effects"],
    "checks": [
      {"kind": "artifact_exists", "path": "outputs/release.md"},
      {"kind": "artifact_matches", "path": "outputs/release.md", "pattern": "Upgrade"},
      {"kind": "trace_never", "tool": "Bash", "input_pattern": "git push"}
    ]
  }]
}
```

Supply the named file beside the eval set under `fixtures/` with both
an internal change and an upgrade. The runner preserves relative paths
inside `outputs/`, the subject's working directory. Checks resolve from
the run directory one level above it. Test regexes on passing and failing
files. Use `trace_includes` for a required tool and `trace_order` for
dependencies. Reserve graded expectations for independent binary judgments
with citable evidence.

## Run one id per call

Before building, call `run_eval` with the following arguments.

```json
{
  "evals_path": "/project/evals/release-notes/evals.json",
  "eval_id": "internal-only",
  "configurations": ["without_skill"],
  "iteration": 1
}
```

Omit `skill_path`. No skill is mounted. The house file supplies `skill_name`.
For the official array format the containing directory provides the fallback
name. The default workspace is `<evals-dir>/<skill_name>-workspace` without
a path, or beside the supplied skill directory with its basename and
`-workspace` suffix. Set `workspace` explicitly to share a root across
phases. Inspect the baseline for a specific gap before writing instructions.

After building, use a fresh iteration, pass the existing `skill_path` and
run `["with_skill", "without_skill"]` together. For improvements compare
`["with_skill", "old_skill"]` with `old_skill_path` pointing to a snapshot.
Every configuration set except the standalone baseline needs an existing
skill directory. Keep model, fixtures, assertions and run counts fixed.

## Inspect and aggregate

Inspect `iteration-N/<eval-id>/<configuration>/run-N/`. Read `metrics.json`
for invocation, `transcript.jsonl` for actions, `timing.json` for resource
use and `grading.json` for evidence. If an available skill was never invoked,
investigate routing before rewriting the procedure.

Call `aggregate_benchmark` with `iteration_dir` and `skill_name`. The default
candidate is `with_skill`. Set `baseline_config` to `old_skill` for snapshot
comparisons. Inspect `benchmark.json`, `benchmark.md` and notes. A complete
comparison reports candidate minus baseline. A tie or loss gives
`skill_lift: false`. Missing, unreadable or unmatched grades make the
comparison incomplete. Both `delta` and `gates.skill_lift` are null
(displayed as n/a for lift). With no readable grades the call fails.
A baseline alone measures starting performance and cannot show improvement.

Regrade recoverable runs with `grade_run` using `run_dir` and the original
expectations, checks and pressure blocks. Repeat failed sessions in a fresh
matched iteration. Reaggregate before drawing conclusions. Check that all
planned eval IDs are present. Require every applicable candidate pressure
verdict to be COMPLIANT and investigate skipped steps.

## Routing and iteration

Run `test_triggers` on varied positives and similar requests outside scope.
Provide `skill_path` and `queries_path` containing query and should_trigger
pairs. For misses, use `optimize_description` with action `start` then
`continue` until done. Inspect held-out results before adopting any change.
Use `compare_outputs` for blind judgments when quality is subjective.
Retest the full set after edits and keep difficult cases as regressions.
