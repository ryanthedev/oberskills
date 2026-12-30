/**
 * DW-3.1: writePayload real implementation — threshold, inline, write-failure.
 * All tests use the injectable write function; no real fs writes except the
 * "actually writes to /tmp" sanity check.
 */
import { describe, expect, spyOn, test } from "bun:test";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { writePayload, PAYLOAD_THRESHOLD_BYTES } from "../src/lib/payload.ts";

// A write fn that captures what it received (for assertions).
function capturingWrite(): {
  fn: (path: string, data: Buffer | string) => Promise<void>;
  calls: { path: string; data: Buffer | string }[];
} {
  const calls: { path: string; data: Buffer | string }[] = [];
  return {
    fn: async (path, data) => { calls.push({ path, data }); },
    calls,
  };
}

describe("writePayload (DW-3.1) — inline below threshold", () => {
  test("test_DW_3_1_below_threshold_inlines: data below threshold is inlined, written=false", async () => {
    const small = "hello";
    const cap = capturingWrite();
    const r = await writePayload(small, { ext: "txt" }, cap.fn);
    expect(r.written).toBe(false);
    expect(r.bytes).toBe(Buffer.byteLength(small));
    // No disk write happened
    expect(cap.calls).toHaveLength(0);
    // inlinedPreview present
    expect(r.inlinedPreview).toBe(small);
    // path is empty string when not written
    expect(r.path).toBe("");
  });

  test("preview truncated to inlinePreviewChars", async () => {
    const content = "abcdefghij";
    const cap = capturingWrite();
    const r = await writePayload(content, { ext: "txt", inlinePreviewChars: 4 }, cap.fn);
    expect(r.inlinedPreview).toBe("abcd");
    expect(r.written).toBe(false);
  });

  test("test_DW_3_1_at_threshold_writes: data AT threshold writes to /tmp, written=true", async () => {
    // Exactly PAYLOAD_THRESHOLD_BYTES bytes
    const exactData = "x".repeat(PAYLOAD_THRESHOLD_BYTES);
    const cap = capturingWrite();
    const r = await writePayload(exactData, { ext: "txt" }, cap.fn);
    expect(r.written).toBe(true);
    expect(r.bytes).toBe(PAYLOAD_THRESHOLD_BYTES);
    expect(cap.calls).toHaveLength(1);
    expect(r.path).toContain("browser-mcp-");
    expect(r.path).toContain(".txt");
    // No inlinedPreview when written to disk
    expect(r.inlinedPreview).toBeUndefined();
  });

  test("test_DW_3_1_above_threshold_writes: data above threshold writes to /tmp, written=true", async () => {
    const bigData = "y".repeat(PAYLOAD_THRESHOLD_BYTES + 1);
    const cap = capturingWrite();
    const r = await writePayload(bigData, { ext: "html" }, cap.fn);
    expect(r.written).toBe(true);
    expect(r.bytes).toBe(PAYLOAD_THRESHOLD_BYTES + 1);
    expect(cap.calls).toHaveLength(1);
    expect(r.path).toContain(".html");
  });

  test("Buffer data is measured by .length (byte size)", async () => {
    const buf = Buffer.alloc(PAYLOAD_THRESHOLD_BYTES + 10, 0xff);
    const cap = capturingWrite();
    const r = await writePayload(buf, { ext: "bin" }, cap.fn);
    expect(r.written).toBe(true);
    expect(r.bytes).toBe(PAYLOAD_THRESHOLD_BYTES + 10);
  });

  test("test_DW_3_1_write_failure_returns_err: injected write fn that rejects → throw propagates (payload never dropped)", async () => {
    const bigData = "z".repeat(PAYLOAD_THRESHOLD_BYTES + 1);
    const failWrite = async (_path: string, _data: Buffer | string): Promise<void> => {
      throw new Error("ENOSPC: no space left on device");
    };
    // Must throw (not silently drop) — the tool layer converts to err()
    await expect(writePayload(bigData, { ext: "txt" }, failWrite)).rejects.toThrow("ENOSPC");
  });

  test("below-threshold does NOT call the write fn at all (no spurious write)", async () => {
    let called = false;
    const writeNeverCalled = async () => { called = true; };
    const small = "tiny";
    await writePayload(small, { ext: "txt" }, writeNeverCalled);
    expect(called).toBe(false);
  });
});

describe("writePayload — real /tmp write (integration sanity)", () => {
  test("above threshold actually lands on disk (default write fn)", async () => {
    const bigData = "a".repeat(PAYLOAD_THRESHOLD_BYTES + 1);
    const r = await writePayload(bigData, { ext: "txt" });
    expect(r.written).toBe(true);
    expect(existsSync(r.path)).toBe(true);
    rmSync(r.path, { force: true });
  });
});

describe("writePayload — force (always-a-file payloads)", () => {
  test("force writes a sub-threshold payload to disk: written=true, real path, no inline copy", async () => {
    const tiny = Buffer.from([0x89, 0x50, 0x4e, 0x47]); // far below threshold, binary
    const cap = capturingWrite();
    const r = await writePayload(tiny, { ext: "png", force: true }, cap.fn);
    expect(r.written).toBe(true);
    expect(r.path.length).toBeGreaterThan(0);
    expect(r.path.endsWith(".png")).toBe(true);
    expect(r.bytes).toBe(tiny.length);
    expect(r.inlinedPreview).toBeUndefined();
    expect(cap.calls).toHaveLength(1);
    expect(cap.calls[0]?.data).toBe(tiny);
  });

  test("force:false behaves exactly like force absent (sub-threshold stays inline)", async () => {
    const cap = capturingWrite();
    const r = await writePayload("hello", { ext: "txt", force: false }, cap.fn);
    expect(r.written).toBe(false);
    expect(r.path).toBe("");
    expect(cap.calls).toHaveLength(0);
  });

  test("a failed forced write throws — never a silent empty path", async () => {
    const failing = async (): Promise<void> => {
      throw new Error("disk full");
    };
    await expect(writePayload("hello", { ext: "txt", force: true }, failing)).rejects.toThrow("disk full");
  });

  test("threshold is 16384 bytes: 16383 stays inline, 16384 writes to disk", async () => {
    expect(PAYLOAD_THRESHOLD_BYTES).toBe(16384);
    const cap = capturingWrite();

    const below = await writePayload("a".repeat(16383), { ext: "txt" }, cap.fn);
    expect(below.written).toBe(false);
    expect(below.bytes).toBe(16383);
    expect(below.path).toBe("");
    expect(below.inlinedPreview?.length).toBe(16383);
    expect(cap.calls).toHaveLength(0);

    const atThreshold = await writePayload("b".repeat(16384), { ext: "txt" }, cap.fn);
    expect(atThreshold.written).toBe(true);
    expect(atThreshold.bytes).toBe(16384);
    expect(atThreshold.path.endsWith(".txt")).toBe(true);
    expect(atThreshold.inlinedPreview).toBeUndefined();
    expect(cap.calls).toHaveLength(1);
    expect(cap.calls[0]?.data).toBe("b".repeat(16384));
  });

  test("concurrent same-extension writes with identical timestamps get unique paths and preserve contents", async () => {
    const nowSpy = spyOn(Date, "now").mockReturnValue(1700000000000);
    const paths: string[] = [];
    try {
      const [a, b, c] = await Promise.all([
        writePayload("payload-A".repeat(2000), { ext: "json" }),
        writePayload("payload-B".repeat(2000), { ext: "json" }),
        writePayload("payload-C".repeat(2000), { ext: "json" }),
      ]);
      paths.push(a.path, b.path, c.path);
      expect(new Set(paths).size).toBe(3);
      expect(a.path.endsWith(".json")).toBe(true);
      expect(b.path.endsWith(".json")).toBe(true);
      expect(c.path.endsWith(".json")).toBe(true);
      expect(readFileSync(a.path, "utf8")).toBe("payload-A".repeat(2000));
      expect(readFileSync(b.path, "utf8")).toBe("payload-B".repeat(2000));
      expect(readFileSync(c.path, "utf8")).toBe("payload-C".repeat(2000));
    } finally {
      nowSpy.mockRestore();
      for (const p of paths) rmSync(p, { force: true });
    }
  });

  test("forced small PDF retains exact bytes and .pdf extension; forced small JSON retains .json", async () => {
    const smallPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
    expect(smallPdf.length).toBeLessThan(PAYLOAD_THRESHOLD_BYTES);
    const pdfRes = await writePayload(smallPdf, { ext: "pdf", force: true });
    const jsonRes = await writePayload('{"ok":true}', { ext: "json", force: true });
    try {
      expect(pdfRes.written).toBe(true);
      expect(pdfRes.path.endsWith(".pdf")).toBe(true);
      expect(readFileSync(pdfRes.path).equals(smallPdf)).toBe(true);

      expect(jsonRes.written).toBe(true);
      expect(jsonRes.path.endsWith(".json")).toBe(true);
      expect(readFileSync(jsonRes.path, "utf8")).toBe('{"ok":true}');
    } finally {
      rmSync(pdfRes.path, { force: true });
      rmSync(jsonRes.path, { force: true });
    }
  });
});
