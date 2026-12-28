# Platelix guide

An app is a state struct, an `init` function that fills it, and a view function that describes the page.

## Signals

A signal is a value the page can depend on. Create them in `init`:

```blood
pub struct State { pub count: platelix.Signal<u64> }

pub fn init(mut cx: platelix.Cx) -> State {
    State { count: cx.signal(0) }
}
```

Reading and writing use two different handles, so a view cannot change state by accident.

| Where | Handle | What you can do |
| --- | --- | --- |
| Bindings | `r: Reader` | `r.get(s.count)` copies the value. `r.with(s.items) { x => ... }` reads it in place. Both subscribe the binding. |
| Handlers and `init` | `cx: Cx` | `cx.set(mut s.count, 5)`, `cx.update(mut s.count) { n => n += 1 }`, `cx.peek(s.count)`, `cx.signal(value)` |

`set` with an equal value is not a change. `update` always is.

State does not have to be in a signal. Plain fields work, but the page does not follow them. If a binding shows a plain field, it also has to read a signal that changes at the same time.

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

Attributes, bindings and handlers belong inside an element. Placed directly in a row or a `when`, they stop the app: a failed assertion in a native test, `unreachable` in the browser console.

Text is always inserted as text, never as HTML. `on...` attributes, `srcdoc` and `javascript:` links are refused.

## Events

`on_click`, `on_input`, `on_change`, `on_submit`, `on_keydown`, or `v.on("name")` for any other. `cx.input()` is the field's value, the key's name for key events, or `"true"` / `"false"` for a checkbox. Submitting a form never reloads the page.

## Forms

A `Field` holds what was typed, what is wrong with it, and whether to say so yet.

```blood
pub struct State { pub email: platelix.Field, pub form: platelix.Form }   // cx.field(""), cx.form() in init

v.derive { s, r, cx => cx.check(mut s.email, email_error(r.text(s.email))) }

v.field("Email", { s, r => r.field(s.email) }, { s, cx => cx.enter(mut s.email) }) { v =>
    v.attr("type", "email")
}
```

`v.field` makes a label, an input and an error, tied together for screen readers. The error appears when the person leaves the field or submits, and goes as soon as it is put right. The last closure adds fixed attributes to the input. Style `.field` and `.field-error`.

| In a handler | |
| --- | --- |
| `cx.passes(mut s.email)` | On submit: show this field's error, and answer whether there is none. Call it for every field before deciding. |
| `cx.focus_error()` | Go to the first field in error |
| `cx.submit(mut s.form, tag, url, json)` | Send it, unless it is already on its way |
| `cx.finish(mut s.form, problem)` | In `on_reply`: the answer is in. `problem` is for the form as a whole, or `""`. |
| `cx.fault(mut s.email, message)` | Put a server's error on a field |

`r.busy(s.form)` and `r.problem(s.form)` are for the button and the message. `cx.reset(mut s.email, "")` empties a field for the next entry, without an error, and `cx.focus_field(s.email)` puts the cursor in it. `examples/signup` is a complete form.

`v.text_area` works the same way. `v.select_field` and `v.radio_field` offer a fixed list and keep the choice in a plain text signal:

```blood
v.select_field("Show", ["All", "Read", "Unread"], { s, r => r.get(s.show) }) { s, cx => cx.set(mut s.show, cx.input()) }
```

`v.radio_field` takes one more closure before the last, which answers whether the choice is locked.

## The one rule: a fixed shape

The view function runs again after every event, and Platelix recognises each binding by its position. So **do not put `if` or `for` around view calls.** The compiler cannot catch this, but the running app does: it stops, and the browser console names the likely cause.

Use `when` and `each`:

```blood
v.when({ s, r => r.get(s.open) }) { v => v.p { v => v.text("Hello") } }

v.each({ s, r => r.get(s.order) }) { v, id =>
    v.li { v => v.show { s, r => title(s, mut r, id) } }
}
```

There is no `else`: write a second `when` with the opposite condition.

`each` takes a list of `u64` keys. Keep items in a `Map<u64, Item>` and their order in a `Signal<Vec<u64>>`, so changing one item touches one row. Keys must be unique; a repeated key is shown once.

`if` is fine inside a binding's closure. Around view calls it is safe only on something that never changes while the row exists, such as its `id`.

## Selecting one of many

For a selected row or an open tab, use a choice instead of a signal. Only the rows that gain or lose the choice are refreshed.

```blood
pub struct State { pub selected: platelix.Choice }   // cx.choice() in init

v.bind("class") { s, r => if r.chosen(s.selected, id) { "on" } else { "" } }
v.on_click { s, cx => cx.choose(mut s.selected, id) }
```

`r.choice(s.selected)` gives the chosen key, or 0 for none, so 0 cannot be a row's key here.

## Values worked out from others

```blood
v.derive { s, r, cx =>
    let sum: u64 = 0
    for p in r.get(s.prices) { sum += p }
    cx.set(mut s.total, sum)
}
```

`derive` runs once at the start and again whenever a signal it read changes. All of them settle before the page is updated, in whatever order they depend on each other, so nothing on the page is written twice. Use `cx.set`, and do not change a signal that the same `derive` reads.

It is also the place to react to a change: call `cx.fetch` in one that reads the search text, say.

## Parts of a page

A component is a function that takes the view:

```blood
fn field(mut v: platelix.View<State>, label: str, body: (mut platelix.View<State>) -> ()) {
    v.label { v =>
        v.text(label)
        body(mut v)
    }
}
```

Call it as `field(mut v, "Name") { v => ... }`. It has no state of its own; keep that in `State`.

## Components with their own state

Keep a `Parts` in the app's state for each kind of component, and open one for each copy:

```blood
pub struct Card { pub open: platelix.Signal<bool> }
pub struct State { pub cards: platelix.Parts<Card> }   // Parts.new() in init

fn card(mut v: platelix.View<State>) {
    v.component({ s, cx, me => s.cards.open(me, Card { open: cx.signal(false) }) }) { v, me =>
        v.button { v =>
            v.on_click { s, cx => s.cards.edit(me) { c => cx.update(mut c.open) { x => x = !x } } }
            v.show { s, r => if r.get(s.cards.at(me).open) { "Hide" } else { "Show" } }
        }
    }
}
```

Each copy keeps its state while it stays on the page, even when its row moves, and starts afresh if it leaves and comes back.

## Pages

```blood
pub struct State { pub at: platelix.Route }   // cx.route("/") in init

v.on_route { s, cx => cx.arrive(mut s.at) }
v.link("/item/3") { v => v.text("Tumbler") }

v.page({ s, r => r.at(s.at, "/") }) { v => home(mut v) }
v.page({ s, r => r.at(s.at, "/item/:id") }) { v =>
    v.h1 { v => v.show { s, r => r.param(s.at, "/item/:id", "id") } }
}
v.when({ s, r => r.lost(s.at, ["/", "/item/:id"]) }) { v => v.text("There is no such page") }
```

`:name` matches one part of the path, and a final `*` whatever is left. Another item is another page and is built afresh; a change in the query is not.

**Pages inside pages.** Put `v.page` calls inside one at `/settings/*`. Its heading and tabs stay while the page in them changes.

**Guards.** `on_route` runs before anything is shown, so decide there: call `cx.arrive` to let someone in, or turn them away.

```blood
v.on_route { s, cx =>
    if needs_sign_in(cx.input()) && !cx.peek(s.signed_in) {
        cx.redirect(platelix.address("/sign-in", "next", cx.input()))
    } else {
        cx.arrive(mut s.at)
    }
}
```

This decides what is shown, not what is allowed: anyone can read the app's code, so the server must check too. `cx.go` and `cx.redirect` never leave your site, so a `next` from the address is safe to follow.

**Search in the address.** Read with `r.query(s.at, "q")` and write with `cx.set_query(s.at, "q", text)`, which adds no step to the history.

| Call | |
| --- | --- |
| `cx.go(address)` | Open a page from a handler |
| `cx.redirect(address)` | The same, in place of the current step |
| `cx.query_of(s.at, key)`, `cx.opening_query(key)` | The query in a handler, and in `on_route` before arriving |
| `r.current(s.at, pattern)` | For `aria-current` on a link |
| `v.title { s, r => str }` | The browser tab's title |

A new page opens at the top or at its `#part`. Back, Forward and a reload return to where the person was, even when the page fills in late, unless they scroll first. `examples/pages` has all of this. There is no way yet to hold someone back from leaving unsaved work.

## Loading data

A `Cache` holds what the server said, by address. Any part can say that it needs an address; the server is asked once.

```blood
pub struct State { pub items: platelix.Cache<Vec<Item>> }   // cx.cache("items") in init

// Once, on an element that is always there:
v.on_data("items") { s, cx =>
    cx.received(mut s.items) { move text => (try std.json.decode<Vec<Item>>(text)).ok() }
}

// In any part that needs it:
v.derive { s, r, cx => cx.want(mut s.items, "/api/items") }
v.show { s, r =>
    if r.waiting(s.items, "/api/items") { "Loading" }
    else { r.data(s.items, "/api/items", "", { all => "${all.len()} items" }) }
}
```

Build the address from signals and a change asks for the new one; an answer always lands on the address it was for.

| Call | |
| --- | --- |
| `r.data(cache, url, missing, { x => ... })` | Read the answer in place, or `missing` |
| `r.waiting`, `r.failed`, `r.asking` | Nothing yet; the last try failed; a request is on its way |
| `cx.refresh(mut cache, "/api/items")` | After a save: ask again for every address that starts so. The old answer stays until the new one is in. |
| `cx.put(mut cache, url, value)` | Fill it without asking, from data a server sent with the page |

A handler can read an answer with `cx.data`, in the shape of `r.data`, and change it in place with `cx.edit_data(mut s.items, url) { x => ... }`.

The cache keeps everything until the page is closed.

**One request, without a cache.**

```blood
cx.fetch("products", "/api/products")          // in init, a handler or a derive
cx.request("save", "POST", "/api/items", json) // any method; the body is sent as JSON
cx.after("saved-note", 2000)                   // a timer
cx.stop("save")                                // give up on it

v.on_reply("products") { s, cx => if cx.ok() { ... cx.input() ... } }
```

`cx.status()` is the HTTP status, or 0 if no answer came. A newer request with the same tag replaces the older one. If the element that holds `on_reply` has left the page, the answer is dropped.

**Trying again.** A GET that gets no answer, or a 429, 502, 503 or 504, is tried twice more with a growing wait. Nothing else is repeated, so a save is never sent twice.

## Sending files

```blood
v.input { v =>
    v.attr("type", "file")
    v.on_change { s, cx => cx.set(mut s.chosen, cx.files()) }
}
```

`cx.files()` gives each file's name, size and kind. The contents stay in the browser until `cx.upload(tag, url, "field", file)` sends them. The answer goes to `on_reply(tag)`, and `v.on_progress(tag)` runs along the way with `cx.percent()`. Check the size and kind again on the server.

## Live updates

`cx.listen("live", "/api/live")` stays connected for server-sent events, and each one runs `on_reply("live")`. The browser reconnects by itself. The connection closes with `cx.stop("live")`, or when the element with `on_reply` leaves the page.

`examples/files` uses all of this, and `tests/files.mjs` has a server for it.

## Styles

Plain CSS, in a file beside the Blood file it belongs to:

```
app/card.blood      v.attr("class", "card")
app/card.css        .card { padding: 1rem; }  .card h2 { margin: 0; }
```

The build joins these files into `/app.css`, which `index.html` loads. Names stay as you wrote them, and `platelix check` keeps files from getting in each other's way:

| It refuses | |
| --- | --- |
| A class in Blood that no style sheet has | With the nearest name, if it looks like a slip |
| A class in `card.css` that `card.blood` does not use | |
| A class of `card.css` used in another file | Use the component, or move the class to `public/style.css` |
| The same class in two such files | |
| A rule in `card.css` without a class, such as `li { }` | It would apply to the whole app |

`public/style.css` is for the whole page, and its classes may be used anywhere. So may those of `kit.css`, other style sheets in the project and a `<style>` in an HTML file. Unused classes there are not reported.

The check reads names where they are written: `v.attr("class", "card wide")`, or a choice such as `if on { "open" } else { "" }`. In `"kind-${kind}"` it checks that some class starts so. A name that comes from elsewhere is not checked, but its text counts as used if it is in the file. When something other than CSS needs a class, put `// platelix: class` on the line above.

## Ready-made components

A menu, a combobox, tabs, sortable headings and toasts, with the keys and roles of the [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/). Dialogs are [below](#accessibility). An app that uses none of them does not carry their code. New projects have `public/kit.css` for their looks; change the values at its top, or replace it.

| | State, in `init` | Keys |
| --- | --- | --- |
| `v.menu` | `cx.picker("")` | Arrows, Home, End, first letters, Escape |
| `v.combobox` | `cx.picker("")` | Arrows, Enter, Escape |
| `v.tabs`, `v.tab_panel` | any text signal, or the address | Left, Right, Home, End |
| `v.sort_heading` | `cx.order("Name")` | It is a button |
| `v.toasts` | `cx.toasts()` | Its buttons |

Each takes a closure that reads its state and a handler that passes the event on:

```blood
v.menu("More", ["Rename", "Delete"], { s, r => r.picker(s.more) }) { s, cx =>
    if cx.pick(mut s.more) is .Some(item) { ... }
}
```

**A combobox** shows what `cx.offer` gave it, 50 at most. For a list you have, use `platelix.matching`; for a server's, ask with a `Cache` in the same `derive`. The person can also type something that is not on the list, and then `r.picked` is `""`. To refuse that, show an error under it with `cx.refuse(mut s.city, "Pick a city from the list.")`.

**Toasts** go after six seconds, and wait while the pointer or the cursor is on them. One with a button stays until it is pressed or closed: `let id = cx.toast_with(mut s.toasts, "Removed Tea", "Undo")`, and `cx.toasted` answers `.Some(id)` when it is pressed. While a dialog is open nothing outside it can be reached, toasts included, so show what matters inside the dialog.

**To keep the order in the address**, give `v.sort_heading` a `platelix.OrderView` made from `r.query`, and use `cx.input()`, the column's label, in the handler.

`examples/kit` uses all of them.

## Long lists

`v.each` makes every row. For thousands of rows use `v.long_list`, where only those near the visible part exist: about three screens of them, however long the list.

```blood
pub struct State { pub ids: platelix.Signal<Vec<u64>>, pub log: platelix.LongList }   // cx.long_list(40) in init

v.derive { s, r, cx => cx.fit(mut s.log, mut r, s.ids) }
v.scroll_area("Log") { v =>
    v.long_list({ s, r => r.long_list(s.log) }, { s, cx => cx.scrolled(mut s.log) }) { v, id =>
        v.p { v => ... }
    }
}
```

- **Height.** `cx.long_list` takes the usual height of a row in pixels. Rows may differ, as each is measured when it is first seen. A close guess makes the scroll bar truer.
- **What scrolls.** The list follows whatever scrolls around it: a `v.scroll_area`, an element of your own, or the page.
- **Changes above** what is being read do not push it, and `cx.go_to_row(mut s.log, id)` brings a row to the middle.
- **The cursor.** A row that holds it is kept when it scrolls out of sight, so nothing typed is lost. Other rows are made afresh when they come back, so keep what matters in state, not in the page.
- **Screen readers** are told each row's place and how many there are.
- **Tables.** Use `v.long_rows` in place of `v.tbody`, with `table-layout: fixed`. Its comment in [the function list](PLATELIX-API.md) says what the `<table>` needs.

What it cannot do: the browser's own Find and printing see only the rows that exist, so give a long list a search field. Browsers limit how tall a page can be, which comes to roughly 400,000 rows of 40 pixels. Do not put one long list inside another. It needs the last rules of `kit.css`.

`examples/log` has 100,000 rows of differing height, in a list and in a table.

## Motion

```blood
v.ul { v =>
    v.animate_moves()                 // rows slide to their new places
    v.each({ s, r => r.get(s.order) }) { v, id =>
        v.li { v =>
            v.animate()               // fades in when added, and out before it is removed
            ...
        }
    }
}
```

Put `v.animate` on the outermost element of a row or a `when`. Its state is gone at once; only a picture of it stays until the animation ends, out of reach of the pointer, the keyboard and screen readers. Dialogs and toasts have both already.

`kit.css` sets how it looks. For something else, write rules for `[data-leave]`, `[data-leaving]` and `@starting-style`:

```css
.card[data-leave] { transition: scale .2s; }
.card[data-leaving] { scale: .9; }
```

Without a transition in CSS a part leaves at once. To cross-fade between pages, pass `{ fadePages: true }` as the third argument of `mount` in `start.js`; browsers without view transitions switch at once.

Nothing moves for people who have asked their system for less motion. `v.animate_moves` measures every row on each change, so keep it to a few hundred rows, and do not use it on a long list. In a browser test, an element with `data-leaving` is on its way out.

`examples/motion` uses all of this.

## Accessibility

Some of it needs nothing from you:

- After a page change the cursor goes to the new page's `<h1>`, as it would after a page load, so give each page one. It stays put when the heading and the pressed link both remain, as with tabs inside a page, or when your handler moved it.
- `v.field` ties its label and error to the input, and `cx.focus_error()` goes to the first problem.

**Dialogs.** The rest of the page cannot be reached while one is open, and closing it returns the cursor.

```blood
v.dialog("Delete this list?", { s, r => r.get(s.asking) }) { v =>
    v.on_dismiss { s, cx => cx.set(mut s.asking, false) }   // the Escape key
    v.button { v =>
        v.on_click { s, cx => delete(mut s, mut cx) }
        v.text("Delete")
    }
}
```

**Announcements.** `cx.say("3 results")` has a screen reader say something that changed out of sight.

Give a page one `v.main`, and an `aria-label` to each `v.nav` when there are several.

Every example passes the axe-core rules for WCAG 2.2 A and AA in `tests/access.mjs`, which also checks where the cursor goes. Such rules find only part of what can be wrong. **Nobody has tried Platelix with a screen reader yet**; reports are very welcome.

## Rendering on a server

A native Blood program can print the first page, and the browser then takes that HTML over without rebuilding it:

```blood
let html = platelix.render_with(shop.init, data, shop.app)
std.sys.Stdio.write_out("<div id=\"app\">$html</div>${platelix.data_script(data)}")?
```

`data` is JSON that `init` reads with `cx.input()`. `data_script` puts the same JSON in the page, `mount` finds it, and both sides build the same thing. `examples/shop_server` is a complete one.

### Slow answers later

A page need not wait for its slowest query. `render_page` also says what the app asks for as it starts, and each answer can follow down the same connection:

```blood
let page = platelix.render_page(dash.init, data, dash.app)
// Send this at once.
send("<div id=\"app\">${page.html}</div>${platelix.data_script(data)}${platelix.late_script(page.needs)}<script type=\"module\" async src=\"/start.js\"></script>")
// Then each of these as it is ready, in any order.
for url in page.needs { send(platelix.answer_script(url, 200, query(url))) }
```

The app does not change: it uses `cx.want` or `cx.fetch` as ever, and shows its waiting state. When it would ask for an address that is on its way, it takes that answer instead of making a request. So the query starts when the page is asked for, and not once the app has loaded.

- **`async` matters.** A plain module script waits for the end of the page, which is when the last answer is in.
- Answers are inert text, so a strict content policy holds, and nothing in them can end the element they are in.
- An answer that never comes is asked for in the usual way once the page is complete. Each is used once; `cx.refresh` asks again.
- Without JavaScript a person sees the page with its waiting states. For what must be there without it, wait for the answer and pass it in `data`.
- Something between the server and the browser may hold a page back until it is complete. Turn off buffering there for these pages.

`examples/stream` and `examples/stream_server` are a complete pair.

### Good to know

- If the HTML does not match, Platelix builds the page again and says so in the console. `mount` answers `tookOver: false`.
- What someone typed before the app was ready is kept, and its `on_input` or `on_change` runs.
- Browsers add a `<tbody>` to tables that lack one, which does not match, so write it yourself.
- Requests and timers started in `init` do not run on the server.

## Testing without a browser

`platelix.Page` opens an app and uses it the way a person does, by the names they see. It runs natively, so a whole file of tests takes about a second.

```blood
test "a click counts" {
    let p = platelix.Page.open(init, app, "/")
    p.press("Clicked 0 times")
    p.expect("Clicked 1 times")
}
```

`platelix test` runs every `*_tests.blood` file. When something is not there, the message says what was looked for and prints the page as it stands.

| To act | |
| --- | --- |
| `p.press("Save")`, `p.press_in("Tea", "Delete")` | A button, link, checkbox or radio button, or the one in the row that mentions Tea |
| `p.fill("Email", "a@b.c")`, `p.choose("Size", "Large")` | A field, by its label |
| `p.key("Escape")`, `p.leave()` | The keyboard, and leaving a field |
| `p.visit("/about")`, `p.back()`, `p.forward()` | Addresses |
| `p.answer("/api/items", 200, json)` | Answer a request. `p.waiting()` lists the ones that are out. |
| `p.wait(2000)` | Let time pass for `cx.after` |

| To look | |
| --- | --- |
| `p.expect("Saved")`, `p.expect_gone("Saved")` | Text on the page |
| `p.heading()`, `p.items()`, `p.value("Email")`, `p.disabled("Save")`, `p.ticked("Done")` | One thing |
| `p.focused()`, `p.address()`, `p.title()`, `p.said()` | The cursor, the address, the tab, and what a screen reader was told |
| `p.outline()` | The whole page as text. Print it with `dbg`. |

It reads the same instructions the browser gets, but it is not a browser: there is no layout, no CSS and no native form validation. Every example has such tests, and browser tests as well.
