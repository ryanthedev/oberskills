/**
 * Browser lifecycle — a launched Chrome must not outlive its use. Drives the real
 * PuppeteerConnectionManager through an injected fake driver (no Chrome), so the
 * close-vs-detach policy under test is the production one.
 */
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, test } from "bun:test";
import type { Browser } from "puppeteer-core";
import { PuppeteerConnectionManager, type PuppeteerDriver } from "../src/adapters/puppeteer/connection.ts";
import { resetSession, setPort } from "../src/core/session.ts";
import { clearIdleClosed, IdleReaper, installShutdown } from "../src/lib/lifecycle.ts";
import * as connect from "../src/tools/connect.ts";
import * as navigate from "../src/tools/navigate.ts";

type FakeBrowser = { kind: "launched" | "attached"; closed: boolean; detached: boolean };

/** A driver whose launch()/connect() hand out fake Browsers that record close vs detach. */
function fakeDriver(): { driver: PuppeteerDriver; browsers: FakeBrowser[] } {
  const browsers: FakeBrowser[] = [];
  const make = (kind: FakeBrowser["kind"]): Browser => {
    const rec: FakeBrowser = { kind, closed: false, detached: false };
    browsers.push(rec);
    const fake = {
      get connected() {
        return !rec.closed && !rec.detached;
      },
      wsEndpoint: () => `ws://127.0.0.1:9222/devtools/browser/${browsers.length}`,
      pages: async () => [],
      close: async () => {
        rec.closed = true;
      },
      disconnect: async () => {
        rec.detached = true;
      },
      process: () => null,
    };
    return fake as unknown as Browser;
  };
  return {
    browsers,
    driver: { launch: async () => make("launched"), connect: async () => make("attached") },
  };
}

const ATTACH = { mode: "attach" as const, browser_url: "http://127.0.0.1:9222", headless: true };
const LAUNCH = { mode: "launch" as const, headless: true };

describe("browser lifecycle", () => {
  afterEach(() => {
    resetSession();
    clearIdleClosed();
  });

  test("stdin EOF closes the launched Chrome and exits", async () => {
    const { driver, browsers } = fakeDriver();
    const mgr = new PuppeteerConnectionManager(driver);
    await mgr.connect({ mode: "launch" });
    const stdin = new EventEmitter();
    const exits: number[] = [];
    const shutdown = installShutdown({ port: () => mgr, stdin, signals: new EventEmitter(), exit: (c) => exits.push(c) });

    stdin.emit("end");
    await shutdown("wait for the in-flight shutdown");

    expect(browsers[0]).toMatchObject({ kind: "launched", closed: true });
    expect(exits).toEqual([0]);
  });

  test("an attached Chrome is never closed — shutdown and idle only detach or skip it", async () => {
    const { driver, browsers } = fakeDriver();
    const mgr = new PuppeteerConnectionManager(driver);
    await mgr.connect({ mode: "attach", browserURL: "http://127.0.0.1:9222" });

    expect(await mgr.closeIfLaunched()).toBe(false);
    expect(browsers[0]).toMatchObject({ closed: false, detached: false });

    const signals = new EventEmitter();
    const shutdown = installShutdown({ port: () => mgr, stdin: new EventEmitter(), signals, exit: () => {} });
    signals.emit("SIGTERM");
    await shutdown("wait");
    expect(browsers[0]).toMatchObject({ closed: false, detached: true });
  });

  test("idle timeout closes the launched Chrome; the next tool says to reconnect", async () => {
    const { driver, browsers } = fakeDriver();
    const mgr = new PuppeteerConnectionManager(driver);
    setPort(mgr);
    const reaper = new IdleReaper(() => mgr, 20);

    await reaper.track(() => connect.handler(LAUNCH));
    expect(browsers[0]?.closed).toBe(false);
    await Bun.sleep(60);
    expect(browsers[0]?.closed).toBe(true);

    const r = await reaper.track(() => navigate.handler({ url: "https://example.com", allow_internal: false }));
    reaper.stop();
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.code).toBe("browser_idle_closed");
  });

  test("a second connect never orphans the first launched Chrome", async () => {
    const { driver, browsers } = fakeDriver();
    const mgr = new PuppeteerConnectionManager(driver);
    setPort(mgr);

    await connect.handler(LAUNCH);
    // Launch while our own Chrome is alive reuses it — no second process.
    const again = await connect.handler(LAUNCH);
    expect(again.structuredContent?.reused).toBe(true);
    expect(browsers).toHaveLength(1);

    // Attach after launch must close the launched Chrome, not drop the handle.
    await connect.handler(ATTACH);
    expect(browsers[0]).toMatchObject({ kind: "launched", closed: true });

    // Launch after attach spawns our own Chrome and only detaches the user's.
    const relaunch = await connect.handler(LAUNCH);
    expect(relaunch.structuredContent?.reused).toBe(false);
    expect(browsers[1]).toMatchObject({ kind: "attached", closed: false, detached: true });
    expect(browsers[2]).toMatchObject({ kind: "launched", closed: false });
  });
});
