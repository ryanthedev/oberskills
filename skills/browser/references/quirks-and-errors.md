# browser skill — Quirks and error recovery

Operational quirks, targeting rules, payload result fields, and error recovery
for `mcp-browser` tools. Check tool schemas for full parameter lists.

## Targeting rules

Interactive tools resolve a single flat target in fixed order: `ref` →
`selector` → `x`/`y`. When `ref` is supplied, selector fields are ignored.

- **Selector refinements (`match_text`, `visible`, `pierce`, `nth`):**
  Supported by `browser_click`, `browser_type`, `browser_hover`,
  `browser_select`, `browser_press_key`, `browser_scroll`, `browser_upload`,
  `browser_fill_form` entries, and the source of `browser_drag`.
- **`pierce` only:** `browser_extract` and `browser_collect` (shadow DOM).
- **Bare `selector` only:** `browser_wait`, `browser_dom`, `browser_screenshot`,
  `browser_form`, `browser_download`, and `browser_drag` (`to_selector`).
- **No coordinate targets:** `browser_select`, `browser_upload`, and
  `browser_download` require an element (`ref` or `selector`).

## Error codes and recovery

| Code | Cause | Recovery |
|---|---|---|
| `browser_idle_closed` / `connection_lost` | Managed Chrome closed on idle or browser disconnected. | Call `browser_connect` and re-navigate. |
| `stale_ref` / `unknown_ref` | Ref predates the latest snapshot, left the DOM, or was never issued. | Run `browser_snapshot` and retry with a current ref. |
| `interaction_failed` | Element hidden, has no layout box, re-rendered mid-action, or conflicting targets (e.g. both `ref` and `selector` on `browser_download`). | Re-snapshot and retry, or fix conflicting arguments. |
| `ambiguous_match` | Selector matched multiple elements without `nth`. | Narrow with `match_text`/`visible`/`nth`, or use a `ref`. |
| `no_match` / `read_failed` | Selector matched nothing or `nth` is out of bounds. | Verify selector or run `browser_snapshot`. |
| `coord_out_of_viewport` | `x`/`y` lies outside the layout viewport. | Scroll into view or use a `ref`. |
| `blocked_url` / `invalid_url` | Disallowed URL scheme or malformed URL. | Use `http:`/`https:`, or pass `allow_internal=true` for `file:`/`about:`. `javascript:` is always blocked. |
| `wait_timeout` / `wait_for_text_timeout` | Condition did not settle before `timeout_ms`. | Check condition/selector or increase `timeout_ms`. Do not use `strategy="navigation"` after `browser_navigate` (it already waited for `load`). |
| `download_timeout` | No completed file landed within `timeout_ms` (default 30000). | Pass `ref` or `selector` to `browser_download` so capture arms before clicking, or increase `timeout_ms`. |
| `no_trace_running` / `trace_already_running` | Out-of-order performance trace lifecycle. | Follow `browser_performance_start_trace` → navigate/interact → `browser_performance_stop_trace` → `browser_analyze_insight`. |
| `cross_domain_cookie` | Cookie domain differs from active page origin. | Set `allow_cross_domain=true` in `cookie_attrs`. |
| `storage_state_invalid` | Missing/unreadable file, malformed JSON, or both/neither `path` and `state_json` supplied. | Pass only `path` from `browser_storage_state_save` (or only valid `state_json`). |
| `permission_unknown` | Unrecognized permission name. | Pass standard CDP permission names; empty list clears all overrides. |

## Inline vs spilled payload fields

Read tools report `written` and `bytes`:

| Tool | `written: true` (temp file) | `written: false` (inline) |
|---|---|---|
| `browser_snapshot` | `tree_path`, `tree_preview` | `tree` (`refs` and `node_count` always inline) |
| `browser_dom`, `browser_accessibility` | `path`, `preview` | `inlined` (`path` is `""`) |
| `browser_extract` | `path` | `inlined` (`path` is `""`; `count` always inline) |
| `browser_collect` | `items_path`, `preview` | `items` (`count`, `nothing_expandable` always inline) |
| `browser_evaluate` | `result_path`, `preview` | `result` |

Always written to disk regardless of size: `browser_screenshot` (`.png`, with
`width`/`height`), `browser_pdf` (`.pdf`), `browser_performance_stop_trace`
(`.json`), `browser_lighthouse_audit` (`.json`), `browser_export_har` (`.har`),
and `browser_storage_state_save` (`.json`).

## Non-obvious tool quirks

- **HAR capture is eager:** Network recording starts on `browser_connect` and
  before `browser_tabs(action="new", url=...)` navigates, rebinding cleanly on
  tab switches. You do not need to call `browser_route` before
  `browser_export_har`.
- **Route cleanup:** `browser_route(clear=true)` (or an empty `rules` array)
  disarms interception; disconnecting also clears routes.
- **Permissions reset:** `browser_permissions(permissions=[])` clears every
  permission override across all origins (`origin` is ignored).
- **Credential safety:** Pass `browser_storage_state_save`'s returned `path`
  directly to `browser_storage_state_restore(path=...)` so cookies and tokens
  never enter conversation context. Never delegate raw credentialed HAR or
  storage files to helpers by default.
