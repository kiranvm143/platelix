#!/bin/sh
# Everything that must pass before a change goes in. The browser tests need
# Playwright and axe-core: npm install.
set -eu
cd "$(dirname "$0")/.."
for f in js/*.js; do node --check --input-type=module < "$f"; done
blood test pkg/platelix/*_tests.blood examples/*/*_tests.blood
node scripts/reference.mjs --check
sh scripts/build.sh
node tests/todo.mjs
node tests/shop.mjs
node tests/signup.mjs
node tests/pages.mjs
node tests/ranking.mjs
node tests/kit.mjs
node tests/gallery.mjs
node tests/log.mjs
node tests/motion.mjs
node tests/files.mjs
node tests/fresh.mjs
node tests/early.mjs
node tests/connect.mjs
node tests/steady.mjs
node tests/languages.mjs
node tests/draw.mjs
node tests/synth.mjs
node tests/components.mjs
node tests/browser.mjs
node tests/static.mjs
node tests/offline.mjs
node tests/islands.mjs
node tests/phone.mjs
node tests/looks.mjs
node tests/access.mjs
node tests/server.mjs
node tests/stream.mjs
node tests/live.mjs
node tests/worker.mjs
node tests/functions.mjs
node tests/kept.mjs
node tests/security.mjs
node tests/cli.mjs
node tests/start.mjs
node tests/deploy.mjs
node tests/editor.mjs
node tests/host.mjs
node tests/parts.mjs
node tests/tools.mjs
node tests/bug.mjs
node tests/rewind.mjs
node tests/look.mjs
node tests/agent.mjs
node tests/upgrade.mjs
node tests/review.mjs
for seed in 1 2 3; do SEED=$seed node tests/stress.mjs; done
CRASH=1 SEED=4 node tests/stress.mjs
