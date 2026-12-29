---
name: web-research
description: >-
  Researches current facts, technical questions and comparisons on the web.
  Grounds recommendations in local context, seeks contrary evidence and
  verifies claims against source URLs. Use for web lookups, version support,
  alternatives or a deep evidence report. For local-only questions read the
  files directly. For interactive browser control use browser.
when_to_use: >-
  Look this up, compare these options, does this version support it, find
  the primary source, research a decision, deep dive.
---

# Web research

Start **inline** in the current conversation. Ordinary searches need no
delegation. Use **deep** when requested or when a consequential decision
requires resolving multiple dependencies or conflicting evidence.
Both modes follow the same checks below. Use `references/evidence.md`
for query patterns, difficult sources and the comparison format.

## Ground the question

Identify the decision, audience, date and scope. For a project question,
read relevant local manifests, lockfiles, configuration and call sites.
Record the installed version and how the feature is actually used.
Keep private identifiers and unpublished code out of search queries.
If no local evidence is available, state the assumption that matters.
Ask only when the missing detail would change what to investigate.

## Search and challenge

1. Search for the precise capability, version and environment. Prefer
   primary documentation, release notes or original data. Open the source
   and locate the relevant passage. Search results are leads.
2. Run an explicit **[COUNTER]** search for evidence against the leading
   answer. Try limitations, regressions, exceptions, withdrawals or
   incompatible versions. Record the query and strongest contrary finding.
   An empty result leaves uncertainty.
3. Compare the evidence to the local situation. Check publication date,
   effective date, edition, platform and conditions. Distinguish planned
   support from a released feature and a workaround from a guarantee.

## Deep mode

Split the decision into independent questions. Cover each viable option
against the same criteria. Carry local constraints into every question.
Run [COUNTER] searches for each major recommendation. Work sequentially
or use independent workers when available and useful. Request source
URLs, supporting passages, scope and unresolved conflicts from each.
Reopen sources yourself before synthesizing. Follow contradictions back
to primary evidence. Stop when remaining gaps cannot change the choice
or further research requires access you lack.

## Verify and deliver

For **every claim in both modes**, open its exact URL and check that the
page supports the words, numbers and scope beside the link. Split compound
claims. Remove unsupported details or identify the unresolved question.
Never construct a citation from a plausible path or a search snippet.
Cite local observations by file path. Label your own inferences.

Inline, lead with the answer, linked evidence and material caveat.
Deep, include a comparison, counterevidence, confidence by finding,
remaining unknowns and the next discriminating local check.

## Host Mapping

- **Claude Code** uses WebSearch for discovery and WebFetch to read pages.
- **Codex** uses web search and open/find on results. Use local file tools
  for project context. Optional workers can cover independent deep questions.
- **AGY** uses `search_web` and an available page reader. Use `ask_question`
  for a blocking ambiguity. Optional `invoke_subagent` or `swarm` can divide
  deep work. Use `run_workflow` for a configured research procedure.

If a host cannot open a source, report the access gap and limit conclusions
to material you can inspect. Never imply a live check took place.
