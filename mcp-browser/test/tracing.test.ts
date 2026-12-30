/**
 * TraceController Core Web Vitals numerical regressions (no Chrome required).
 *
 * Covers:
 *  - Trace events offset from navigationStart (never from first trace event)
 *  - Multiple document and subresource responses (TTFB uses first document response)
 *  - Multiple paint candidates (FCP = first contentful paint; LCP = final eligible candidate)
 *  - Interaction timestamps distinct from durations (INP uses duration, not timestamp)
 *  - Separate CLS session windows (<1s gap, <5s window), excluding recent input
 *  - Missing timing evidence returns found=false
 */
import { describe, expect, test } from "bun:test";
import { TraceController, type TraceablePage } from "../src/adapters/puppeteer/tracing.ts";

type FakeTraceEvent = Record<string, unknown>;

async function traceWith(traceEvents: FakeTraceEvent[]): Promise<TraceController> {
  const payload = Buffer.from(JSON.stringify({ traceEvents }));
  const fakePage: TraceablePage = {
    tracing: {
      start: async () => {},
      stop: async () => payload,
    },
  };
  const ctrl = new TraceController(fakePage);
  await ctrl.start(false);
  await ctrl.stop();
  return ctrl;
}

describe("TraceController — TTFB, FCP, LCP relative to navigationStart", () => {
  test("computes TTFB, FCP, and LCP from matching navigationStart even when trace starts much earlier", async () => {
    const ctrl = await traceWith([
      // Trace starts 10 seconds before navigationStart (must NOT be used as origin)
      { name: "TracingStartedInBrowser", ts: 1_000_000 },
      { name: "RunTask", ts: 5_000_000 },

      // Navigation begins at 11_000_000 µs (11s)
      {
        name: "navigationStart",
        ts: 11_000_000,
        args: { frame: "MAIN", data: { navigationId: "nav-1", isLoadingMainFrame: true } },
      },

      // Main document request + response at +125ms
      {
        name: "ResourceSendRequest",
        ts: 11_005_000,
        args: { frame: "MAIN", data: { requestId: "req-doc", resourceType: "Document", url: "https://example.com/" } },
      },
      {
        name: "ResourceReceiveResponse",
        ts: 11_125_000,
        args: { frame: "MAIN", data: { requestId: "req-doc", mimeType: "text/html", statusCode: 200 } },
      },

      // FCP at +340ms
      {
        name: "firstContentfulPaint",
        ts: 11_340_000,
        args: { frame: "MAIN", data: { navigationId: "nav-1" } },
      },

      // LCP candidate at +780ms
      {
        name: "largestContentfulPaint::Candidate",
        ts: 11_780_000,
        args: { frame: "MAIN", data: { navigationId: "nav-1", size: 42000, candidateIndex: 1, isMainFrame: true } },
      },
    ]);

    const ttfb = ctrl.analyze("TTFB");
    expect(ttfb.found).toBe(true);
    expect(ttfb.valueMs).toBe(125);
    expect(ttfb.detail.length).toBeGreaterThan(0);

    const fcp = ctrl.analyze("FCP");
    expect(fcp.found).toBe(true);
    expect(fcp.valueMs).toBe(340);

    const lcp = ctrl.analyze("LCP");
    expect(lcp.found).toBe(true);
    expect(lcp.valueMs).toBe(780);
  });

  test("TTFB uses first document response, ignoring earlier/later subresources and later document responses", async () => {
    const ctrl = await traceWith([
      { name: "TracingStartedInBrowser", ts: 100_000 },
      {
        name: "navigationStart",
        ts: 2_000_000,
        args: { frame: "MAIN", data: { navigationId: "nav-1" } },
      },
      // Subresource response arrives BEFORE document response (e.g., cached or preloaded script)
      {
        name: "ResourceSendRequest",
        ts: 2_001_000,
        args: { frame: "MAIN", data: { requestId: "req-js", resourceType: "Script" } },
      },
      {
        name: "ResourceReceiveResponse",
        ts: 2_020_000,
        args: { frame: "MAIN", data: { requestId: "req-js", mimeType: "application/javascript" } },
      },
      // First document response at +180ms
      {
        name: "ResourceSendRequest",
        ts: 2_002_000,
        args: { frame: "MAIN", data: { requestId: "req-doc-1", resourceType: "Document" } },
      },
      {
        name: "ResourceReceiveResponse",
        ts: 2_180_000,
        args: { frame: "MAIN", data: { requestId: "req-doc-1", mimeType: "text/html" } },
      },
      // Second subresource (image) at +250ms
      {
        name: "ResourceSendRequest",
        ts: 2_200_000,
        args: { frame: "MAIN", data: { requestId: "req-img", resourceType: "Image" } },
      },
      {
        name: "ResourceReceiveResponse",
        ts: 2_250_000,
        args: { frame: "MAIN", data: { requestId: "req-img", mimeType: "image/png" } },
      },
      // Second document response (e.g., iframe or later reload) at +600ms
      {
        name: "ResourceSendRequest",
        ts: 2_500_000,
        args: { frame: "MAIN", data: { requestId: "req-doc-2", resourceType: "Document" } },
      },
      {
        name: "ResourceReceiveResponse",
        ts: 2_600_000,
        args: { frame: "MAIN", data: { requestId: "req-doc-2", mimeType: "text/html" } },
      },
    ]);

    const ttfb = ctrl.analyze("TTFB");
    expect(ttfb.found).toBe(true);
    expect(ttfb.valueMs).toBe(180);
  });

  test("FCP uses first contentful paint and LCP uses final eligible candidate", async () => {
    const ctrl = await traceWith([
      {
        name: "navigationStart",
        ts: 5_000_000,
        args: { frame: "MAIN", data: { navigationId: "nav-a" } },
      },
      // Multiple FCP events: must use first (+210ms), not later (+490ms)
      {
        name: "firstContentfulPaint",
        ts: 5_210_000,
        args: { frame: "MAIN", data: { navigationId: "nav-a" } },
      },
      {
        name: "firstContentfulPaint",
        ts: 5_490_000,
        args: { frame: "MAIN", data: { navigationId: "nav-a" } },
      },
      // Multiple LCP candidates: candidate 1 (+400ms), candidate 2 (+920ms, final eligible),
      // then ineligible candidates (non-main-frame at +1200ms, zero-size at +1500ms)
      {
        name: "largestContentfulPaint::Candidate",
        ts: 5_400_000,
        args: { frame: "MAIN", data: { navigationId: "nav-a", size: 5000, candidateIndex: 1, isMainFrame: true } },
      },
      {
        name: "largestContentfulPaint::Candidate",
        ts: 5_920_000,
        args: { frame: "MAIN", data: { navigationId: "nav-a", size: 25000, candidateIndex: 2, isMainFrame: true } },
      },
      {
        name: "largestContentfulPaint::Candidate",
        ts: 6_200_000,
        args: { frame: "SUB", data: { navigationId: "nav-a", size: 99000, candidateIndex: 3, isMainFrame: false } },
      },
      {
        name: "largestContentfulPaint::Candidate",
        ts: 6_500_000,
        args: { frame: "MAIN", data: { navigationId: "nav-a", size: 0, candidateIndex: 4, isMainFrame: true } },
      },
    ]);

    expect(ctrl.analyze("FCP")).toMatchObject({ found: true, valueMs: 210 });
    expect(ctrl.analyze("LCP")).toMatchObject({ found: true, valueMs: 920 });
  });

  test("returns found=false when required timing evidence (navigationStart or metric event) is absent", async () => {
    // Missing navigationStart
    const noNav = await traceWith([
      { name: "ResourceReceiveResponse", ts: 2_000_000, args: { data: { resourceType: "Document", mimeType: "text/html" } } },
      { name: "firstContentfulPaint", ts: 2_100_000 },
      { name: "largestContentfulPaint::Candidate", ts: 2_300_000, args: { data: { size: 1000 } } },
    ]);
    expect(noNav.analyze("TTFB").found).toBe(false);
    expect(noNav.analyze("TTFB").valueMs).toBeUndefined();
    expect(noNav.analyze("FCP").found).toBe(false);
    expect(noNav.analyze("LCP").found).toBe(false);

    // navigationStart present, but only subresource responses and no paint events
    const noMetrics = await traceWith([
      { name: "navigationStart", ts: 1_000_000 },
      { name: "ResourceReceiveResponse", ts: 1_050_000, args: { data: { resourceType: "Script", mimeType: "application/javascript" } } },
    ]);
    expect(noMetrics.analyze("TTFB").found).toBe(false);
    expect(noMetrics.analyze("FCP").found).toBe(false);
    expect(noMetrics.analyze("LCP").found).toBe(false);
  });
});

describe("TraceController — INP from interaction durations", () => {
  test("measures INP from interaction durations in ms, independent of event timestamps", async () => {
    const ctrl = await traceWith([
      { name: "TracingStartedInBrowser", ts: 1_000_000 },
      // Event happens 20 seconds into trace, but its interaction duration is 48ms
      {
        name: "EventTiming",
        ph: "b",
        ts: 21_000_000,
        args: { data: { interactionId: 101, duration: 48, type: "click" } },
      },
      // Event happens 50 seconds into trace, duration is 136ms (worst interaction)
      {
        name: "EventTiming",
        ph: "b",
        ts: 51_000_000,
        args: { data: { interactionId: 102, duration: 136, type: "keydown" } },
      },
      // Non-interaction hover/mousemove with interactionId=0 and huge duration must be ignored
      {
        name: "EventTiming",
        ph: "b",
        ts: 52_000_000,
        args: { data: { interactionId: 0, duration: 999, type: "mouseover" } },
      },
    ]);

    const inp = ctrl.analyze("INP");
    expect(inp.found).toBe(true);
    expect(inp.valueMs).toBe(136);
  });

  test("supports trace dur (microseconds) when args.data.duration is absent", async () => {
    const ctrl = await traceWith([
      { name: "TracingStartedInBrowser", ts: 100_000 },
      { name: "EventTiming", ph: "X", ts: 15_000_000, dur: 72_000, args: { data: { interactionId: 5 } } },
      { name: "EventTiming", ph: "X", ts: 25_000_000, dur: 215_000, args: { data: { interactionId: 6 } } },
    ]);

    const inp = ctrl.analyze("INP");
    expect(inp.found).toBe(true);
    expect(inp.valueMs).toBe(215);
  });

  test("returns found=false when EventTiming events lack duration evidence", async () => {
    const ctrl = await traceWith([
      { name: "TracingStartedInBrowser", ts: 1_000_000 },
      { name: "EventTiming", ph: "i", ts: 9_000_000, args: { data: { interactionId: 1 } } },
    ]);

    const inp = ctrl.analyze("INP");
    expect(inp.found).toBe(false);
    expect(inp.valueMs).toBeUndefined();
  });
});

describe("TraceController — CLS session windows", () => {
  test("computes highest-scoring session window (<1s gap, <5s total) and excludes recent input", async () => {
    const ctrl = await traceWith([
      // Window 1: two shifts 400ms apart -> 0.05 + 0.06 = 0.11
      { name: "LayoutShift", ts: 1_000_000, args: { data: { score: 0.05, had_recent_input: false, is_main_frame: true } } },
      { name: "LayoutShift", ts: 1_400_000, args: { data: { score: 0.06, had_recent_input: false, is_main_frame: true } } },

      // Excluded shift with recent input (would inflate window 1 if not excluded)
      { name: "LayoutShift", ts: 1_700_000, args: { data: { score: 0.5, had_recent_input: true, is_main_frame: true } } },

      // Gap >= 1s (starts Window 2 at 3.0s): three shifts 500ms apart -> 0.08 + 0.09 + 0.04 = 0.21
      { name: "LayoutShift", ts: 3_000_000, args: { data: { score: 0.08, had_recent_input: false, is_main_frame: true } } },
      { name: "LayoutShift", ts: 3_500_000, args: { data: { score: 0.09, had_recent_input: false, is_main_frame: true } } },
      { name: "LayoutShift", ts: 4_000_000, args: { data: { score: 0.04, had_recent_input: false, is_main_frame: true } } },

      // Gap >= 1s (starts Window 3 at 5.2s): single shift -> 0.12
      { name: "LayoutShift", ts: 5_200_000, args: { data: { score: 0.12, had_recent_input: false, is_main_frame: true } } },
    ]);

    const cls = ctrl.analyze("CLS");
    expect(cls.found).toBe(true);
    // Max window is Window 2 (0.21), NOT raw sum (0.44 or 0.94)
    expect(cls.value).toBe(0.21);
  });

  test("caps a continuous stream of shifts at a 5-second session window", async () => {
    // Shifts every 800ms for 6.4s:
    // Window 1 starts at 0.0s: 0.0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8 -> 7 shifts (< 5.0s from 0.0s) = 7 * 0.02 = 0.14
    // Shift at 5.6s is >= 5.0s from 0.0s -> starts Window 2: 5.6, 6.4 -> 2 shifts = 0.04
    const events: FakeTraceEvent[] = [];
    for (let i = 0; i < 9; i++) {
      events.push({
        name: "LayoutShift",
        ts: 10_000_000 + i * 800_000,
        args: { data: { score: 0.02, had_recent_input: false } },
      });
    }
    const ctrl = await traceWith(events);
    const cls = ctrl.analyze("CLS");
    expect(cls.found).toBe(true);
    expect(cls.value).toBe(0.14);
  });

  test("includes weighted iframe layout shifts and ignores zero-weight offscreen iframe shifts", async () => {
    const ctrl = await traceWith([
      // Main frame shift at 1.0s -> 0.05
      {
        name: "LayoutShift",
        ts: 1_000_000,
        args: { data: { score: 0.05, weighted_score_delta: 0.05, had_recent_input: false, is_main_frame: true } },
      },
      // Iframe shift at 1.4s: unweighted score=0.4, weighted_score_delta=0.1 -> contributes 0.1 to Window 1 (total 0.15)
      {
        name: "LayoutShift",
        ts: 1_400_000,
        args: { data: { score: 0.4, weighted_score_delta: 0.1, had_recent_input: false, is_main_frame: false } },
      },
      // Off-screen iframe shift at 2.1s: weighted_score_delta=0 must NOT bridge the gap to 2.6s
      {
        name: "LayoutShift",
        ts: 2_100_000,
        args: { data: { score: 0.3, weighted_score_delta: 0, had_recent_input: false, is_main_frame: false } },
      },
      // Separate shift at 2.6s (1.2s after 1.4s -> starts Window 2 -> 0.08)
      {
        name: "LayoutShift",
        ts: 2_600_000,
        args: { data: { score: 0.08, weighted_score_delta: 0.08, had_recent_input: false, is_main_frame: true } },
      },
    ]);

    const cls = ctrl.analyze("CLS");
    expect(cls.found).toBe(true);
    // Window 1 = 0.05 + 0.1 = 0.15; Window 2 = 0.08.
    expect(cls.value).toBe(0.15);
  });

  test("returns found=false when no LayoutShift events exist", async () => {
    const ctrl = await traceWith([{ name: "navigationStart", ts: 1_000_000 }]);
    const cls = ctrl.analyze("CLS");
    expect(cls.found).toBe(false);
    expect(cls.value).toBeUndefined();
  });
});
