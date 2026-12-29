# REVIEW

Look for what would fail on real inputs. Start with the artifact, its
consumer and the acceptance criteria. Withhold authorship and the proposed
verdict from independent reviewers.

## Quick audit

Read the actual messages in order, including injected context and schemas.
Trace one ordinary case and one boundary case through the whole request.

| Check | Failure to look for |
|---|---|
| Goal | Two plausible interpretations produce incompatible deliverables |
| Inputs | A required value has no source or missing-value policy |
| Authority | A read-only task can publish or mutate records |
| Instructions | Examples, defaults or later turns contradict durable rules |
| Grounding | The answer can cite a source the worker never saw |
| Tools | A required tool is absent or its failure leads to an endless retry |
| Output | A human-readable answer breaks the consuming parser |
| Scope | Generic encouragement overrides a specific stopping condition |
| Verification | Success depends solely on the author's confidence |

## Reproduce the risk

Quote the smallest conflicting spans. Supply a concrete input and describe
the observable consequence. Distinguish an observed failure from a prediction.
For a rejected request, inspect the adapter error before diagnosing wording.
For excessive output, check for mandatory narration and duplicated reviews.
For agent work, follow the handoff through to the next consumer. Can it
distinguish a partial result from successful completion?

## Removal test

Save the full prompt. Remove one suspect instruction in a copy.
Freeze fixtures, scoring rules, model, tool access and sampling settings.
Use the same cases and repeats for both prompts. Count wrong or malformed
answers as failures. Resolve infrastructure failures before comparing.
Compute accuracy as correct answers divided by all scored answers.
Let Δ = 100 × (trimmed accuracy − original accuracy), in percentage points.
Use unrounded scores and choose a loss tolerance before running the test.
For an illustrative tolerance of five percentage points, apply one row.

| Measured change | Decision |
|---|---|
| Δ > 0 | Keep the cut and check for regressions by case type |
| −5 ≤ Δ ≤ 0 | Keep the cut only if the loss is acceptable for this task |
| Δ < −5 | Restore the instruction and test a narrower rewrite |

For example, 86 correct out of 100 dropping to 81 gives −5 points.
If one case can swing the verdict, collect more cases before deciding.
A critical safety or authorization failure vetoes a cut at any score.

## Return findings

Use one row per check with PASS, WARN or FAIL, evidence, impact and a
specific fix. Mark untested behavior explicitly. Rank blocking issues first.
Show the smallest patch that addresses each failure and how to test it.
When shipping, rerun a held-out case in a clean session on the target host.
Report outcomes beside predictions and flag any checks you could not run.
