# Performance

## Method

Profiler: Valgrind callgrind 3.22 (instruction counts, `callgrind_annotate`) on a Release build, g++ 13.3, OpenCV 4.6.0, 4 cores shared with other jobs. Timings: `build/truemeasure_bench_perf fixtures/requests/oblique_60mm.json 100` (wall clock, `steady_clock`, 100 repeated measurements of the same pair on the 1600 x 1200 fixture).

## Hotspot found

The real-photo bench measures 2,690 point pairs on 16 photographs under two gates, and the viewer measures one pair per click. Both used `measure_request_overridden`, which decoded the PNG and ran ArUco marker detection on every call although only the two points change.

Callgrind of one CLI measurement (423.6 M instructions total): inclusive cost of `cv::aruco::detectMarkers` 33.8 % (of which `adaptiveThreshold` 27.4 %), `cv::imdecode` 24.4 %. The point-dependent work (homography, sensitivity samples) was not in the top entries. After the change, a profile of repeated measurements is dominated by one-time decode and detection, not per-call work.

## Fix

`BatchMeasurer` (`include/truemeasure/engine.hpp`) decodes the image and detects markers once and re-uses them for every point pair. `measure_request_overridden` now uses it. Results are identical; `tests/test_geometry.cpp` checks that.

## Before and after

| Path | ms per measurement (3 runs, 100 calls each) |
| --- | --- |
| One-shot (decode + detect every call), before | 33.2, 34.0, 32.5 |
| `BatchMeasurer`, after | 1.07, 1.04, 1.07 |

About 31 times faster per repeated measurement. Command-line start-up of a single measurement is unchanged (about 70 ms, dominated by process start and library loading). Reproduce: `make build && ./build/truemeasure_bench_perf`.
