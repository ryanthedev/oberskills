#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

(cd mcp && bunx tsc --noEmit && bun test)
bun test skills/write/scripts

for skill in browser prompt skill-craft write web-research; do
  echo "Validating skills/$skill"
  bun scripts/validate-skill.ts "skills/$skill"
done
