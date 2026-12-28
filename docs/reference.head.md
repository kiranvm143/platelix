# Writing a Platelix app

The rules, what the helpers do, and complete apps to copy from. The apps are compiled and tested, so they cannot be out of date.

`PLATELIX-API.md` lists every function. Search it when you need one that is not here, such as `grep 'v\.each' PLATELIX-API.md`; there is no need to read it through.

## The rules

1. An app is `State`, `init` and `app`. `app` describes the page and is run again after every event. Leave `exports.blood` alone.
2. **The view keeps a fixed shape.** Never put a view call (anything called on `v`, or a function that takes `mut v`) inside `if`, `for` or `match`. Show things sometimes with `v.when`, and lists with `v.each`. Inside the closure of a binding (`v.show`, `v.bind`, `v.flag`, `v.value`) or a handler, `if`, `for` and `match` are fine. `platelix check` finds breaches.
3. Bindings read with `r` (`r.get(s.x)`); handlers, `init` and `derive` write with `cx` (`cx.set(mut s.x, value)`). A plain field can be read anywhere, but the page only follows signals.
4. `v.text` and `v.attr` never change. `v.show` and `v.bind` follow signals.
5. Bindings, attributes and handlers go inside an element, not directly in a `when`, a row or a page. Give an element its attributes before its children.
6. `on_route`, `on_data` and `on_reply` go on an element that is always there. An answer that arrives after its element has gone is dropped.
7. Text is never HTML, and there is no way to insert HTML.

## How to work

```sh
platelix check          # type errors and shape errors; --json for one JSON object
platelix test           # runs *_tests.blood without a browser
platelix build          # check, then write dist/
```

Write a test for each thing the app must do, as in the apps below. `platelix.Page` presses, types and reads by the names a person sees. When it cannot find something it prints the page. To see the page at some point, write `dbg(p.outline())` and then `assert false`: a passing test prints nothing. A function that takes or opens a `Page` for several tests is written `fn opened() -> platelix.Page<State> needs { std.test.Asserts } { ... }`.

- To see why something did or did not change in a test, call `p.watch { s, n => n.add("total", s.total) }`, do the step, then `dbg(p.why())` and `assert false`. It names every handler that ran, the signals it changed, and what ran because of them.
- While `platelix dev` runs, `curl localhost:4173/__platelix/why` gives the same for what was done in the browser, as JSON.

## Blood, where it catches people out

- `let` variables can be changed. There is no `let mut`.
- Pass on `mut s`, `mut cx`, `mut r`, `mut v`: `add(mut s, mut cx)`. On the left of a dot it is added for you.
- `s` and `r` cannot be used twice in one call: `f(mut r, r.get(s.x))` is refused. Put the inner call in a `let` first.
- A closure cannot give away something it captured: pass `x.clone()`.
- What a `for` or `match` gives you is borrowed. To keep it or return it, use `x.clone()`.
- Whole numbers are `u64`, `u32` or `i64`. There is no `usize`.
- `cx.set` compares old and new, so a struct in a signal needs `@derive(std.Eq)`.
- A trailing closure starts on the same line: `v.div { v =>`. When a call takes several closures, only the last may follow the parentheses.
- `??` gives a default for a failure or `.None`: `std.num.parse_u64(s) ?? 0`. `try f()` turns a failure into a `Result`, and `(try f()).ok()` into an `Option`.
- Text: `"${n} left"`, `s.trim()`, `s.contains(t)`, `s.split(",")`, `std.text.lower(s)`. A `str` has no `+`; use `s.push(t)` or `"$a$b"`.
- Conditions have values: `let word = if n > 5 { "many" } else if n > 0 { "few" } else { "none" }`.
- A list of numbers needs a type: `[1u64, 2, 3]`.
- `std.num.parse_u64` refuses spaces and `_`, and accepts a leading `+`.
- Sorting: `xs.sort()` for numbers, text and tuples; otherwise `xs.sort_by { a, b => b.hits.cmp(a.hits).then(a.name.cmp(b.name)) }`.
- Lists: `xs.push(x)`, `xs.len()` (a `u64`), `std.text.join(words, ", ")`, `xs.filter { x => ... }`, `xs.contains(x)`, `[f(x) for x in xs if ok(x)]`, `xs[i]`, `xs[i] = x`.
- `Map<u64, Item>`: `insert`, `remove`, `for id in m.keys() { ... }`, `get_view(id)` for an `Option` to read, and `with_value_mut(at) { item => ... }` to change, where `at` is `index_of_opt(id) ?? 0`.
- JSON: `@derive(std.Json)`, `std.json.encode(x)`, and `(try std.json.decode<T>(text)).ok()`.
- `blood guide language` prints more.

## What the helpers do

- **Fields.** `v.field` and `v.text_area` make `<div class="field">` with a `<label>`, the input and `<p class="field-error">`. An error shows once the person has left the field or submitted. Give a form `v.attr("novalidate", "")`, or the browser stops it with messages of its own.
- **A field without a `Field`**, such as a search box: `v.label { v => v.text("Search"); v.input { v => v.value { s, r => ... }; v.on_input { s, cx => ... cx.input() ... } } }`.
- **An answered form.** A form stays busy until `cx.finish`, so call it on every answer. On a 422: `cx.finish(mut s.form, "")`, then `cx.fault(mut s.email, message)`, then `cx.focus_error()`.
- **The cursor.** After a page change it goes to the new `h1` by itself, and after a dialog closes, back to where it was. A row that moves keeps it. A `when` that closes and opens again makes new elements and loses it, so change an element with bindings instead of swapping it.
- **Attributes that come and go**, such as `aria-sort`: `v.bind_opt`, which takes `.None`. `v.bind` with `""` leaves an empty attribute.
- **Addresses.** `cx.go` adds a step for Back; `cx.redirect` and `cx.set_query` replace the current one. All three run `on_route` again once the handler is done; until then `cx.path` and `cx.query_of` give the old address.
- **Guards.** In `on_route`, call `cx.redirect("/login")` instead of `cx.arrive(...)`. `on_route` then runs for `/login`, which arrives. Before the first `on_route`, the page shows whatever address `cx.route(...)` was given in `init`.
- **The cache.** `cx.refresh` drops a request that is under way and asks again. `cx.edit_data` does nothing when that address has not loaded.
- **Ready-made components** each have a small state made in `init`, a closure that reads it, and a handler that passes the event on. They need `kit.css`, which a new project has. Use these before building your own:

```blood
// in State: more: platelix.Picker, city: platelix.Picker, tab: platelix.Signal<str>, order: platelix.Order, toasts: platelix.Toasts
// in init:  cx.picker(""),         cx.picker(""),         cx.signal("Profile"),      cx.order("Name"),      cx.toasts()

v.menu("More", ["Rename", "Delete"], { s, r => r.picker(s.more) }) { s, cx =>
    if cx.pick(mut s.more) is .Some(item) { if item == "Delete" { cx.set(mut s.asking, true) } }
}

v.derive { s, r, cx => cx.offer(mut s.city, platelix.matching(cities(), r.typed(s.city))) }
v.combobox("City", { s, r => r.picker(s.city) }) { s, cx => let _ = cx.pick(mut s.city) }   // picked: r.picked(s.city); error: cx.refuse(mut s.city, "...")

v.tabs("Account", ["Profile", "Billing"], { s, r => r.get(s.tab) }) { s, cx => cx.set(mut s.tab, cx.input()) }
v.tab_panel("Account", "Profile", { s, r => r.get(s.tab) }) { v => profile(mut v) }          // one for each name

v.sort_heading("Name", { s, r => r.order(s.order) }) { s, cx => cx.sort(mut s.order) }       // in a <tr>; sort the rows in a derive

v.toasts({ s, r => r.toasts(s.toasts) }) { s, cx => let _ = cx.toasted(mut s.toasts) }       // once, last in v.main
cx.toast(mut s.toasts, "Saved")                                                              // in any handler
```

- **Styles.** Put the CSS for `app/card.blood` in `app/card.css`; it is loaded by itself. Each class in it must be used in `card.blood` and nowhere else, and `platelix check` says so if one is misspelt, unused or borrowed. Start each rule with a class. What the whole page shares goes in `public/style.css`. Write class names out: `if on { "card open" } else { "card" }`, or `"kind-${kind}"`. For a class that has no CSS, put `// platelix: class` on the line above. There is no way to write inline styles that a strict content policy allows, so set a class.
- **Languages.** Put texts in `app/words/en.json`, `app/words/mr.json` and so on, with the same names in each: `{ "hello": "Hello, {who}", "items": { "one": "{n} item", "other": "{n} items" }, "due": "Due {day:date}", "total": "{sum:number} in all" }`. `platelix check` makes `words.blood` from them; do not edit it. It says what is missing, unused or misspelt, and which plural forms a language needs.

```blood
// in State: lang: platelix.Signal<words.Lang>       in init: cx.signal(words.lang_pick(cx.input())), with { data: navigator.languages.join() } given to mount
v.language { s, r => words.lang_tag(r.get(s.lang)) }                                   // first in v.main
v.each({ s, r => [words.lang_key(r.get(s.lang))] }) { v, key => page(mut v, words.lang_at(key)) }   // builds the page again in the new language
v.text(words.hello(lang, "Asha"))   words.items(lang, 3)   words.format_number(lang, 123450)   words.format_date(lang, platelix.date_of("2026-12-28") ?? today)
```

  State that is compared, such as the open tab, must not be a translated text. In CSS use `margin-inline-start` and `text-align: start`, not left and right.
- **Motion.** `v.animate()` on the outermost element of a row or a `when` fades it in and out. `v.animate_moves()` on the parent of an `each` slides its rows. Dialogs and toasts do this already. Tests take a part that is leaving as gone.
- **Long lists.** With more than a few hundred rows, let only the visible ones exist. Rows may differ in height:

```blood
// in State: ids: platelix.Signal<Vec<u64>>, log: platelix.LongList      in init: cx.long_list(40), the usual height in pixels
v.derive { s, r, cx => cx.fit(mut s.log, mut r, s.ids) }
v.scroll_area("Log") { v =>                                              // leave this out to scroll with the page
    v.long_list({ s, r => r.long_list(s.log) }, { s, cx => cx.scrolled(mut s.log) }) { v, id => ... }   // the inside of one <li>
}
cx.go_to_row(mut s.log, id)                                              // in a handler
```

  In a table, use `v.long_rows` in place of `v.tbody`. In a test, `p.scroll(5000)` scrolls down 5,000 pixels.
- **In a test**, `p.press` works on menu items, suggestions and tabs, and `p.fill("City", "pu")` types in a combobox.
- **JavaScript libraries.** `v.widget("chart", { s, r => json }) { v => v.attr("class", "chart"); v.on_widget { s, cx => ... cx.input() ... } }`, with `widgets: { chart(element, api) { return { update(text) {}, destroy() {} } } }` given to `mount` in `start.js`. Only attributes and handlers go in the closure.
- **The browser.** `cx.header("Authorization", "Bearer $token")` for all later requests to your own server; `v.on_saved("key") { s, cx => ... cx.saved() ?? "" ... }` with `cx.save` and `cx.forget`; `cx.copy_text("tag", text)`, answered in `on_reply` with `cx.ok()`.
- **WebSockets.** `cx.connect("chat", "/api/chat")`, `cx.send("chat", text)`, and in `v.on_reply("chat")` a `match cx.socket() { .Open => ..., .Message(text) => ..., .Closed => ..., .Unsent(text) => ... }`. It reconnects by itself.
- **Failures.** `v.guard("Try again", { s, r => message or "" }, { s, cx => try again }) { v => part }` for those you know of. `v.on_crash { s, cx => ... }` runs after any other: the event was undone, so only say so.
- **Unsaved work.** `v.unsaved("Leave without saving?", "Stay", "Leave") { s, r => r.changed(s.name) }` inside the page. After a save, `cx.reset(mut s.name, text)` before `cx.go`.
- **Show at once, undo if refused.** `cx.attempt(mut s.items, address, method, url, body, changed)`, and `v.on_attempt("items") { s, cx => let _ = cx.attempted(mut s.items, changed) }` beside `on_data`. `changed` is `fn(mut all: Vec<Item>, sent: platelix.Request)`.
- **On a server**, `platelix.render_page` gives the HTML and the addresses the app is waiting for. Send the page at once, then a `platelix.answer_script` for each. The app itself does not change.
- **Whole-app parts** (`on_route`, `on_data`, `on_reply` and `derive`) go at the top of `v.main`, outside every page.

## Apps to copy from

