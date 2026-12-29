---
name: skill-craft
description: >-
  Creates, reviews, tests and packages skills and reusable agent definitions.
  Use for workflow design, agent structure, frontmatter, trigger problems,
  baseline evals and benchmarks. Send prompt-body wording to prompt.
when_to_use: >-
  Create a skill, should this be a hook, review a skill directory, define an
  agent, test a trigger, measure skill lift, optimize a description.
---

# Skill craft

Own the structure, frontmatter and evals of both skills and reusable agent
definitions. Use `prompt` for prompt-body wording. For REVIEW of an existing
artifact, read `references/review-skill.md`. For CREATE or improvement, follow
the sequence below. Resolve bundled paths from this skill's directory.

## CREATE

1. **Intake.** Collect a realistic request, expected artifact, near miss,
   environment and constraints. Ask what a costly failure looks like. For
   existing work, preserve a snapshot outside the skill before editing.
2. **Design.** Read `references/build.md` for artifact selection, file layout
   and the starter template. Decide what the host enforces, what code can
   check, and what needs judgment. Identify the cheapest useful path and
   the fallback when a tool or permission is missing.
3. **Baseline.** Read `references/eval.md`. Before creating the directory,
   run representative tasks with `configurations: ["without_skill"]` and
   no `skill_path`. Record the failure, its consequence and the evidence
   that would demonstrate improvement. If the base workflow succeeds,
   reconsider whether a new skill will help.
4. **Build.** Teach the missing behavior. Include the inputs, stopping
   conditions, expected deliverable and concrete verification steps.
   Test scripts separately and validate the complete skill directory.
5. **Evaluate.** Compare the candidate and baseline in a fresh iteration.
   Check routing separately from behavior. Inspect failed assertions and
   transcripts before changing guidance. Use `agents/analyzer.md` for
   independent analysis when the numbers need interpretation.
6. **Ship.** Require clean validation, working links and scripts, positive
   measured lift, successful trigger tests and pressure adherence where
   applicable. Document open gaps. For a distributable archive call
   `validate_skill` with `package: true` and inspect the archive contents.

For standalone agent definitions use a host-native session to run the same
tasks with and without the definition. Check the actual parsed fields,
tool access and handoff. The skill validator and plugin runner expect
a directory containing `SKILL.md`. Do not pass a single agent file to them.

## Compatibility and loading

- **Claude Code** loads plugin skills from `skills/<name>/SKILL.md`. Try
  `/oberskills:skill-craft` and a natural request separately. Keep
  Claude-specific invocation controls optional for shared skills.
- **Codex** uses the plugin's `./skills/` pointer. Select the installed
  skill explicitly or name it with `$skill-craft`. Test discovery from
  the description alone. Resolve references from the selected file.
- **AGY** can use the same skill folder in its workspace skills location.
  If automatic discovery is unavailable, open the chosen `SKILL.md` with
  the host's file reader and follow its relative paths. A `run_workflow`
  entry can load the file explicitly. Supply required files to an isolated
  `invoke_subagent` worker instead of assuming inherited context.

## Local checks and optional evaluation

From the oberskills checkout, install dependencies once with
`(cd mcp && bun install)`. Run `bun scripts/validate-skill.ts skills/skill-craft`
or substitute another directory. This runs the shared validator without
starting MCP. Inspect JSON errors and warnings. Validation errors exit
nonzero. Fix stale model versions and move optional depth out of long bodies.

For automated evaluation, add an opt-in stdio server named `skill-eval` with
command `bash` and the absolute path to `scripts/start-skill-eval-mcp.sh`
as its sole argument. The launcher installs missing dependencies. Live
sessions require Claude Agent SDK access and budget on any host.
If unavailable, preserve the fixtures and perform local checks. Label
unrun live gates explicitly. A manual walkthrough cannot establish lift.
