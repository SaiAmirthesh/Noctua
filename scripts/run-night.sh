#!/usr/bin/env bash
set -euo pipefail
mkdir -p runs
nohup npm run night >> "runs/night-$(date +%Y%m%d-%H%M).out" 2>&1 &
echo "started pid $!"
