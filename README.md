<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/platelix-wordmark-dark.svg">
  <img src="brand/platelix-wordmark.svg" alt="Platelix" height="96">
</picture>

**The Blood UI framework agents get right the first time.** Made for the developers who review their work.

Platelix is a small, fast web UI framework for [Blood](https://github.com/anomalyco/blood). When a value changes, only the parts of the page that read it are updated.

In [our small test](docs/agents.md), a small AI model built five of five apps with all 85 requirements met, and nobody corrected its work.

[See it running](https://kiranvm143.github.io/platelix/) · [Guide](docs/guide.md) · [For coding agents](docs/PLATELIX.md) · [What comes next](docs/roadmap.md)

> [!WARNING]
> Platelix is new, and Blood itself is pre-alpha. Use it to experiment, not in production.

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

The button is built once. A click changes one text node.

## Quick start

You need Blood 0.0.25 with Clang 16 or newer and `wasm-ld`, and Node. To install Blood:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
```

Then clone this repository, and from the folder where you keep projects:

```sh
node path/to/platelix/cli/platelix.mjs new counter
cd counter
node path/to/platelix/cli/platelix.mjs dev
```

Open the address it prints and edit the app. The page reloads when you save, and a mistake shows over the page while the last good version keeps running. `platelix build` writes a `dist/` folder ready for any web server.

## Made for coding agents

Most Platelix apps will be written by agents and reviewed by people. So a new project comes with one file that explains everything, tests that run without a browser, and errors that say how to fix them. We gave five plain-language tasks to a small, cheap model and tested the results in a real browser: with 0.6 it met 79 of 85 requirements, and with 0.7 all 85. It is a small sample, and [the details](docs/agents.md) say what it does not show.

## What works

- Values that update the page by themselves, with nothing to wire up
- Conditional parts and keyed lists that move only the rows that are out of order
- Forms with accessible errors, server errors and no double sending
- Nested pages, guards, search in the address, and scroll position kept on Back
- Shared requests, retries, file uploads with progress, and live updates
- Dialogs, announcements and a cursor that follows page changes
- A [component kit](docs/guide.md#ready-made-components): menu, combobox, tabs, sortable headings and toasts, all by keyboard
- [Lists of 100,000 rows](docs/guide.md#long-lists) that scroll smoothly, as only the visible ones exist
- [Motion](docs/guide.md#motion): parts fade out before they go, rows slide, pages cross-fade
- [Styles](docs/guide.md#styles) in plain CSS beside the code, where a misspelt or unused class fails the build
- [JavaScript libraries](docs/guide.md#charts-maps-and-other-javascript-libraries) such as charts and maps, request headers, storage, the clipboard and WebSockets
- [Failures that stay small](docs/guide.md#when-things-go-wrong): an event that fails is undone, and the rest of the page goes on
- [A warning about unsaved work](docs/guide.md#unsaved-work), and [changes that show at once](docs/guide.md#changes-that-show-at-once) and undo themselves if refused
- [An inspector](docs/guide.md#seeing-why-something-ran) that says why each thing ran, and edits that keep the app's state
- [Several languages](docs/guide.md#languages): plurals, numbers, dates and right-to-left, where a missing or misspelt text fails the build
- [Apps that work offline](docs/guide.md#offline) and can be installed, with changes sent when the connection is back
- [Static sites](docs/guide.md#static-sites), with pages that send no code at all, and [forms that work without JavaScript](docs/guide.md#forms-without-javascript)
- A date picker, a tree and a grid for the keyboard, in any language
- [2D drawing, WebGL and sound](docs/guide.md#graphics-and-sound) from Blood
- [Dragging, gestures, shortcuts and what the screen is like](docs/guide.md#pointers-keys-and-sizes)
- [Cleaned HTML](docs/guide.md#html-from-text) from other people
- [Small apps on a plain page](docs/guide.md#islands), each started when it is wanted
- [Whole apps on your server](docs/guide.md#apps-that-run-on-the-server), one for each visitor, and [Cloudflare Workers](docs/guide.md#cloudflare-workers)
- [Server functions](docs/guide.md#server-functions): a page calls code on your server, and the compiler checks both sides
- SVG
- Pages rendered on a server and taken over by the browser as they stand, with [slow answers following the page](docs/guide.md#slow-answers-later)
- Components with their own state, and derived values
- A dev server with live reload, and a build-time check for shape mistakes
- [Tests without a browser](docs/guide.md#testing-without-a-browser) that press and read by the names a person sees
- For coding agents: [a short guide](docs/PLATELIX.md) and [a list of every function](docs/PLATELIX-API.md), kept true by tests, and errors that say how to fix them

Views only read state, and event handlers change it. The compiler enforces that.

## What does not work yet

- **A published package.** `platelix new` copies the framework into your project.
- **Phones, Safari and Firefox** have not been tried. Tests run in Chromium.
- **macOS and Windows** have not been tried. Tests run on Linux.

What comes next is in the [roadmap](docs/roadmap.md).

The view function must also keep a fixed shape. If an app breaks the rule, `platelix check` usually finds it; if not, the event it happens in is undone, with a message in the console. See [the one rule](docs/guide.md#the-one-rule-a-fixed-shape).

## Benchmark

| Script time, ms (lower is better) | Platelix | Blood Web |
| --- | ---: | ---: |
| Create 1,000 rows | 9.97 | 12 |
| Replace 1,000 rows | 13 | 13 |
| Create 10,000 rows | 70 | 101 |
| Change every 10th of 1,000 | 0.64 | 1.04 |
| Change every 10th of 10,000 | 3.38 | 7.41 |
| Swap two rows | 0.51 | 0.55 |
| Select a row | 0.33 | 0.39 |
| Remove a row | 0.47 | 0.45 |
| Clear 1,000 rows | 5.12 | 4.54 |
| **Download, gzip** | **38.0 KB** | **60.0 KB** |

Swapping and removing rows are ties. Replacing and clearing 1,000 rows were a little slower than in Blood Web in both runs of this version. Script time is the framework's own work inside one click. The browser's layout, which is the same for both, takes longer than that for big lists, so whole-page differences are smaller: creating 1,000 rows takes 60 ms against 57 ms with layout.

Both apps show the same table, are built with `--opt z --lto full`, and are checked to give the same rows before timing. Medians of 15 runs in headless Chromium 159 on a shared 2-core cloud machine, 28 December 2026. Times moved by a third or more between runs there, so rerun it on yours: `BLOOD_WEB=path/to/blood-web sh bench/run.sh`. We wrote both apps, and corrections to the Blood Web one are welcome.

## Platelix or Blood Web?

[Blood Web](https://github.com/anomalyco/blood-web) is the framework from the makers of Blood. It is also experimental.

| | Platelix | Blood Web |
| --- | --- | --- |
| After an event | Re-reads only what uses a changed value | Builds a new view and compares it with the last one |
| Changing state | In the event handler | Handlers send messages to one update function |
| View code | Must keep a fixed shape | Ordinary `if` and `for` |
| Takes over server HTML | Yes, with no markers in it | Yes, with markers |
| Static sites | Yes | Yes |
| Several small apps on one page | Yes | Yes |
| Canvas, WebGL and audio | Yes | Yes, and sound made live in a worklet |
| Offline apps, languages, and a component kit with dates, trees and grids | Yes | No |
| Page addresses | Built in, with nesting and scroll position | Matching helper; apps handle history |

Choose Blood Web for the makers of Blood behind it, ordinary `if` and `for` in views, or sound made live. Platelix is for apps that live in the browser and change often.

## Learn more

- [Goals and where we stand](docs/goals.md)
- [Guide](docs/guide.md)
- [How it works](docs/how-it-works.md)
- [The short guide for coding agents](docs/PLATELIX.md)
- [What we measured with agents](docs/agents.md)
- [Security](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

The examples are [three small apps to copy from](examples/cookbook), [a to-do list](examples/todo/todo.blood), [a sign-up form](examples/signup/signup.blood), [nested pages](examples/pages/pages.blood), [uploads and live updates](examples/files/files.blood), [the component kit](examples/kit/kit.blood), [a hundred thousand rows](examples/log/log.blood), [motion](examples/motion/motion.blood), [JavaScript libraries and the browser](examples/connect/connect.blood), [failures and unsaved work](examples/steady/steady.blood), [a table sorted from the address](examples/ranking/ranking.blood), [a shop with loaded data](examples/shop/shop.blood) and [a server for it](examples/shop_server/main.blood), and [a server that sends slow parts later](examples/stream_server/main.blood).

## Licence

[MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.

## Taking part

[How to contribute](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a security problem](SECURITY.md) · [Release notes](CHANGELOG.md)
