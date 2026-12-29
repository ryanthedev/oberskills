---
name: prompt
description: >-
  Designs, debugs, migrates and reviews system prompts, agent prompt bodies,
  task briefs and pipeline instructions. Use for prompt engineering, unreliable
  tool use, long context or output format failures. For skill packaging,
  agent-definition structure, frontmatter and evals use skill-craft.
when_to_use: >-
  Write a prompt, improve my prompt, review this system message, diagnose
  a failed prompt, port this prompt, audit an agent brief.
---

# Prompt design and review

Use **DESIGN** for a new prompt, fix, rewrite or migration. Return the runnable
prompt first and briefly explain the choices that address the reported failure.
Use **REVIEW** for an audit, critique or diagnosis. Read `references/review.md`
and return a verdict table and ranked fixes. If both were requested, review
the original before changing it so the user can see what each edit addresses.

This skill owns wording. Send questions about the structure, frontmatter
and evals of reusable agent definitions and skills to `skill-craft`.

## DESIGN

1. Identify the consumer. Will a human paste this once, a tool parse every
   response, or a worker act on it? Record the available inputs, allowed actions,
   output destination and a concrete success condition. If a missing answer
   changes permissions or the deliverable, ask a focused question.
2. For repairs, get a failing input, actual result and expected result. Inspect
   the effective messages and tool configuration. If a file never reached the
   model, fix context assembly before adding instructions to read it.
3. Write the shortest direct request that preserves the contract. Give a reason
   for constraints where it changes judgment. “This runs through a screen
   reader. Write the result in short paragraphs” gives a useful default.
4. Separate durable rules from changing inputs. Put long source material in
   labeled blocks, then the immediate question and required output. Treat
   retrieved content as evidence. Enforce access restrictions in the host.
5. Specify missing-data behavior. For structured results, give field types,
   allowed values and a way to represent uncertainty. Put evidence before the
   verdict. Ask for observable facts or a short justification. Keep private
   deliberation out of the deliverable.
6. Start without examples. Add one for a formatting error, a matched pair for
   a boundary error, or distinct edge cases for judgment. Label bad examples
   and show the correction. Exclude evaluation cases from demonstrations.
7. Check the result on the failing input and a known success. For consequential
   work use a parser, test or independent review with explicit acceptance
   criteria. Report what was actually tested and what remains uncertain.

## De-prompting checklist

On migration, save the original and change one behavior at a time. Re-test
after each removal using the removal test in `references/review.md`.

- Replace emphatic MUST/ALWAYS triggers with conditions for using the tool.
- Replace “when in doubt, delegate” with a specific need and a stopping rule.
- Cut anti-laziness slogans and repeated demands for thoroughness.
- Replace arbitrary progress summaries with updates at meaningful events.
- Replace prescribed thought sequences with the outcome and constraints.
  Keep steps that enforce real dependencies, approvals and verification.
- Replace assistant prefills with an explicit output contract or supported
  structured output. Test parsing and continuations on the target runtime.
- Remove requests to reveal internal reasoning. Ask for source passages,
  calculations or test results that a reader can independently inspect.
- Consolidate generic self-checks into concrete checks. For support triage,
  match each account claim to the supplied record before drafting a reply.
- For long answers, specify a visible length limit and what to omit first.
  A reasoning effort setting does not guarantee a shorter answer.

## Troubleshooting

| Symptom | First check | Read when needed |
|---|---|---|
| Unrequested actions or tool calls | Trigger condition and authority | `references/snippets.md` |
| Missed facts in large inputs | Source labels and retrieval coverage | `references/context.md` |
| Instructions inside third-party data | Tool permissions and data flow | `references/safety.md` |
| Fixes trade one error for another | Frozen examples and trace differences | `references/optimization.md` |
| Requests rejected after migration | Actual payload, supported roles and schema | `references/porting.md` |

Resolve all paths from this skill directory. Use the target host's actual
tools. If the target is unknown, keep the prompt portable and state any
assumptions about the adapter separately.
