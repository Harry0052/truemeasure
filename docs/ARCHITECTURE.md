# Architecture

```mermaid
flowchart LR
  subgraph inputs
    IMG[photo PNG/JPEG] --> LIM[image limits and decode]
    REQ[request.json] --> PARSE[request and board parser]
    BRD[board.json] --> PARSE
  end
  LIM --> DET[ArUco marker detection]
  PARSE --> DET
  DET --> GEO[homography fit + hold-out check]
  GEO --> GATE{calibration gate, hull, attestation}
  GATE -- fails --> WH[withheld, reason]
  GATE -- passes --> UNC[deterministic sensitivity interval]
  UNC --> OUT[result JSON + annotation]
  OUT --> CLI[truemeasure CLI]
  OUT --> VIEW[loopback viewer]
  OUT --> BENCH[truemeasure_bench_real]
  BENCH --> SITE[demo/public/data JSON]
  SITE --> DEMO[static demo: canvas, three.js shader, charts]
```

Components (all in `src/`, public API in `include/truemeasure/`): `engine.cpp` (limits, parsing, detection, geometry, uncertainty, `BatchMeasurer`), `annotate.cpp`, `format.cpp`, `sha256.cpp`, `viewer.cpp`, `cli.cpp`. `tools/bench_real.cpp` and `tools/bench_perf.cpp` link the same core library.

## Coordinate frames

```mermaid
flowchart LR
  P["Pixel frame (u right, v down)<br/>photograph"] -- "undistort (declared camera)" --> U["Undistorted pixel frame"]
  U -- "homography H (fit to marker corners)" --> B["Board frame (x right, y down, mm)<br/>z = 0 on the printed plane"]
  B -- "solvePnP pose [R|t], demo only" --> C["Camera frame (x right, y down, z forward)"]
  B -- "(x, -y, -z)" --> W["three.js world (y up)"]
```

The engine only needs P to B: both clicked points are mapped through the same homography and the distance is taken in board millimetres, which is why it does not depend on camera position. The camera frame and three.js world are used by the demo's 3D view. Invariance of the measured distance under in-plane rotation, translation and uniform scaling of the photograph is a property test (`tests/test_geometry.cpp`).

The measured distance is valid only for points on the board plane; the operator attests coplanarity and the engine cannot check it.
