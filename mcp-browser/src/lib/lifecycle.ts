/**
 * Browser lifecycle for the server process: an idle reaper that closes a
 * launched Chrome nobody is using, and a shutdown hook that releases the browser
 * when the MCP client goes away.
 *
 * Why: a launched Chrome used to live as long as the server process, and the
 * server lived as long as the client session — days, for an idle session. The
 * stdio transport also never noticed stdin EOF, so a server whose client closed
 * the pipe kept running (and kept its Chrome) forever.
 *
 * Only a browser this server LAUNCHED is ever closed. An attached browser (the
 * user's own Chrome) is detached on shutdown and left alone by the reaper.
 */
import { BrowserError } from "../core/errors.ts";
import type { BrowserPort } from "../core/browser-port.ts";

export const IDLE_ENV = "BROWSER_MCP_IDLE_MINUTES";
export const DEFAULT_IDLE_MINUTES = 10;

/** Idle timeout in ms from BROWSER_MCP_IDLE_MINUTES (default 10; 0 disables; invalid → default). */
export function idleMsFromEnv(env: Record<string, string | undefined> = process.env): number {
  const raw = env[IDLE_ENV];
  const minutes = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
  const effective = Number.isFinite(minutes) && minutes >= 0 ? minutes : DEFAULT_IDLE_MINUTES;
  return Math.round(effective * 60_000);
}

/** Set when the reaper closed the launched browser; cleared by the next successful connect. */
let idleClosedAfterMs: number | null = null;

/** The error a tool returns when the browser is gone because the reaper closed it, else null. */
export function idleClosedError(): BrowserError | null {
  if (idleClosedAfterMs === null) return null;
  const minutes = Math.round((idleClosedAfterMs / 60_000) * 100) / 100;
  return new BrowserError(
    "browser_idle_closed",
    `the launched Chrome was closed after ${minutes} min with no browser tool calls`,
    `call browser_connect mode=launch again — tabs, cookies and refs from the closed session are gone (${IDLE_ENV} sets the timeout; 0 disables it)`,
  );
}

export function clearIdleClosed(): void {
  idleClosedAfterMs = null;
}

/**
 * Closes the launched browser after `idleMs` with no tool call in flight. Every
 * tool call runs through track(): the timer is disarmed while any call is in
 * flight and re-armed when the last one finishes, so a long wait or audit never
 * straddles the deadline.
 */
export class IdleReaper {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = 0;

  constructor(
    private readonly port: () => BrowserPort,
    private readonly idleMs: number,
    private readonly onClosed: (idleMs: number) => void = () => {},
  ) {}

  async track<T>(call: () => Promise<T>): Promise<T> {
    this.inFlight += 1;
    this.disarm();
    try {
      return await call();
    } finally {
      this.inFlight -= 1;
      if (this.inFlight === 0) this.arm();
    }
  }

  stop(): void {
    this.disarm();
  }

  private arm(): void {
    if (this.idleMs <= 0) return;
    this.timer = setTimeout(() => void this.fire(), this.idleMs);
    // Never keep the process alive just to run the reaper.
    this.timer.unref?.();
  }

  private disarm(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private async fire(): Promise<void> {
    this.timer = null;
    if (this.inFlight > 0) return;
    try {
      if (await this.port().closeIfLaunched()) {
        idleClosedAfterMs = this.idleMs;
        this.onClosed(this.idleMs);
      }
    } catch {
      // Best-effort: a failed close must never crash the server.
    }
  }
}

type ShutdownDeps = {
  port: () => BrowserPort;
  /** Emits "end"/"close" when the MCP client closes the pipe. */
  stdin: { once(event: "end" | "close", fn: () => void): unknown };
  /** Where signal handlers are installed (process in production). */
  signals: { once(event: NodeJS.Signals, fn: () => void): unknown };
  exit: (code: number) => void;
  /** Upper bound on the graceful close before exiting anyway. */
  graceMs?: number;
  log?: (msg: string) => void;
};

const SIGNAL_EXIT: Partial<Record<NodeJS.Signals, number>> = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };

/**
 * Release the browser and exit when stdin hits EOF or on SIGINT/SIGTERM/SIGHUP.
 * Returns the shutdown function (idempotent). Crashes are already covered:
 * puppeteer kills a launched Chrome from its own process "exit" hook.
 */
export function installShutdown(deps: ShutdownDeps): (reason: string, code?: number) => Promise<void> {
  let pending: Promise<void> | null = null;
  const run = async (reason: string, code: number): Promise<void> => {
    deps.log?.(`shutting down (${reason}) — releasing browser`);
    const grace = new Promise<void>((resolve) => {
      const t = setTimeout(resolve, deps.graceMs ?? 5000);
      t.unref?.();
    });
    await Promise.race([deps.port().disconnect().catch(() => {}), grace]);
    deps.exit(code);
  };
  // Idempotent: a second trigger (stdin "end" then "close", or a signal) joins the first.
  const shutdown = (reason: string, code = 0): Promise<void> => (pending ??= run(reason, code));
  deps.stdin.once("end", () => void shutdown("stdin closed"));
  deps.stdin.once("close", () => void shutdown("stdin closed"));
  for (const sig of Object.keys(SIGNAL_EXIT) as NodeJS.Signals[]) {
    deps.signals.once(sig, () => void shutdown(sig, SIGNAL_EXIT[sig]));
  }
  return shutdown;
}
