# Port the task contract

Keep a known input, expected result and failure example fixed. Separate
wording changes from changes to runtime options. Record the actual host,
model and settings in the run log so the prompt stays portable.

## Claude

Separate persistent instructions from user data. Try labeled XML blocks
for long documents and put the query after them. Replace assistant prefill
with an explicit response format. Check the endpoint's accepted reasoning
options before copying configuration. Test output length independently.

## GPT-6.x

Put stable policy in the highest appropriate instruction role exposed by
the adapter. Pass the immediate task and source material separately. Where
supported, use a strict schema for machine-consumed answers. Test refusal,
absent values and tool errors through the application's parser. Check what
the coding host already supplies before duplicating tool instructions.

## Gemini 4

Use a system instruction for stable rules where available. Label each input
part and refer to images, files or text by those labels. Put the question
after long inputs. Test the response schema and function declarations
against the active adapter, including an input with a missing attachment.

## Compare

Replay each fixture without the old conversation history. Inspect the
serialized request if the service rejects it. Check the stop reason on
truncated replies. Compare parsed results, tool calls and unsupported claims
before tuning examples or reasoning effort. A smaller model may need a
worked example where another succeeds from instructions alone.
