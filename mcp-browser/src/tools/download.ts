/**
 * browser_download — arm download capture, optionally click a trigger element
 * (ref or selector, mutually exclusive), and wait for a file to complete in the
 * same call. CDP Browser.setDownloadBehavior redirects the download to a temp dir;
 * the tool polls for a completed file within timeout_ms.
 *
 * Throws download_timeout (typed err) when no download fires within the window.
 * This is a named, distinguishable failure — not a silent empty result (RF-11).
 */
import { z } from "zod";
import { BrowserError } from "../core/errors.ts";
import { getPort } from "../core/session.ts";
import type { Target } from "../core/targeting.ts";
import { ensureAlive, errFromBrowserError, ok, runPort, type ToolModule, type ToolResult } from "../lib/tool.ts";
import { DownloadInputSchema, type DownloadOut } from "../types.ts";

export const name = "browser_download";
export const title = "Capture a file download and return its path";
export const description =
  "Arms download capture (via CDP setDownloadBehavior), optionally clicks a trigger element " +
  "(ref or selector, mutually exclusive), and waits up to timeout_ms (default 30000) for the " +
  "download to complete in a single call. Omit both ref and selector only when waiting for a " +
  "download triggered externally. Returns download_timeout if no file lands within the timeout. " +
  "Returns connection_lost if the browser died. Never throws.";

export const inputShape = DownloadInputSchema;

type Input = z.output<z.ZodObject<typeof inputShape>>;

export async function handler(args: Input): Promise<ToolResult> {
  const hasRef = typeof args.ref === "string" && args.ref.length > 0;
  const hasSelector = typeof args.selector === "string" && args.selector.length > 0;
  if (hasRef && hasSelector) {
    return errFromBrowserError(
      new BrowserError(
        "interaction_failed",
        "ref and selector are mutually exclusive for browser_download",
        "pass either ref or selector to click a download trigger, or omit both for triggerless capture",
      ),
    );
  }

  const target: Target | undefined = hasRef
    ? { ref: args.ref! }
    : hasSelector
      ? { selector: args.selector! }
      : undefined;

  const port = getPort();
  const dead = await ensureAlive(port);
  if (dead) return dead;

  return runPort(async () => {
    const result = await port.captureDownload({
      ...(target !== undefined ? { target } : {}),
      timeoutMs: args.timeout_ms,
    });
    const out: DownloadOut = { path: result.path };
    return ok(`download captured → ${result.path}`, out);
  });
}

void ({ name, title, description, inputShape, handler } satisfies ToolModule<typeof inputShape>);
