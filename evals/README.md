# Evals

Hand-authored eval sets for the meta-skills, run through the `skill-eval` MCP server.
Schema and assertion-design rules: `skills/skill-craft/references/eval.md`.

```
evals/<skill>/evals.json             # eval definitions (house schema)
evals/<skill>/fixtures/              # files copied into each run's workspace
evals/<skill>/trigger-queries.json   # [{query, should_trigger}] for test_triggers (write has one)
```

Trigger sets run through `test_triggers` with `skill_path` and
`queries_path: /abs/path/to/evals/<skill>/trigger-queries.json`. Run one whenever a
skill's `description` or `when_to_use` changes; near-miss negatives are the rows that
earn their keep.

## Running one

```
run_eval
  skill_path:      /abs/path/to/skills/<skill>
  evals_path:      /abs/path/to/evals/<skill>/evals.json
  eval_id:         <id from evals.json>
  configurations:  ["with_skill", "old_skill", "without_skill"]
  old_skill_path:  <a snapshot to compare against>
```

Results land in `skills/<skill>-workspace/iteration-N/` (gitignored). Follow with
`aggregate_benchmark` over the iteration dir.
