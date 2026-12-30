[![BloodPkg](https://bloodpkg.org/badge/kiranvm143/platelix.svg)](https://bloodpkg.org/pkg/kiranvm143/platelix/)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/platelix-wordmark-dark.svg">
  <img src="brand/platelix-wordmark.svg" alt="Platelix" height="96">
</picture>

**The Blood UI framework agents get right the first time.** Made for the developers who review their work.

Platelix is a free toolkit for building web apps in [Blood](https://github.com/anomalyco/blood), a new programming language from the makers of OpenCode. Your AI agent writes the app, and you get code that is easy to read and check.

[Website](https://kiranvm143.github.io/platelix/) · [Your first app](docs/start.md) · [Guide](docs/guide.md) · [Examples](examples) · [Working with an agent](docs/agents.md) · [For coding agents](docs/PLATELIX.md) · [Roadmap](docs/roadmap.md)

Here is a whole app, a button that counts its clicks:

```blood
namespace counter

pub struct State {
    pub count: platelix.Signal<u64>
}

pub fn init(mut cx: platelix.Cx) -> State {
    State { count: cx.signal(0) }
}

pub fn app(mut v: platelix.View<State>) {
    v.button { v =>
        v.on_click { s, cx => cx.update(mut s.count) { n => n += 1 } }
        v.show { s, r => "Clicked ${r.get(s.count)} times" }
    }
}
```

## Why Platelix

- **Simple.** You say what the page shows, and Platelix keeps it up to date. Everything is in one language, with no JavaScript to write.
- **Small and fast.** There is less to download than with Blood Web, the official framework, and big lists are quicker. [See the benchmark](docs/benchmark.md).
- **Made for AI agents.** Each project has a short guide that teaches your agent Platelix. It can test its own work, and errors say how to fix them. [Working with an agent](docs/agents.md).
- **Everything included.** Ready-made components, pages, forms, data, offline use and languages, in one package.

## Quick start

You need Node, Git, and Blood 0.0.25 with Clang 16 or newer and `wasm-ld` (on Ubuntu: `sudo apt install clang lld`). To install Blood:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
```

Then install Platelix and make your first app:

```sh
npm install -g platelix
platelix new counter
cd counter
platelix dev
```

Open the address it prints and edit the app. The page reloads when you save, and a mistake shows over the page while the last good version keeps running. `platelix build` writes a `dist/` folder ready for any web server, and `platelix deploy netlify` puts it online in one step. Cloudflare, Vercel and GitHub Pages work the same way.

## Features

**Interface**
- **Good looks from the start**, in light and dark and on a phone, that you can change with a few colours
- [Components](docs/guide.md#ready-made-components): buttons, fields, switches, menus, dialogs, drawers, tabs, toasts, date pickers, tables, trees and more, all ready for the keyboard
- [Long lists](docs/guide.md#long-lists) of 100,000 rows that scroll smoothly
- [Motion](docs/guide.md#motion), [dragging, gestures and shortcuts](docs/guide.md#pointers-keys-and-sizes)
- [Styles](docs/guide.md#styles) in plain CSS, where a misspelt class fails the build
- [Languages](docs/guide.md#languages): plurals, dates and right-to-left
- [2D drawing, WebGL and sound](docs/guide.md#graphics-and-sound)

**Pages and data**
- Nested pages, guards, and search in the address
- Forms with validation, server errors and file uploads
- Shared requests, retries, live updates, and [changes that show at once](docs/guide.md#changes-that-show-at-once)
- [Offline apps](docs/guide.md#offline) that people can install
- [Charts, maps and other JavaScript libraries](docs/guide.md#charts-maps-and-other-javascript-libraries)

**Server**
- [Server functions](docs/guide.md#server-functions), with types checked on both sides
- Server rendering, with [slow parts following the page](docs/guide.md#slow-answers-later)
- [Static sites](docs/guide.md#static-sites), and [small apps on a plain page](docs/guide.md#islands)
- [Apps that run on your server](docs/guide.md#apps-that-run-on-the-server), and [Cloudflare Workers](docs/guide.md#cloudflare-workers)
- [Forms that work without JavaScript](docs/guide.md#forms-without-javascript)

**Tools**
- A dev server that keeps your place when you save, with [an inspector](docs/guide.md#seeing-why-something-ran)
- **A bug becomes a test:** when your app fails, Platelix writes a test that does the same again
- **Review on one page:** `platelix review` shows what a change really adds
- **Every page on one sheet:** `platelix look` shows each page empty, loading, failed, on a phone and in the dark
- **Your agent can use the app** while it builds it: see the page, press, type and check its work, also over MCP
- **Go back in time**, and go from anything on the page to its line in the code
- [Tests without a browser](docs/guide.md#testing-without-a-browser)
- [Failures that stay small](docs/guide.md#when-things-go-wrong): one bad event is undone, and the app carries on

## Status

Platelix is young, and Blood itself is pre-alpha. Use it for experiments and side projects, not in production.

It is tested on Linux, in full with Chromium and mostly with Firefox and WebKit, the engine of Safari ([what has not passed there yet, and why](tests/engines.mjs)). Real phones, Safari itself, macOS and Windows have not been tried yet, and it is not in the npm registry yet, so npm fetches it from here. If something breaks, [tell us](https://github.com/kiranvm143/platelix/issues).

## Learn more

- [Guide](docs/guide.md) and [how it works](docs/how-it-works.md)
- [Platelix or Blood Web?](docs/benchmark.md#platelix-or-blood-web)
- [Coming from Blood Web](docs/from-blood-web.md): what each part becomes, and how to move an app across
- [The VS Code extension](editors/vscode): problems as you save, the commands and snippets
- [Goals](docs/goals.md) and [roadmap](docs/roadmap.md)
- [Release notes](CHANGELOG.md)

The examples are [three small apps to copy from](examples/cookbook), [a to-do list](examples/todo/todo.blood), [a sign-up form](examples/signup/signup.blood), [nested pages](examples/pages/pages.blood), [uploads and live updates](examples/files/files.blood), [every ready-made part](examples/gallery/gallery.blood), [a small app with some of them](examples/kit/kit.blood), [a hundred thousand rows](examples/log/log.blood), [motion](examples/motion/motion.blood), [JavaScript libraries and the browser](examples/connect/connect.blood), [failures and unsaved work](examples/steady/steady.blood), [a table sorted from the address](examples/ranking/ranking.blood), [pages whose data is there at the click](examples/teas/teas.blood), [a shop with loaded data](examples/shop/shop.blood) and [a server for it](examples/shop_server/main.blood), and [a server that sends slow parts later](examples/stream_server/main.blood).

## Taking part

[How to contribute](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a security problem](SECURITY.md)

## Licence

[MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
