<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/platelix-wordmark-dark.svg">
  <img src="brand/platelix-wordmark.svg" alt="Platelix" height="96">
</picture>

A web UI framework for [Blood](https://github.com/anomalyco/blood), built on signals. When a value changes, only the parts of the page that read it are updated.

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

Then clone this repository, and in it:

```sh
sh scripts/new.sh counter
sh scripts/build.sh counter
node scripts/serve.mjs counter
```

Open http://localhost:4173 and edit `examples/counter/counter.blood`. Build again and reload to see a change.

## What works

- Signals, with dependencies tracked for you
- Conditional parts and keyed lists that move only the rows that are out of order
- Forms, checkboxes and keyboard events
- Pages, links and the back button
- Loading data, sending JSON and timers
- SVG
- Rendering the first page to HTML on a server
- Testing an app natively, without a browser

Views only read state, and event handlers change it. The compiler enforces that.

## What does not work yet

- **Hydration.** The browser builds its own page and does not take over HTML from the server.
- **Component state.** An app has one state struct. Components are functions that share it.
- **Derived signals.** Work a value out where you show it, or store it when its inputs change.
- **Hot reload.** Build and reload by hand.
- **Packages.** There is no published release. Apps live in this repository's workspace.

The view function must also keep a fixed shape. An app that breaks the rule stops with a message. See [the one rule](docs/guide.md#the-one-rule-a-fixed-shape).

## Benchmark

| Script time, ms (lower is better) | Platelix | Blood Web |
| --- | ---: | ---: |
| Create 1,000 rows | 9.38 | 14 |
| Replace 1,000 rows | 16 | 15 |
| Create 10,000 rows | 77 | 107 |
| Change every 10th of 1,000 | 0.57 | 1.03 |
| Change every 10th of 10,000 | 2.92 | 7.53 |
| Swap two rows | 0.46 | 0.47 |
| Select a row | 0.24 | 0.33 |
| Remove a row | 0.33 | 0.40 |
| Clear 1,000 rows | 4.11 | 5.04 |
| **Download, gzip** | **35.2 KB** | **60.7 KB** |

Replacing and swapping rows are ties. Script time is the framework's own work inside one click. The browser's layout, which is the same for both, takes longer than that for big lists, so whole-page differences are smaller: creating 1,000 rows takes 56 ms against 65 ms with layout.

Both apps show the same table, are built with `--opt z`, and are checked to give the same rows before timing. Medians of 15 runs in headless Chromium 159 on a shared 2-core cloud machine, 28 December 2026. Times moved by a third or more between runs there, so rerun it on yours: `BLOOD_WEB=path/to/blood-web sh bench/run.sh`. We wrote both apps, and corrections to the Blood Web one are welcome.

## Platelix or Blood Web?

[Blood Web](https://github.com/anomalyco/blood-web) is the framework from the makers of Blood. It is also experimental.

| | Platelix | Blood Web |
| --- | --- | --- |
| After an event | Re-reads the bindings whose signals changed | Builds a new view and compares it with the last one |
| Changing state | In the event handler | Handlers send messages to one update function |
| View code | Must keep a fixed shape | Ordinary `if` and `for` |
| Takes over server HTML | No | Yes |
| Static sites and islands | No | Yes |
| Canvas, WebGL and audio | No | Yes |
| Page addresses | Built in | Matching helper; apps handle history |

Choose Blood Web for sites that are mostly content, or if you need server HTML to become interactive. Platelix is for apps that live in the browser and change often.

## Learn more

- [Goals and where we stand](docs/goals.md)
- [Guide](docs/guide.md)
- [How it works](docs/how-it-works.md)
- [Rules for coding agents](AGENTS.md)
- [Contributing](CONTRIBUTING.md)

The examples are [a to-do list](examples/todo/todo.blood) and [a shop with pages and loaded data](examples/shop/shop.blood).

## Licence

[MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
