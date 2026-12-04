// Before/after timing for the repeated-measurement hotspot (see docs/PERFORMANCE.md).
// "one-shot" decodes the photograph and detects markers on every call (the previous behaviour);
// "batch" does that once through BatchMeasurer and re-uses it.
#include "truemeasure/engine.hpp"

#include <chrono>
#include <iostream>

int main(int argc, char **argv) {
  const std::filesystem::path request = argc > 1 ? argv[1] : "fixtures/requests/oblique_60mm.json";
  const int n = argc > 2 ? std::stoi(argv[2]) : 100;
  const std::vector<truemeasure::RequestPoint> pts = {{"a", 641.4718, 624.1371},
                                                      {"b", 934.9789, 645.8333}};
  using clock = std::chrono::steady_clock;
  auto t0 = clock::now();
  double sink = 0;
  for (int i = 0; i < n; ++i)
    sink += truemeasure::measure_request_overridden(request, pts, true).distance_mm.value_or(0);
  auto t1 = clock::now();
  truemeasure::BatchMeasurer batch(request);
  for (int i = 0; i < n; ++i)
    sink += batch.measure(pts, true).distance_mm.value_or(0);
  auto t2 = clock::now();
  const auto ms = [](auto a, auto b) {
    return std::chrono::duration<double, std::milli>(b - a).count();
  };
  std::cout << "calls " << n << "\none-shot ms/call " << ms(t0, t1) / n << "\nbatch ms/call "
            << ms(t1, t2) / n << "\nchecksum " << sink << "\n";
  return 0;
}
