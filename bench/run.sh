#!/bin/sh
# Build both apps from copies in a new temporary folder, check they agree, then time them.
# BLOOD_WEB is a checkout of github.com/anomalyco/blood-web. Needs blood, bun, node and playwright.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
rival="${BLOOD_WEB:?Set BLOOD_WEB to a checkout of github.com/anomalyco/blood-web}"
work="$(mktemp -d)"
mkdir "$work/snapshot"
cp -r "$here/workspace.blood" "$here/platelix_table" "$here/web_table" "$work/"
cp -r "$here/../pkg/platelix" "$work/snapshot/platelix"
cp -r "$rival/pkg/web" "$work/snapshot/web"
mkdir -p "$here/out"
cd "$work"
for app in platelix web; do
  blood build ${app}_table.root -o "$here/out/$app.wasm" --emit cdylib --target wasm32-unknown-unknown --opt "${OPT:-z}" --lto full
done
cd "$here"
bun build ../js/platelix.js --minify --outfile out/platelix.js >/dev/null
cp "$rival/js/blood-dom.min.js" out/web.js
node bench.mjs
