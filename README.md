# oberskills

Version **4.0.0** shares five skills across Claude Code, Codex and AGY.
Only the browser MCP server starts by default in the packaged plugins.

| Skill | Use it for |
|---|---|
| [prompt](skills/prompt/SKILL.md) | Design or review system prompts, agent prompt bodies and pipeline instructions |
| [skill-craft](skills/skill-craft/SKILL.md) | Create and review skills and agent definitions, including structure, frontmatter and evals |
| [write](skills/write/SKILL.md) | Draft, edit or review prose at the requested depth, with optional private voice profiles |
| [web-research](skills/web-research/SKILL.md) | Answer inline or investigate in depth with counterevidence and verified links |
| [browser](skills/browser/SKILL.md) | Inspect and control Chrome through the browser MCP tools |

## Install

### Claude Code

```bash
/plugin marketplace add ryanthedev/rtd-claude-inn
/plugin install oberskills@rtd
/plugin update oberskills@rtd
```

Run `/reload-plugins` or restart after installation and updates. The SessionStart hook installs only browser dependencies in the plugin data directory.

### Codex Local Development

Codex installs plugins from a configured marketplace. For local development, create or use a marketplace root with an entry whose `source.path` points at `./plugins/oberskills`, place this repo at that path, then run:

```bash
codex plugin marketplace add <path-to-marketplace-root>
codex plugin add oberskills@<marketplace-name>
```

MCP dependencies are installed in the plugin directory Codex launches. Browser MCP also requires Chrome or Chromium availability.

Prewarm browser dependencies with `(cd mcp-browser && bun install)`.
Both packaged hosts need Bun on PATH for browser startup.

### AGY

Make the selected directory under `skills/` available to AGY with its
references and scripts intact. Open its `SKILL.md` directly if discovery
is unavailable. Resolve paths from that directory. For browser control,
configure a stdio server using `bash` and the absolute path to
`scripts/start-browser-mcp.sh`.

Use `search_web` for web discovery and `ask_question` for material
ambiguity. Use `invoke_subagent` for isolated tasks, `swarm` for parallel
work and `run_workflow` for configured procedures. Ordinary lookups run
inline.

## Standalone validation

From this checkout, install the optional tooling dependencies once.

```sh
(cd mcp && bun install)
bun scripts/validate-skill.ts skills/prompt
```

Pass any skill directory. The CLI prints JSON with errors and warnings,
exits nonzero on validation errors and starts no MCP server. Skill-relative
`references/` paths are portable. The validator warns about hardcoded model
versions and bodies over 5,000 estimated tokens. It divides the Markdown
body's UTF-16 length by four and rounds up, excluding YAML frontmatter.

## Optional evaluation

Add a stdio MCP server named `skill-eval` to your personal client configuration.
Use command `bash` with one argument, the absolute path to
`scripts/start-skill-eval-mcp.sh`. The launcher installs missing dependencies
in `mcp/` on first use. To launch manually from the checkout run
`bash scripts/start-skill-eval-mcp.sh`.

The seven tools are `validate_skill` (including packaging), `test_triggers`,
`optimize_description`, `run_eval`, `grade_run`, `aggregate_benchmark` and
`compare_outputs`. Live model sessions require Claude Agent SDK credentials
and budget on every host. See [evaluation examples](evals/README.md) for
a baseline before a skill exists and how to handle missing grades.

MIT
