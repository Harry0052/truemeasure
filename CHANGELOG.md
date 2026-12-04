# Changelog

## 0.2.0 - 2026-12-04

- Live browser demo (GitHub Pages) on 16 real photographs: pair explorer, 3D board/camera view with a custom shader and 2D plan fallback, error chart, failure-case gallery.
- Real-photo bench (`truemeasure_bench_real`): 2,690 pairs of ChArUco corners measured against printed geometry; metrics in `docs/validation.md`.
- Board dictionary `DICT_6X6_250` in addition to `DICT_4X4_50`; optional `calibration_gate_mm` request field (bounded).
- `BatchMeasurer`: decode and detect once, measure many pairs (about 31 times faster per repeated measurement).
- Property tests for rotation, translation and scale invariance; batch, gate and dictionary tests.
- Checksum-verified data fetch script, `Makefile` (`make demo`, `test`, `e2e`, `coverage`, `sanitize`).
- CI: lint, tests with coverage, sanitizers, demo build and e2e; deploy workflow to `gh-pages` with live smoke test; release workflow; Dependabot.
- Repo standards: foundation, data-sources, architecture and performance docs, code of conduct, issue and PR templates, pre-commit, editorconfig, notices script. The first-build log moved to `docs/history/`.


## 0.1.0

- Measure one planar distance from a `DICT_4X4_50` reference board, or withhold it.
- Publish a deterministic sensitivity interval from the declared click, marker-corner, and scale bounds.
- Require an explicit coplanarity attestation and stay inside the marker hull.
- Ship synthetic oblique, rotated, low-resolution, distorted, and failure fixtures with checksums.
- Provide a headless command, a loopback point-placement page, and an optional annotation.
- Run the fixture demo in GitHub Actions, including an AddressSanitizer and UndefinedBehaviorSanitizer job.
