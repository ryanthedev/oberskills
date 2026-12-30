# Working on oberskills

Keep one shared skill tree for Claude Code, Codex and AGY.

| Skill | Responsibility |
|---|---|
| prompt | DESIGN and REVIEW of prompt wording, including agent bodies |
| skill-craft | Skill and agent-definition structure, frontmatter, tests and packaging |
| write | Drafting, editing, voice profiles, advisory prose lint and opt-in interactive review |
| web-research | Inline and deep research with local grounding and checked sources |
| browser | Live Chrome control through mcp-browser |

## Loading and release

Follow the [installation instructions](README.md#install) for each host.
Claude Code reads `.claude-plugin/plugin.json`. Keep the browser server and
its SessionStart dependency hook. Codex uses `.codex-plugin/plugin.json`,
`./skills/` and `./.mcp.json` with `scripts/start-browser-mcp.sh`. Keep Codex
hook-free. Never add evaluation to daily startup.

For AGY, load the selected skill directory directly. Use `search_web` for
discovery and `ask_question` for a blocking question. Use `invoke_subagent`
for isolated work, `swarm` for independent parallel questions and
`run_workflow` to execute a configured procedure. Keep an inline path for
ordinary tasks.

The Claude plugin manifest is the version source. Match its version in
the Codex manifest on every release. Preserve the runtime Claude root and
Codex fallback in `mcp/src/register.ts`. Reload plugins after manifest changes.
Keep version banners out of skill bodies.

## Authoring

- Match `name` to the directory. Put what, when and exclusions in the
  portable third-person `description`. Keep optional `when_to_use` plus
  description within 1,536 characters.
- Resolve paths like `references/build.md` from the owning skill. Link
  every reference directly from its skill body. Avoid host substitutions
  in shared content. Keep platform-specific configuration in the adapter.
- Keep evidence near quantitative claims and thresholds in one canonical
  location. Retain executable verification. Avoid self-assessed compliance
  and rationalization tables.
- Leave generated `*-workspace/` trees, snapshots and private voices out
  of distributions. Keep fixtures and assertions under `evals/`.
- For Bun server changes use strict TypeScript. Reserve stdout for MCP
  transport and send diagnostics to stderr.

## Verification

Install optional tooling with `(cd mcp && bun install)`. Run
`bun scripts/validate-skill.ts skills/prompt` from the root, substituting
each shipped directory. Require zero errors and warnings for all five.
The CLI, MCP packaging handler and dogfood tests share `validateSkill`.

```sh
(cd mcp && bunx tsc --noEmit && bun test)
bun test skills/write/scripts
```

Run `bash scripts/verify-release.sh` from the checkout to run both suites
and the standalone validator on all five shipped directories. The dogfood
tests enforce the inventory, bundled Markdown paths and zero warnings.

The prose tests check documented thresholds and phrase lists against the
lint data. For browser changes also run the browser package's typecheck
and tests. Keep its dependencies separate from evaluation.

For opt-in MCP use `bash scripts/start-skill-eval-mcp.sh` as a stdio
launcher. See [evals](evals/README.md) for pathless baselines and incomplete
comparisons. Live model checks require credentials and spend budget.
Run `RUN_LIVE_EVALS=1 bun test test/smoke.live.test.ts` from `mcp/` only
when live evaluation is intended. Report skipped checks separately.
