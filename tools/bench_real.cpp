// Real-photo bench: measures pairs of ChArUco chessboard corners with the TrueMeasure engine and
// compares them with the printed board geometry. The saddle corners are found by a detector that
// is independent of the marker-corner fit (cv::aruco::interpolateCornersCharuco).
#include "truemeasure/engine.hpp"

#include <nlohmann/json.hpp>
#include <opencv2/aruco/charuco.hpp>
#include <opencv2/calib3d.hpp>
#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>

#include <algorithm>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>

namespace fs = std::filesystem;
using json = nlohmann::json;
using namespace truemeasure;

namespace {

// Industrial Calibration test_set_charuco (Apache-2.0): 5 x 7 squares, DICT_6X6_250.
constexpr int kSquaresX = 5;
constexpr int kSquaresY = 7;
constexpr float kSquareMm = 36.195f;
constexpr float kMarkerMm = 18.256f;
// Camera intrinsics published with the same data set (cal_data.yaml); used only for the 3D view.
constexpr double kFx = 1352.02747, kFy = 1356.14287, kCx = 789.67065, kCy = 627.2995;

struct Profile {
  std::string name;
  bool relaxed;
};

double round_to(double v, int decimals) {
  const double f = std::pow(10.0, decimals);
  return std::round(v * f) / f;
}

json request_json(const fs::path &image, const fs::path &board, double ax, double ay, double bx,
                  double by, const Profile &profile, double corner_tol, double scale_tol) {
  json r = {{"schema", "truemeasure.request"},
            {"schema_version", 1},
            {"board_id", "charuco-5x7-6x6_250"},
            {"board_file", fs::absolute(board).string()},
            {"image", fs::absolute(image).string()},
            {"coplanar_attestation", true},
            {"points_px", json::array({json{{"id", "a"}, {"x", ax}, {"y", ay}},
                                       json{{"id", "b"}, {"x", bx}, {"y", by}}})},
            {"camera", json{{"model", "none"}}},
            {"scale_tolerance_mm", scale_tol},
            {"endpoint_click_tolerance_px", 1.0},
            {"marker_corner_tolerance_px", corner_tol}};
  if (profile.relaxed) {
    r["calibration_gate_mm"] = json{{"rms", 1.0}, {"corner", 2.0}};
  }
  return r;
}

} // namespace

int main(int argc, char **argv) {
  fs::path images = "data/real", work = "out/bench", out = "demo/public/data/real.json",
           photos = "demo/public/data/photos";
  double corner_tol = 1.5, scale_tol = 0.3;
  for (int i = 1; i + 1 < argc; i += 2) {
    const std::string k = argv[i];
    if (k == "--images")
      images = argv[i + 1];
    else if (k == "--work")
      work = argv[i + 1];
    else if (k == "--out")
      out = argv[i + 1];
    else if (k == "--photos")
      photos = argv[i + 1];
    else if (k == "--corner-tol")
      corner_tol = std::stod(argv[i + 1]);
    else if (k == "--scale-tol")
      scale_tol = std::stod(argv[i + 1]);
    else {
      std::cerr << "unknown option " << k << "\n";
      return 1;
    }
  }
  fs::create_directories(work);
  fs::create_directories(photos);
  fs::create_directories(out.parent_path());

  auto dict = cv::aruco::getPredefinedDictionary(cv::aruco::DICT_6X6_250);
  auto board = cv::aruco::CharucoBoard::create(kSquaresX, kSquaresY, kSquareMm, kMarkerMm, dict);
  json board_json = {{"schema", "truemeasure.board"},       {"schema_version", 1},
                     {"board_id", "charuco-5x7-6x6_250"},   {"units", "millimetre"},
                     {"origin", "top_left_x_right_y_down"}, {"dictionary", "DICT_6X6_250"},
                     {"marker_size_mm", kMarkerMm},         {"width_mm", kSquaresX * kSquareMm},
                     {"height_mm", kSquaresY * kSquareMm},  {"markers", json::array()}};
  for (std::size_t i = 0; i < board->ids.size(); ++i) {
    const auto &p = board->objPoints[i][0];
    board_json["markers"].push_back({{"id", board->ids[i]},
                                     {"x_mm", round_to(p.x, 4)},
                                     {"y_mm", round_to(p.y, 4)},
                                     {"corner", "top_left"}});
  }
  const fs::path board_path = work / "charuco-5x7-6x6_250.json";
  std::ofstream(board_path) << board_json.dump(2) << "\n";

  const std::vector<Profile> profiles = {{"strict", false}, {"bench", true}};
  cv::Mat K = (cv::Mat_<double>(3, 3) << kFx, 0, kCx, 0, kFy, kCy, 0, 0, 1);

  json doc = {
      {"schema", "truemeasure.real_bench"},
      {"engine_version", TRUEMEASURE_VERSION},
      {"opencv", CV_VERSION},
      {"intrinsics", json{{"fx", kFx}, {"fy", kFy}, {"cx", kCx}, {"cy", kCy}}},
      {"tolerances",
       json{{"marker_corner_px", corner_tol}, {"scale_mm", scale_tol}, {"endpoint_click_px", 1.0}}},
      {"board", json{{"id", "charuco-5x7-6x6_250"},
                     {"width_mm", kSquaresX * kSquareMm},
                     {"height_mm", kSquaresY * kSquareMm},
                     {"square_mm", kSquareMm},
                     {"marker_mm", kMarkerMm},
                     {"markers", board_json["markers"]}}},
      {"photos", json::array()}};

  // Aggregates per profile.
  struct Agg {
    int pairs = 0, measured = 0, covered = 0;
    double sum_abs = 0, sum_sq = 0, max_abs = 0;
    std::vector<double> widths;
  };
  std::map<std::string, Agg> agg;

  for (int n = 0; n < 16; ++n) {
    const fs::path img_path = images / (std::to_string(n) + ".png");
    cv::Mat img = cv::imread(img_path.string(), cv::IMREAD_GRAYSCALE);
    if (img.empty()) {
      std::cerr << "missing " << img_path << "\n";
      return 1;
    }
    std::vector<std::vector<cv::Point2f>> mc;
    std::vector<int> mids;
    auto params = cv::aruco::DetectorParameters::create();
    params->cornerRefinementMethod = cv::aruco::CORNER_REFINE_SUBPIX;
    cv::aruco::detectMarkers(img, dict, mc, mids, params);
    std::vector<cv::Point2f> cc;
    std::vector<int> cids;
    cv::aruco::interpolateCornersCharuco(mc, mids, img, board, cc, cids);

    json photo = {{"index", n},
                  {"file", "photos/" + std::to_string(n) + ".jpg"},
                  {"width", img.cols},
                  {"height", img.rows},
                  {"charuco", json::array()}};
    std::vector<cv::Point2d> truth;
    for (std::size_t k = 0; k < cids.size(); ++k) {
      const auto &t = board->chessboardCorners[static_cast<std::size_t>(cids[k])];
      truth.emplace_back(t.x, t.y);
      photo["charuco"].push_back({{"id", cids[k]},
                                  {"px", round_to(cc[k].x, 2)},
                                  {"py", round_to(cc[k].y, 2)},
                                  {"x_mm", round_to(t.x, 3)},
                                  {"y_mm", round_to(t.y, 3)}});
    }
    cv::Mat color;
    cv::imread(img_path.string(), cv::IMREAD_COLOR).copyTo(color);
    cv::imwrite((photos / (std::to_string(n) + ".jpg")).string(), color,
                {cv::IMWRITE_JPEG_QUALITY, 78});

    // Camera pose of the board plane for the 3D view (nominal intrinsics, no distortion).
    if (mids.size() >= 4) {
      std::vector<cv::Point3f> obj;
      std::vector<cv::Point2f> imgp;
      for (std::size_t k = 0; k < mids.size(); ++k) {
        const auto idx =
            std::find(board->ids.begin(), board->ids.end(), mids[k]) - board->ids.begin();
        for (int c = 0; c < 4; ++c) {
          const auto &p =
              board->objPoints[static_cast<std::size_t>(idx)][static_cast<std::size_t>(c)];
          obj.emplace_back(p.x, p.y, 0.f);
          imgp.push_back(mc[k][static_cast<std::size_t>(c)]);
        }
      }
      cv::Mat rvec, tvec, R;
      if (cv::solvePnP(obj, imgp, K, cv::noArray(), rvec, tvec, false, cv::SOLVEPNP_IPPE)) {
        cv::Rodrigues(rvec, R);
        cv::Mat C = -R.t() * tvec;
        photo["pose"] = {{"camera_mm", {C.at<double>(0), C.at<double>(1), C.at<double>(2)}},
                         {"R",
                          {R.at<double>(0, 0), R.at<double>(0, 1), R.at<double>(0, 2),
                           R.at<double>(1, 0), R.at<double>(1, 1), R.at<double>(1, 2),
                           R.at<double>(2, 0), R.at<double>(2, 1), R.at<double>(2, 2)}}};
      }
    }
    json mk = json::array();
    for (std::size_t k = 0; k < mids.size(); ++k) {
      json corners = json::array();
      for (const auto &p : mc[k])
        corners.push_back({round_to(p.x, 2), round_to(p.y, 2)});
      mk.push_back({{"id", mids[k]}, {"corners_px", corners}});
    }
    photo["markers"] = mk;

    // Seeded pair: the two chessboard corners farthest apart on the board.
    int sa = -1, sb = -1;
    double best = -1;
    for (std::size_t a = 0; a < truth.size(); ++a)
      for (std::size_t b = a + 1; b < truth.size(); ++b) {
        const double d = std::hypot(truth[a].x - truth[b].x, truth[a].y - truth[b].y);
        if (d > best) {
          best = d;
          sa = static_cast<int>(a);
          sb = static_cast<int>(b);
        }
      }
    photo["seed_pair"] = json::array({sa, sb});
    photo["pairs"] = json::array();
    for (std::size_t a = 0; a < truth.size(); ++a)
      for (std::size_t b = a + 1; b < truth.size(); ++b)
        photo["pairs"].push_back(
            {static_cast<int>(a), static_cast<int>(b),
             round_to(std::hypot(truth[a].x - truth[b].x, truth[a].y - truth[b].y), 3),
             json::object()});

    for (const auto &profile : profiles) {
      const fs::path req_path = work / (std::to_string(n) + "_" + profile.name + ".json");
      const auto a0 = sa >= 0 ? cc[static_cast<std::size_t>(sa)] : cv::Point2f(1, 1);
      const auto b0 = sb >= 0 ? cc[static_cast<std::size_t>(sb)] : cv::Point2f(2, 2);
      std::ofstream(req_path) << request_json(img_path, board_path, a0.x, a0.y, b0.x, b0.y, profile,
                                              corner_tol, scale_tol)
                                     .dump(2)
                              << "\n";
      BatchMeasurer measurer(req_path);
      json prof;
      if (!measurer.ok()) {
        prof = {{"status", "rejected"}, {"message", measurer.load_error().message}};
        photo[profile.name] = prof;
        continue;
      }
      const Result seed = measurer.measure({{"a", a0.x, a0.y}, {"b", b0.x, b0.y}}, true);
      prof = {
          {"status", status_name(seed.status)},
          {"category", seed.category},
          {"message", seed.message},
          {"fit_rms_mm", seed.rms_residual_mm ? json(*seed.rms_residual_mm) : json(nullptr)},
          {"check_rms_mm", seed.check_residual_mm ? json(*seed.check_residual_mm) : json(nullptr)},
          {"fit_ids", seed.fit_ids},
          {"check_ids", seed.check_ids},
          {"hull_area_mm2", seed.hull_area_mm2 ? json(*seed.hull_area_mm2) : json(nullptr)}};
      if (seed.status == Status::Measured && n >= 0) {
        const fs::path ann = photos / (std::to_string(n) + "_" + profile.name + "_annotated.jpg");
        const fs::path tmp = work / "annotated.png";
        if (write_annotation(img_path, seed, tmp)) {
          cv::imwrite(ann.string(), cv::imread(tmp.string()), {cv::IMWRITE_JPEG_QUALITY, 78});
          prof["annotated"] = "photos/" + ann.filename().string();
        }
      }
      photo[profile.name] = prof;
      auto &ag = agg[profile.name];
      std::size_t pair_index = 0;
      for (std::size_t a = 0; a < truth.size(); ++a)
        for (std::size_t b = a + 1; b < truth.size(); ++b) {
          const double d_true = std::hypot(truth[a].x - truth[b].x, truth[a].y - truth[b].y);
          const Result r =
              measurer.measure({{"a", cc[a].x, cc[a].y}, {"b", cc[b].x, cc[b].y}}, true);
          ++ag.pairs;
          json cell;
          if (r.status == Status::Measured && r.distance_mm && r.sensitivity_mm) {
            const double err = *r.distance_mm - d_true;
            ++ag.measured;
            ag.sum_abs += std::fabs(err);
            ag.sum_sq += err * err;
            ag.max_abs = std::max(ag.max_abs, std::fabs(err));
            const bool cov = r.sensitivity_mm->low <= d_true && d_true <= r.sensitivity_mm->high;
            ag.covered += cov ? 1 : 0;
            ag.widths.push_back(r.sensitivity_mm->high - r.sensitivity_mm->low);
            cell = json::array({*r.distance_mm, r.sensitivity_mm->low, r.sensitivity_mm->high});
            if (r.endpoints_mm && r.endpoints_mm->size() == 2) {
              for (const auto &e : *r.endpoints_mm) {
                cell.push_back(round_to(e.x, 2));
                cell.push_back(round_to(e.y, 2));
              }
            }
          } else {
            cell = r.category;
          }
          photo["pairs"][pair_index++][3][profile.name] = cell;
        }
    }
    if (n == 0) {
      BatchMeasurer unattested(work / "0_bench.json");
      const Result held =
          unattested.measure({{"a", cc[0].x, cc[0].y}, {"b", cc[1].x, cc[1].y}}, false);
      doc["unattested"] = {{"status", status_name(held.status)},
                           {"category", held.category},
                           {"message", held.message}};
    }
    doc["photos"].push_back(photo);
    std::cerr << "photo " << n << ": corners " << cids.size() << "\n";
  }

  json summary = json::object();
  for (const auto &kv : agg) {
    const Agg &a = kv.second;
    auto w = a.widths;
    std::sort(w.begin(), w.end());
    summary[kv.first] = {
        {"pairs", a.pairs},
        {"measured", a.measured},
        {"covered", a.covered},
        {"mae_mm", a.measured ? round_to(a.sum_abs / a.measured, 3) : 0.0},
        {"rmse_mm", a.measured ? round_to(std::sqrt(a.sum_sq / a.measured), 3) : 0.0},
        {"max_abs_mm", round_to(a.max_abs, 3)},
        {"coverage", a.measured ? round_to(static_cast<double>(a.covered) / a.measured, 4) : 0.0},
        {"median_width_mm", w.empty() ? 0.0 : round_to(w[w.size() / 2], 2)}};
  }
  doc["summary"] = summary;
  std::ofstream(out) << doc.dump() << "\n";
  std::cout << summary.dump(2) << "\n";
  return 0;
}
