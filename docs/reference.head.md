# Platelix, in one file

Everything needed to write a Platelix app: the rules, complete apps to copy from, and every function. The apps are compiled and tested, and the function list is made from the source, so neither can be out of date.

It is long, so read it in parts if your tool cuts it off: the rules, how to work, Blood, what the helpers do, three apps with tests, types, then the functions by letter: `v`, `r`, `cx`, `Parts`, plain ones, `Page`.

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
- **Whole-app parts** (`on_route`, `on_data`, `on_reply` and `derive`) go at the top of `v.main`, outside every page.

## Apps to copy from

