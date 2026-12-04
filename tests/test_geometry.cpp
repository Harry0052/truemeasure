// Property tests: a measured distance is invariant under in-plane rotation, translation and
// uniform rescaling of the photograph; BatchMeasurer agrees with the one-shot path; the
// calibration gate and dictionary fields are validated.
#include "truemeasure/engine.hpp"

#include <nlohmann/json.hpp>
#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>

#include <cmath>
#include <filesystem>
#include <fstream>
#include <iostream>

namespace fs = std::filesystem;
using json = nlohmann::json;

namespace {
int g_failed = 0;
void expect(bool ok, const std::string &text) {
  if (!ok) {
    std::cerr << "FAIL " << text << "\n";
    ++g_failed;
  }
}
json read_json(const fs::path &p) {
  std::ifstream in(p);
  return json::parse(in);
}
void write_json(const fs::path &p, const json &j) {
  std::ofstream(p) << j.dump(2);
}
} // namespace

int main(int, char **argv) {
  const fs::path root = argv[1];
  const fs::path requests = root / "fixtures" / "requests";
  const fs::path temp = fs::temp_directory_path() / "truemeasure-geometry";
  fs::create_directories(temp);

  json base = read_json(requests / "oblique_60mm.json");
  const fs::path image_path = (requests / base["image"].get<std::string>()).lexically_normal();
  base["board_file"] =
      (requests / base["board_file"].get<std::string>()).lexically_normal().string();
  const cv::Mat image = cv::imread(image_path.string(), cv::IMREAD_COLOR);
  expect(!image.empty(), "fixture decodes");
  const cv::Point2d a(base["points_px"][0]["x"].get<double>(),
                      base["points_px"][0]["y"].get<double>());
  const cv::Point2d b(base["points_px"][1]["x"].get<double>(),
                      base["points_px"][1]["y"].get<double>());

  struct Variant {
    double angle_deg, scale, dx, dy;
  };
  const Variant variants[] = {{0, 1, 0, 0},     {17, 1, 0, 0},   {90, 1, 0, 0},
                              {180, 1, 0, 0},   {250, 1, 0, 0},  {0, 1, 60, -35},
                              {33, 1, -40, 25}, {0, 0.75, 0, 0}, {-12, 0.8, 30, 20}};
  double reference = 0;
  int index = 0;
  for (const auto &v : variants) {
    const cv::Size size(static_cast<int>(image.cols * 1.6), static_cast<int>(image.rows * 1.6));
    const cv::Point2f center(image.cols / 2.0f, image.rows / 2.0f);
    cv::Mat M = cv::getRotationMatrix2D(center, v.angle_deg, v.scale);
    M.at<double>(0, 2) += (size.width - image.cols) / 2.0 + v.dx;
    M.at<double>(1, 2) += (size.height - image.rows) / 2.0 + v.dy;
    cv::Mat warped;
    cv::warpAffine(image, warped, M, size, cv::INTER_CUBIC, cv::BORDER_REPLICATE);
    const fs::path png = temp / ("variant" + std::to_string(index) + ".png");
    cv::imwrite(png.string(), warped);
    auto map = [&](cv::Point2d p) {
      return cv::Point2d(M.at<double>(0, 0) * p.x + M.at<double>(0, 1) * p.y + M.at<double>(0, 2),
                         M.at<double>(1, 0) * p.x + M.at<double>(1, 1) * p.y + M.at<double>(1, 2));
    };
    const cv::Point2d ma = map(a), mb = map(b);
    json req = base;
    req["image"] = png.string();
    req["points_px"][0]["x"] = ma.x;
    req["points_px"][0]["y"] = ma.y;
    req["points_px"][1]["x"] = mb.x;
    req["points_px"][1]["y"] = mb.y;
    const fs::path req_path = temp / ("variant" + std::to_string(index) + ".json");
    write_json(req_path, req);
    const auto result = truemeasure::measure_request(req_path);
    const std::string tag = "variant " + std::to_string(index);
    expect(result.status == truemeasure::Status::Measured, tag + " measured: " + result.message);
    if (result.distance_mm) {
      if (index == 0)
        reference = *result.distance_mm;
      expect(std::abs(*result.distance_mm - 60.0) <= 0.6, tag + " close to 60 mm");
      expect(std::abs(*result.distance_mm - reference) <= 0.5, tag + " invariant vs identity");
    }
    ++index;
  }

  // BatchMeasurer returns the same answer as the one-shot path, and can be reused.
  const fs::path base_path = temp / "base.json";
  write_json(base_path, [&] {
    json r = base;
    r["image"] = image_path.string();
    return r;
  }());
  const std::vector<truemeasure::RequestPoint> pts = {{"a", a.x, a.y}, {"b", b.x, b.y}};
  truemeasure::BatchMeasurer batch(base_path);
  expect(batch.ok(), "batch loads");
  const auto first = batch.measure(pts, true);
  const auto second = batch.measure(pts, true);
  const auto oneshot = truemeasure::measure_request_overridden(base_path, pts, true);
  expect(first.distance_mm && oneshot.distance_mm && *first.distance_mm == *oneshot.distance_mm,
         "batch equals one-shot");
  expect(first.distance_mm && second.distance_mm && *first.distance_mm == *second.distance_mm,
         "batch is repeatable");
  expect(batch.measure(pts, false).category == "coplanarity_not_attested",
         "batch honours attestation");
  expect(batch.measure({{"a", NAN, 1}, {"b", 2, 2}}, true).category == "nonfinite_point",
         "batch rejects nonfinite");
  expect(batch.measure({{"a", -5, 1}, {"b", 2, 2}}, true).category == "point_outside_image",
         "batch rejects out-of-image");
  expect(batch.measure({{"a", 1, 1}}, true).category == "schema_invalid", "batch needs two points");

  // Calibration gate: bounded, and a tighter gate cannot measure what the default withholds.
  json gated = base;
  gated["image"] = image_path.string();
  gated["calibration_gate_mm"] = {{"rms", 9.0}, {"corner", 1.0}};
  write_json(temp / "gate_bad.json", gated);
  expect(truemeasure::measure_request(temp / "gate_bad.json").category == "schema_invalid",
         "oversized gate rejected");
  gated["calibration_gate_mm"] = {{"rms", 0.001}, {"corner", 0.001}};
  write_json(temp / "gate_tight.json", gated);
  expect(truemeasure::measure_request(temp / "gate_tight.json").category == "calibration_residual",
         "tight gate withholds");

  // Board dictionary must be one the engine supports.
  json board = read_json(base["board_file"].get<std::string>());
  board["dictionary"] = "DICT_5X5_50";
  write_json(temp / "board_bad.json", board);
  json bad = base;
  bad["image"] = image_path.string();
  bad["board_file"] = (temp / "board_bad.json").string();
  write_json(temp / "bad_dict.json", bad);
  expect(truemeasure::measure_request(temp / "bad_dict.json").category == "schema_invalid",
         "unsupported dictionary rejected");

  if (g_failed == 0)
    std::cout << "geometry tests passed\n";
  return g_failed == 0 ? 0 : 1;
}
