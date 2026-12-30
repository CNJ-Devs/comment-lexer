#!/usr/bin/env bash
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for f in src/*.mjs test/*.mjs; do
  [ -e "$f" ] || continue
  node --check "$f"
done
