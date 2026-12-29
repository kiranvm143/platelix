#!/bin/sh
# Compile the app again. Needs git and the Blood compiler (https://github.com/anomalyco/blood).
# PLATELIX is a checkout to use in place of the released version.
set -eu
cd "$(dirname "$0")"
version="$(node -p 'require("./package.json")["js-framework-benchmark"].frameworkVersion')"
from="${PLATELIX:-}"
if [ -z "$from" ]; then
  from="$(mktemp -d)"
  git clone --quiet --depth 1 --branch "v$version" https://github.com/kiranvm143/platelix "$from"
fi
rm -rf vendor bundled-dist
trap 'rm -rf vendor' EXIT
mkdir -p vendor bundled-dist
cp -r "$from/pkg/platelix" vendor/platelix
blood check
blood build table.root -o bundled-dist/table.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
npx --yes esbuild@0.25.0 --minify "$from/js/platelix.js" --outfile=bundled-dist/platelix.js
cp start.js bundled-dist/start.js
chmod 644 bundled-dist/*
