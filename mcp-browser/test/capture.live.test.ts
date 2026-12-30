/**
 * Live Chrome tests for sequential downloads, PDF persistence, and local-fixture
 * trace analysis + first-navigation HAR capture. Gated behind RUN_LIVE_EVALS=1.
 *
 * Uses a local Bun.serve() HTTP fixture so tests do not depend on external
 * internet access.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { PuppeteerConnectionManager } from "../src/adapters/puppeteer/connection.ts";
import { FsHarWriter } from "../src/adapters/fs/har-writer.ts";

const LIVE = process.env.RUN_LIVE_EVALS === "1";
const d = LIVE ? describe : describe.skip;

const CHROME =
  process.env.BROWSER_MCP_EXECUTABLE_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const cleanupFiles: string[] = [];
const cleanupDirs: string[] = [];

d("live capture & local-fixture checks (real Chrome)", () => {
  const mgr = new PuppeteerConnectionManager();
  let server: ReturnType<typeof Bun.serve> | null = null;
  let baseUrl = "";

  beforeAll(async () => {
    server = Bun.serve({
      port: 0,
      fetch(req) {
        const url = new URL(req.url);
        if (url.pathname === "/download-file") {
          return new Response("hello-from-local-download-fixture\n", {
            headers: {
              "content-type": "text/plain; charset=utf-8",
              "content-disposition": 'attachment; filename="fixture.txt"',
            },
          });
        }
        if (url.pathname === "/page") {
          return new Response(
            `<!doctype html>
<html>
  <head><title>Local Fixture</title></head>
  <body>
    <h1 style="font-size:48px">Local Fixture Heading</h1>
    <p>Paragraph content for FCP/LCP and PDF rendering.</p>
    <a id="dl-link" href="/download-file" download="fixture.txt">Download Fixture</a>
  </body>
</html>`,
            { headers: { "content-type": "text/html; charset=utf-8" } },
          );
        }
        return new Response("not found", { status: 404 });
      },
    });
    baseUrl = `http://127.0.0.1:${server.port}`;
    await mgr.connect({ mode: "launch", executablePath: CHROME, headless: true });
  }, 60_000);

  afterAll(async () => {
    await mgr.disconnect();
    server?.stop(true);
    for (const f of cleanupFiles.splice(0)) rmSync(f, { force: true });
    for (const dir of cleanupDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  test("sequential download via selector trigger completes and returns expected contents", async () => {
    await mgr.navigate(`${baseUrl}/page`);
    const result = await mgr.captureDownload({ target: { selector: "#dl-link" }, timeoutMs: 15_000 });
    expect(existsSync(result.path)).toBe(true);
    cleanupDirs.push(dirname(result.path));
    expect(readFileSync(result.path, "utf8")).toBe("hello-from-local-download-fixture\n");
  }, 60_000);

  test("sequential download via ref trigger completes and returns expected contents", async () => {
    await mgr.navigate(`${baseUrl}/page`);
    const snap = await mgr.snapshot();
    const linkRef = snap.refs[0];
    expect(typeof linkRef).toBe("string");
    const result = await mgr.captureDownload({ target: { ref: linkRef! }, timeoutMs: 15_000 });
    expect(existsSync(result.path)).toBe(true);
    cleanupDirs.push(dirname(result.path));
    expect(readFileSync(result.path, "utf8")).toBe("hello-from-local-download-fixture\n");
  }, 60_000);

  test("PDF export persists bytes with .pdf extension even for small pages", async () => {
    await mgr.navigate(`${baseUrl}/page`);
    const res = await mgr.printPdf({ format: "Letter", printBackground: true, landscape: false });
    expect(res.path.endsWith(".pdf")).toBe(true);
    expect(existsSync(res.path)).toBe(true);
    cleanupFiles.push(res.path);
    const bytes = readFileSync(res.path);
    expect(bytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  }, 60_000);

  test("trace analysis computes TTFB, FCP, and LCP from navigationStart on local fixture", async () => {
    await mgr.startTrace({ screenshots: false });
    await mgr.navigate(`${baseUrl}/page`);
    // Wait for Chrome's compositor to report an LCP candidate (or settle after 1s).
    await mgr.evaluate(`new Promise((resolve) => {
      const done = () => setTimeout(resolve, 50);
      try {
        const po = new PerformanceObserver((list) => {
          if (list.getEntries().length > 0) { po.disconnect(); done(); }
        });
        po.observe({ type: "largest-contentful-paint", buffered: true });
      } catch {
        // fallback below
      }
      setTimeout(resolve, 1000);
    })`);
    const stopped = await mgr.stopTrace();
    expect(stopped.tracePath.endsWith(".json")).toBe(true);
    expect(existsSync(stopped.tracePath)).toBe(true);
    cleanupFiles.push(stopped.tracePath);

    const ttfb = await mgr.analyzeInsight("TTFB");
    const fcp = await mgr.analyzeInsight("FCP");
    const lcp = await mgr.analyzeInsight("LCP");
    expect(ttfb.found).toBe(true);
    expect(typeof ttfb.valueMs).toBe("number");
    expect(fcp.found).toBe(true);
    expect(typeof fcp.valueMs).toBe("number");
    expect(lcp.found).toBe(true);
    expect(typeof lcp.valueMs).toBe("number");
  }, 60_000);

  test("fresh connection first navigation and newTab(url) export nonempty HAR entries", async () => {
    const fresh = new PuppeteerConnectionManager();
    await fresh.connect({ mode: "launch", executablePath: CHROME, headless: true });
    try {
      await fresh.navigate(`${baseUrl}/page`);
      const out1 = await fresh.exportHar(new FsHarWriter());
      cleanupFiles.push(out1.path);
      expect(out1.empty).toBe(false);
      expect(out1.entryCount).toBeGreaterThan(0);
      const har1 = JSON.parse(readFileSync(out1.path, "utf8")) as {
        log: { entries: { request: { url: string } }[] };
      };
      expect(har1.log.entries.some((e) => e.request.url === `${baseUrl}/page`)).toBe(true);

      await fresh.newTab(`${baseUrl}/page?from=newtab`);
      const out2 = await fresh.exportHar(new FsHarWriter());
      cleanupFiles.push(out2.path);
      expect(out2.empty).toBe(false);
      const har2 = JSON.parse(readFileSync(out2.path, "utf8")) as {
        log: { entries: { request: { url: string } }[] };
      };
      expect(har2.log.entries.some((e) => e.request.url === `${baseUrl}/page?from=newtab`)).toBe(true);
    } finally {
      await fresh.disconnect();
    }
  }, 60_000);
});
