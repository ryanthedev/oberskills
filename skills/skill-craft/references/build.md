# Design and build

## Choose the smallest artifact that works

| Need | Artifact | Test |
|---|---|---|
| Small convention relevant on every task | Project instructions | Start an unrelated session and check visibility |
| Repeatable judgment or domain procedure | Skill | Natural trigger and a near miss |
| Deterministic transformation | Script | Known input, exact output and error exit |
| Enforcement on every event | Host hook or permission policy | Attempt a disallowed action in a safe fixture |
| Separate context, tool set or handoff | Agent definition | Check permissions and inspect the returned artifact |
| Explicit sequence of existing tasks | Host workflow | Interrupt and resume at a known boundary |

A single skill can bundle a script. Keep the decision about when to run it
in the body. Let code own parsing, calculations and exit status. If a
procedure can publish, deploy or spend money, identify who authorizes that
operation and enforce it through host controls. A description is discoverable
text and cannot enforce permission.

## Starter skill

Save this example as `release-notes/SKILL.md`. The folded description
keeps punctuation inside a YAML scalar. Include trigger phrases and an
adjacent exclusion in the portable description.

```yaml
---
name: release-notes
description: >-
  Drafts release notes from merged changes. Use for a changelog or an
  upgrade summary. Excludes tagging, publishing and roadmap planning.
when_to_use: >-
  Draft release notes, summarize merged changes, prepare an upgrade guide.
---
# Release notes

Read the requested range of merged changes. Group user-visible changes by
impact. Include migration steps only when the source establishes them.
Return Markdown with a source link for each entry. Check each link and
flag inaccessible changes before delivery.
```

Use a directory name that matches the skill name. The validator permits
lowercase letters, digits and single internal hyphens up to 64 characters.
Describe the job in third person. The description limit is 1,024 characters.
Keep description and optional Claude `when_to_use` within the combined
1,536-character listing budget. Put the most discriminating words first.
Read the parsed YAML values back before testing routing.

## Plan for selective reading

Keep decisions needed on every invocation in the body. Point directly to
each reference at its decision point. Give longer references a contents
section. Avoid chained loads and assumptions about the working directory.
Resolve paths against the installed skill. Put reusable scripts in `scripts/`
and examples or domain conventions in `references/`. Keep test fixtures,
private inputs, generated workspaces and credentials outside the package.

Use exact commands for fragile operations. Describe a desired result and
give room for judgment when several approaches work. For each branch,
state what evidence permits the next step and what to do on failure.
For example, open a generated archive and compare its entries with the
expected files before reporting it ready. A declaration of confidence
gives the next step nothing to inspect.

## Agent definitions

Start with a working definition from the target host. Preserve its file
format and location. Check required identity, routing description, supported
tools, execution limits and any skill preloads against what the host actually
reads. Claude Code agent Markdown can carry YAML frontmatter. Keep native
Codex configuration in its native format and check AGY workflow inputs
at the call site. Do not copy extension keys between formats by analogy.

Define inputs, allowed reads and writes, termination and the return contract.
Ask `prompt` to refine the body wording. Keep the definition's structure,
frontmatter and behavioral tests here. Exercise one successful handoff and
one missing-input case in a clean session. Verify that the caller can
distinguish completed work from a blocked worker.
