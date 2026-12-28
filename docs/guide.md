# Platelets guide

An app is a state struct, an `init` function that fills it, and a view function that describes the page.

## Signals

A signal is a value the page can depend on. Create them in `init`:

```blood
pub struct State { pub count: platelets.Signal<u64> }

pub fn init(mut cx: platelets.Cx) -> State {
    State { count: cx.signal(0) }
}
```

Reading and writing use two different handles, so a view cannot change state by accident.

| Where | Handle | What you can do |
| --- | --- | --- |
| Bindings | `r: Reader` | `r.get(s.count)` copies the value. `r.with(s.items) { x => ... }` reads it in place. Both subscribe the binding. |
| Handlers and `init` | `cx: Cx` | `cx.set(mut s.count, 5)`, `cx.update(mut s.count) { n => n += 1 }`, `cx.peek(s.count)`, `cx.signal(value)` |

`set` with an equal value is not a change. `update` always is.

State does not have to be in a signal. Plain fields work, but the page does not follow them. If a binding shows a plain field, change a signal it reads at the same time.

## Elements

Each HTML tag is a method that takes a body. Use `v.el("tag") { v => ... }` for tags without one.

```blood
v.button { v =>
    v.class("primary")
    v.attr("type", "button")
    v.on_click { s, cx => cx.update(mut s.count) { n => n += 1 } }
    v.show { s, r => "Clicked ${r.get(s.count)} times" }
}
```

| Call | Follows signals | Use |
| --- | --- | --- |
| `v.text("...")` | no | Fixed text |
| `v.attr(name, value)`, `v.class(name)` | no | Fixed attributes |
| `v.show { s, r => str }` | yes | Text |
| `v.bind(name) { s, r => str }` | yes | An attribute |
| `v.value { s, r => str }` | yes | A field's current value |
| `v.flag(name) { s, r => bool }` | yes | `checked`, `disabled` and other on/off properties |

Text is always inserted as text, never as HTML. `on...` attributes, `srcdoc` and `javascript:` links are refused.

## Events

`on_click`, `on_input`, `on_change`, `on_submit`, `on_keydown`, or `v.on("name")` for any other. `cx.input()` is the field's value, the key's name for key events, or `"true"` / `"false"` for a checkbox. Submitting a form never reloads the page.

## The one rule: a fixed shape

The view function runs again after every event, and Platelets recognises each binding by its position. So **do not use `if` or `for` around view calls.** Use `when` and `each`:

```blood
v.when({ s, r => r.get(s.open) }) { v => v.p { v => v.text("Hello") } }

v.each({ s, r => r.get(s.order) }) { v, id =>
    v.li { v => v.show { s, r => title(s, mut r, id) } }
}
```

`each` takes a list of `u64` keys. Keep items in a `Map<u64, Item>` and their order in a `Signal<Vec<u64>>`: changing one item then touches one row. Keys must be unique.

An `if` on something that never changes during a row's life, such as its `id`, is safe.

## Parts of a page

A component is a function: `fn price_tag(mut v: platelets.View<State>, id: u64) { ... }`. It can take any arguments, including closures.

## Pages

```blood
v.on_route { s, cx => cx.set(mut s.path, cx.input()) }
v.link("/item/3") { v => v.text("Tumbler") }
v.when({ s, r => r.get(s.path) == "/" }) { v => home(mut v) }
```

`platelets.match_path("/item/:id", path)` gives back the `:` parts. `cx.go("/path")` navigates from a handler. Path parts arrive as they are in the address, still percent-encoded.

## Loading data and waiting

```blood
cx.fetch("products", "/api/products")          // in init or a handler
cx.request("save", "POST", "/api/items", json) // any method; the body is sent as JSON
cx.after("saved-note", 2000)                   // a timer

v.on_reply("products") { s, cx =>
    if cx.ok() { ... cx.input() ... }
}
```

`cx.status()` is the HTTP status, or 0 if no answer came. A newer request with the same tag replaces the older one. If the element that holds `on_reply` has left the page, the answer is dropped.

## Rendering on a server

`platelets.render_html(init, app)` gives the first page as HTML from a native Blood program. The browser does not yet take over that HTML; `mount` builds its own nodes. Clear the container before mounting. Requests started in `init` are not made on the server.

## Testing without a browser

```blood
let v = platelets.View.new(init)
v.mount(app)
v.event(0, 0, 0, "", app)   // scope, slot, status, input
assert v.frame().len() > 0
```
