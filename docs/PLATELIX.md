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

### A list: adding, ticking, filtering, totals and a dialog

```blood
namespace cookbook.shelf

/// An item of a list. What can change is a signal of its own, so changing it touches one row.
pub struct Book {
    pub title: str
    pub pages: u64
    pub read: platelix.Signal<bool>
}

pub struct State {
    // Items by id, and their order in a signal: the page follows the order.
    pub books: Map<u64, Book>
    pub order: platelix.Signal<Vec<u64>>
    pub next: u64
    pub title: platelix.Field
    pub pages: platelix.Field
    pub show: platelix.Signal<str>
    // Which book the dialog asks about, or none.
    pub asking: platelix.Choice
    pub total: platelix.Signal<u64>
}

pub fn init(mut cx: platelix.Cx) -> State {
    State {
        books: Map.new(), order: cx.signal([]), next: 1,
        title: cx.field(""), pages: cx.field(""),
        show: cx.signal("All"), asking: cx.choice(), total: cx.signal(0),
    }
}

fn add(mut s: State, mut cx: platelix.Cx) {
    // Check every field before deciding, so that every error shows.
    let title_ok = cx.passes(mut s.title)
    let pages_ok = cx.passes(mut s.pages)
    if !title_ok || !pages_ok {
        cx.focus_error()
        return
    }
    let id = s.next
    s.next += 1
    let pages = std.num.parse_u64(cx.text(s.pages)) ?? 0
    s.books.insert(id, Book { title: cx.text(s.title).trim(), pages: pages, read: cx.signal(false) })
    cx.update(mut s.order) { ids => ids.push(id) }
    cx.reset(mut s.title, "")
    cx.reset(mut s.pages, "")
    cx.focus_field(s.title)
}

fn remove(mut s: State, mut cx: platelix.Cx) {
    let id = cx.chosen(s.asking)
    cx.choose(mut s.asking, 0)
    // The item and its id go in the same handler.
    let _ = s.books.remove(id)
    cx.update(mut s.order) { ids =>
        let kept = ids.filter { x => x != id }
        ids = move kept
    }
}

fn toggle(mut s: State, mut cx: platelix.Cx, id: u64) {
    let at = s.books.index_of_opt(id) ?? 0
    s.books.with_value_mut(at) { b => cx.update(mut b.read) { x => x = !x } }
}

/// The ids to show, for `each` and for the total alike.
fn shown(s: State, mut r: platelix.Reader) -> Vec<u64> {
    let show = r.get(s.show)
    r.get(s.order).filter { id =>
        let read = is_read(s, mut r, id)
        show == "All" || (show == "Read") == read
    }
}

fn is_read(s: State, mut r: platelix.Reader, id: u64) -> bool {
    match s.books.get_view(id) { .Some(b) => r.get(b.read), .None => false }
}

/// A row can be asked for its text while it is being removed, so a missing item is "".
fn title_of(s: State, id: u64) -> str {
    match s.books.get_view(id) { .Some(b) => b.title.clone(), .None => "" }
}

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.derive { s, r, cx => cx.check(mut s.title, if r.text(s.title).trim().is_empty() { "Enter a title." } else { "" }) }
        v.derive { s, r, cx => cx.check(mut s.pages, if (std.num.parse_u64(r.text(s.pages)) ?? 0) == 0 { "Enter a number of pages." } else { "" }) }
        v.derive { s, r, cx =>
            let sum: u64 = 0
            for id in shown(s, mut r) { if s.books.get_view(id) is .Some(b) { sum += b.pages } }
            cx.set(mut s.total, sum)
        }
        v.h1 { v => v.text("Shelf") }
        v.form { v =>
            // Without novalidate the browser stops the form itself, with its own messages.
            v.attr("novalidate", "")
            v.on_submit { s, cx => add(mut s, mut cx) }
            v.field("Title", { s, r => r.field(s.title) }, { s, cx => cx.enter(mut s.title) }) { _ => {} }
            v.field("Pages", { s, r => r.field(s.pages) }, { s, cx => cx.enter(mut s.pages) }) { v => v.attr("inputmode", "numeric") }
            v.button { v => v.text("Add") }
        }
        v.select_field("Show", ["All", "Read", "Unread"], { s, r => r.get(s.show) }) { s, cx => cx.set(mut s.show, cx.input()) }
        v.ul { v =>
            v.each({ s, r => shown(s, mut r) }) { v, id =>
                v.li { v =>
                    v.label { v =>
                        v.input { v =>
                            v.attr("type", "checkbox")
                            v.flag("checked") { s, r => is_read(s, mut r, id) }
                            v.on_change { s, cx => toggle(mut s, mut cx, id) }
                        }
                        v.show { s, _ => title_of(s, id) }
                    }
                    v.button { v =>
                        v.on_click { s, cx => cx.choose(mut s.asking, id) }
                        v.text("Remove")
                    }
                }
            }
        }
        v.p { v => v.show { s, r => "${r.get(s.total)} pages" } }
        v.dialog("Remove this book?", { s, r => r.choice(s.asking) != 0 }) { v =>
            v.on_dismiss { s, cx => cx.choose(mut s.asking, 0) }
            v.p { v => v.show { s, r => title_of(s, r.choice(s.asking)) } }
            v.button { v =>
                v.on_click { s, cx => cx.choose(mut s.asking, 0) }
                v.text("Keep it")
            }
            v.button { v =>
                v.on_click { s, cx => remove(mut s, mut cx) }
                v.text("Remove it")
            }
        }
    }
}
```

Its test:

```blood
test "books are added, totalled, filtered and removed" {
    let p = platelix.Page.open(init, app, "/")
    p.press("Add")
    p.expect("Enter a title.")
    assert p.focused() == "Title"

    p.fill("Title", "Emma")
    p.fill("Pages", "400")
    p.press("Add")
    p.fill("Title", "Ulysses")
    p.fill("Pages", "700")
    p.key("Enter")
    assert p.items() == ["Emma Remove", "Ulysses Remove"]
    p.expect("1100 pages")

    p.press("Emma")
    p.choose("Show", "Unread")
    assert p.items() == ["Ulysses Remove"]
    p.expect("700 pages")

    p.choose("Show", "All")
    p.press_in("Emma", "Remove")
    p.key("Escape")
    p.expect("Emma")
    p.press_in("Emma", "Remove")
    p.press("Remove it")
    p.expect_gone("Emma")
}
```

### Components with their own state, radio buttons, announcements

```blood
namespace cookbook.poll

/// State that belongs to one copy of a component.
pub struct Card {
    pub answer: platelix.Signal<str>
    pub sent: platelix.Signal<bool>
}

pub struct State {
    pub cards: platelix.Parts<Card>
    pub votes: platelix.Signal<u64>
}

pub fn init(mut cx: platelix.Cx) -> State {
    State { cards: platelix.Parts.new(), votes: cx.signal(0) }
}

/// A component is a function. Give it what differs between its copies.
fn card(mut v: platelix.View<State>, question: str, answers: Vec<str>) {
    v.component({ s, cx, me => s.cards.open(me, Card { answer: cx.signal(""), sent: cx.signal(false) }) }) { v, me =>
        v.section { v =>
            v.h2 { v => v.text(question) }
            v.radio_field("Your answer", answers, { s, r => r.get(s.cards.at(me).answer) }, { s, r => r.get(s.cards.at(me).sent) }) { s, cx =>
                let picked = cx.input()
                // A closure cannot give away what it captured, so it gives a clone.
                s.cards.edit(me) { c => cx.set(mut c.answer, picked.clone()) }
            }
            // `when` for what is there only sometimes; an `if` belongs inside a closure.
            v.when({ s, r => !r.get(s.cards.at(me).sent) }) { v =>
                v.button { v =>
                    v.flag("disabled") { s, r => r.get(s.cards.at(me).answer).is_empty() }
                    v.on_click { s, cx =>
                        s.cards.edit(me) { c => cx.set(mut c.sent, true) }
                        cx.update(mut s.votes) { n => n += 1 }
                        cx.say("Vote counted")
                    }
                    v.text("Vote")
                }
            }
            v.when({ s, r => r.get(s.cards.at(me).sent) }) { v =>
                v.p { v => v.show { s, r => "You said ${r.get(s.cards.at(me).answer)}" } }
            }
        }
    }
}

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.h1 { v => v.text("Poll") }
        card(mut v, "Tea or coffee?", ["Tea", "Coffee"])
        card(mut v, "Early or late?", ["Early", "Late"])
        v.p { v => v.show { s, r => "Votes: ${r.get(s.votes)}" } }
    }
}
```

Its test:

```blood
test "each card has an answer of its own" {
    let p = platelix.Page.open(init, app, "/")
    p.press("Coffee")
    p.press_in("Tea or coffee?", "Vote")
    p.expect("You said Coffee")
    p.expect("Votes: 1")
    assert p.disabled("Tea") && !p.disabled("Early")
    assert p.disabled("Vote")
    assert p.said() == ["Vote counted"]
}
```

### Pages, data from a server, and a form that saves

```blood
namespace cookbook.notes

const NOTES: str = "/api/notes"

@derive(Eq, std.Json)
pub struct Note {
    pub id: u64
    pub text: str
}

@derive(std.Json)
struct NewNote { text: str }

pub struct State {
    pub at: platelix.Route
    pub notes: platelix.Cache<Vec<Note>>
    pub text: platelix.Field
    pub form: platelix.Form
}

/// The address is not known yet: `on_route` runs with it straight after the first page.
pub fn init(mut cx: platelix.Cx) -> State {
    State { at: cx.route("/"), notes: cx.cache("notes"), text: cx.field(""), form: cx.form() }
}

fn saved(mut s: State, mut cx: platelix.Cx) {
    if cx.ok() && (try std.json.decode<Note>(cx.input())) is .Ok(note) {
        cx.finish(mut s.form, "")
        cx.reset(mut s.text, "")
        // Put it in the list that is already here; cx.refresh(mut s.notes, NOTES) would ask again.
        cx.edit_data(mut s.notes, NOTES) { all => all.push(note.clone()) }
        cx.go("/note/${note.id}")
        return
    }
    cx.finish(mut s.form, "Could not save. Try again.")
}

fn text_of(s: State, mut r: platelix.Reader, id: str) -> str {
    r.data(s.notes, NOTES, "") { all =>
        let out = ""
        for n in all { if "${n.id}" == id { out = n.text.clone() } }
        out
    }
}

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        // Handlers that must always be there go on an element that always is.
        v.on_route { s, cx => cx.arrive(mut s.at) }
        v.on_data("notes") { s, cx => cx.received(mut s.notes) { move text => (try std.json.decode<Vec<Note>>(text)).ok() } }
        v.on_reply("save") { s, cx => saved(mut s, mut cx) }
        v.derive { s, _, cx => cx.want(mut s.notes, NOTES) }
        v.derive { s, r, cx => cx.check(mut s.text, if r.text(s.text).trim().is_empty() { "Write something." } else { "" }) }

        v.page({ s, r => r.at(s.at, "/") }) { v => list(mut v) }
        v.page({ s, r => r.at(s.at, "/note/:id") }) { v =>
            v.h1 { v =>
                v.show { s, r =>
                    // Not inside the next call: `r` cannot be read and passed on at once.
                    let id = r.param(s.at, "/note/:id", "id")
                    text_of(s, mut r, id)
                }
            }
            v.link("/") { v => v.text("All notes") }
        }
        v.page({ s, r => r.at(s.at, "/new") }) { v => new_note(mut v) }
        v.when({ s, r => r.lost(s.at, ["/", "/note/:id", "/new"]) }) { v => v.h1 { v => v.text("No such page") } }
    }
}

fn list(mut v: platelix.View<State>) {
    v.h1 { v => v.text("Notes") }
    v.link("/new") { v => v.text("New note") }
    v.when({ s, r => r.waiting(s.notes, NOTES) }) { v => v.p { v => v.text("Loading") } }
    v.when({ s, r => r.failed(s.notes, NOTES) }) { v =>
        v.p { v => v.text("Could not load the notes.") }
        v.button { v =>
            v.on_click { s, cx => cx.refresh(mut s.notes, NOTES) }
            v.text("Try again")
        }
    }
    v.ul { v =>
        v.each({ s, r => r.data(s.notes, NOTES, [], { all => [n.id for n in all] }) }) { v, id =>
            v.li { v => v.link("/note/$id") { v => v.show { s, r => text_of(s, mut r, "$id") } } }
        }
    }
}

fn new_note(mut v: platelix.View<State>) {
    v.h1 { v => v.text("New note") }
    v.form { v =>
        v.attr("novalidate", "")
        v.on_submit { s, cx =>
            if !cx.passes(mut s.text) {
                cx.focus_error()
                return
            }
            let body = std.json.encode(NewNote { text: cx.text(s.text) })
            cx.submit(mut s.form, "save", NOTES, body)
        }
        v.text_area("Note", { s, r => r.field(s.text) }, { s, cx => cx.enter(mut s.text) }) { _ => {} }
        v.button { v =>
            v.flag("disabled") { s, r => r.busy(s.form) }
            v.text("Save")
        }
        v.p { v =>
            v.attr("role", "alert")
            v.show { s, r => r.problem(s.form) }
        }
    }
}
```

Its test:

```blood
test "notes load, open and are added" {
    let p = platelix.Page.open(init, app, "/")
    p.expect("Loading")
    p.answer(NOTES, 503, "")
    p.press("Try again")
    p.expect("Loading")
    p.answer(NOTES, 200, "[{\"id\":1,\"text\":\"Buy milk\"}]")
    p.press("Buy milk")
    assert p.heading() == "Buy milk" && p.address() == "/note/1"

    p.visit("/new")
    p.press("Save")
    p.expect("Write something.")
    assert p.waiting().is_empty()
    p.fill("Note", "Call home")
    p.press("Save")
    assert p.waiting()[0].body == "{\"text\":\"Call home\"}"
    p.answer(NOTES, 201, "{\"id\":2,\"text\":\"Call home\"}")
    assert p.heading() == "Call home"
    p.press("All notes")
    assert p.items() == ["Buy milk", "Call home"]
}
```

## Types

- `Cache`: What the server said, by address. Any number of parts may ask for the same address; it is asked for once. `T` is what an answer is decoded into.
- `File`:  Fields: `id: u32`, `name: str`, `size: u64`, `kind: str`.
- `Field`: One text field: what is in it, what is wrong with it, and whether to say so yet. An error stays hidden until the person leaves the field or tries to submit.
- `FieldView`: What a `View.field` shows. Fields: `id: str`, `text: str`, `error: str`.
- `Form`: The state of one submission: whether it is on its way, and what went wrong with it as a whole.
- `Request`: A request that is waiting for `Page.answer`. Fields: `tag: str`, `method: str`, `url: str`, `body: str`.
- `Route`: Where the app is: a path and the query text after `?`. Kept as two signals, so typing in a search box that lives in the address does not touch parts that only follow the path.
- `Signal`: A value the page can depend on. Fields are private, so every write goes through `Cx` and every tracked read goes through `Reader`; a change cannot be missed.
- `Choice`: Which one of many is selected, open or current. Keys are the `u64` keys of a list; 0 is none.
- `Part`: 
- `Parts`: State owned by the running copies of a component. Keep one in the app's state per component, and fill it from `View.component`. A closed part's state is dropped when its place is reused.

## `v`: building the page

Elements: `v.div`, `v.span`, `v.p`, `v.h1`, `v.h2`, `v.h3`, `v.ul`, `v.ol`, `v.li`, `v.button`, `v.input`, `v.label`, `v.form`, `v.header`, `v.footer`, `v.main`, `v.section`, `v.nav`, `v.a`, `v.strong`, `v.em`, `v.small`, `v.table`, `v.thead`, `v.tbody`, `v.tr`, `v.td`, `v.th`, `v.textarea`, `v.select`, `v.option`, `v.img`, each with a body `{ v => ... }`. For any other, `v.el("tag") { v => ... }`.

- `v.dialog(title: str, open: (S, mut Reader) -> bool, body: (mut View<S>) -> ())`  
  A dialog over the page while `open` holds, named by `title`. The rest of the page cannot be reached until it closes, and then the cursor goes back to where it was.  Put `v.on_dismiss` in the body to let the person leave with the Escape key.
- `v.on_dismiss(run: (mut S, mut Cx) -> ())`  
  Runs when the person asks to leave the dialog with the Escape key. Close it here, or not: without this, or if it does nothing, the dialog stays.
- `v.on_data(name: str, run: (mut S, mut Cx) -> ())`  
  Runs for each answer to a cache called `name`. Put it on an element that is always there: `v.on_data("items") { s, cx => cx.received(mut s.items) { move text => decode(text) } }`.
- `v.on_progress(tag: str, run: (mut S, mut Cx) -> ())`  
  Runs as an upload goes on; `Cx.percent` is how far it has got.
- `v.field(label: str, read: (S, mut Reader) -> FieldView, enter: (mut S, mut Cx) -> (), extra: (mut View<S>) -> ())`  
  A label, its input and its error, tied together for screen readers.  `v.field("Email", { s, r => r.field(s.email) }, { s, cx => cx.enter(mut s.email) }) { v => v.attr("type", "email") }`  The last closure adds fixed attributes to the input; `{ _ => {} }` for none.
- `v.text_area(label: str, read: (S, mut Reader) -> FieldView, enter: (mut S, mut Cx) -> (), extra: (mut View<S>) -> ())`  
  The same around a `<textarea>`.
- `v.select_field(label: str, options: Vec<str>, read: (S, mut Reader) -> str, pick: (mut S, mut Cx) -> ())`  
  A drop-down with its label. `options` are the values, which are also what is shown.  `v.select_field("Sort by", ["Name", "Date"], { s, r => r.get(s.sort) }) { s, cx => cx.set(mut s.sort, cx.input()) }`
- `v.radio_field(legend: str, options: Vec<str>, read: (S, mut Reader) -> str, locked: (S, mut Reader) -> bool, pick: (mut S, mut Cx) -> ())`  
  A group of radio buttons called `legend`. `locked` stops them from changing.  `v.radio_field("Size", ["S", "M"], { s, r => r.get(s.size) }, { _, _ => false }) { s, cx => cx.set(mut s.size, cx.input()) }`
- `v.class(name: str)`  
  The same as `v.attr("class", name)`. For a class that changes, `v.bind("class")`.
- `v.on_click(run: (mut S, mut Cx) -> ())`  
  The mouse, a finger, or Enter or Space on a button.
- `v.on_input(run: (mut S, mut Cx) -> ())`  
  At every change while typing. `cx.input()` is the text.
- `v.on_change(run: (mut S, mut Cx) -> ())`  
  When a choice is made, or a changed field is left. `cx.input()` is the value.
- `v.on_submit(run: (mut S, mut Cx) -> ())`  
  Enter in a field, or the form's button. Goes on the `v.form`. The page is not reloaded.
- `v.on_keydown(run: (mut S, mut Cx) -> ())`  
  `cx.input()` is the key, such as "ArrowDown".
- `v.page(read: (S, mut Reader) -> Option<str>, body: (mut View<S>) -> ())`  
  Part of the page that is there while `read` answers something, usually `Reader.at`. A different answer is a different page and is built afresh. Pages may hold pages: a frame at `/settings/*` stays put while the page inside it changes.
- `v.title(read: (S, mut Reader) -> str)`  
  The title in the browser's tab.
- `v.el(tag: str, body: (mut View<S>) -> ())`  
  Any element.
- `v.text(s: str)`  
  Text that never changes.
- `v.attr(name: str, value: str)`  
  An attribute that never changes. Belongs inside an element's body, before its children.
- `v.show(read: (S, mut Reader) -> str)`  
  Text that follows signals: `v.show { s, r => "${r.get(s.count)}" }`.
- `v.bind(name: str, read: (S, mut Reader) -> str)`  
  An attribute that follows signals.
- `v.bind_opt(name: str, read: (S, mut Reader) -> Option<str>)`  
  An attribute that is there only sometimes: `.None` takes it off. `v.bind_opt("aria-sort") { s, r => if r.get(s.up) { .Some("ascending") } else { .None } }`
- `v.value(read: (S, mut Reader) -> str)`  
  A field's current value. The browser's live value is overwritten only when it differs.
- `v.flag(name: str, read: (S, mut Reader) -> bool)`  
  A boolean property such as `checked` or `disabled`.
- `v.on(event: str, run: (mut S, mut Cx) -> ())`  
  Listen for a DOM event. The handler is the only place state can change.
- `v.on_route(run: (mut S, mut Cx) -> ())`  
  Runs when an address is opened, before its page shows: straight after the first page, and after every navigation. `cx.input()` is the path. Call `Cx.arrive` or `Cx.redirect` in it.
- `v.on_reply(tag: str, run: (mut S, mut Cx) -> ())`  
  Runs when the request or timer called `tag` finishes. `cx.input()` is the body.
- `v.link(path: str, body: (mut View<S>) -> ())`  
  A link inside the app: no page load, but it opens in a new tab like any other link.
- `v.derive(run: (mut S, mut Reader, mut Cx) -> ())`  
  Keep something in step with signals: a total, a filtered list, a request to the server. Runs once at the start and again whenever a signal it read changes, before the page is updated. It must not change a signal that it reads, and should use `cx.set`, which ignores equal values.
- `v.component(open: (mut S, mut Cx, Part) -> (), body: (mut View<S>, Part) -> ())`  
  A part of the page with state of its own. `open` runs once for each copy, to put its starting state in a `Parts`; the state goes away with the copy.
- `v.when(cond: (S, mut Reader) -> bool, body: (mut View<S>) -> ())`  
  Show `body` only while `cond` holds. Closing it discards its nodes; opening builds them afresh.
- `v.each(keys: (S, mut Reader) -> Vec<u64>, row: (mut View<S>, u64) -> ())`  
  A keyed list. Rows keep their nodes while their key stays, and only rows out of order move. Keys must be unique; a repeated key is dropped.

## `r`: reading, in bindings and `derive`

- `r.data(c: Cache<T>, url: str, move missing: R, f: T -> R) -> R`  
  Read an answer in place. `missing` is for when there is none yet.
- `r.waiting(c: Cache<T>, url: str) -> bool`  
  Nothing to show yet, and no failure.
- `r.failed(c: Cache<T>, url: str) -> bool`  
  The last attempt failed. An older answer may still be there to show.
- `r.asking(c: Cache<T>, url: str) -> bool`  
  A request for this address is on its way.
- `r.text(f: Field) -> str`  
  The text, in a binding or a `derive`.
- `r.field(f: Field) -> FieldView`  
  What `v.field` needs to know.
- `r.busy(f: Form) -> bool`  
  Is it on its way? For `disabled` on the button.
- `r.problem(f: Form) -> str`  
  What went wrong with the form as a whole, or "".
- `r.at(to: Route, pattern: str) -> Option<str>`  
  For `View.page`: does the path match `pattern`? `:name` matches one part, and a final `*` matches whatever is left. Pages under the same pattern with other values are other pages.
- `r.param(to: Route, pattern: str, name: str) -> str`  
  The value of `:name` in `pattern`, or "" when the path does not match.
- `r.query(to: Route, key: str) -> str`  
  A value from the query, or "".
- `r.current(to: Route, pattern: str) -> str`  
  For `aria-current` on a link: "page" when the path matches, otherwise "false".
- `r.lost(to: Route, patterns: Vec<str>) -> bool`  
  True when none of the patterns match, for a "no such page" page.
- `r.get(s: Signal<T>) -> T`  
  Read a signal and follow it.
- `r.with(s: Signal<T>, f: T -> R) -> R`  
  Read without cloning the whole value.
- `r.chosen(c: Choice, key: u64) -> bool`  
  Is `key` the chosen one? Only the rows that gain or lose the choice are refreshed, however long the list.
- `r.choice(c: Choice) -> u64`  
  The chosen key itself, or 0 for none.

## `cx`: changing things, in `init`, handlers and `derive`

- `cx.say(text: str)`  
  Have a screen reader say something, once it has finished what it is saying: "3 results", or "Saved". It does not show on the page, so show it as well if everyone should know.
- `cx.cache(name: str) -> Cache<T>`  
  `name` ties the cache to its `View.on_data`. Give each cache its own.
- `cx.want(mut c: Cache<T>, url: str)`  
  Say that `url` is needed. Asks for it unless it is here or on its way. Call it from a `derive`, so a change of address asks for the new one.
- `cx.put(mut c: Cache<T>, url: str, move value: T)`  
  Put an answer in without asking, such as one a server sent along with the page.
- `cx.data(c: Cache<T>, url: str, move missing: R, f: T -> R) -> R`  
  Read an answer in a handler. `missing` is for when there is none.
- `cx.edit_data(mut c: Cache<T>, url: str, f: (mut T) -> ())`  
  Change an answer that is here, such as adding what was just saved. Nothing is sent.
- `cx.refresh(mut c: Cache<T>, prefix: str)`  
  Ask again for every address here that starts with `prefix`, after a save, say. What is already shown stays until the new answer is in.
- `cx.received(mut c: Cache<T>, decode: (move str) -> Option<T>)`  
  The handler of `View.on_data`. `decode` answers `.None` for something it cannot read.
- `cx.files() -> Vec<File>`  
  The files just chosen, in the `on_change` of an `<input type="file">`.
- `cx.upload(tag: str, url: str, field: str, file: File)`  
  Send a chosen file as the form field `field`. The answer goes to `on_reply(tag)`.
- `cx.percent() -> u64`  
  In `on_progress`: how much has been sent, from 0 to 100.
- `cx.listen(tag: str, url: str)`  
  Stay connected to `url` for server-sent events. Each one runs `on_reply(tag)` with its data. The browser reconnects by itself; if it gives up, `on_reply` runs with status 0. The connection closes when the element with `on_reply` leaves the page.
- `cx.stop(tag: str)`  
  Close a connection, call off a timer, or give up on a request or an upload.
- `cx.field(start: str) -> Field`  
  A field that starts with this text.
- `cx.text(f: Field) -> str`  
  The text, inside a handler.
- `cx.enter(mut f: Field)`  
  The handler of a `View.field`: takes in what was typed, or notes that the person has left.
- `cx.check(mut f: Field, error: str)`  
  Record what is wrong, or "" for nothing. Call it in a `derive` that reads the field, so it is worked out again as the person types.
- `cx.fault(mut f: Field, error: str)`  
  Report an error now, such as one from the server. It goes when the text changes, or at the next `Cx.passes`, so the same text can be sent again.
- `cx.passes(mut f: Field) -> bool`  
  Show this field's error if it has one. True when the field is fine. Call it for every field on submit, before deciding.
- `cx.reset(mut f: Field, text: str)`  
  Put `text` in the field and show no error until the person has had another go.
- `cx.focus_field(f: Field)`  
  Move the cursor to this field, once the page is up to date.
- `cx.focus_error()`  
  Move the cursor to the first field that shows an error, once the page is up to date.
- `cx.focus(id: str)`  
  Move the cursor to the element with this id, once the page is up to date.
- `cx.form() -> Form`  
  A form that has not been sent.
- `cx.busy(f: Form) -> bool`  
  Is it on its way? For a handler.
- `cx.submit(mut f: Form, tag: str, url: str, json: str)`  
  Send the form, unless it is already on its way, so a double click cannot send it twice.
- `cx.finish(mut f: Form, problem: str)`  
  The answer is in. `problem` is shown for the form as a whole; "" for none.
- `cx.route(address: str) -> Route`  
  Start at `address`, which may have a query. On a server, pass the address that was asked for.
- `cx.arrive(mut to: Route)`  
  Accept the address being opened. Call it from `View.on_route`, after any check of whether the person may be there; to turn them away, call `Cx.redirect` instead.
- `cx.path(r: Route) -> str`  
  The current path, inside a handler.
- `cx.query_of(r: Route, key: str) -> str`  
  A value from the current query, inside a handler.
- `cx.opening_query(key: str) -> str`  
  The query of the address being opened, inside `View.on_route`.
- `cx.redirect(address: str)`  
  Go to another page of the app in place of this one, so Back does not return here.
- `cx.set_query(r: Route, key: str, value: str)`  
  Put `value` in the address as `key`, or take `key` out when it is "". Adds no step to the history, so a search can follow each letter typed. Calls in one handler add up, also after `Cx.go` or `Cx.redirect`. `View.on_route` runs again afterwards.
- `cx.signal(move value: T) -> Signal<T>`  
  Make a signal, in `init` or when an item is added.
- `cx.choice() -> Choice`  
  A choice with nothing chosen.
- `cx.choose(mut c: Choice, key: u64)`  
  Choose `key`, or 0 for none.
- `cx.chosen(c: Choice) -> u64`  
  The chosen key, inside a handler.
- `cx.peek(s: Signal<T>) -> T`  
  Read a signal inside a handler.
- `cx.set(mut s: Signal<T>, move value: T)`  
  Setting an equal value is not a change.
- `cx.update(mut s: Signal<T>, f: (mut T) -> ())`  
  Edit in place. Always counts as a change.
- `cx.input() -> str`  
  In `init`: the data the page was started with. In a handler: the field's value, the key's name, or "true"/"false" for a checkbox.
- `cx.fetch(tag: str, url: str)`  
  GET `url`. The answer goes to the view's `on_reply(tag)`. A newer request with the same tag cancels the older one, so a slow answer cannot overwrite a fresh one.
- `cx.request(tag: str, method: str, url: str, body: str)`  
  Any method. A body is sent as JSON. A GET that fails on the way, or meets a busy server, is tried twice more; nothing else is ever repeated.
- `cx.go(path: str)`  
  Go to another page of the app. `on_route` hears about it.
- `cx.after(tag: str, ms: u32)`  
  Call `on_reply(tag)` once after `ms`. Setting it again restarts the wait, and `Cx.stop` calls it off.
- `cx.status() -> u32`  
  Inside `on_reply`: the HTTP status, or 0 when the request never got an answer.
- `cx.ok() -> bool`  
  True for a 2xx answer.

## `Parts`: state of a component's copies

- `Parts.new<T>() -> Parts<T>`  
  For `init`.
- `parts.open(part: Part, move start: T)`  
  Give `part` its starting state.
- `parts.at(part: Part) -> view T`  
  Read a part's state, in a binding or a handler. Stops the app if the part was never opened.
- `parts.edit(part: Part, f: (mut T) -> ())`  
  Change a part's state, in a handler.

## Plain functions, called as `platelix.name(...)`

- `address(path: str, key: str, value: str) -> str`  
  `path` with one more query field, safely encoded: `address("/login", "next", "/a?b=c")`.
- `match_path(pattern: str, path: str) -> Option<Vec<str>>`  
  Match a path against a pattern such as `/users/:id`. Answers the `:` parts in order. They are percent-decoded, and one that is not valid text matches nothing. A trailing slash is ignored. A final `*` matches the rest of the path, even if there is none, and is not answered.
- `render_html<S>(init: (mut Cx) -> S, view: (mut View<S>) -> ()) -> str`  
  The page as text: the first render of an app, for a server or a static build.  Runs `init` and `view` once and turns the frame the browser would have applied into HTML. Applies the same refusals as `js/platelix.js`. An element with an invalid name is left out, contents included. Event handlers leave no trace.
- `render_with<S>(init: (mut Cx) -> S, data: str, view: (mut View<S>) -> ()) -> str`  
  The same, with data for `init`. Put `data_script` of the same data in the page, and the browser takes this HTML over as it stands.
- `data_script(json: str) -> str`  
  Carries JSON to the browser, where `mount` finds it and `init` reads it. JSON only: `<` is written as an escape, which JSON strings undo and other formats do not.

## `Page`: driving an app in a test

The page an app shows, used by the names a person sees.

- `Page.open<S>(init: (mut Cx) -> S, app: fn(mut View<S>) -> (), address: str) -> Page<S>`  
  Open the app at `address`. `app` is its view function.
- `Page.open_with<S>(init: (mut Cx) -> S, data: str, app: fn(mut View<S>) -> (), address: str) -> Page<S>`  
  The same, with data for `init`, as a server would send.
- `p.press(name: str)`  
  Press the button, link, checkbox or radio button called `name`.
- `p.press_in(near: str, name: str)`  
  The same for one of several with that name: the one nearest to the text `near`, such as the "Delete" in the row that says "Milk".
- `p.fill(label: str, text: str)`  
  Replace what is in the field labelled `label`. Its `on_input` runs once, with all of `text`.
- `p.choose(label: str, option: str)`  
  Pick `option` in the drop-down labelled `label`.
- `p.choose_file(label: str, name: str, size: u64, kind: str)`  
  Choose a file in the file input labelled `label`.
- `p.key(name: str)`  
  Press a key where the cursor is: "Enter" submits a form, "Escape" dismisses a dialog.
- `p.leave()`  
  Leave the field that has the cursor, as the Tab key does.
- `p.visit(address: str)`  
  Type an address into the browser's bar. Unlike a real one, the app keeps its state.
- `p.back()`  
  Press the browser's Back button.
- `p.forward()`  
  Press the browser's Forward button.
- `p.answer(url: str, status: u32, body: str)`  
  Answer the oldest waiting request to exactly `url`. When a GET and a POST to one address are both waiting, say which: `p.answer("POST /api/items", 422, "")`. Status 0 is no answer at all. There are no automatic retries here: the app hears this answer.
- `p.push_event(url: str, data: str)`  
  Send a server-sent event on the connection to `url`.
- `p.wait(ms: u32)`  
  Let `ms` pass, so that timers from `Cx.after` run.
- `p.sees(text: str) -> bool`  
  Is `text` somewhere on the page? Text split between elements is joined, and runs of spaces count as one.
- `p.expect(text: str)`  
  Fail unless `text` is on the page.
- `p.expect_gone(text: str)`  
  Fail if `text` is on the page.
- `p.heading() -> str`  
  The main heading.
- `p.items() -> Vec<str>`  
  The text of each list item, in order.
- `p.rows() -> Vec<str>`  
  Each row of a table's body, in order, with its cells joined by " | ".
- `p.html() -> str`  
  The page as HTML, for attributes that nothing else here shows: `assert p.html().contains("aria-sort=\"ascending\"")`.
- `p.value(label: str) -> str`  
  What is in the field, or chosen in the drop-down, labelled `label`.
- `p.ticked(name: str) -> bool`  
  Is the checkbox or radio button called `name` ticked, or the button pressed in (`aria-pressed`)?
- `p.disabled(name: str) -> bool`  
  Is the button or field called `name` disabled?
- `p.has(name: str) -> bool`  
  Is there a button, link or field called `name`?
- `p.focused() -> str`  
  The name of what has the cursor, or "".
- `p.address() -> str`  
  The path and query in the address bar.
- `p.title() -> str`  
  The title in the browser's tab.
- `p.said() -> Vec<str>`  
  What was announced with `Cx.say`, oldest first.
- `p.waiting() -> Vec<Request>`  
  The requests waiting for an answer, oldest first.
- `p.state() -> view S`  
  The app's state, for what the page does not show.
- `p.outline() -> str`  
  The page as an indented outline, one thing to a line. To see it, write `dbg(p.outline())` and then `assert false`: Blood prints nothing from a test that passes.
