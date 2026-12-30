/**
 * Network capture + interception/mocking (ADAPTER-INTERNAL). Puppeteer types live
 * here. Two concerns, kept distinct:
 *  - CAPTURE (observation): a per-page request/response buffer, mapped to core
 *    HarEntry DTOs on export. Captured response bodies are UNTRUSTED external
 *    input — size-capped, content-type carried as data, never executed.
 *  - INTERCEPTION (mutation): a RouteRule[] applied as DATA in a single request
 *    handler (block/abort/stub/modify) — no per-rule callbacks scattered around.
 *
 * Both arm against a puppeteer Page and tear down cleanly: disable() removes the
 * listeners and request interception so nothing leaks into a later session.
 */
import type { HarEntry } from "../../core/har-port.ts";
import type { RouteRule } from "../../core/browser-port.ts";
import { RESPONSE_BODY_MAX_BYTES } from "../../types.ts";

/** Narrow structural subsets of Puppeteer HTTPRequest/HTTPResponse/Page used by NetworkController. */
export type CapturedHttpRequest = {
  method(): string;
  url(): string;
  headers(): Record<string, string>;
  postData(): string | undefined;
  continue(): Promise<void>;
  abort(): Promise<void>;
  respond(response: {
    status?: number;
    contentType?: string;
    headers?: Record<string, string>;
    body?: string;
  }): Promise<void>;
};

export type CapturedHttpResponse = {
  request(): CapturedHttpRequest;
  status(): number;
  statusText(): string;
  headers(): Record<string, string>;
  buffer(): Promise<Buffer>;
};

export type NetworkPageEvents = {
  request: CapturedHttpRequest;
  response: CapturedHttpResponse;
  requestfailed: CapturedHttpRequest;
};

export type NetworkPage = {
  on<K extends keyof NetworkPageEvents>(event: K, listener: (payload: NetworkPageEvents[K]) => void): unknown;
  off<K extends keyof NetworkPageEvents>(event: K, listener: (payload: NetworkPageEvents[K]) => void): unknown;
  setRequestInterception(value: boolean): Promise<void>;
};

type CapturedRequest = {
  method: string;
  url: string;
  requestHeaders: { name: string; value: string }[];
  postData?: string;
  startedDateTime: string;
  status?: number;
  statusText?: string;
  responseHeaders?: { name: string; value: string }[];
  mimeType?: string;
  encodedDataLength?: number;
  failed?: boolean;
};

function toHeaderList(h: Record<string, string> | undefined): { name: string; value: string }[] {
  if (!h) return [];
  return Object.entries(h).map(([name, value]) => ({ name, value: String(value) }));
}

function parseQueryString(url: string): { name: string; value: string }[] {
  try {
    const u = new URL(url);
    return Array.from(u.searchParams.entries()).map(([name, value]) => ({ name, value }));
  } catch {
    return [];
  }
}

/**
 * Manages capture + interception for a single page. One instance per active page;
 * recreated on tab switch / reconnect (so a dead Chrome leaves no armed state).
 */
export class NetworkController {
  private readonly buffer: CapturedRequest[] = [];
  private rules: RouteRule[] = [];
  private intercepting = false;
  private capturing = false;
  private readonly byReqId = new WeakMap<CapturedHttpRequest, CapturedRequest>();

  /** The bound listeners, retained so disable() can remove exactly them. */
  private onRequest?: (req: CapturedHttpRequest) => void;
  private onResponse?: (res: CapturedHttpResponse) => Promise<void>;
  private onFailed?: (req: CapturedHttpRequest) => void;

  constructor(private readonly page: NetworkPage) {}

  /** Begin capturing traffic into the buffer (idempotent). */
  async startCapture(): Promise<void> {
    if (this.capturing) return;
    this.capturing = true;

    this.onRequest = (req: CapturedHttpRequest): void => {
      const entry: CapturedRequest = {
        method: req.method(),
        url: req.url(),
        requestHeaders: toHeaderList(req.headers()),
        startedDateTime: new Date().toISOString(),
        ...(req.postData() ? { postData: req.postData() } : {}),
      };
      this.byReqId.set(req, entry);
      this.buffer.push(entry);
      // When interception is armed, every request must be continued/handled.
      if (this.intercepting) void this.applyRules(req);
    };

    this.onResponse = async (res: CapturedHttpResponse): Promise<void> => {
      const entry = this.byReqId.get(res.request());
      if (!entry) return;
      entry.status = res.status();
      entry.statusText = res.statusText();
      entry.responseHeaders = toHeaderList(res.headers());
      const ct = res.headers()["content-type"];
      entry.mimeType = ct ?? "";
      // Body is UNTRUSTED: we only record its (capped) size, never store/execute it.
      try {
        const buf = await res.buffer();
        entry.encodedDataLength = Math.min(buf.length, RESPONSE_BODY_MAX_BYTES);
      } catch {
        entry.encodedDataLength = -1;
      }
    };

    this.onFailed = (req: CapturedHttpRequest): void => {
      const entry = this.byReqId.get(req);
      if (entry) entry.failed = true;
    };

    this.page.on("request", this.onRequest);
    this.page.on("response", this.onResponse);
    this.page.on("requestfailed", this.onFailed);
  }

  /** Arm interception with a rule list (data). Replaces any prior set. */
  async setRoutes(rules: RouteRule[]): Promise<void> {
    this.rules = rules;
    if (!this.intercepting) {
      await this.page.setRequestInterception(true);
      this.intercepting = true;
      // Ensure capture is running so the request handler also continues requests.
      await this.startCapture();
    }
  }

  /** Disarm interception (recovery primitive — safe to call unconditionally). */
  async clearRoutes(): Promise<void> {
    this.rules = [];
    if (this.intercepting) {
      try {
        await this.page.setRequestInterception(false);
      } catch {
        // page may be gone (Chrome died) — state is reset regardless.
      }
      this.intercepting = false;
    }
  }

  /** Apply the rule list as DATA to one intercepted request. */
  private async applyRules(req: CapturedHttpRequest): Promise<void> {
    const rule = this.rules.find((r) => matchUrl(req.url(), r.urlPattern));
    if (!rule) {
      await safeContinue(req);
      return;
    }
    try {
      switch (rule.action) {
        case "block":
        case "abort":
          await req.abort();
          return;
        case "stub":
        case "modify":
          await req.respond({
            status: rule.status ?? 200,
            ...(rule.contentType ? { contentType: rule.contentType } : {}),
            ...(rule.headers ? { headers: rule.headers } : {}),
            // body is a STRING handed to CDP fulfillRequest — never eval'd.
            ...(rule.body !== undefined ? { body: rule.body } : {}),
          });
          return;
      }
    } catch {
      await safeContinue(req);
    }
  }

  /** Snapshot the buffer as core HarEntry DTOs (the mapping core never sees). */
  exportEntries(): HarEntry[] {
    return this.buffer.map((e): HarEntry => {
      const status = e.failed ? 0 : (e.status ?? 0);
      const size = e.encodedDataLength ?? -1;
      return {
        startedDateTime: e.startedDateTime,
        timeMs: -1,
        request: {
          method: e.method,
          url: e.url,
          httpVersion: "HTTP/1.1",
          headers: e.requestHeaders,
          queryString: parseQueryString(e.url),
          headersSize: -1,
          bodySize: e.postData ? Buffer.byteLength(e.postData) : 0,
          ...(e.postData ? { postData: { mimeType: "application/x-www-form-urlencoded", text: e.postData } } : {}),
        },
        response: {
          status,
          statusText: e.statusText ?? (e.failed ? "failed" : ""),
          httpVersion: "HTTP/1.1",
          headers: e.responseHeaders ?? [],
          content: { size, mimeType: e.mimeType ?? "" },
          redirectURL: "",
          headersSize: -1,
          bodySize: size,
        },
        timings: { blocked: -1, dns: -1, connect: -1, ssl: -1, send: -1, wait: -1, receive: -1 },
      };
    });
  }

  get entryCount(): number {
    return this.buffer.length;
  }

  /** Remove all listeners + interception. Called on disconnect / tab teardown. */
  async disable(): Promise<void> {
    await this.clearRoutes();
    if (this.onRequest) this.page.off("request", this.onRequest);
    if (this.onResponse) this.page.off("response", this.onResponse);
    if (this.onFailed) this.page.off("requestfailed", this.onFailed);
    this.capturing = false;
  }
}

/** Glob/substring URL match: `*` is a wildcard; otherwise substring containment. */
function matchUrl(url: string, pattern: string): boolean {
  if (pattern === "*") return true;
  if (pattern.includes("*")) {
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    return new RegExp(`^${escaped}$`).test(url) || new RegExp(escaped).test(url);
  }
  return url.includes(pattern);
}

async function safeContinue(req: CapturedHttpRequest): Promise<void> {
  try {
    await req.continue();
  } catch {
    // Already handled or page gone — nothing to recover.
  }
}

/**
 * Serialized active-page network lifecycle manager.
 * Guarantees:
 *  - Concurrent bind/rebind/teardown calls are serialized so no orphan or duplicate
 *    listeners are ever left behind.
 *  - Armed browser_route rules survive tab switches (newTab, selectTab, closeTab)
 *    by re-arming on the newly bound active page.
 *  - clearRoutes() disarms routes on the active page and clears saved rules.
 *  - disable() tears down listeners and clears saved rules so nothing leaks across sessions.
 */
export class NetworkLifecycle {
  private controller: NetworkController | null = null;
  private boundPage: NetworkPage | null = null;
  private armedRoutes: RouteRule[] = [];
  private lock: Promise<void> = Promise.resolve();

  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.lock.then(fn, fn);
    this.lock = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  /** Bind capture (and any armed routes) to `page`, tearing down any prior page's controller. */
  bind(page: NetworkPage): Promise<NetworkController> {
    return this.serialize(() => this.bindUnlocked(page));
  }

  private async bindUnlocked(page: NetworkPage): Promise<NetworkController> {
    if (this.controller !== null && this.boundPage === page) {
      return this.controller;
    }
    if (this.controller) {
      await this.controller.disable().catch(() => {});
      this.controller = null;
      this.boundPage = null;
    }
    const next = new NetworkController(page);
    await next.startCapture();
    if (this.armedRoutes.length > 0) {
      await next.setRoutes(this.armedRoutes);
    }
    this.controller = next;
    this.boundPage = page;
    return next;
  }

  /** Arm routes on `page` (binding it if needed) and remember them across tab changes. */
  setRoutes(page: NetworkPage, rules: RouteRule[]): Promise<void> {
    const copy = [...rules];
    return this.serialize(async () => {
      const ctrl = await this.bindUnlocked(page);
      await ctrl.setRoutes(copy);
      this.armedRoutes = copy;
    });
  }

  /** Disarm routes on the bound page and forget saved rules. */
  clearRoutes(): Promise<void> {
    return this.serialize(async () => {
      this.armedRoutes = [];
      if (this.controller) await this.controller.clearRoutes();
    });
  }

  /** Tear down the controller if it is currently bound to `page` (e.g. before closing a tab). */
  unbindIfPage(page: NetworkPage): Promise<void> {
    return this.serialize(async () => {
      if (this.controller && this.boundPage === page) {
        await this.controller.disable().catch(() => {});
        this.controller = null;
        this.boundPage = null;
      }
    });
  }

  /** Full teardown on disconnect: disable listeners/interception and clear saved routes. */
  disable(): Promise<void> {
    return this.serialize(async () => {
      this.armedRoutes = [];
      try {
        if (this.controller) await this.controller.disable();
      } catch {
        // page/connection gone — state is reset below regardless.
      }
      this.controller = null;
      this.boundPage = null;
    });
  }
}
