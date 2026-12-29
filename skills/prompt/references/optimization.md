# Optimize a prompt against failures

## Meta-prompting: Claude as the optimizer

The loop:

1. Give Claude the current prompt AND a concrete failure transcript (not a description of the failure — the actual input/output).
2. Ask for a targeted diff: what single change addresses this failure mode, and why.
3. Apply the diff; removal-test the result (the removal test in references/review.md) so the fix doesn't accrete noise.
4. Re-run the failing input plus inputs that previously worked (regression check).

This is the cheapest optimization method available and the right first step before any framework: it needs one failure example, not a labeled dataset.

**Anchor to a champion.** When iterating, keep the highest-scoring prompt as a fixed champion and branch every candidate from it — mutating only the spans that differ from a lower-scoring variant, never rewriting whole. EvoPrompt (2309.08532): mutating diverging spans only scored 75.55 vs 69.87 for wholesale rewrites; anchoring to the best prompt scored 75.55 vs 69.07 with no anchor.

## Decompose into modules, optimize each independently

Monolithic prompts hit local optima fast. Break compound systems into separate LLM invocations, each with its own prompt, and optimize module by module.

| Approach | Aggregate gain | Method |
|---|---|---|
| Greedy single-candidate | +6.05% | Pick best candidate each round |
| Beam search | +5.11% | Expand top-K candidates |
| Pareto-based selection | **+12.44%** | GEPA: per-instance best, sample from the non-dominated set |

Source: 2507.19457. Greedy produces a deep, narrow search tree that stalls; Pareto sampling keeps the best prompt per training instance and keeps finding improvements across the distribution.

How to apply: identify each LLM call as a module; define input/output contracts; optimize round-robin across modules; propagate improved outputs forward as better inputs downstream. BetterTogether (2407.10930) confirms on a 3-module pipeline: optimize each module before composing the system.

## Reflect on execution traces, not scalar scores

The difference between a useful optimization signal and a useless one: seeing WHY something failed vs only THAT it failed.

| Method | Rollouts to converge | Signal type |
|---|---|---|
| GRPO (RL) | 24,000 | Scalar reward |
| GEPA (reflective evolution) | 6,871 total | Natural-language trace feedback |
| Efficiency ratio | **up to 35x fewer rollouts** | |

Source: 2507.19457. On NPU kernel optimization, error-message-driven feedback lifted mean vector utilization from 4.25% to 30.52% — a 7x improvement from exposing the full error trace.

When building any optimization loop: log the full execution trace, include error messages and the specific failing input, and feed failure traces into the rewrite step as structured context.

## Shorter optimized prompts outperform verbose ones

At the frontier of optimization quality, higher-performing optimizers produce shorter prompts: GEPA's prompts were up to 9.2x shorter than MIPROv2's example-packed ones AND +13% better (2507.19457). Promptomatix confirms with cost-aware optimization: a moderate length penalty cut prompt length ~43% while retaining 99.9% of peak performance.

**Practical rule:** if your optimized prompt is significantly longer than your seed, something is wrong — the optimizer is memorizing training examples rather than discovering generalizable instructions.

One scope limit: this rule is about optimizer output on general tasks. For domain-intensive agent tasks, performance-only scoring drifts prompts toward generic brevity and drops domain heuristics — preserve task-specific heuristics and failure notes across iterations.

## Personas: gate by task type

Expert personas have asymmetric effects (PRISM 2603.18507):

| Task type | Persona effect | Action |
|---|---|---|
| Safety/refusal | Strong positive (+17.7% on JailbreakBench, detailed persona) | Use a detailed safety persona |
| Format/style (writing, extraction) | Moderate positive | Use a domain persona |
| Knowledge retrieval (MMLU-style) | **Negative** (71.6% → 66.3% with a detailed persona) | Avoid or minimize persona |

Mechanism: persona prefixes activate instruction-following pathways that crowd out factual recall; longer personas amplify both the style gain and the knowledge loss. For reasoning-distilled models the persona *content* barely matters — any long structured context activates reasoning pathways; expert-vs-random is nearly flat.

**Rule:** never apply personas unconditionally. Detailed personas for alignment/format/style tasks; minimal or none for factual Q&A. Place in the system prompt.
