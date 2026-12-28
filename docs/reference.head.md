# Platelix, in one file

Everything needed to write a Platelix app: the rules, complete apps to copy from, and every function. The apps are compiled and tested, and the function list is made from the source, so neither can be out of date.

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

Write a test for each thing the app must do, as in the apps below. `platelix.Page` presses, types and reads by the names a person sees. When it cannot find something it prints the page. `dbg(p.outline())` prints it at any time.

## Blood, where it catches people out

- `let` variables can be changed. There is no `let mut`.
- Pass on `mut s`, `mut cx`, `mut r`, `mut v`: `add(mut s, mut cx)`. On the left of a dot it is added for you.
- `s` and `r` cannot be used twice in one call: `f(mut r, r.get(s.x))` is refused. Put the inner call in a `let` first.
- A closure cannot give away something it captured: pass `x.clone()`.
- A trailing closure starts on the same line: `v.div { v =>`. When a call takes several closures, only the last may follow the parentheses.
- `??` gives a default for a failure or `.None`: `std.num.parse_u64(s) ?? 0`. `try f()` turns a failure into a `Result`, and `(try f()).ok()` into an `Option`.
- Text: `"${n} left"`, `s.trim()`, `s.contains(t)`, `s.split(",")`, `std.text.lower(s)`. A `str` has no `+`; use `s.push(t)` or `"$a$b"`.
- Lists: `xs.push(x)`, `xs.len()`, `xs.filter { x => ... }`, `xs.contains(x)`, `[f(x) for x in xs if ok(x)]`, `xs[i]`.
- `Map<u64, Item>`: `insert`, `remove`, `get_view(id)` for an `Option` to read, and `with_value_mut(at) { item => ... }` to change, where `at` is `index_of_opt(id) ?? 0`.
- JSON: `@derive(std.Json)`, `std.json.encode(x)`, and `(try std.json.decode<T>(text)).ok()`.
- `blood guide language` prints more.

## Apps to copy from

