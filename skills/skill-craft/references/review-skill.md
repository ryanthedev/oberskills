# REVIEW a skill or agent definition

Read the installed artifact and its callers before reading the author's
assessment. Try to find a realistic request that would fail. Review
structure, frontmatter and evals here. Ask `prompt` to audit the wording
of prompt bodies separately.

## Establish the mechanical facts

For a skill, run the standalone validator from the checkout. Keep its
diagnostics with the review. Inspect the actual folder, parsed description
and package contents. Resolve every linked file from a different working
directory. Try script help, a valid fixture and an invalid input. Compare
the exit status and emitted data with the instructions.

For an agent, load the definition through the target host. Check name,
description, allowed tools, preloads and return format against the caller.
Look for ignored fields, duplicate registrations and implicit permissions.
Record which settings took effect.

## Follow the user's path

| Question | Evidence to collect |
|---|---|
| Will the right request find it? | Natural positive and near-miss trigger results |
| Can a new session execute it? | First missing input, unresolved path or assumed tool |
| Is the common case cheap? | Files and calls needed before the first useful result |
| Does the fallback work? | Result when an optional dependency is absent |
| Is verification meaningful? | Artifact, command or external check that catches a faulty result |
| Can the caller recover? | Failure status, partial work location and safe retry instructions |

Preserve verification steps. Where a step asks for vague reassurance,
replace it with an observable test. Check a deliberately wrong fixture
to show that the test can fail. Keep policy enforcement in the runtime.

## Test and report

Use `references/eval.md` for matched skill comparisons. For a standalone
agent definition replay equivalent inputs through its native caller.
Separate trigger failures from execution failures and both from missing
grades. If live access is unavailable, list untested paths.

Report findings by impact with a file location, reproduction, observed
result and smallest correction. Include the verification needed to close
each finding. State any residual risk and distinguish measured results
from proposed tests.
