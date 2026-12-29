Title: Add keyed/platelix

Text:

This adds a keyed entry for [Platelix](https://github.com/kiranvm143/platelix), a UI framework for the Blood language. The app is compiled to WebAssembly.

- The app is `app/table.blood`. It keeps one selected id for the whole table, uses the framework's own keyed list and click handlers, and does not touch the DOM itself.
- `bundled-dist` is included, because Blood compilers are rare. `build-prod` therefore does nothing. `npm run build-prod-force` compiles it again from the released source.
- Issue 1139 is set, as for other WebAssembly entries: the browser needs `'wasm-unsafe-eval'` in the content policy.
- The words come from a small generator with a fixed start, so every run has the same labels.
- It has no npm dependencies. Platelix is on GitHub and not yet in the npm registry.

`npm run rebuild-ci keyed/platelix` passes here.
