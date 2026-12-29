# Context engineering

## The six typed components

Every context payload decomposes into six types (survey 2507.13334). Name them explicitly when designing a system so nothing is accidentally omitted or conflated.

| Component | What it contains | Source |
|---|---|---|
| **Instructions** | System rules, role, behavioral constraints, output format | Static config or skill files |
| **Knowledge** | Retrieved facts, documents, database results | RAG, search APIs, KG queries |
| **Tools** | Function signatures, schemas, usage guidance | Tool registry, MCP definitions |
| **Memory** | Persistent information across turns/sessions, learned lessons | Memory systems, note files |
| **State** | Current world/workflow position, collected data | Runtime environment, orchestrator |
| **Query** | The user's immediate request | User input |

Each component can be optimized independently — that is the point of the decomposition.

## Assembly order and long-context placement

Default assembly for ordinary prompts: instructions → tools → knowledge → memory → state → query last (recency gives the query strong attention).

**Long-context override (20k+ tokens of data):** put the longform data at the TOP, above instructions and examples, with the query and output format at the END. Anthropic, verbatim: "Queries at the end can improve response quality by up to 30% in tests, especially with complex, multi-document inputs."

Wrap each document:

```xml
<documents>
  <document index="1">
    <source>report-2026-q1.pdf</source>
    <document_content>…</document_content>
  </document>
</documents>
```

**Quote grounding:** for long-document tasks, ask Claude to quote the relevant passages first, before carrying out the task — quotes in `<quotes>` tags, then the answer in `<info>` tags. This cuts through the noise and anchors the answer in the source.
## Lexical overlap and re-injection

NoLiMa (2502.05167) measured long-context retrieval with **zero lexical overlap** between question and answer: models with six-figure nominal windows degraded severely by 32K tokens, and adding literal matches (multiple-choice framing) raised 32K two-hop accuracy from 25.9% to 87.2%. Lexical overlap, not placement alone, is the dominant variable; literal-match *distractors* actively mislead attention.

- **Ensure lexical overlap**: repeat key query terms in relevant knowledge sections; use section headers in the vocabulary of likely questions.
- **Re-inject at decision points**: for instructions that must hold across a long session, event-driven reminders at decision points beat one-time placement (OpenDev 2603.05344). Placement helps; re-injection works.
- **Retrieve rather than stuff**: pull relevant chunks near the query instead of trusting raw window size for needle-finding without keyword overlap.
## Format selection: structure over prose

The format of a component changes how reliably it is processed.

| Format | Best for |
|---|---|
| XML tags | Delimiting component boundaries, marking untrusted input |
| Markdown headers + bullets | Instructions, playbooks, evolving contexts |
| JSON / structured data | Tool definitions, state objects, schemas |
| Code blocks | Algorithmic procedures, conditional rules |
| Tables | Decision matrices, lookup references |
| Prose | Role descriptions, nuanced behavioral guidance |

**The rule:** use the most structured format that captures the information without loss. Prose is the fallback, not the default.

Example — a conditional rule as prose vs code:

Prose (worse): "If the user asks about pricing and they are an enterprise customer, show the enterprise tier. If they are not enterprise but have been a customer for more than a year, show the loyalty discount. Otherwise show standard pricing."

Code (better):

```python
if customer.tier == "enterprise":
    show(enterprise_pricing)
elif customer.tenure_months > 12:
    show(loyalty_discount)
else:
    show(standard_pricing)
```

The code version eliminates ambiguity about edge cases, nesting, and precedence.

## Long-horizon strategies

Techniques for work that outlives one context window (Anthropic context-engineering guidance):

1. **Compaction** — summarize near the limit and reinitialize. Danger: "overly aggressive compaction can result in the loss of subtle but critical context." Tune for maximum recall first, then precision. Often better: prefer a fresh context plus filesystem state discovery over compaction — current Claude is highly effective at reconstructing state from progress files, test lists, and git logs, given prescriptive restart steps.
2. **Structured note-taking / agentic memory** — persist notes outside the window and pull them back later. One lesson per file with a one-line summary (snippets.md #16). **Reason before retrieving:** decompose the goal into sub-goals and query memory on those, and key entries by task + situational state, not the raw instruction string — JARVIS-1 (2311.05997) found reasoning-before-retrieval materially improves which past experiences get pulled.

**State reconstruction (multi-turn template).** For long conversations, reconstruct minimal state each turn instead of replaying history: a compact `<conversation_state>` block holding identity, workflow position, collected fields, and pending actions. Token growth stays linear instead of exponential, and early-turn decisions survive verbatim instead of via lossy recall.
