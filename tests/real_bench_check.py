#!/usr/bin/env python3
"""Runs the real-photo bench and checks the headline metrics. Skipped (exit 0) when the real
photographs have not been fetched (scripts/fetch_data.sh)."""
import json
import pathlib
import subprocess
import sys
import tempfile

exe, root = sys.argv[1], pathlib.Path(sys.argv[2])
if not (root / "data" / "real" / "0.png").exists():
    print("real photographs not fetched; skipping")
    sys.exit(0)
tmp = pathlib.Path(tempfile.mkdtemp())
out = subprocess.run([exe, "--images", str(root / "data/real"), "--work", str(tmp / "w"), "--out",
                      str(tmp / "r.json"), "--photos", str(tmp / "p")], capture_output=True, text=True, check=True)
s = json.loads(out.stdout)
b, d = s["bench"], s["strict"]
assert b["pairs"] == 2690, b
assert b["measured"] >= 1500, b
assert b["rmse_mm"] < 0.6 and b["max_abs_mm"] < 2.0, b
assert b["coverage"] >= 0.98, b
assert d["measured"] == 0, "default gate must withhold the uncalibrated real photographs"
print("real bench ok:", b)
