# Third-party notices

TrueMeasure does not vendor these libraries. The Ubuntu 24.04 packages below are the pinned builds. Regenerate the npm table with `scripts/gen_third_party.mjs`.

## Engine (C++, system packages, versions observed with `dpkg-query`)

| Component | Version | License | Role |
| --- | --- | --- | --- |
| OpenCV, including the contrib ArUco module | 4.6.0+dfsg-13.1ubuntu1 | Apache-2.0 | Image decode, marker detection, ChArUco interpolation, homography, pose |
| nlohmann/json | 3.11.3-1 | MIT | Request, board, and result JSON |

OpenCV source and terms: https://github.com/opencv/opencv. nlohmann/json: https://github.com/nlohmann/json.

Marker bits in `fixtures/images/` are produced by OpenCV `drawMarker` for `DICT_4X4_50`. The generated fixture files are part of this MIT-licensed project; checksums are in `fixtures/manifest.json`.

## Data

| Dataset | License | Use |
| --- | --- | --- |
| ROS-Industrial `industrial_calibration`, `test_set_charuco`, commit c275104eef312ec5a5e07d4e228d6e9e1038f1e4 | Apache-2.0 | 16 real photographs used by the bench and the demo; not committed, fetched by `scripts/fetch_data.sh`. Licence text in `data/real/LICENSE-industrial_calibration.txt`. |

## Demo (npm, direct dependencies, from demo/package-lock.json)

| Package | Version | License | Role |
| --- | --- | --- | --- |
| three | 0.187.0 | MIT | runtime (bundled into the demo) |
| @playwright/test | 1.63.0 | Apache-2.0 | development only |
| @types/node | 22.20.7 | MIT | development only |
| @types/three | 0.187.0 | MIT | development only |
| typescript | 5.9.3 | Apache-2.0 | development only |
| vite | 8.4.1 | MIT | development only |
