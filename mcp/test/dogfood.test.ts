/**
 * Dogfood gate: every shipped skill must pass validate_skill with zero errors
 * and zero warnings. Pure lint — no model calls.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateSkill } from "../src/tools/validate-skill.ts";

const SKILLS_DIR = join(import.meta.dir, "..", "..", "skills");

// `*-workspace` directories are gitignored skill-eval scratch, not skills.
const skillDirs = readdirSync(SKILLS_DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !e.name.endsWith("-workspace"))
  .map((e) => e.name)
  .sort();

describe("dogfood gate: validate_skill over skills/", () => {
  test("finds the shipped skills", () => {
    expect(skillDirs).toEqual(["browser", "prompt", "skill-craft", "web-research", "write"]);
  });

  for (const skill of skillDirs) {
    test(`${skill}: bundled Markdown paths resolve from the skill directory`, () => {
      const root = join(SKILLS_DIR, skill);
      const body = readFileSync(join(root, "SKILL.md"), "utf8");
      for (const [path] of body.matchAll(/\b(?:references|agents|voices)\/[\w./-]+\.md\b/g)) {
        expect(existsSync(join(root, path)), path).toBe(true);
      }
    });

    test(`${skill}: zero errors, zero warnings`, () => {
      const r = validateSkill(join(SKILLS_DIR, skill));
      // Compare the findings themselves so a failure prints what and where.
      expect({ errors: r.errors, warnings: r.warnings }).toEqual({ errors: [], warnings: [] });
    });
  }
});
