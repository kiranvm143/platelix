# Rules for coding agents

**Writing an app?** Read [docs/PLATELIX.md](docs/PLATELIX.md). It has the rules and complete apps; [docs/PLATELIX-API.md](docs/PLATELIX-API.md) lists every function. `platelix new NAME` puts both in each new project.

**Changing the framework?**

- `pkg/platelix/ops.blood` (writer), `pkg/platelix/dom.blood` (reader) and `js/platelix.js` (browser) share one byte format. Change all three together. The lists of refused attributes in `ssr.blood` and `js/platelix.js` must match too.
- Every public function needs a `///` line that says what it is for. Then run `node scripts/reference.mjs`, which rebuilds both files. Edit its opening rules in `docs/reference.head.md`.
- A new kind of mistake needs a clear message and a line in `advice` in `cli/project.mjs`.
- Test behaviour with `platelix.Page` first, and in a browser where the browser matters.
- Run `sh scripts/test.sh` before you finish.
