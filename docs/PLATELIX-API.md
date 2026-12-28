# Platelix: every function

Made from the source. Search it for a name; there is no need to read it through. [PLATELIX.md](PLATELIX.md) explains how to use them. `mut s`, `mut cx` and `mut r` are passed as they are written here.

## Types

- `Socket`: What has happened on a connection made with `Cx.connect`.
- `Cache`: What the server said, by address. Any number of parts may ask for the same address; it is asked for once. `T` is what an answer is decoded into.
- `File`: A file the person has chosen. The browser keeps its contents; the app has only this. Fields: `id: u32`, `name: str`, `size: u64`, `kind: str`.
- `Request`: A request the app has made: one from `Cx.attempt`, or in a test one that waits for `Page.answer`. Fields: `tag: str`, `method: str`, `url: str`, `body: str`, `headers: Vec<str>`.
- `Field`: One text field: what is in it, what is wrong with it, and whether to say so yet. An error stays hidden until the person leaves the field or tries to submit.
- `FieldView`: What a `View.field` shows. Fields: `id: str`, `text: str`, `error: str`.
- `Form`: The state of one submission: whether it is on its way, and what went wrong with it as a whole.
- `Picker`: The state of a `View.menu` or a `View.combobox`.
- `PickerView`: What a `View.menu` or a `View.combobox` shows. Fields: `id: str`, `text: str`, `offered: Vec<str>`, `open: bool`, `at: u64`, `error: str`.
- `Order`: Which column a table is sorted by, and which way.
- `OrderView`: What a `View.sort_heading` shows. Make one yourself to keep the order in the address. Fields: `by: str`, `down: bool`.
- `Toasts`: Short messages that show over the page for a while.
- `Toast`: One message. It goes by itself, unless it offers something to press. Fields: `id: u64`, `text: str`, `action: str`.
- `ToastsView`: What a `View.toasts` shows. Fields: `id: str`, `all: Vec<Toast>`, `label: str`, `close: str`.
- `LongList`: The state of a `View.long_list` or `View.long_rows`.
- `LongView`: The rows of a long list that exist now. Fields: `keys: Vec<u64>`, `places: Vec<u64>`, `before: str`, `after: str`, `total: u64`, `held: u64`, `held_top: str`, `go: str`.
- `Names`: The names of signals. A signal knows only its number, so its name is the way to it from the app's state, such as `books[3].read`.
- `Route`: Where the app is: a path and the query text after `?`. Kept as two signals, so typing in a search box that lives in the address does not touch parts that only follow the path.
- `Signal`: A value the page can depend on. Fields are private, so every write goes through `Cx` and every tracked read goes through `Reader`; a change cannot be missed.
- `Choice`: Which one of many is selected, open or current. Keys are the `u64` keys of a list; 0 is none.
- `Part`: One running copy of a component. Only `View.component` makes them.
- `Parts`: State owned by the running copies of a component. Keep one in the app's state per component, and fill it from `View.component`. A closed part's state is dropped when its place is reused.
- `ServerPage`: A page a server has rendered, and what it is still waiting for. Fields: `html: str`, `head: str`, `needs: Vec<str>`, `html_attrs: str`.
- `Note`: What one event did. Fields: `event: str`, `on: str`, `node: u32`, `input: str`, `changed: Vec<NoteSignal>`, `ran: Vec<NoteRun>`, `rest: u64`, `text: str`.
- `NoteSignal`: A signal that changed, who changed it, and how many things on the page follow it. Fields: `name: str`, `by: str`, `followers: u64`.
- `NoteRun`: Something that ran because of the event. `now` is empty when it came to the same as before. Fields: `kind: str`, `on: str`, `node: u32`, `because: Vec<NoteSignal>`, `changed: bool`, `was: str`, `now: str`, `set: Vec<str>`.
- `Numerals`: How a language writes whole numbers. Fields: `zero: u32`, `sep: str`, `first: u64`, `rest: u64`, `least: u64`, `minus: str`.
- `DateStyle`: How a language writes a date: `{d}`, `{dd}`, `{m}`, `{mm}`, `{name}`, `{y}` and `{yy}` in a text. Fields: `pattern: str`, `months: Vec<str>`.
- `Date`: A day of the Gregorian calendar. Months count from 1. Fields: `year: u32`, `month: u32`, `day: u32`.

## `v`: building the page

Elements: `v.div`, `v.span`, `v.p`, `v.h1`, `v.h2`, `v.h3`, `v.ul`, `v.ol`, `v.li`, `v.button`, `v.input`, `v.label`, `v.form`, `v.header`, `v.footer`, `v.main`, `v.section`, `v.nav`, `v.a`, `v.strong`, `v.em`, `v.small`, `v.table`, `v.thead`, `v.tbody`, `v.tr`, `v.td`, `v.th`, `v.textarea`, `v.select`, `v.option`, `v.img`, each with a body `{ v => ... }`. For any other, `v.el("tag") { v => ... }`.

- `v.dialog(title: str, open: (S, mut Reader) -> bool, body: (mut View<S>) -> ())`  
  A dialog over the page while `open` holds, named by `title`. The rest of the page cannot be reached until it closes, and then the cursor goes back to where it was.  Put `v.on_dismiss` in the body to let the person leave with the Escape key.
- `v.on_dismiss(run: (mut S, mut Cx) -> ())`  
  Runs when the person asks to leave the dialog with the Escape key. Close it here, or not: without this, or if it does nothing, the dialog stays.
- `v.on_attempt(name: str, run: (mut S, mut Cx) -> ())`  
  Runs for each answer to a `Cx.attempt` on the cache called `name`. Put it on an element that is always there: `v.on_attempt("items") { s, cx => let _ = cx.attempted(mut s.items, changed) }`.
- `v.widget(name: str, read: (S, mut Reader) -> str, body: (mut View<S>) -> ())`  
  An element that a JavaScript library draws in, such as a chart or a map. `name` is one of the `widgets` given to `mount`, and `read` makes the text it gets, usually JSON, at the start and whenever a signal it read changes. The last closure adds attributes and a `View.on_widget`; what is inside the element belongs to the library, so put nothing there.
- `v.on_widget(run: (mut S, mut Cx) -> ())`  
  Runs when the library calls `api.send(text)`; `cx.input()` is the text. Goes in the last closure of `View.widget`.
- `v.on_saved(key: str, run: (mut S, mut Cx) -> ())`  
  Follow what the browser keeps under `key`. Runs straight after the first page, or when its element is added, and again when another tab changes it; `Cx.saved` is the text. Put it before an `on_route` that needs it.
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
- `v.menu(label: str, items: Vec<str>, read: (S, mut Reader) -> PickerView, act: (mut S, mut Cx) -> ())`  
  A button that opens a list of things to do.  `v.menu("Actions", ["Rename", "Delete"], { s, r => r.picker(s.actions) }) { s, cx => if cx.pick(mut s.actions) is .Some(item) { ... } }`  Works with the arrow keys, Home, End, Escape and first letters.
- `v.combobox(label: str, read: (S, mut Reader) -> PickerView, act: (mut S, mut Cx) -> ())`  
  A text field that suggests as the person types. They may also type something else: to accept only what is on the list, check in the handler that `cx.picked` is not "", and call `Cx.refuse` if it is.  `v.derive { s, r, cx => cx.offer(mut s.city, platelix.matching(cities(), r.typed(s.city))) }`  `v.combobox("City", { s, r => r.picker(s.city) }) { s, cx => let _ = cx.pick(mut s.city) }`
- `v.tabs(label: str, names: Vec<str>, read: (S, mut Reader) -> str, pick: (mut S, mut Cx) -> ())`  
  A row of tabs. The name of the open one is kept in a text signal, or in the address.  `v.tabs("Account", ["Profile", "Billing"], { s, r => r.get(s.tab) }) { s, cx => cx.set(mut s.tab, cx.input()) }`  Put a `View.tab_panel` for each name after it. The arrow keys, Home and End move between them.
- `v.tab_panel(label: str, name: str, read: (S, mut Reader) -> str, body: (mut View<S>) -> ())`  
  What shows while the tab called `name` is open. `label` is that of the `View.tabs`.
- `v.sort_heading(label: str, read: (S, mut Reader) -> OrderView, act: (mut S, mut Cx) -> ())`  
  A `<th>` with a button that sorts by its column. Tells screen readers which way it is sorted.  `v.sort_heading("Price", { s, r => r.order(s.order) }) { s, cx => cx.sort(mut s.order) }`  `cx.input()` is the label, for a handler that keeps the order somewhere else.
- `v.toasts(read: (S, mut Reader) -> ToastsView, act: (mut S, mut Cx) -> ())`  
  Where the messages show. Put one in the app, last in `v.main`.  `v.toasts({ s, r => r.toasts(s.toasts) }) { s, cx => if cx.toasted(mut s.toasts) is .Some(id) { ... } }`  They wait while the pointer or the cursor is on them.
- `v.scroll_area(label: str, body: (mut View<S>) -> ())`  
  A part of the page that scrolls by itself, called `label`. `kit.css` makes it at most 70% of the window tall.
- `v.long_list(read: (S, mut Reader) -> LongView, act: (mut S, mut Cx) -> (), row: (mut View<S>, u64) -> ())`  
  A list of any length, of which only the rows near the visible part exist. The body fills one `<li>`. It scrolls with whatever it is in: a `View.scroll_area`, or the page.  `v.long_list({ s, r => r.long_list(s.log) }, { s, cx => cx.scrolled(mut s.log) }) { v, id => ... }`  It needs `Cx.fit` in a `derive`, and `kit.css`.
- `v.long_rows(read: (S, mut Reader) -> LongView, act: (mut S, mut Cx) -> (), row: (mut View<S>, u64) -> ())`  
  The same for a table: a `<tbody>`, where the body fills one `<tr>`. Give the `<table>` `v.bind("aria-rowcount") { s, r => "${r.long_list(s.log).total + 1}" }`, and `table-layout: fixed` in CSS, so that columns keep their width as rows come and go.
- `v.guard(label: str, read: (S, mut Reader) -> str, again: (mut S, mut Cx) -> (), body: (mut View<S>) -> ())`  
  A part of the page that can fail by itself. While `read` answers "" the part is there. While it answers a message, that is shown in its place, with a button called `label` that runs `again`: clear the message there, or ask the server again. The part is then built afresh.  This is for failures the app knows of: an answer it cannot read, a request that failed. For those it does not know of, see `View.on_crash`.  `v.guard("Try again", { s, r => r.get(s.trouble) }, { s, cx => cx.set(mut s.trouble, "") }) { v => ... }`
- `v.on_crash(run: (mut S, mut Cx) -> ())`  
  Runs after something in the app has failed in a way it did not foresee, such as a failed `assert` or a number divided by zero. The event that failed has been undone as a whole: state, page and address are as they were before it, and whatever it was about to send was not sent. So say that it did not work: `v.on_crash { s, cx => cx.toast(mut s.toasts, "That did not work.") }`. Put it on an element that is always there. A failure in here is only logged.
- `v.unsaved(title: str, stay: str, go: str, read: (S, mut Reader) -> bool)`  
  Ask before the person leaves while `read` holds, with a dialog called `title` whose buttons are called `stay` and `go`. Put it in the page it is about. It asks for links, `Cx.go`, Back and Forward when they lead to another path, and not for `Cx.redirect` or a change of the query. Before a reload, a closed tab or another site, the browser asks in its own words.  `v.unsaved("Leave without saving?", "Stay", "Leave") { s, r => r.changed(s.name) }`
- `v.meta(name: str, read: (S, mut Reader) -> str)`  
  A detail of the page for search engines and link previews, which follows signals: "description", "canonical" for the page's own full address, or a tag such as "og:title", "og:image" or "twitter:card". "" takes it away. Like `View.title` it stays when its part of the page goes, so put it at the top and have it follow the address.  `v.meta("description") { s, r => about(s, mut r) }`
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
- `v.animate()`  
  Fade this element in when it is added, and out before it is removed. Put it on the outermost element of a row, a `when` or a page. `kit.css` says how it looks. While it leaves, it is out of reach of the pointer, the keyboard and screen readers, and tests take it as gone.
- `v.animate_moves()`  
  Slide the children of this element to their new places when their order changes, or when one is added or removed. For lists of up to a few hundred rows, as it measures every one.
- `v.show(read: (S, mut Reader) -> str)`  
  Text that follows signals: `v.show { s, r => "${r.get(s.count)}" }`.
- `v.bind(name: str, read: (S, mut Reader) -> str)`  
  An attribute that follows signals.
- `v.language(read: (S, mut Reader) -> str)`  
  The language of the page: its code and which way it is written, such as "ar rtl", which `words.lang_tag` gives. Put it on the outermost element, usually `v.main`. The whole page follows it, and so do the arrow keys in `View.tabs`.  `v.language { s, r => words.lang_tag(r.get(s.lang)) }`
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

- `r.saving(c: Cache<T>, address: str) -> bool`  
  Has the server yet to agree to a change of this address? For a "Saving" note, or for `View.unsaved`.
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
- `r.changed(f: Field) -> bool`  
  Has the person changed it since `Cx.field` or `Cx.reset`? For `View.unsaved`. After a save, call `cx.reset` with the text that was saved.
- `r.field(f: Field) -> FieldView`  
  What `v.field` needs to know.
- `r.busy(f: Form) -> bool`  
  Is it on its way? For `disabled` on the button.
- `r.problem(f: Form) -> str`  
  What went wrong with the form as a whole, or "".
- `r.picker(p: Picker) -> PickerView`  
  What `v.menu` and `v.combobox` need to know.
- `r.typed(p: Picker) -> str`  
  What has been typed in a combobox, for working out what to offer.
- `r.picked(p: Picker) -> str`  
  What was picked from the list of a combobox, or "" once the text has been changed by hand.
- `r.order(o: Order) -> OrderView`  
  The order now, for `View.sort_heading` and for the `derive` that sorts.
- `r.toasts(t: Toasts) -> ToastsView`  
  What `v.toasts` needs to know.
- `r.long_list(l: LongList) -> LongView`  
  What `v.long_list` needs to know. `total` in it is the number of rows in all.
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
- `cx.attempt(mut c: Cache<T>, address: str, method: str, url: str, body: str, change: (mut T, Request) -> ())`  
  Send a change and show it at once. `change` does to the answer for `address` what the server will do. It gets the request, so that it can read `method`, `url` and `body`. If the server refuses, this change goes and those made after it stay. Needs `View.on_attempt`.  `cx.attempt(mut s.items, "/api/items", "DELETE", "/api/items/$id", "", changed)`  `fn changed(mut all: Vec<Item>, sent: platelix.Request) { ... }`
- `cx.attempted(mut c: Cache<T>, change: (mut T, Request) -> ()) -> Option<Request>`  
  The handler of `View.on_attempt`: keeps the change, or takes it back if the server refused. `change` is the same as for `Cx.attempt`, as what was changed since is worked out afresh. Answers what had been sent. Then `Cx.ok` says which it was, and `Cx.input` is the server's answer. After no answer, or a 5xx, nobody knows what the server did, so the address is asked for again once no other change is open.
- `cx.header(name: str, value: str)`  
  Send this header with every later `cx.fetch`, `cx.request` and request of a cache, until it is set again; "" takes it off. It goes to the page's own origin only: a request that is sent on to another one fails instead. Uploads, `cx.listen` and `cx.connect` do not carry it.
- `cx.header_for(origin: str, name: str, value: str)`  
  The same for one other origin, such as `https://api.example.com`. Nothing set with `Cx.header` goes there.
- `cx.saved() -> Option<str>`  
  In `View.on_saved`: what is saved, or `.None`, also where the browser allows no storage.
- `cx.save(key: str, text: str)`  
  Keep `text` in this browser under `key`, for the next visit and the other tabs. Where storage is full or not allowed nothing is kept, and the console says so.
- `cx.forget(key: str)`  
  Remove what is kept under `key`.
- `cx.copy_text(tag: str, text: str)`  
  Copy `text`. Then `on_reply(tag)` runs, and `cx.ok()` says whether it worked. Call it in the handler of a click, as browsers refuse it otherwise.
- `cx.connect(tag: str, url: str)`  
  Open a WebSocket. What happens on it runs `on_reply(tag)`, where `Cx.socket` says what it was. It closes with `cx.stop(tag)`, or when the element with `on_reply` leaves the page. `url` may be a path, or start with `wss://`.
- `cx.send(tag: str, text: str)`  
  Send text on the connection called `tag`. Without one, `on_reply` gets it back as `.Unsent`.
- `cx.socket() -> Socket`  
  In the `on_reply` of a connection: what happened.
- `cx.cache(name: str) -> Cache<T>`  
  `name` ties the cache to its `View.on_data`. Give each cache its own.
- `cx.want(mut c: Cache<T>, url: str)`  
  Say that `url` is needed. Asks for it unless it is here or on its way. Call it from a `derive`, so a change of address asks for the new one.
- `cx.put(mut c: Cache<T>, url: str, move value: T)`  
  Put an answer in without asking, such as one a server sent along with the page.
- `cx.data(c: Cache<T>, url: str, move missing: R, f: T -> R) -> R`  
  Read an answer in a handler. `missing` is for when there is none.
- `cx.edit_data(mut c: Cache<T>, url: str, f: (mut T) -> ())`  
  Change an answer that is here, such as adding what was just saved. Nothing is sent. While a change from `Cx.attempt` is open, `f` runs twice: on what shows, and on what is left if that change is refused.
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
- `cx.picker(start: str) -> Picker`  
  A closed one. `start` is the text a combobox begins with; use "" for a menu.
- `cx.typed(p: Picker) -> str`  
  The same, inside a handler.
- `cx.picked(p: Picker) -> str`  
  The same, inside a handler.
- `cx.offer(mut p: Picker, options: Vec<str>)`  
  Set what a combobox offers: the first 50 of `options`. Call it in a `derive`, with `matching` for a list you have, or with what a server found.
- `cx.refuse(mut p: Picker, error: str)`  
  Show an error under a combobox, until the person changes it. `Cx.focus_error` finds it.
- `cx.set_picker(mut p: Picker, text: str)`  
  Put `text` in a combobox and close it, as if it had been picked.
- `cx.pick(mut p: Picker) -> Option<str>`  
  The handler of a `View.menu` or a `View.combobox`. `.Some` with the item when one is picked.
- `cx.order(by: str) -> Order`  
  Sorted upwards by the column labelled `by`, or by none if it is "".
- `cx.sort(mut o: Order)`  
  The handler of a `View.sort_heading`: sorts by that column, or turns the order round if it already did.
- `cx.toasts() -> Toasts`  
  None yet.
- `cx.toast_words(mut t: Toasts, label: str, close: str)`  
  The two words of its own that `View.toasts` has, for an app in another language: what a screen reader calls the place, and the button that closes a message. Call it in `init`, or in a `derive` that follows the language.
- `cx.toast(mut t: Toasts, text: str)`  
  Show `text` for six seconds, and have a screen reader say it.
- `cx.toast_with(mut t: Toasts, text: str, action: str) -> u64`  
  Show `text` with a button called `action`, such as "Undo", until the person presses it or closes the message. Answers the message's number, which `Cx.toasted` gives back.
- `cx.toasted(mut t: Toasts) -> Option<u64>`  
  The handler of a `View.toasts`. `.Some` with the number of a message whose button was pressed.
- `cx.long_list(height: u64) -> LongList`  
  For a long list whose rows are usually `height` pixels tall. They may differ: each is measured when it is first seen.
- `cx.fit(mut l: LongList, mut r: Reader, ids: Signal<Vec<u64>>)`  
  Work out which rows to show. Call it in a `derive`, with the signal that holds all the keys:  `v.derive { s, r, cx => cx.fit(mut s.log, mut r, s.ids) }`
- `cx.scrolled(mut l: LongList)`  
  The handler of a `View.long_list` or `View.long_rows`.
- `cx.go_to_row(mut l: LongList, key: u64)`  
  Scroll so that the row with this key is in the middle. Nothing happens if there is none.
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

- `matching(options: Vec<str>, text: str) -> Vec<str>`  
  Those of `options` that contain `text`, whatever the capitals.
- `address(path: str, key: str, value: str) -> str`  
  `path` with one more query field, safely encoded: `address("/login", "next", "/a?b=c")`.
- `match_path(pattern: str, path: str) -> Option<Vec<str>>`  
  Match a path against a pattern such as `/users/:id`. Answers the `:` parts in order. They are percent-decoded, and one that is not valid text matches nothing. A trailing slash is ignored. A final `*` matches the rest of the path, even if there is none, and is not answered.
- `render_html<S>(init: (mut Cx) -> S, view: (mut View<S>) -> ()) -> str`  
  The page as text: the first render of an app, for a server or a static build.  Runs `init` and `view` once and turns the frame the browser would have applied into HTML. Applies the same refusals as `js/platelix.js`. An element with an invalid name is left out, contents included. Event handlers leave no trace.
- `render_with<S>(init: (mut Cx) -> S, data: str, view: (mut View<S>) -> ()) -> str`  
  The same, with data for `init`. Put `data_script` of the same data in the page, and the browser takes this HTML over as it stands.
- `render_page<S>(init: (mut Cx) -> S, data: str, view: (mut View<S>) -> ()) -> ServerPage`  
  Like `render_with`, for a server that sends slow answers later, down the same connection. Send the HTML, `data_script` and `late_script` at once, and then an `answer_script` for each address as it is ready, in any order.
- `late_script(needs: Vec<str>) -> str`  
  Tells the browser which answers will follow, so that it waits for them and does not ask again.
- `answer_script(url: str, status: u32, body: str) -> str`  
  One late answer: what a GET of `url` would have said, whatever kind of text it is. Nothing in it can run.
- `data_script(json: str) -> str`  
  Carries JSON to the browser, where `mount` finds it and `init` reads it. JSON only: `<` is written as an escape, which JSON strings undo and other formats do not.
- `date_of(text: str) -> Option<Date>`  
  Read a date such as "2026-12-28", which may have a time after it. `.None` if there is no such day.
- `plural(n: u64, table: str, million: str) -> str`  
  Which plural form a language has for `n`, as one letter. `table` has the letter for each number below 200, as those from 100 on depend on their last two digits; `million` is for round millions.
- `format_number(n: i64, how: Numerals) -> str`  
  A whole number as a language writes it.
- `format_date(day: Date, how: Numerals, style: DateStyle) -> str`  
  A date as a language writes it.
- `pick_language(codes: Vec<str>, wanted: str) -> u64`  
  The place in `codes` of the best one for `wanted`, which may be a browser's list of languages.

## `Names`: what `p.watch` gives you, to name signals

- `n.add(path: str, x: T)`  
  Call the signal, or everything with signals in it, `path`. For `Page.watch`.

## `Page`: driving an app in a test

The page an app shows, used by the names a person sees.

- `Page.open_saved<S>(init: (mut Cx) -> S, saved: Vec<(str, str)>, app: fn(mut View<S>) -> (), address: str) -> Page<S>`  
  Open the app in a browser that has kept something from an earlier visit: `Page.open_saved(init, [("theme", "dark")], app, "/")`.
- `p.saved(key: str) -> Option<str>`  
  What the browser keeps under `key`, if anything.
- `p.save_elsewhere(key: str, text: str)`  
  Another tab of the app saves something.
- `p.forget_elsewhere(key: str)`  
  Another tab removes something.
- `p.copied() -> str`  
  What was last put on the clipboard.
- `p.deny_copy()`  
  From now on the browser refuses to copy.
- `p.widgets(name: str) -> Vec<str>`  
  The texts that the widgets called `name` have now, in page order.
- `p.widget_sends(name: str, nth: u64, text: str)`  
  The library calls `api.send(text)` for the widget called `name`. `nth` says which, from 0, in page order.
- `p.accept(url: str)`  
  The server accepts the WebSocket to exactly `url`, for the first time or after a loss.
- `p.message(url: str, text: str)`  
  The server sends text on the WebSocket to `url`.
- `p.disconnect(url: str)`  
  The WebSocket to `url` is lost, or could not be made. `Page.accept` lets the next try succeed.
- `p.sent(url: str) -> Vec<str>`  
  What the app has sent on the WebSocket to `url`, oldest first.
- `p.connections() -> Vec<str>`  
  The addresses the app has a WebSocket to, or is trying to reach.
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
  Press a key where the cursor is. "Enter" submits a form or presses a button, and "Escape" dismisses a dialog, unless the app has taken the key for itself.
- `p.scroll(down: u64)`  
  Scroll the long lists on the page so that this many pixels are above what can be seen. The window is 800 pixels tall, and every row as tall as `cx.long_list` was told.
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
- `p.crash()`  
  Run `View.on_crash`, as after a real failure. A real one cannot be tried here, as it ends the test, so this does not show that the event before it is undone.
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
- `p.meta(name: str) -> str`  
  A detail from `View.meta`, such as `p.meta("description")`, or "".
- `p.unsaved() -> bool`  
  Would the browser ask before a reload or before the tab is closed? See `View.unsaved`.
- `p.language() -> str`  
  The language of the page and which way it is written, such as "mr ltr". See `View.language`.
- `p.said() -> Vec<str>`  
  What was announced with `Cx.say`, oldest first.
- `p.waiting() -> Vec<Request>`  
  The requests waiting for an answer, oldest first.
- `p.state() -> view S`  
  The app's state, for what the page does not show.
- `p.outline() -> str`  
  The page as an indented outline, one thing to a line. To see it, write `dbg(p.outline())` and then `assert false`: Blood prints nothing from a test that passes.
- `p.watch(names: fn(S, mut Names) -> ())`  
  Take notes from here on, for `Page.why`. A signal has no name of its own, so give the ones you want to read about: `p.watch { s, n => n.add("left", s.left) }`. `n.add` takes a signal, a `Field`, a `Cache` or any other part of the state that Platelix made, and lists and maps of them. `p.watch { _, _ => {} }` names none.
- `p.why() -> str`  
  Why the page changed, or did not: every handler that ran in the last thing the test did, what it changed, and what ran because of that. `Page.watch` first. To read it, `dbg(p.why())` and then `assert false`.
- `p.notes() -> Vec<Note>`  
  `Page.why` as data.
