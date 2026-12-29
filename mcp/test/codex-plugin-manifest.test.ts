import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";

const root = new URL("../..", import.meta.url);

function readJson(path: string): Record<string, unknown> {
  const raw: unknown = JSON.parse(readFileSync(new URL(path, root), "utf8"));
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${path} must contain a JSON object`);
  }
  return raw as Record<string, unknown>;
}

describe("Codex plugin manifest", () => {
  test(".codex-plugin/plugin.json contains required Codex packaging fields", () => {
    const manifest = readJson(".codex-plugin/plugin.json");

    expect(manifest.name).toBe("oberskills");
    // Version is not hardcoded here: the Codex manifest must stay in lockstep
    // with the Claude manifest, which CLAUDE.md designates the single source.
    expect(manifest.version).toBe(readJson(".claude-plugin/plugin.json").version);
    expect(manifest.description).toEqual(expect.any(String));
    expect(manifest.author).toMatchObject({ name: "r" });
    expect(manifest.hooks).toBeUndefined();
    expect(manifest.skills).toBe("./skills/");
    expect(manifest.mcpServers).toBe("./.mcp.json");
    expect(manifest.interface).toMatchObject({
      displayName: "oberskills",
      shortDescription: "Workflow skills for Codex",
      developerName: "r",
      category: "Productivity",
    });
  });

  test(".mcp.json uses the validator-accepted mcpServers envelope", () => {
    const mcp = readJson(".mcp.json");
    expect(Object.keys(mcp)).toEqual(["mcpServers"]);

    expect(mcp.mcpServers).toEqual({
      "mcp-browser": { command: "bash", args: ["./scripts/start-browser-mcp.sh"] },
    });
  });

  test("Claude starts and installs only the browser", () => {
    const manifest = readJson(".claude-plugin/plugin.json");
    expect(manifest.mcpServers).toEqual({
      "mcp-browser": { command: "bun", args: ["run", "${CLAUDE_PLUGIN_ROOT}/mcp-browser/src/server.ts"] },
    });
    expect(manifest.hooks).toEqual({
      SessionStart: [{ hooks: [{ type: "command", command: expect.stringContaining("/mcp-browser/package.json") }] }],
    });
    expect(JSON.stringify(manifest.hooks)).toContain("/mcp-browser/node_modules");
    expect(JSON.stringify(manifest.hooks)).not.toMatch(/skill-eval|\/mcp\//);
  });

  test("repo checkout does not ship an invalid repo-local marketplace", () => {
    expect(existsSync(new URL(".agents/plugins/marketplace.json", root))).toBe(false);
  });

  test("README documents the explicit Codex local marketplace layout", () => {
    const readme = readFileSync(new URL("README.md", root), "utf8");

    expect(readme).toContain("codex plugin marketplace add <path-to-marketplace-root>");
    expect(readme).toContain("./plugins/oberskills");
    expect(readme).not.toContain(".agents/plugins/marketplace.json");
  });
});
