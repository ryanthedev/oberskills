import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseFrontmatter } from "../src/lib/frontmatter.ts";

const skillsRoot = new URL("../../skills/", import.meta.url).pathname;

function skillDirs(): string[] {
  return readdirSync(skillsRoot, { withFileTypes: true })
    // `<skill>-workspace/` is gitignored skill-eval run output, not a skill.
    .filter(
      (entry) =>
        entry.isDirectory() && !entry.name.startsWith(".") && !entry.name.endsWith("-workspace"),
    )
    .map((entry) => join(skillsRoot, entry.name))
    .sort();
}

describe("skill frontmatter portability", () => {
  test("all top-level skills have portable name and description frontmatter", () => {
    for (const dir of skillDirs()) {
      const content = readFileSync(join(dir, "SKILL.md"), "utf8");
      const frontmatter = parseFrontmatter(content);

      expect(frontmatter.name).toBe(basename(dir));
      expect(frontmatter.description).toEqual(expect.any(String));
      expect(frontmatter.description?.trim().length).toBeGreaterThan(0);
    }
  });

  test("shared SKILL.md bodies avoid unresolved Claude-only and plugin-specific names", () => {
    for (const dir of skillDirs()) {
      const content = readFileSync(join(dir, "SKILL.md"), "utf8");
      const { body } = parseFrontmatter(content);

      expect(body).not.toContain("${CLAUDE_SKILL_DIR}");
      expect(body).not.toContain("${CLAUDE_PLUGIN_ROOT}");
      expect(body).not.toContain("mcp__plugin_oberskills");

      const hasHostPortabilitySection = /\b(Host Mapping|Compatibility)\b/.test(body);
      if (/\bAgent\(/.test(body) || /\bClaude Code\b/.test(body)) {
        expect(hasHostPortabilitySection).toBe(true);
      }
    }
  });
});

test("skill-craft starter YAML parses with the production parser", () => {
  const build = readFileSync(join(skillsRoot, "skill-craft/references/build.md"), "utf8");
  const template = /```yaml\n([\s\S]*?)\n```/.exec(build)?.[1];
  if (!template) throw new Error("Missing skill template");
  expect(parseFrontmatter(template)).toMatchObject({
    name: "release-notes",
    description: expect.stringContaining("Use for a changelog"),
    when_to_use: expect.stringContaining("Draft release notes"),
    body: expect.stringContaining("# Release notes"),
  });
});
