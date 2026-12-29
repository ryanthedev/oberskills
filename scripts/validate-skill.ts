import { validateSkill } from "../mcp/src/tools/validate-skill.ts";

const [directory, ...extra] = Bun.argv.slice(2);
if (!directory || extra.length) {
  console.error("Usage: bun scripts/validate-skill.ts <skill-directory>");
  process.exit(2);
}
const result = validateSkill(directory);
process.stdout.write(JSON.stringify(result, null, 2) + "\n");
process.exitCode = result.valid ? 0 : 1;
