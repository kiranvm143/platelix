#!/bin/sh
# Rebuild both apps from fresh snapshots, check they agree, then time them.
# BLOOD_WEB is a checkout of github.com/anomalyco/blood-web. Needs blood, bun, node and playwright.
set -eu
cd "$(dirname "$0")"
rival="${BLOOD_WEB:-../blood-web}"
if [ "${1:-}" != "--no-snapshot" ]; then
  mkdir -p snapshot
  rm -rf snapshot/platelets snapshot/web
  cp -r ../pkg/platelets snapshot/platelets
  cp -r "$rival/pkg/web" snapshot/web
  rm -f snapshot/*/*_tests.blood
fi
mkdir -p out
for app in platelets web; do
  blood build ${app}_table.root -o out/$app.wasm --emit cdylib --target wasm32-unknown-unknown --opt "${OPT:-z}"
done
bun build ../js/platelets.js --minify --outfile out/platelets.js >/dev/null
cp "$rival/js/blood-dom.min.js" out/web.js
node bench.mjs
