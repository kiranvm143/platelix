#!/bin/sh
# Put together what wrangler takes: the worker in dist/, and the site's files in public/.
set -eu
cd "$(dirname "$0")/../.."
sh scripts/build.sh worker signup
cd examples/worker
mkdir -p dist
cp ../../dist/worker.wasm worker.mjs ../../js/platelix-server.js dist/
cp ../../dist/signup.wasm public/app.wasm
cp ../../js/platelix.js public/
