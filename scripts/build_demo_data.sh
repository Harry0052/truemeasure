#!/usr/bin/env bash
# Regenerates every data file the demo shows by running the real C++ engine:
# fetches the real photographs (checksum-verified), runs the real-photo bench and the
# synthetic failure gallery. Requires a built tree in build/ (make build).
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/fetch_data.sh
rm -rf demo/public/data
./build/truemeasure_bench_real --images data/real --work out/bench \
  --out demo/public/data/real.json --photos demo/public/data/photos > out/bench-summary.json
python3 scripts/build_gallery.py demo/public/data/gallery
cat out/bench-summary.json
