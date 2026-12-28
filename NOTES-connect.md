# Notes for merging "Connect"

## For docs/guide.md

Put this after "Sending files" and "Live updates". It replaces nothing.

### Charts, maps and other JavaScript libraries

```blood
v.widget("chart", { s, r => std.json.encode(r.get(s.points)) }) { v =>
    v.attr("class", "chart")
    v.on_widget { s, cx => cx.set(mut s.picked, cx.input()) }
}
```

```js
// start.js
await mount(root, "/app.wasm", { widgets: {
  async chart(element, api) {
    const { Chart } = await import("./chart.js");       // or a plain function, without async
    const chart = new Chart(element, { onPick: (name) => api.send(name) });
    return { update(text) { chart.data(JSON.parse(text)); }, destroy() { chart.remove(); } };
  },
} });
```

`v.widget` makes a `<div>` that belongs to the library: Platelix never looks inside it, so put only attributes and handlers in the last closure. Give it a size in CSS, and an `aria-label` where the drawing says something.

- `update` gets the text once at the start and again when it changes. While a library is still loading, only the newest text waits for it.
- `destroy` runs when the element leaves the page, also if the library had not finished loading. Moving a row of a list keeps the element and what is drawn in it.
- `api.send(text)` runs `on_widget`. After the element has gone it does nothing.
- An error in the library is reported in the console, and the app goes on.
- A server prints the element empty, and the browser fills it.
- The text comes from your app and may hold what a person typed. A library that treats it as HTML undoes the protection you have elsewhere.

### Request headers

```blood
cx.header("Authorization", "Bearer $token")     // with every later request to your own server
cx.header("Authorization", "")                  // no longer
cx.header_for("https://api.example.com", "X-Key", key)
```

They go with `cx.fetch`, `cx.request` and every `Cache`. A request takes the headers as they are when it is made. What `cx.header` sets goes to the page's own origin only, and `cx.header_for` names the one other origin that gets its header. If a server redirects such a request to another origin, the request fails with status 0 and the headers are not sent there. (With `cx.header_for`, any redirect fails.)

`cx.upload`, `cx.listen` and `cx.connect` do not carry them. Use a cookie for those.

### Remembering things in the browser

```blood
v.on_saved("theme") { s, cx => cx.set(mut s.theme, cx.saved() ?? "light") }

cx.save("theme", "dark")
cx.forget("theme")
```

`on_saved` runs straight after the first page, before it is painted unless a server printed it, and again when another tab changes the value. `cx.saved()` is `.None` when there is nothing. Put it above an `on_route` that needs the value, and make a first request that needs it inside `on_saved`. Where storage is full or not allowed, nothing is kept, the console says so and the app goes on. Any script on your site can read what is saved, so an `HttpOnly` cookie is safer for a session.

### Copying

```blood
v.on_click { s, cx => cx.copy_text("copied", link) }
v.on_reply("copied") { s, cx => cx.set(mut s.note, if cx.ok() { "Copied." } else { "Copy it by hand." }) }
```

### WebSockets

```blood
cx.connect("chat", "/api/chat")
cx.send("chat", text)
cx.stop("chat")

v.on_reply("chat") { s, cx =>
    match cx.socket() {
        .Open => cx.set(mut s.online, true),
        .Message(text) => add(mut s, mut cx, text),
        .Closed => cx.set(mut s.online, false),
        .Unsent(text) => cx.reset(mut s.line, text),
    }
}
```

A lost connection is opened again after about half a second, then one, two and so on up to 30 to 45, and `.Closed` runs at every failed try. After `.Open`, ask for what you may have missed. The connection closes when the element with `on_reply` leaves the page; without such an element `cx.connect` does nothing. Text only. `.Unsent` is what you sent while there was no connection; what was on its way when it broke is lost without a word.

### For the testing tables

| | |
| --- | --- |
| `p.widgets("chart")`, `p.widget_sends("chart", 0, "Monday")` | The texts the widgets have, and an event from one |
| `p.waiting()[0].headers` | Such as `["authorization: Bearer x"]` |
| `platelix.Page.open_saved(init, [("theme", "dark")], app, "/")`, `p.saved("theme")` | Storage at the start, and now |
| `p.save_elsewhere("theme", "dark")`, `p.forget_elsewhere("theme")` | Another tab |
| `p.copied()`, `p.deny_copy()` | The clipboard |
| `p.accept(url)`, `p.message(url, text)`, `p.disconnect(url)`, `p.sent(url)`, `p.connections()` | WebSockets |

`examples/connect` uses all of this, and `tests/connect.mjs` has a server for it.

## For docs/reference.head.md, under "What the helpers do"

- **JavaScript libraries.** `v.widget("chart", { s, r => json }) { v => v.attr("class", "chart"); v.on_widget { s, cx => ... cx.input() ... } }`, with `widgets: { chart(element, api) { return { update(text) {}, destroy() {} } } }` given to `mount` in `start.js`. Only attributes and handlers go in the closure.
- **The browser.** `cx.header("Authorization", "Bearer $token")` for all later requests to your own server; `v.on_saved("key") { s, cx => ... cx.saved() ?? "" ... }` with `cx.save` and `cx.forget`; `cx.copy_text("tag", text)`, answered in `on_reply` with `cx.ok()`.
- **WebSockets.** `cx.connect("chat", "/api/chat")`, `cx.send("chat", text)`, and in `v.on_reply("chat")` a `match cx.socket() { .Open => ..., .Message(text) => ..., .Closed => ..., .Unsent(text) => ... }`. It reconnects by itself.

## For CHANGELOG.md

Connect: what the browser and JavaScript libraries offer.

- **`v.widget`** gives a JavaScript library, such as a chart or a map, an element of its own. It gets a text that follows signals, and `api.send` runs a handler in Blood. It may load late, moves with its row, and is taken down with its element.
- **`cx.header`** sends a header such as `Authorization` with every request to your own server, and never to another origin. `cx.header_for` names one that may have its own.
- **`v.on_saved`, `cx.save` and `cx.forget`** keep things in the browser and follow other tabs.
- **`cx.copy_text`** copies, and says whether it worked.
- **`cx.connect` and `cx.send`** use a WebSocket, which is opened again when it is lost.
- `platelix.Page` can test all of it without a browser.

The browser half grew by 0.76 KB, to 7.29 KB minified and gzipped. Tested in Chromium only.

`platelix.Request`, which `p.waiting()` answers, has a new field, `headers`.

## Known limits

- Uploads, server-sent events and WebSockets carry no headers. Browsers do not allow it for the last two, and an upload cannot be kept from following a redirect.
- `cx.save` reports a failure in the console only, not to the app.
- As with `on_reply`, one `on_saved` for a key and one `on_reply` for a tag at a time; the newest wins.
- WebSockets carry text only and have no subprotocols. Binary messages are ignored.
- `destroy` runs at once, so a widget inside a part with `v.animate` may go blank before it has faded.
- Browsers without `moveBefore` take a moved row out and put it back, which reloads an `<iframe>` in a widget.
- In `platelix.Page`, an address counts as your own when it does not start with `http://` or `https://`, and redirects are not acted out.

## Shared files that changed

- `signal.blood`, `view.blood`, `dom.blood`: one new variant or match arm each, and `DomNode.widget`.
- `page.blood`: `Page.links`, `Request.headers`, `Page.start` split out of `open_with`, one line each in `forget`, `settle`, `grant` and `draw`; `fail`, `under`, `run`, `reply`, `forget` and `settle` lost their `priv`, as `connect_page.blood` calls them.
- `js/platelix.js`: ops 40 to 46, the `widgets` option, three lines in `request`, one in `listen`, one in `forget`.
- `scripts/build.sh`, `scripts/test.sh`, `tests/cli.mjs`, `tests/access.mjs`, `workspace.blood`: the new example. `docs/PLATELIX-API.md` is made by `scripts/reference.mjs`; make it again after merging.
