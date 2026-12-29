#!/bin/sh
# Build every example (or the ones named) to dist/NAME.wasm.
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
[ $# -gt 0 ] || set -- todo shop signup site pages ranking kit gallery log motion stream files feed teas connect steady languages offline islands live worker tasks tasks_server market_server kept_server board office draw synth synth_sound stress hostile
# `blood build` alone turns code that fails the check into a crash at run time.
blood check
case " $* " in *" shop "*) blood build shop_server.main -o dist/shop_server;; esac
case " $* " in *" signup "*) blood build signup_server.main -o dist/signup_server;; esac
case " $* " in *" stream "*) blood build stream_server.main -o dist/stream_server;; esac
case " $* " in *" connect "*) blood build connect_server.main -o dist/connect_server;; esac
case " $* " in *" languages "*) blood build languages_server.main -o dist/languages_server;; esac
case " $* " in *" hostile "*) blood build hostile_server.main -o dist/hostile_server;; esac
case " $* " in *" live "*) set -- $(echo " $* " | sed "s/ live / live_server /");; esac
for app in "$@"; do
  blood build "$app.root" -o "dist/$app.wasm" --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
done
