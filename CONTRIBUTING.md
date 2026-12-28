# Contributing

Bug reports and pull requests are welcome. For something large, open an issue first, so that nobody builds what cannot go in. How we treat each other is in the [code of conduct](CODE_OF_CONDUCT.md). Report security problems [in private](SECURITY.md).

## Set up

You need Linux, [Blood](https://github.com/anomalyco/blood) 0.0.25, Node 22, `clang` and `lld`. macOS and Windows have not been tried.

```sh
npm ci && npx playwright install chromium
sh scripts/test.sh      # everything, a few minutes
```

For one part, use `blood test pkg/platelix/*_tests.blood`, or build one example with `sh scripts/build.sh todo` and run its test with `node tests/todo.mjs`.

## Branches

- `main` always works and is what the next release is made of. Nobody pushes to it directly.
- Make a short-lived branch from `main` for one change, named after it, such as `fix-tab-focus` or `date-picker`.
- Open a pull request. The tests must pass. It is then squashed into one commit, and the branch is deleted.
- There are no long-lived development or release branches. Before 1.0, fixes go into the next release and not into old ones.

## Changes

- Add a test that fails without your change.
- If you change the byte format in `pkg/platelix/ops.blood`, change `pkg/platelix/dom.blood` and `js/platelix.js` too. [AGENTS.md](AGENTS.md) has the other rules of the code.
- Every public function has a `///` line. Run `node scripts/reference.mjs` after changing one.
- If you claim a gain in speed or size, show the figures from `bench/run.sh` before and after.
- You may use any tools, coding agents too. You must understand what you send and be able to answer questions about it.
- Do not add a dependency for people who use Platelix. For the tests, ask first.

## Releases

1. The version in `package.json` and a section in `CHANGELOG.md` go in with a pull request.
2. When its tests have passed on `main`, that commit is tagged `vX.Y.Z`. Tags are never moved.
3. Before 1.0 a new middle number may break apps, and the changelog says how to change them. The last number is for fixes only.

## Licence

Unless you say otherwise, your contribution is licensed under MIT or Apache-2.0, at the user's option, like the rest of the project. There is nothing to sign.
