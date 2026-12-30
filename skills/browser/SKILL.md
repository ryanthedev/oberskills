---
name: browser
description: >-
  Controls a live Chrome browser through a persistent puppeteer-core MCP
  connection — click, type, hover, drag, fill forms; navigate pages; take
  screenshots and export PDFs; read the DOM and accessibility tree; run
  Lighthouse audits and Core Web Vitals traces; intercept, record, stub, or
  block network requests; export HAR traffic; emulate devices and network
  conditions; manage browser storage; upload and download files. Use when
  interacting with or automating a running browser, clicking elements, taking
  screenshots, running Lighthouse, capturing network traffic as HAR, checking the
  accessibility tree, intercepting or stubbing requests, or emulating a device or
  viewport. Not for: web search or fetching public URLs without a browser session
  (use web-research), reading a static HTML file already on disk, fixing
  TypeScript or JavaScript build or compile errors, debugging source code
  without a running page, or tasks that don't require controlling a live browser.
when_to_use: >-
  take a screenshot of the page, click a button on the page, fill out the form
  in the browser, navigate to a URL in the browser, run a Lighthouse audit,
  Lighthouse performance audit, capture network requests as a HAR file, record
  network traffic HAR, check or inspect the accessibility tree, intercept network
  requests, stub an API response in the browser, mock network calls, emulate an
  iPhone or Android device, browser automation, automate the browser, end-to-end
  testing in Chrome. Not for build failures, compiler errors, or code edits.
---

# browser

Persistent Chrome/CDP control through `mcp-browser`. Use the snapshot → ref →
action loop as the primary workflow; treat CSS selectors and viewport
coordinates as fallbacks. For error codes, targeting edge cases, and
non-obvious tool quirks, see [references/quirks-and-errors.md](references/quirks-and-errors.md).

## Connection and recovery

Call `browser_connect` before any other tool: `mode="launch"` spawns or reuses
a managed Chrome (`headless=true` by default), and `mode="attach"` connects to
an existing Chrome via `browser_url` or `ws_endpoint`.

A launched Chrome closes on server exit or after 10 idle minutes
(`BROWSER_MCP_IDLE_MINUTES`; `0` disables). If a call returns
`browser_idle_closed` or `connection_lost`, call `browser_connect` again and
re-navigate—tabs, cookies, and refs from the closed session are gone. An
attached Chrome is only detached, never closed.

## Snapshot, refs, and actions

1. Run `browser_snapshot` to get the accessibility tree and stable `ref` ids for
   interactive elements.
2. Act using `ref` (`browser_click`, `browser_type`, `browser_fill_form`,
   `browser_select`, `browser_hover`, `browser_press_key`, `browser_drag`,
   `browser_upload`).
3. Re-snapshot after navigation or DOM updates to verify state and mint fresh
   refs.

Every `browser_snapshot` invalidates prior refs. On `stale_ref` or
`interaction_failed`, take a new snapshot and retry. When falling back to a CSS
`selector`, it must match one element (refine with `nth`, `match_text`,
`visible`, or `pierce`).

## Navigation, waiting, and downloads

`browser_navigate` permits `http:` and `https:` by default (`allow_internal=true`
adds `file:` and `about:`; `javascript:` and other schemes stay blocked) and
**already waits for page `load`**. Do not follow `browser_navigate` with
`browser_wait(strategy="navigation")`. Reserve `strategy="navigation"` for an
expected navigation triggered by an interaction. For dynamic or client-rendered
content, wait with `browser_wait(strategy="selector")` or
`browser_wait_for_text`.

For file downloads, pass `ref` or `selector` (mutually exclusive) to
`browser_download`. The server arms CDP download capture before clicking the
resolved trigger and returns the completed file path in the same call. Omit
both targets only when waiting for an externally initiated download.

## Payloads, screenshots, and privacy

Read tools return data inline (`written: false`, no file) below the server's
inline threshold (`PAYLOAD_THRESHOLD_BYTES` in `mcp-browser/src/lib/payload.ts`),
and write to a unique temp file (`written: true`, returning its path) at or
above it. Screenshots, PDFs, traces, HAR files, Lighthouse reports, and saved
storage state are always written to files.

Shrink captures at the source first: pass `selector` to `browser_screenshot`
and `browser_dom`, or `max_depth`/`max_nodes` to `browser_snapshot`.

- **Screenshots:** Multimodal hosts should inspect element-scoped screenshots
  directly rather than offloading images.
- **Large text artifacts:** Optional offloading to a helper or subagent should
  be limited to large DOM HTML, accessibility JSON, HAR text summaries, or PDF
  text extracts. Analyze performance traces with `browser_analyze_insight`
  instead of reading raw trace JSON.
- **Sensitive data:** Remove cookies, authorization headers, tokens, and PII
  before sharing any extract. Never delegate raw credentialed HAR or
  storage-state files by default; pass the saved path directly to
  `browser_storage_state_restore` so credentials stay out of conversation
  context.

Tool names above use the server's short names (`browser_click`, etc.); use your
host's prefixed name if it namespaces MCP tools.
