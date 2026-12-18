#!/usr/bin/env bash
set -euo pipefail
pkill -9 -f "src/index.ts night" && echo "killed"
