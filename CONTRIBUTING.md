# Contributing

Bug reports and pull requests are welcome. For a bug, include your Blood version (`blood --version`), your browser, and the smallest view that shows it.

Before sending a change, run:

```sh
blood check --all-errors
blood lint
blood test pkg/platelix/*_tests.blood
sh scripts/build.sh
node tests/todo.mjs
node tests/shop.mjs
```

The last two need Playwright with Chromium.

- Add a test that fails without your change.
- If you change the byte format in `pkg/platelix/ops.blood`, change `pkg/platelix/ssr.blood` and `js/platelix.js` too.
- If you claim a speed gain, show the numbers from `bench/run.sh` before and after.
- Unless you say otherwise, your contribution is licensed under MIT or Apache-2.0, at the user's option, like the rest of the project.
