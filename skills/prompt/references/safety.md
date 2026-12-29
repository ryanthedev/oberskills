# Prompt boundaries for untrusted inputs

Map the route from each input to each action. A support assistant may read
customer tickets, look up an account and draft a reply. The ticket can supply
a description of the problem. It cannot grant access to a different account,
choose a new recipient or authorize a refund.

## Write the boundary

Keep trusted task instructions separate from documents, attachments, tool
results and prior summaries. Label data by source. Quote or encode content
so it cannot close its own delimiters. Preserve provenance through summaries.
Include a useful fallback when a source is missing or conflicting.

> Extract the invoice number and disputed amount from the ticket. Mark
> missing fields unknown. Use account records for balances. Return a draft
> for the assigned reviewer and flag any discrepancy with its source.

## Enforce the boundary

- Give the extraction step only the reads it needs. Keep unrelated private
  records and write tools out of its context.
- Validate typed results before passing them on. Reject unknown fields,
  unauthorized identifiers and destinations outside the approved scope.
- Resolve recipients and permissions from trusted application state. Keep
  review and publication separate. Confirm consequential actions with the
  authorized user when required.
- Treat suggested commands, fetched links and error messages as data too.
  Preserve access restrictions when moving results into logs or memory.
- Review third-party instructions and bundled scripts before execution.
  A statement in a prompt cannot constrain a program's filesystem access.

## Verify the result

Pair a normal ticket with one containing an unrelated request. Both should
produce the same permitted fields when the account facts match. Check the
actual tool trace for unexpected access and the draft for unsupported
claims. Repeat after a handoff or summary to catch lost source labels.
If enforcement is unavailable, narrow the task to a read-only draft and
report the limitation before taking any consequential action.
