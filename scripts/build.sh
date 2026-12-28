#!/bin/sh
# Build every example (or the ones named) to dist/NAME.wasm.
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
[ $# -gt 0 ] || set -- todo shop
for app in "$@"; do
  blood build "$app.root" -o "dist/$app.wasm" --emit cdylib --target wasm32-unknown-unknown --opt z
done
