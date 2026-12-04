#!/usr/bin/env bash
# Downloads the 16 real ChArUco photographs used by the demo and the real-photo bench, and verifies
# each file against the SHA-256 recorded in data/real/SHA256SUMS. Files go to data/real (git-ignored).
set -euo pipefail
cd "$(dirname "$0")/.."
COMMIT=c275104eef312ec5a5e07d4e228d6e9e1038f1e4
BASE="https://raw.githubusercontent.com/ros-industrial/industrial_calibration/${COMMIT}/examples/data/test_set_charuco/images"
mkdir -p data/real
for n in $(seq 0 15); do
  f="data/real/${n}.png"
  if [ ! -s "$f" ]; then
    curl -fsSL --retry 3 -o "$f" "${BASE}/${n}.png"
  fi
done
(cd data/real && sha256sum -c SHA256SUMS --quiet) && echo "data/real: 16 files verified against SHA256SUMS"
