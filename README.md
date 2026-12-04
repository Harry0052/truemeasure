# TrueMeasure

[![Live demo](https://img.shields.io/badge/live%20demo-open-1f5fd1)](https://harry0052.github.io/truemeasure/)
[![CI](https://github.com/Harry0052/truemeasure/actions/workflows/ci.yml/badge.svg)](https://github.com/Harry0052/truemeasure/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Release](https://img.shields.io/github/v/release/Harry0052/truemeasure)](https://github.com/Harry0052/truemeasure/releases)
[![Coverage](https://img.shields.io/endpoint?url=https://harry0052.github.io/truemeasure/badges/coverage.json)](https://github.com/Harry0052/truemeasure/actions/workflows/deploy-demo.yml)

**Live demo: https://harry0052.github.io/truemeasure/**

Measure one distance on a flat object from a photograph that includes a printed reference board, and get the calibration evidence and a sensitivity interval with it, or no number at all.

![TrueMeasure demo](docs/assets/demo.png)

TrueMeasure reports millimetres, a sensitivity interval, and the calibration evidence, or it withholds the number when the board, the markers, the valid region, or the operator's coplanarity check cannot support it. It is a shop documentation aid, not a certified metrology instrument.

## Features

- C++20 engine: image limits and decode, ArUco marker detection, homography fit with a held-out check marker, deterministic sensitivity interval, annotation, JSON record.
- Withholds instead of guessing: missing, blurred, cropped or nearly collinear markers, weak calibration residuals, points outside the marker hull, and unattested coplanarity.
- Validated on 16 real photographs of a printed ChArUco board (2,690 point pairs): see `docs/validation.md`. With the real-photo gate 1,860 pairs are measured with RMSE 0.33 mm and every interval covers the printed truth; the default synthetic-tuned gate withholds all of them.
- Browser demo on GitHub Pages: explore every pair, a 3D view of the board plane and camera (custom shader), error chart, failure-case gallery.
- Sanitizer builds, deterministic synthetic fixtures, command line, loopback point-placement viewer.

## Quickstart

One command from a clean clone with the toolchain below installed (`make demo` builds the engine, fetches and verifies the real photographs, regenerates the demo data with the engine, builds the site and serves it on http://127.0.0.1:4173):

```bash
make demo
```

## Supported platform

Ubuntu 24.04 with g++ 13 (C++20), CMake 3.28 and Ninja, OpenCV 4.6.x with the contrib ArUco module, nlohmann/json 3.11.3, clang-format 18 (format check), Python 3 (fixture generator, viewer smoke test, data scripts), and Node 22 for the demo. Other OpenCV versions are outside this release; CMake stops on anything but 4.6.x.

```bash
sudo apt-get update
sudo apt-get install -y g++ cmake ninja-build clang-format gcovr \
  libopencv-dev libopencv-contrib-dev nlohmann-json3-dev
```

## Usage

Headless, on the checked-in synthetic oblique fixture:

```bash
make build
./build/truemeasure measure \
  --request fixtures/requests/oblique_60mm.json \
  --json-out out/oblique_60mm.json \
  --annotate out/oblique_60mm.png
```

Stdout is the JSON result and the summary goes to stderr. On OpenCV 4.6.0 the fixture gives status `measured`, `distance_mm` 60.0, sensitivity interval 59.2 to 60.8 mm, label `60.0 mm [59.2, 60.8] mm`, units `millimetre`. The construction length is 60.0 mm (`fixtures/oracle/reference.md`); the published distance must stay within 1.0 mm and the interval must contain 60.0. A view with markers only along the top edge withholds and exits 2:

```bash
./build/truemeasure measure --request fixtures/requests/top_row_60mm.json
```

Exit codes: 0 measurement, 2 dimension withheld, 3 rejected input, 1 usage or internal failure. `truemeasure --help` lists the commands.

Real photographs and the bench:

```bash
make fetch-data     # download 16 photographs, verify SHA-256
make demo-data      # run the engine on all 2,690 pairs, write demo/public/data/*.json
```

A request may carry `"calibration_gate_mm": {"rms": 1.0, "corner": 2.0}` (at most 1.5 and 3.0) to declare a calibration gate suited to a real, uncorrected camera. Without it the defaults of 0.35 mm RMS and 0.50 mm per corner apply.

### Placing points

```bash
./build/truemeasure view --request fixtures/requests/oblique_60mm.json --port 8765
```

Open the printed URL (127.0.0.1 only). Click the photograph or nudge the selected point with the arrow keys. No distance is reported until the coplanarity box is checked, and the page still withholds when markers or the valid region fail. It calls the same measurement core as the command line.

## What the measurement depends on

The operator must attest that both points and the reference board lie on one plane. The sensitivity interval moves the endpoints by the declared click tolerance, scales the marker corners by the declared corner tolerance, and expands the distance by the declared scale tolerance. It is conditional on that attestation and on the distortion model in the request. It is not a statistical confidence interval and not a certified tolerance.

The valid region is the convex hull of the marker corners used to fit the plane. Points outside that hull produce no distance. Missing, blurred, cropped, or nearly collinear markers produce no distance. A distorted photograph whose request claims there is no distortion is withheld when the marker residuals exceed the calibration bound.

## Synthetic fixtures

The synthetic photographs are generated by `tools/generate_fixtures.py` with OpenCV `DICT_4X4_50`. Checksums, the generator revision token `20261123`, and the OpenCV license for the marker renderer are in `fixtures/manifest.json`. Regenerating them needs the same OpenCV 4.6 package and is a maintainer step. They test the withholding rules; accuracy is measured on the real photographs.

## Architecture

```mermaid
flowchart LR
  IMG[photo] --> LIM[limits and decode] --> DET[ArUco detection]
  REQ[request + board JSON] --> DET
  DET --> GEO[homography fit + hold-out check]
  GEO --> GATE{gate, hull, attestation}
  GATE -- fails --> WH[withheld, reason]
  GATE -- passes --> UNC[sensitivity interval] --> OUT[JSON + annotation]
  OUT --> CLI[CLI and viewer]
  OUT --> BENCH[real-photo bench] --> SITE[static demo data] --> DEMO[browser demo]
```

Details, with the coordinate frames diagram, are in `docs/ARCHITECTURE.md`. Layout: `src/` and `include/truemeasure/` (engine), `tools/` (bench and generators), `tests/`, `fixtures/` (synthetic), `data/real/` (checksums only), `demo/` (Vite + TypeScript + three.js), `scripts/`, `docs/`.

## Tests

```bash
make test          # unit, geometry property tests, viewer smoke, real-photo bench (if data fetched)
make sanitize      # ASan + UBSan build and tests
make coverage      # gcov line coverage via gcovr
make e2e           # build the demo and run the Playwright tests against it
make lint          # clang-format check
```

`tests/test_main.cpp` covers known distances, withholding on missing or collinear markers, interval growth, malformed or oversized images, non-finite points and label/JSON agreement. `tests/test_geometry.cpp` checks that the measured distance is invariant under rotation, translation and scaling of the photograph. `tests/real_bench_check.py` asserts the real-photo metrics. The demo e2e asserts the real-data numbers (for example photo 0, corners 0 and 21: 211.1 mm against 211.05 mm printed truth) and runs unchanged against the live site (`BASE_URL`). Measured line coverage on this branch: 69.3 % (`make coverage`).

## Tech stack

C++20, CMake/CTest, OpenCV 4.6 (ArUco, calib3d), nlohmann/json; demo in TypeScript with Vite and three.js; Playwright for end-to-end; GitHub Actions and GitHub Pages. See `docs/foundation.md` for why these were chosen and `THIRD_PARTY_NOTICES.md` for versions and licences.

## Data

Real photographs: ROS-Industrial `industrial_calibration` `test_set_charuco` (Apache-2.0), pinned and checksummed. See `docs/data-sources.md`.

## Performance

Repeated measurements on one photograph went from 33 ms to 1.07 ms each by detecting markers once (`docs/PERFORMANCE.md`).

## Roadmap

- Compile the engine to WebAssembly (Emscripten) so visitors can measure their own photographs in the browser.
- A calibrated lens-distortion step for uncorrected cameras, so the shipped gate can be tightened on real photographs.
- Real operator click studies, to replace the declared click tolerance with measured data.

## Contributing

See `CONTRIBUTING.md`; this project follows the `CODE_OF_CONDUCT.md`. Security reports: `SECURITY.md`.

## License

MIT, see `LICENSE`. Third-party components and data: `THIRD_PARTY_NOTICES.md`, `docs/data-sources.md`. Input and output contract: `docs/contracts.md`; acceptance record: `docs/validation.md`; overlap review: `docs/overlap.md`.
