# Contributing

The supported build is the one in the README: Ubuntu 24.04, g++ 13, CMake, Ninja, OpenCV 4.6.x with ArUco, and nlohmann/json 3.11.3.

Before sending a change:

```bash
make lint
make test
```

A sanitizer build is available with `make sanitize`.

Regenerate fixtures only with `python3 tools/generate_fixtures.py` on OpenCV 4.6, and commit the images together with `fixtures/manifest.json`. Do not fetch photographs into the tree. Do not add credentials, access tokens, or personal data. Bench photos need an explicit redistribution note before they can be added.

Keep measurement code independent of file paths and the viewer. New withhold reasons need a fixture, an oracle row, and a null distance.
