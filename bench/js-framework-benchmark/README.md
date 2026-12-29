# The entry for js-framework-benchmark

[js-framework-benchmark](https://github.com/krausest/js-framework-benchmark) times the same table in many frameworks. `platelix/` is our entry: copy it to `frameworks/keyed/platelix` in a fork of that repository. It has not been sent.

Before sending it:

1. Release Platelix, put that version in `platelix/package.json`, and run `npm run build-prod-force` there. It fetches the release by its tag and compiles the app. The result is in `bundled-dist` and goes in too, because the machine that runs the benchmark has no Blood compiler.
2. In their repository, start the server with `npm start`, then `npm run rebuild-ci keyed/platelix`. It builds the entry, runs every benchmark once, and checks that rows are keyed.
3. `node check.mjs` here compares each step with their reference entry, tag by tag.

`PULL_REQUEST.md` holds the title and the text to send.
