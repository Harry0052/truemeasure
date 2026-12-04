.PHONY: build test lint format fetch-data demo-data demo-build demo e2e screenshot sanitize coverage profile clean
JOBS ?= 2
export DEMO_PORT ?= 4173

build:
	cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER=g++
	cmake --build build -j$(JOBS)

test: build
	ctest --test-dir build --output-on-failure

lint:
	clang-format --dry-run -Werror src/*.cpp include/truemeasure/*.hpp tests/test_main.cpp tests/test_geometry.cpp tools/bench_real.cpp tools/bench_perf.cpp

format:
	clang-format -i src/*.cpp include/truemeasure/*.hpp tests/test_main.cpp tests/test_geometry.cpp tools/bench_real.cpp tools/bench_perf.cpp

fetch-data:
	./scripts/fetch_data.sh

demo-data: build
	mkdir -p out
	./scripts/build_demo_data.sh

demo-build: demo-data
	cd demo && npm ci && npm run build

# One command: build the engine, regenerate data from real photos, build the site, serve it.
demo: demo-build
	cd demo && npm run preview

e2e: demo-build
	cd demo && npm run e2e -- --trace off

screenshot: demo-build
	mkdir -p docs/assets
	cd demo && node scripts/screenshot.mjs ../docs/assets/demo.png

sanitize:
	cmake -S . -B build-san -G Ninja -DCMAKE_BUILD_TYPE=Debug -DCMAKE_CXX_COMPILER=g++ -DTRUEMEASURE_SANITIZERS=ON
	cmake --build build-san -j$(JOBS)
	ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 UBSAN_OPTIONS=halt_on_error=1 ctest --test-dir build-san --output-on-failure

coverage:
	cmake -S . -B build-cov -G Ninja -DCMAKE_BUILD_TYPE=Debug -DCMAKE_CXX_COMPILER=g++ -DTRUEMEASURE_COVERAGE=ON
	cmake --build build-cov -j$(JOBS)
	ctest --test-dir build-cov --output-on-failure
	mkdir -p out
	gcovr -r . --filter 'src/' --filter 'include/' --txt-summary --json-summary out/coverage.json build-cov

clean:
	rm -rf build build-san build-cov out demo/dist demo/public/data
