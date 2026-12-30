/**
 * Performance trace lifecycle + Core Web Vitals extraction (ADAPTER-INTERNAL).
 * Puppeteer types live here. The lifecycle is three operations — start / stop /
 * analyze — held as explicit state so ordering errors (stop/analyze before start,
 * a second start before stop) surface as BrowserError, never an empty result.
 *
 * The captured trace buffer is parsed for CWV-relevant events:
 *  - TTFB / FCP / LCP: measured in ms from the matching `navigationStart`
 *    (first document response, first contentful paint, final eligible LCP candidate).
 *  - INP: measured in ms from interaction durations (not event timestamps).
 *  - CLS: highest-scoring session window (<1s gap, <5s window), excluding shifts
 *    associated with recent input (https://web.dev/articles/cls).
 */
import { BrowserError } from "../../core/errors.ts";
import type { InsightMetric, InsightResult } from "../../core/browser-port.ts";

/** Narrow structural subset of Puppeteer's Page used by TraceController. */
export type TraceablePage = {
  tracing: {
    start(options?: { screenshots?: boolean; categories?: string[] }): Promise<void>;
    stop(): Promise<Uint8Array | undefined>;
  };
};

const CWV_CATEGORIES = [
  "devtools.timeline",
  "loading",
  "blink.user_timing",
  "latencyInfo",
  "v8.execute",
] as const;

const CLS_GAP_US = 1_000_000; // 1 second in microseconds
const CLS_WINDOW_US = 5_000_000; // 5 seconds in microseconds

type TraceEvent = {
  name?: string;
  cat?: string;
  ph?: string;
  id?: string | number;
  id2?: { local?: string; global?: string };
  ts?: number;
  dur?: number;
  args?: {
    frame?: string;
    data?: Record<string, unknown>;
    [k: string]: unknown;
  };
};

type NavStart = {
  ts: number;
  navigationId?: string;
  frame?: string;
};

export class TraceController {
  private running = false;
  /** The most recent captured trace (parsed JSON), or null when none captured. */
  private capturedEvents: TraceEvent[] | null = null;
  /** Raw captured trace bytes, retained so the caller can persist them. */
  private capturedBuffer: Buffer | null = null;

  constructor(private readonly page: TraceablePage) {}

  async start(screenshots: boolean): Promise<void> {
    if (this.running) {
      throw new BrowserError(
        "trace_already_running",
        "a performance trace is already running",
        "call browser_performance_stop_trace before starting another",
      );
    }
    await this.page.tracing.start({
      screenshots,
      categories: [...CWV_CATEGORIES],
    });
    this.running = true;
  }

  /** Stop the trace, retain the buffer + parsed events, return the raw bytes. */
  async stop(): Promise<Buffer> {
    if (!this.running) {
      throw new BrowserError(
        "no_trace_running",
        "no performance trace is running",
        "call browser_performance_start_trace first",
      );
    }
    const raw = await this.page.tracing.stop();
    this.running = false;
    const buf = raw ? Buffer.from(raw) : Buffer.from("{}");
    this.capturedBuffer = buf;
    try {
      const parsed = JSON.parse(buf.toString("utf8")) as { traceEvents?: TraceEvent[] };
      this.capturedEvents = Array.isArray(parsed.traceEvents) ? parsed.traceEvents : [];
    } catch {
      this.capturedEvents = [];
    }
    return buf;
  }

  analyze(metric: InsightMetric): InsightResult {
    if (this.capturedEvents === null) {
      throw new BrowserError(
        "no_trace_running",
        "no captured trace to analyze",
        "run browser_performance_start_trace then browser_performance_stop_trace first",
      );
    }
    const events = this.capturedEvents;
    switch (metric) {
      case "TTFB":
        return ttfbMetric(events);
      case "FCP":
        return fcpMetric(events);
      case "LCP":
        return lcpMetric(events);
      case "INP":
        return inpMetric(events);
      case "CLS":
        return clsMetric(events);
    }
  }

  get isRunning(): boolean {
    return this.running;
  }

  get buffer(): Buffer | null {
    return this.capturedBuffer;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function asNumber(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function eventFrame(e: TraceEvent): string | undefined {
  return asString(e.args?.frame) ?? asString(e.args?.data?.frame);
}

function eventNavigationId(e: TraceEvent): string | undefined {
  return asString(e.args?.data?.navigationId);
}

function isExplicitlyNonMainFrame(data: Record<string, unknown> | undefined): boolean {
  if (!data) return false;
  if (data.isMainFrame === false) return true;
  if (data.is_main_frame === false) return true;
  if (data.isOutermostMainFrame === false) return true;
  if (data.isLoadingMainFrame === false) return true;
  return false;
}

/** Collect all main-frame navigationStart events sorted by timestamp ascending. */
function collectNavStarts(events: TraceEvent[]): NavStart[] {
  const starts: NavStart[] = [];
  for (const e of events) {
    if (e.name !== "navigationStart") continue;
    const ts = asNumber(e.ts);
    if (ts === undefined) continue;
    if (isExplicitlyNonMainFrame(e.args?.data)) continue;
    starts.push({
      ts,
      navigationId: eventNavigationId(e),
      frame: eventFrame(e),
    });
  }
  starts.sort((a, b) => a.ts - b.ts);
  return starts;
}

/**
 * Find the matching navigationStart for an event at `ts`.
 * Priority: exact navigationId match -> latest matching frame with nav.ts <= ts ->
 * latest navigationStart with nav.ts <= ts (when frame isn't specified on navStarts).
 */
function matchNavStart(
  navStarts: NavStart[],
  ts: number,
  navigationId?: string,
  frame?: string,
): NavStart | null {
  if (navStarts.length === 0) return null;

  if (navigationId !== undefined) {
    let matched: NavStart | null = null;
    for (const n of navStarts) {
      if (n.navigationId === navigationId && n.ts <= ts) {
        matched = n;
      }
    }
    return matched;
  }

  if (frame !== undefined) {
    let frameMatch: NavStart | null = null;
    for (const n of navStarts) {
      if (n.frame === frame && n.ts <= ts) {
        frameMatch = n;
      }
    }
    if (frameMatch !== null) return frameMatch;
    // If navigationStart events carry frames and none matched this frame, don't mismatch.
    if (navStarts.some((n) => n.frame !== undefined)) return null;
  }

  let latest: NavStart | null = null;
  for (const n of navStarts) {
    if (n.ts <= ts) latest = n;
  }
  return latest;
}

function isDocumentMime(mime: string | undefined): boolean {
  if (!mime) return false;
  const lower = mime.toLowerCase().split(";")[0]?.trim() ?? "";
  return lower === "text/html" || lower === "application/xhtml+xml";
}

// ---------------------------------------------------------------------------
// TTFB: first document response relative to matching navigationStart
// ---------------------------------------------------------------------------

function ttfbMetric(events: TraceEvent[]): InsightResult {
  const navStarts = collectNavStarts(events);
  if (navStarts.length === 0) {
    return { metric: "TTFB", found: false, detail: "navigationStart not found in trace" };
  }

  const sendByRequestId = new Map<
    string,
    { resourceType?: string; frame?: string; navigationId?: string }
  >();
  for (const e of events) {
    if (e.name !== "ResourceSendRequest") continue;
    const data = e.args?.data;
    const requestId = asString(data?.requestId);
    if (!requestId) continue;
    sendByRequestId.set(requestId, {
      resourceType: asString(data?.resourceType),
      frame: eventFrame(e),
      navigationId: eventNavigationId(e),
    });
  }

  let best: { ts: number; navStart: NavStart } | null = null;

  for (const e of events) {
    if (e.name !== "ResourceReceiveResponse" && e.name !== "receivedFirstByte") continue;
    const ts = asNumber(e.ts);
    if (ts === undefined) continue;
    const data = e.args?.data;
    if (isExplicitlyNonMainFrame(data)) continue;

    const requestId = asString(data?.requestId);
    const sendInfo = requestId ? sendByRequestId.get(requestId) : undefined;
    const resourceType = asString(data?.resourceType) ?? sendInfo?.resourceType;
    const mimeType = asString(data?.mimeType);

    let isDocument: boolean;
    if (resourceType !== undefined) {
      isDocument = resourceType.toLowerCase() === "document";
    } else if (e.name === "receivedFirstByte") {
      isDocument = true;
    } else {
      isDocument = isDocumentMime(mimeType);
    }
    if (!isDocument) continue;

    const explicitNavId = eventNavigationId(e) ?? sendInfo?.navigationId;
    const navId =
      explicitNavId ??
      (requestId && navStarts.some((n) => n.navigationId === requestId) ? requestId : undefined);
    const frame = eventFrame(e) ?? sendInfo?.frame;
    const navStart = matchNavStart(navStarts, ts, navId, frame);
    if (navStart === null) continue;

    if (best === null || ts < best.ts) {
      best = { ts, navStart };
    }
  }

  if (best === null) {
    return { metric: "TTFB", found: false, detail: "first document response not found in trace" };
  }

  const valueMs = Math.max(0, Math.round((best.ts - best.navStart.ts) / 1000));
  return {
    metric: "TTFB",
    valueMs,
    found: true,
    detail: "time-to-first-byte (first document response from navigationStart)",
  };
}

// ---------------------------------------------------------------------------
// FCP: first contentful paint relative to matching navigationStart
// ---------------------------------------------------------------------------

function fcpMetric(events: TraceEvent[]): InsightResult {
  const navStarts = collectNavStarts(events);
  if (navStarts.length === 0) {
    return { metric: "FCP", found: false, detail: "navigationStart not found in trace" };
  }

  let best: { ts: number; navStart: NavStart } | null = null;

  for (const e of events) {
    if (e.name !== "firstContentfulPaint" && e.name !== "FirstContentfulPaint") continue;
    const ts = asNumber(e.ts);
    if (ts === undefined) continue;
    if (isExplicitlyNonMainFrame(e.args?.data)) continue;

    const navStart = matchNavStart(navStarts, ts, eventNavigationId(e), eventFrame(e));
    if (navStart === null) continue;

    if (best === null || ts < best.ts) {
      best = { ts, navStart };
    }
  }

  if (best === null) {
    return { metric: "FCP", found: false, detail: "first-contentful-paint not found in trace" };
  }

  const valueMs = Math.max(0, Math.round((best.ts - best.navStart.ts) / 1000));
  return {
    metric: "FCP",
    valueMs,
    found: true,
    detail: "first-contentful-paint (from navigationStart)",
  };
}

// ---------------------------------------------------------------------------
// LCP: final eligible LCP candidate relative to matching navigationStart
// ---------------------------------------------------------------------------

function lcpMetric(events: TraceEvent[]): InsightResult {
  const navStarts = collectNavStarts(events);
  if (navStarts.length === 0) {
    return { metric: "LCP", found: false, detail: "navigationStart not found in trace" };
  }

  let best: { ts: number; candidateIndex: number; navStart: NavStart } | null = null;

  for (const e of events) {
    if (
      e.name !== "largestContentfulPaint::Candidate" &&
      e.name !== "LargestContentfulPaint::Candidate"
    ) {
      continue;
    }
    const ts = asNumber(e.ts);
    if (ts === undefined) continue;
    const data = e.args?.data;
    if (isExplicitlyNonMainFrame(data)) continue;
    if (data?.eligible === false) continue;
    const size = asNumber(data?.size);
    if (size !== undefined && size <= 0) continue;

    const navStart = matchNavStart(navStarts, ts, eventNavigationId(e), eventFrame(e));
    if (navStart === null) continue;

    const candidateIndex = asNumber(data?.candidateIndex) ?? -1;
    if (
      best === null ||
      ts > best.ts ||
      (ts === best.ts && candidateIndex > best.candidateIndex)
    ) {
      best = { ts, candidateIndex, navStart };
    }
  }

  if (best === null) {
    return { metric: "LCP", found: false, detail: "largest-contentful-paint candidate not found in trace" };
  }

  const valueMs = Math.max(0, Math.round((best.ts - best.navStart.ts) / 1000));
  return {
    metric: "LCP",
    valueMs,
    found: true,
    detail: "largest-contentful-paint (final eligible candidate from navigationStart)",
  };
}

// ---------------------------------------------------------------------------
// INP: interaction duration in milliseconds (never event timestamp)
// ---------------------------------------------------------------------------

function asyncEventKey(e: TraceEvent): string | undefined {
  if (typeof e.id === "string" || typeof e.id === "number") return String(e.id);
  if (e.id2?.local) return `local:${e.id2.local}`;
  if (e.id2?.global) return `global:${e.id2.global}`;
  return undefined;
}

function inpMetric(events: TraceEvent[]): InsightResult {
  const durationsMs: number[] = [];
  const interactionMaxMs = new Map<number, number>();
  const asyncBegins = new Map<string, number>();

  for (const e of events) {
    if (e.name !== "EventTiming" && e.name !== "InteractionToNextPaint") continue;
    const data = e.args?.data;

    // Non-interaction EventTiming entries carry interactionId === 0.
    const interactionId = asNumber(data?.interactionId);
    if (interactionId === 0) continue;

    // Prefer explicit duration in ms from args.data, then trace event dur (µs).
    let durMs = asNumber(data?.duration) ?? asNumber(data?.durationMs);
    if (durMs === undefined) {
      const durUs = asNumber(e.dur);
      if (durUs !== undefined && durUs >= 0) {
        durMs = durUs / 1000;
      }
    }

    // Fallback for paired nestable async begin/end events (ph: "b" / "e") without duration field.
    if (durMs === undefined) {
      const key = asyncEventKey(e);
      const ts = asNumber(e.ts);
      if (key !== undefined && ts !== undefined) {
        if (e.ph === "b" || e.ph === "S") {
          asyncBegins.set(key, ts);
          continue;
        }
        if (e.ph === "e" || e.ph === "F") {
          const startTs = asyncBegins.get(key);
          if (startTs !== undefined && ts >= startTs) {
            asyncBegins.delete(key);
            durMs = (ts - startTs) / 1000;
          }
        }
      }
    }

    if (durMs === undefined || durMs < 0) continue;

    if (interactionId !== undefined) {
      const prev = interactionMaxMs.get(interactionId);
      if (prev === undefined || durMs > prev) {
        interactionMaxMs.set(interactionId, durMs);
      }
    } else {
      durationsMs.push(durMs);
    }
  }

  for (const d of interactionMaxMs.values()) {
    durationsMs.push(d);
  }

  if (durationsMs.length === 0) {
    return {
      metric: "INP",
      found: false,
      detail: "no interaction duration events found in trace",
    };
  }

  // Per INP spec: p98 (skip 1 worst interaction per 50 interactions; max for <50).
  durationsMs.sort((a, b) => b - a);
  const idx = Math.min(durationsMs.length - 1, Math.floor(durationsMs.length / 50));
  const valueMs = Math.max(0, Math.round(durationsMs[idx]!));
  return {
    metric: "INP",
    valueMs,
    found: true,
    detail: "interaction-to-next-paint (interaction duration)",
  };
}

// ---------------------------------------------------------------------------
// CLS: highest-scoring session window (<1s gap, <5s total), excluding recent input
// ---------------------------------------------------------------------------

function clsMetric(events: TraceEvent[]): InsightResult {
  const shifts: { ts: number; score: number }[] = [];
  let sawLayoutShift = false;

  for (const e of events) {
    if (e.name !== "LayoutShift" && e.name !== "layoutShift") continue;
    const data = e.args?.data;
    // Per https://web.dev/articles/cls, CLS includes iframe layout shifts weighted
    // by the fraction of the main viewport the iframe occupies. Chrome trace events
    // report this in `weighted_score_delta` (falling back to `score` when absent).
    const score =
      asNumber(data?.weighted_score_delta) ??
      asNumber(data?.weightedScoreDelta) ??
      asNumber(data?.score);
    if (score === undefined || score < 0) continue;

    sawLayoutShift = true;

    if (data?.had_recent_input === true || data?.hadRecentInput === true) {
      continue;
    }

    // Zero-score shifts (e.g. off-screen iframes with weighted_score_delta=0)
    // do not contribute to or extend a session window.
    if (score === 0) continue;

    const ts = asNumber(e.ts);
    if (ts === undefined) continue;
    shifts.push({ ts, score });
  }

  if (!sawLayoutShift) {
    return { metric: "CLS", found: false, detail: "no layout-shift events in trace" };
  }

  if (shifts.length === 0) {
    return {
      metric: "CLS",
      value: 0,
      found: true,
      detail: "cumulative-layout-shift (max session window; all shifts had recent input)",
    };
  }

  shifts.sort((a, b) => a.ts - b.ts);

  let maxWindowScore = 0;
  let windowStart = shifts[0]!.ts;
  let prevTs = shifts[0]!.ts;
  let windowScore = shifts[0]!.score;
  maxWindowScore = windowScore;

  for (let i = 1; i < shifts.length; i++) {
    const s = shifts[i]!;
    const withinGap = s.ts - prevTs < CLS_GAP_US;
    const withinWindow = s.ts - windowStart < CLS_WINDOW_US;
    if (withinGap && withinWindow) {
      windowScore += s.score;
      prevTs = s.ts;
    } else {
      windowStart = s.ts;
      prevTs = s.ts;
      windowScore = s.score;
    }
    if (windowScore > maxWindowScore) {
      maxWindowScore = windowScore;
    }
  }

  return {
    metric: "CLS",
    value: Math.round(maxWindowScore * 10000) / 10000,
    found: true,
    detail: "cumulative-layout-shift (max session window)",
  };
}
