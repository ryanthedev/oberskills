import { expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { unzipSync } from "fflate";
import { createServer } from "../src/register.ts";
import * as agent from "../src/lib/agent.ts";

const clientForTest = () => new Client({ name: "fixture", version: "1" });

test("opt-in launcher initializes over stdio with all seven tools and packages web-research", async () => {
  const client = clientForTest();
  const output_dir = mkdtempSync(join(tmpdir(), "stdio-package-"));
  try {
    await client.connect(new StdioClientTransport({
      command: "bash", args: [new URL("../../scripts/start-skill-eval-mcp.sh", import.meta.url).pathname],
    }));
    expect((await client.listTools()).tools.map(t => t.name).sort()).toEqual([
      "aggregate_benchmark", "compare_outputs", "grade_run", "optimize_description",
      "run_eval", "test_triggers", "validate_skill",
    ]);
    const skill_path = join(import.meta.dir, "../../skills/web-research");
    const result = await client.callTool({
      name: "validate_skill", arguments: { skill_path, package: true, output_dir },
    });
    const packaged_path = join(output_dir, "web-research.skill");
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ valid: true, errors: [], warnings: [], packaged_path });
    const files = unzipSync(readFileSync(packaged_path));
    expect(Object.keys(files).sort()).toEqual(["web-research/SKILL.md", "web-research/references/evidence.md"]);
    for (const [name, bytes] of Object.entries(files)) {
      expect(Buffer.from(bytes)).toEqual(readFileSync(join(import.meta.dir, "../../skills", name)));
    }
  } finally {
    await client.close();
    rmSync(output_dir, { recursive: true, force: true });
  }
}, 15000);

async function withServer(check: (client: Client, root: string) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), "registered-"));
  const client = clientForTest();
  const server = createServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a);
    await client.connect(b);
    await check(client, root);
  } finally {
    await client.close();
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
}

test("registered run_eval stages a pathless baseline and validates skill-bearing configurations", () =>
  withServer(async (client, root) => {
    const evals_path = join(root, "evals.json");
    writeFileSync(join(root, "input.txt"), "sample");
    writeFileSync(evals_path, JSON.stringify({
      skill_name: "future", evals: [{ id: "one", prompt: "Read input", files: ["input.txt"], expectations: [] }],
    }));
    const run = (extra: Record<string, unknown>) => client.callTool({
      name: "run_eval", arguments: { evals_path, eval_id: "one", runs: 1, ...extra },
    });
    const subject = spyOn(agent, "runBounded").mockResolvedValue({
      result: null, messages: [], timedOut: true, cost: 0, costIncomplete: true, streamError: null,
    });
    try {
      for (const configurations of [["with_skill"], ["old_skill"], ["with_skill", "without_skill"]]) {
        expect((await run({ configurations })).isError).toBe(true);
      }
      const skill_path = join(root, "missing");
      expect((await run({ skill_path })).isError).toBe(true);
      expect(subject).not.toHaveBeenCalled();
      const result = await run({ configurations: ["without_skill"] });
      const workspace_dir = join(root, "future-workspace/iteration-1/one");
      expect(result.structuredContent).toMatchObject({ skill_name: "future", workspace_dir });
      const cwd = join(workspace_dir, "without_skill/run-1/outputs");
      const opts = subject.mock.calls[0]?.[1];
      expect(opts?.cwd).toBe(cwd);
      expect(opts?.plugins).toBeUndefined();
      expect(opts?.allowedTools).not.toContain("Skill");
      expect(readFileSync(join(cwd, "input.txt"), "utf8")).toBe("sample");
      expect((await run({ configurations: ["without_skill"], skill_path })).isError).toBeFalsy();
      writeFileSync(join(root, "official.json"), JSON.stringify([{ query: "Read input", files: ["input.txt"] }]));
      const official = await run({
        evals_path: join(root, "official.json"), eval_id: "eval-1",
        configurations: ["without_skill"], workspace: join(root, "explicit"),
      });
      expect(official.structuredContent).toMatchObject({
        skill_name: basename(root), workspace_dir: join(root, "explicit/iteration-1/eval-1"),
      });
      mkdirSync(skill_path);
      writeFileSync(join(skill_path, "SKILL.md"), "---\nname: future\ndescription: Simple fixture\n---\nRead input.");
      expect((await run({ configurations: ["old_skill"], skill_path })).isError).toBe(true);
      expect((await run({ configurations: ["old_skill"], skill_path, old_skill_path: root })).isError).toBe(true);
      const mixed = await run({ configurations: ["with_skill", "old_skill", "without_skill"], skill_path,
        old_skill_path: skill_path, iteration: 2 });
      expect(mixed.isError).toBeFalsy();
      expect(subject.mock.calls.map(([, options]) => !!options.plugins)).toEqual([false, false, false, true, true, false]);
    } finally {
      subject.mockRestore();
    }
  }));

test("registered benchmark gates agree on disk and over MCP", () =>
  withServer(async (client, root) => {
    for (const scenario of ["win", "loss", "with_skill", "without_skill", "corrupt", "invalid", "absent", "empty", "unpaired"]) {
      const iteration_dir = join(root, scenario);
      const dir = join(iteration_dir, "sample");
      const configurations = ["with_skill", "without_skill"];
      for (const config of configurations) {
        for (const run of [1, 2]) {
          if (run === 2 && (scenario === "absent" || (scenario === "unpaired" && config === "with_skill"))) continue;
          const rd = join(dir, config, "run-" + run);
          mkdirSync(rd, { recursive: true });
          if (scenario === "empty" || (run === 2 && config === scenario)) continue;
          const pass_rate = Number((config === "with_skill") !== (scenario === "loss"));
          const grade = JSON.stringify({ summary: { pass_rate, total: 1, passed: pass_rate } });
          writeFileSync(join(rd, "grading.json"), run === 2 && scenario === "corrupt" ? "{" :
            run === 2 && scenario === "invalid" ? "{}" : grade);
        }
      }
      if (scenario !== "unpaired") {
        writeFileSync(join(dir, "eval_metadata.json"), JSON.stringify({ configurations, runs: 2 }));
      }
      const result = await client.callTool({ name: "aggregate_benchmark", arguments: { iteration_dir, skill_name: "demo" } });
      if (scenario === "empty") {
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ code: "no_graded_runs" });
        continue;
      }
      const disk = JSON.parse(readFileSync(join(iteration_dir, "benchmark.json"), "utf8"));
      expect(result.structuredContent).toMatchObject(disk);
      const lift = scenario === "win" ? true : scenario === "loss" ? false : null;
      expect(disk.gates.skill_lift).toBe(lift);
      const md = readFileSync(join(iteration_dir, "benchmark.md"), "utf8");
      expect(md).toContain("skill_lift: " + (lift ?? "n/a"));
      if (lift === null) {
        expect(disk.delta).toBeNull();
        expect(md).toContain("Incomplete comparison");
      }
    }
  }));
