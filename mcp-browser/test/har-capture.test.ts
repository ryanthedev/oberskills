/**
 * NetworkLifecycle / HAR capture unit tests (no Chrome, strict types without unsafe casts).
 * Verifies:
 *  - Eager capture on first bind without prior setRoutes or exportHar
 *  - Rebinding on active-page switch removes old listeners (no duplicate listeners, no cross-tab traffic)
 *  - Concurrent bind() calls are serialized and leave zero orphan or duplicate listeners
 *  - Armed browser_route rules survive tab switches and are cleared by clearRoutes() and disable()
 *  - disable() tears down listeners (no cross-session traffic)
 */
import { EventEmitter } from "node:events";
import { describe, expect, test } from "bun:test";
import {
  NetworkLifecycle,
  type CapturedHttpRequest,
  type CapturedHttpResponse,
  type NetworkPage,
} from "../src/adapters/puppeteer/network.ts";

class FakeNetworkPage extends EventEmitter implements NetworkPage {
  interceptionEnabled = false;
  interceptionDelayMs = 0;
  abortedUrls: string[] = [];
  continuedUrls: string[] = [];

  async setRequestInterception(enabled: boolean): Promise<void> {
    if (this.interceptionDelayMs > 0) {
      await new Promise<void>((r) => setTimeout(r, this.interceptionDelayMs));
    }
    this.interceptionEnabled = enabled;
  }

  async simulateNavigation(url: string): Promise<void> {
    const req: CapturedHttpRequest = {
      method: () => "GET",
      url: () => url,
      headers: () => ({ accept: "text/html" }),
      postData: () => undefined,
      continue: async () => {
        this.continuedUrls.push(url);
      },
      abort: async () => {
        this.abortedUrls.push(url);
      },
      respond: async () => {},
    };
    const res: CapturedHttpResponse = {
      request: () => req,
      status: () => 200,
      statusText: () => "OK",
      headers: () => ({ "content-type": "text/html" }),
      buffer: async () => Buffer.from("<html>ok</html>"),
    };
    this.emit("request", req);
    this.emit("response", res);
    // Allow microtask queue for async applyRules / response handler
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe("NetworkLifecycle eager HAR capture, concurrency, and route preservation", () => {
  test("captures first navigation immediately after bind without duplicate listeners on re-bind", async () => {
    const lifecycle = new NetworkLifecycle();
    const page = new FakeNetworkPage();

    const ctrl = await lifecycle.bind(page);
    expect(page.listenerCount("request")).toBe(1);

    await page.simulateNavigation("https://example.test/first");
    const entries = ctrl.exportEntries();
    expect(entries.length).toBe(1);
    expect(entries[0]?.request.url).toBe("https://example.test/first");

    // Re-binding the same page is idempotent and must not attach duplicate listeners
    const ctrl2 = await lifecycle.bind(page);
    expect(ctrl2).toBe(ctrl);
    expect(page.listenerCount("request")).toBe(1);

    await lifecycle.disable();
    expect(page.listenerCount("request")).toBe(0);
  });

  test("rebinding to a new tab detaches old listeners and isolates HAR traffic per active tab", async () => {
    const lifecycle = new NetworkLifecycle();
    const tab1 = new FakeNetworkPage();
    const tab2 = new FakeNetworkPage();

    await lifecycle.bind(tab1);
    await tab1.simulateNavigation("https://example.test/tab1-before");

    const ctrl2 = await lifecycle.bind(tab2);
    expect(tab1.listenerCount("request")).toBe(0);
    expect(tab2.listenerCount("request")).toBe(1);

    await tab2.simulateNavigation("https://example.test/tab2");
    expect(ctrl2.exportEntries().map((e) => e.request.url)).toEqual(["https://example.test/tab2"]);

    // Switching back to tab1 rebinds cleanly with no stale entries from tab2
    const ctrl1Again = await lifecycle.bind(tab1);
    expect(tab1.listenerCount("request")).toBe(1);
    expect(tab2.listenerCount("request")).toBe(0);
    await tab1.simulateNavigation("https://example.test/tab1-after");
    expect(ctrl1Again.exportEntries().map((e) => e.request.url)).toEqual(["https://example.test/tab1-after"]);

    await lifecycle.disable();
    expect(tab1.listenerCount("request")).toBe(0);
  });

  test("concurrent rebinding serializes cleanly and leaves zero orphan or duplicate listeners", async () => {
    const lifecycle = new NetworkLifecycle();
    const tab1 = new FakeNetworkPage();
    const tab2 = new FakeNetworkPage();
    const tab3 = new FakeNetworkPage();
    tab1.interceptionDelayMs = 15;
    tab2.interceptionDelayMs = 15;

    await lifecycle.setRoutes(tab1, [{ urlPattern: "*blocked*", action: "block" }]);

    // Fire concurrent binds across tabs while disable/setRequestInterception awaits
    const [cA, cB, cC] = await Promise.all([
      lifecycle.bind(tab2),
      lifecycle.bind(tab3),
      lifecycle.bind(tab3),
    ]);

    expect(cB).toBe(cC);
    expect(cA).not.toBe(cB);
    expect(tab1.listenerCount("request")).toBe(0);
    expect(tab2.listenerCount("request")).toBe(0);
    expect(tab3.listenerCount("request")).toBe(1);
    expect(tab1.interceptionEnabled).toBe(false);
    expect(tab2.interceptionEnabled).toBe(false);
    expect(tab3.interceptionEnabled).toBe(true);

    await lifecycle.disable();
    expect(tab3.listenerCount("request")).toBe(0);
    expect(tab3.interceptionEnabled).toBe(false);
  });

  test("armed browser_route rules survive tab switches and are cleared by clearRoutes and disable", async () => {
    const lifecycle = new NetworkLifecycle();
    const tab1 = new FakeNetworkPage();
    const tab2 = new FakeNetworkPage();
    const tab3 = new FakeNetworkPage();

    await lifecycle.bind(tab1);
    await lifecycle.setRoutes(tab1, [{ urlPattern: "*ads*", action: "block" }]);
    expect(tab1.interceptionEnabled).toBe(true);

    // Switch to tab2: interception is moved from tab1 to tab2 with the same rule
    await lifecycle.bind(tab2);
    expect(tab1.interceptionEnabled).toBe(false);
    expect(tab2.interceptionEnabled).toBe(true);
    await tab2.simulateNavigation("https://example.test/ads/banner.js");
    await tab2.simulateNavigation("https://example.test/app.js");
    expect(tab2.abortedUrls).toEqual(["https://example.test/ads/banner.js"]);
    expect(tab2.continuedUrls).toEqual(["https://example.test/app.js"]);

    // clearRoutes disarms tab2 and prevents tab3 from re-arming
    await lifecycle.clearRoutes();
    expect(tab2.interceptionEnabled).toBe(false);
    await lifecycle.bind(tab3);
    expect(tab3.interceptionEnabled).toBe(false);

    // Re-arm on tab3, then disable (disconnect) -> fresh session has no routes
    await lifecycle.setRoutes(tab3, [{ urlPattern: "*", action: "block" }]);
    expect(tab3.interceptionEnabled).toBe(true);
    await lifecycle.disable();
    expect(tab3.interceptionEnabled).toBe(false);
    expect(tab3.listenerCount("request")).toBe(0);

    const freshTab = new FakeNetworkPage();
    await lifecycle.bind(freshTab);
    expect(freshTab.interceptionEnabled).toBe(false);
    await lifecycle.disable();
  });
});
