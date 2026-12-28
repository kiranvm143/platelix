# Rules for coding agents

Read [docs/guide.md](docs/guide.md) before writing a Platelix app. `examples/todo/todo.blood` is a complete one.

## Writing an app

- An app is `State`, `init(mut cx: platelix.Cx) -> State` and `app(mut v: platelix.View<State>)`. Start one with `platelix new NAME`. Leave its `exports.blood` alone.
- **Never put `if`, `for` or `match` around view calls.** Use `v.when` and `v.each`. `platelix check` finds most cases, and the app stops when it runs into one. Inside a binding's closure they are fine.
- Put bindings, attributes and handlers inside an element, never directly in a row or a `when`.
- Read signals in bindings with `r.get(s.x)` or `r.with(s.x) { x => ... }`. Pass a reader on as `mut r`.
- Change signals in handlers with `cx.set(mut s.x, value)` or `cx.update(mut s.x) { x => ... }`. Pass state and context on as `mut s, mut cx`.
- `v.text` and `v.attr` never update. Use `v.show` and `v.bind` for anything that changes.
- A plain field does not update the page. Put it in a signal, or read a signal that changes with it.
- For a selected row or tab use `platelix.Choice`: `cx.choice()`, `cx.choose(mut s.x, id)`, `r.chosen(s.x, id)`.
- For a value worked out from signals use `v.derive` with `cx.set`. For state that belongs to one copy of a component use `v.component` with `platelix.Parts`.
- For pages use `platelix.Route`, `cx.arrive` and `v.page`; copy `examples/pages/pages.blood`.
- For data from a server use `platelix.Cache`, `cx.want` and `v.on_data`; copy `examples/files/files.blood`.
- For forms use `platelix.Field` and `v.field`; copy `examples/signup/signup.blood`.
- Give each page one `v.h1` and the app one `v.main`. Ask before destroying anything with `v.dialog`.
- For lists, keep items in a `Map<u64, Item>` and their order in a `Signal<Vec<u64>>`. Remove the item and its key in the same handler. In a row, handle a missing item.
- Put `on_reply` and `on_route` on an element that is always there.

## Checking your work

```sh
platelix check          # in your project
sh scripts/test.sh      # in this repository
```

A clean check does not prove the fixed-shape rule. Click through the app, including states that open and close.

## Changing the framework

`pkg/platelix/ops.blood`, `pkg/platelix/ssr.blood` and `js/platelix.js` share one byte format. Change all three together.
