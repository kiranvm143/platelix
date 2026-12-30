# Coming from Blood Web

You have an app in [Blood Web](https://github.com/anomalyco/blood-web) and want to try it in Platelix. This page shows what each part of a Blood Web app becomes, then the same two apps in both, and the steps to move one across.

Both are Blood and both build to WebAssembly, so most of your code stays: your types, your functions that work things out, your tests of them. What changes is how the page is described and how it changes.

## The big difference

In Blood Web, a click sends a message. One function, `on`, changes the state, and `draw` builds the whole view again, which is then compared with the last one.

In Platelix there is no message. A click runs a handler, which changes the state itself. `app` runs once, and after that each part of the page follows only the values it reads, so a click touches only what uses what it changed.

That gives Platelix one rule that Blood Web does not have: **the view keeps a fixed shape.** No view call inside `if`, `for` or `match`. A part that comes and goes is a `v.when`, and a list is a `v.each`. Inside a binding or a handler, `if` and `for` are fine. `platelix check` tells you where a rule is broken.

## What each part becomes

| Blood Web | Platelix |
| --- | --- |
| `State`, plain fields | `State`, with what can change as `platelix.Signal<T>`, made with `cx.signal(...)` |
| `init(props) -> State` | `init(mut cx) -> State`. Data from the page comes as `cx.input()` |
| `enum Msg` and `on(mut s, msg, mut cmds)` | No message type. A handler such as `v.on_click { s, cx => ... }` changes the state with `cx.set` and `cx.update` |
| `draw(s, mut v)`, run after every message | `app(mut v)`, run once. `v.show { s, r => ... }` and `v.bind` follow signals |
| `if` around part of the view | `v.when({ s, r => ... }) { v => ... }` |
| `for` with `key:` over a list | `v.each({ s, r => ids }) { v, id => ... }`, keyed by the id |
| `v.button(key, label, .Msg)` | `v.button { v => v.on_click { s, cx => ... }; v.text(label) }` |
| `v.field(...)` and `web.Form` | `v.field` with a `platelix.Field`, which also shows errors, or a plain `v.input` with `v.value` and `v.on_input` |
| `Cmds.focus` | `cx.focus(id)`. After a page change the cursor goes to the new heading by itself |
| `View.load` and `View.on_fetch` | `cx.want` and `v.on_data`, with a shared cache, retries and fresh data with `v.keep_fresh` |
| `View.on_route` and the matching helper | `v.page("/items/*") { v => ... }` with `on_route`. Back, Forward and scroll position are handled |
| `View.spring`, `View.presence` | `v.animate()` and `v.animate_moves()`, with transitions in CSS |
| `View.island` and `bw_call` | `v.island(...)` on a plain page, and three lines in `app/exports.blood`, as [the guide](guide.md#islands) shows |
| `web.page` and server-side HTML | `platelix.render_page`. The browser takes the page over with no markers in it |
| `web_build.Site` | `pub fn site(content: str) -> platelix.Site`, and `platelix build` writes the HTML |
| Cloudflare Worker adapter | `pub fn handle(req: platelix.WebRequest) -> platelix.WebAnswer`. See `examples/worker` |
| `Canvas2d`, `GpuBuf`, `AudioBuf` | `v.canvas`, `v.scene` and `cx.play`, and sound made by your own code in `sound/` |
| Dev server with hot reload | `platelix dev`. An edit keeps what is on the page |
| Tests of `on` and of the HTML | Tests with `platelix.Page`, which presses and types by the names a person sees |

What Platelix adds that Blood Web has not got yet: offline apps, translated texts, a kit of ready-made parts (dialogs, menus, dates, trees, grids), long lists of any size, and the tools in [the guide](guide.md#tools-for-you-and-your-agent) for you and your agent. What Blood Web has that Platelix does not: the makers of Blood behind it, ordinary `if` and `for` in the view, and pages with no WebAssembly at all.

## A counter

Blood Web's counter, from its `examples/counter`:

```blood
pub fn init(move p: Props) -> State {
    State { count: p.start, label: move p.label }
}

pub fn on(mut s: State, move msg: Msg, mut _cmds: web.Cmds<Msg>) {
    match msg {
        .Dec => s.count -= 1i64,
        .Inc => s.count += 1i64,
        .Reset => s.count = 0i64,
    }
}

pub fn draw(s: State, mut v: web.View<Msg>) {
    v.div(class: "counter") { v =>
        if !s.label.is_empty() {
            v.span(class: "counter__label") { v => v.text(s.label) }
        }
        v.button("dec", "-", .Dec, class: "counter__btn", label: "Decrement")
        v.span(class: "counter__val") { v =>
            v.text("${s.count}")
        }
        v.button("inc", "+", .Inc, class: "counter__btn", label: "Increment")
    }
}
```

(Blood Web is © Anomaly, under the MIT license.)

The same in Platelix:

<!-- file: examples/switching/counter.blood -->
```blood
namespace switching.counter

/// What can change is a signal. There is no message type: a handler changes the state itself.
pub struct State {
    pub count: platelix.Signal<i64>
}

pub fn init(mut cx: platelix.Cx) -> State {
    State { count: cx.signal(0) }
}

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.h1 { v => v.text("Counter") }
        v.p { v =>
            v.button { v =>
                v.attr("aria-label", "Decrement")
                v.on_click { s, cx => cx.update(mut s.count) { n => n -= 1 } }
                v.text("-")
            }
            v.text(" ")
            // Only this text is touched when the count changes.
            v.output { v => v.show { s, r => "${r.get(s.count)}" } }
            v.text(" ")
            v.button { v =>
                v.attr("aria-label", "Increment")
                v.on_click { s, cx => cx.update(mut s.count) { n => n += 1 } }
                v.text("+")
            }
        }
        v.button { v =>
            v.on_click { s, cx => cx.set(mut s.count, 0) }
            v.text("Reset")
        }
    }
}
```

- The count is a signal, and `v.show` is the one part that reads it, so a click changes one piece of text and nothing else is looked at.
- There is no `Msg` and no `on`. Each button says what it does.
- Blood Web's label that shows only when it is set would be a `v.when` here.

Its test presses the buttons by the names a person sees:

<!-- file: examples/switching/counter_tests.blood -->
```blood
namespace switching.counter

test "the counter goes up, down and back to zero" {
    let p = platelix.Page.open(init, app, "/")
    p.press("Increment")
    p.press("Increment")
    p.press("Decrement")
    p.expect("Counter - 1 +")
    p.press("Reset")
    p.expect("- 0 +")
}
```

## A to-do list

Blood Web's `examples/todo` keeps a `Vec<Item>` in the state, and its `draw` goes through it with `for`, skipping the tasks that the filter leaves out with `continue`. In Platelix the tasks are kept by id, the order is a signal, and `v.each` shows the ids that a binding works out. That binding may use `for` and `if`, because it gives back a list and does not describe the page:

<!-- file: examples/switching/todo.blood -->
```blood
namespace switching.todo

/// A title never changes, so only `done` is a signal: ticking a task touches its own row.
pub struct Item {
    pub title: str
    pub done: platelix.Signal<bool>
}

pub struct State {
    pub draft: platelix.Signal<str>
    // Tasks by id, and their order in a signal: the list on the page follows the order.
    pub items: Map<u64, Item>
    pub order: platelix.Signal<Vec<u64>>
    pub next: u64
    pub show: platelix.Signal<str>
}

pub fn init(mut cx: platelix.Cx) -> State {
    let s = State { draft: cx.signal(""), items: Map.new(), order: cx.signal([]), next: 1, show: cx.signal("All") }
    for title in ["Measure bare WASM counter", "Ship keyed reconciler", "Port a landing page"] {
        add(mut s, mut cx, title)
    }
    s
}

/// What Blood Web's `on` did for `.Add`, as a function that a handler calls.
pub fn add(mut s: State, mut cx: platelix.Cx, title: str) {
    let title = title.trim()
    if title.is_empty() { return }
    let id = s.next
    s.next += 1
    s.items.insert(id, Item { title: title, done: cx.signal(false) })
    cx.update(mut s.order) { ids => ids.push(id) }
}

pub fn toggle(mut s: State, mut cx: platelix.Cx, id: u64) {
    let .Some(item) = s.items.remove(id) else { return }
    let was = cx.peek(item.done)
    cx.set(mut item.done, !was)
    s.items.insert(id, move item)
}

pub fn remove(mut s: State, mut cx: platelix.Cx, id: u64) {
    let _ = s.items.remove(id)
    cx.update(mut s.order) { ids =>
        let kept = ids.filter { x => x != id }
        ids = move kept
    }
}

pub fn clear_done(mut s: State, mut cx: platelix.Cx) {
    let all = cx.peek(s.order)
    for id in all {
        let done = match s.items.get_view(id) { .Some(i) => cx.peek(i.done), .None => false }
        if done { remove(mut s, mut cx, id) }
    }
}

fn is_done(s: State, mut r: platelix.Reader, id: u64) -> bool {
    match s.items.get_view(id) { .Some(i) => r.get(i.done), .None => false }
}

/// The tasks that the filter lets through. A binding may use `if` and `for`; the view may not.
fn shown(s: State, mut r: platelix.Reader) -> Vec<u64> {
    let show = r.get(s.show)
    let ids = r.get(s.order)
    let out: Vec<u64> = []
    for id in ids {
        let done = is_done(s, mut r, id)
        if show == "All" || (show == "Done") == done { out.push(id) }
    }
    out
}

fn left(s: State, mut r: platelix.Reader) -> u64 {
    let ids = r.get(s.order)
    let n: u64 = 0
    for id in ids { if !is_done(s, mut r, id) { n += 1 } }
    n
}

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.h1 { v => v.text("To do") }
        v.form { v =>
            v.on_submit { s, cx =>
                let title = cx.peek(s.draft)
                add(mut s, mut cx, title)
                cx.set(mut s.draft, "")
            }
            v.input { v =>
                v.attr("aria-label", "New task")
                v.attr("placeholder", "Add a task...")
                v.value { s, r => r.get(s.draft) }
                v.on_input { s, cx => cx.set(mut s.draft, cx.input()) }
            }
            v.button { v =>
                v.attr("type", "submit")
                v.text("Add")
            }
        }
        // In place of a `for` with `continue`: `each` over the ids that are shown.
        v.ul { v =>
            v.each({ s, r => shown(s, mut r) }) { v, id =>
                v.li { v =>
                    v.label { v =>
                        v.input { v =>
                            v.attr("type", "checkbox")
                            v.flag("checked") { s, r => is_done(s, mut r, id) }
                            v.on_change { s, cx => toggle(mut s, mut cx, id) }
                        }
                        v.text(" ")
                        v.span { v =>
                            v.show { s, _ => match s.items.get_view(id) { .Some(i) => i.title.clone(), .None => "" } }
                        }
                    }
                    v.text(" ")
                    v.button { v =>
                        v.attr("type", "button")
                        v.on_click { s, cx => remove(mut s, mut cx, id) }
                        v.text("Remove")
                    }
                }
            }
        }
        v.p { v =>
            v.attr("role", "status")
            v.show { s, r => "${left(s, mut r)} left" }
        }
        v.segments("Show", ["All", "Active", "Done"], { s, r => r.get(s.show) }) { s, cx => cx.set(mut s.show, cx.input()) }
        v.button { v =>
            v.attr("type", "button")
            v.on_click { s, cx => clear_done(mut s, mut cx) }
            v.text("Clear done")
        }
    }
}
```

Ticking a task changes its own `done` signal. Its checkbox, the count of tasks left and the filtered list follow it. The other rows are not touched.

Its test:

<!-- file: examples/switching/todo_tests.blood -->
```blood
namespace switching.todo

test "tasks are added, ticked, filtered and cleared" {
    let p = platelix.Page.open(init, app, "/")
    p.expect("3 left")
    p.fill("New task", "Write the guide")
    p.press("Add")
    p.expect("4 left")
    p.press("Ship keyed reconciler")
    assert p.ticked("Ship keyed reconciler")
    p.expect("3 left")

    p.press("Done")
    assert p.items() == ["Ship keyed reconciler Remove"]
    p.press("Active")
    p.expect_gone("Ship keyed reconciler")
    p.press("All")

    p.press("Clear done")
    p.expect_gone("Ship keyed reconciler")
    p.press_in("Write the guide", "Remove")
    p.expect_gone("Write the guide")
    p.expect("2 left")
}
```

## Moving an app across

1. Make a new project with `platelix new my_app`, and copy your types and plain functions into `app/`. They do not change.
2. Turn the fields of `State` that the page shows into signals, and make them in `init` with `cx.signal(...)`.
3. For each arm of `on`, write a function that takes `mut s` and `mut cx`, and call it from the handler of the button or form that sent that message. Delete `Msg` and `on` once nothing sends a message.
4. Write `app` from `draw`, part by part. Where `draw` has `if`, use `v.when`. Where it has `for`, use `v.each` over ids. Where it shows a value, use `v.show` or `v.bind`.
5. Run `platelix check` until it is happy, then `platelix dev` and look.
6. Write tests with `platelix.Page` for what the app must do. Tests of your plain functions can stay as they are.
7. Copy your CSS into `app/my_app.css`, or into `public/style.css` for what the whole page shares. `platelix check` says which classes are not used.
8. Put it online with `platelix deploy` and the name of your host, as [the guide](guide.md#putting-it-online) says.

If your agent does the move, give it this page and [PLATELIX.md](PLATELIX.md). It can run `platelix check` and `platelix test` by itself and fix what they say.

## Good to know

- Each framework is tested with a version of Blood. Look at the release notes of each before you move.
- An island in Blood Web exports `bw_call`. In Platelix, `app/exports.blood` does that work, and you leave it as `platelix new` wrote it.
- Platelix has no app with zero WebAssembly. A page with no app on it, made with `site.plain_page`, has no script at all.
- Something missing, or wrong here? [Tell us](https://github.com/kiranvm143/platelix/issues). We wrote the Platelix side of this page and checked Blood Web's from its own repository, so corrections from people who use Blood Web are welcome.
