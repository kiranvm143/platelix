# Platelix: every function

Made from the source. Search it for a name; there is no need to read it through. [PLATELIX.md](PLATELIX.md) explains how to use them. `mut s`, `mut cx` and `mut r` are passed as they are written here.

## Types

- `HeldKeys`: The keys held down during an event. Fields: `shift: bool`, `ctrl: bool`, `alt: bool`, `meta: bool`.
- `Phase`: 
- `Pointer`: Where a mouse, pen or finger is, in `View.on_drag` and `View.on_hover`. Lengths are in CSS pixels. Fields: `phase: Phase`, `id: i64`, `x: i64`, `y: i64`, `dx: i64`, `dy: i64`, `width: i64`, `height: i64`, `kind: str`, `pressure: i64`, `keys: HeldKeys`, `over: str`.
- `Wheel`: A turn of the wheel, in `View.on_wheel`. Fields: `dx: i64`, `dy: i64`, `x: i64`, `y: i64`, `keys: HeldKeys`.
- `Key`: A key with those held down beside it, in `View.on_key`. Fields: `name: str`, `code: str`, `keys: HeldKeys`, `again: bool`.
- `Rect`: Where something is and how large, in CSS pixels. Fields: `x: i64`, `y: i64`, `width: i64`, `height: i64`, `window_width: i64`, `window_height: i64`.
- `Scrolled`: How far an element is scrolled, in `View.on_scroll`. Fields: `x: i64`, `y: i64`, `width: i64`, `height: i64`, `shown_width: i64`, `shown_height: i64`.
- `ScreenView`: The window and the person's settings, from `Reader.screen`. Fields: `width: i64`, `height: i64`, `dark: bool`, `still: bool`, `touch: bool`, `hidden: bool`.
- `Screen`: State for `View.follow_screen`; `cx.screen()` makes one.
- `Calendar`: What a calendar says in one language. `words.lang_calendar(lang)` makes it. Fields: `numerals: Numerals`, `typed: str`, `title: DateStyle`, `full: DateStyle`, `days: Vec<str>`, `short_days: Vec<str>`, `first: u64`.
- `DateWords`: All that a `View.date_picker` says by itself. Fields: `calendar: Calendar`, `choose: str`, `earlier: str`, `later: str`, `wrong: str`, `outside: str`.
- `DatePicker`: The state of a `View.date_picker`.
- `DateView`: What a `View.date_picker` shows. Fields: `id: str`, `text: str`, `error: str`, `open: bool`.
- `ServerFn`: A function on the server: its name, what it takes and what it gives back. Write each once, in a package that both the app and the server use, and both are checked against it when they are built:  `pub fn add() -> platelix.ServerFn<NewTask, Task> { .Change("add") }`  `Q` and `A` are structs with `@derive(std.Json)`; use `Nothing` for none.
- `Nothing`: For a function that takes nothing, or gives nothing back.
- `Refusal`: Why the server did not do it, for the person to read. Everything in it reaches the browser. Fields: `message: str`, `fields: Vec<FieldRefusal>`, `sign_in: bool`.
- `FieldRefusal`: What is wrong with one field. `name` is what the server called it.
- `Called`: What came of a call.
- `Socket`: What has happened on a connection made with `Cx.connect`.
- `Cache`: What the server said, by address. Any number of parts may ask for the same address; it is asked for once. `T` is what an answer is decoded into.
- `File`: A file the person has chosen. The browser keeps its contents; the app has only this. Fields: `id: u32`, `name: str`, `size: u64`, `kind: str`.
- `Request`: A request the app has made: one from `Cx.attempt`, or in a test one that waits for `Page.answer`. Fields: `tag: str`, `method: str`, `url: str`, `body: str`, `headers: Vec<str>`.
- `Pen`: What draws in a `View.canvas`: `p` in its closure. Lengths are in the canvas's own units and angles in radians. Every drawing begins empty, with black, a line 1 wide and nothing moved or turned.
- `Pointing`: 
- `Point`: Where a pointer is, in the units of the drawing. Fields: `x: f64`, `y: f64`, `what: Pointing`, `held: bool`.
- `Ahead`: Handed to `View.before_click`. It can only say what will be needed: it changes nothing.
- `Chips`: The state of a `View.chip_field`: a list of short texts, such as tags.
- `ChipsView`: What a `View.chip_field` shows. Fields: `id: str`, `all: Vec<str>`, `text: str`, `word: str`.
- `Field`: One text field: what is in it, what is wrong with it, and whether to say so yet. An error stays hidden until the person leaves the field or tries to submit.
- `FieldView`: What a `View.field` shows. Fields: `id: str`, `text: str`, `error: str`.
- `Form`: The state of one submission: whether it is on its way, and what went wrong with it as a whole.
- `GridStep`: What a person did in a grid that the app must act on. Columns count from 1.
- `Grid`: The state of a `View.grid`.
- `GridView`: What a `View.grid` needs to know.
- `Preview`: What a link preview and a search engine should say of the page. See `View.preview`. Fields: `title: str`, `description: str = ""`, `address: str = ""`, `image: str = ""`, `image_alt: str = ""`, `site_name: str = ""`, `kind: str = "website"`.
- `Facts`: Facts about one thing, for `View.structured_data`. Made by `facts`.
- `Wake`: When an island starts. Whichever it is, a press on it starts it at once, and is not lost.
- `Islands`: Goes through the islands of an app to find one by its name. See `Islands.add`.
- `Keep`: How long an answer is good, and what else it depends on.
- `SharedRequest`: What a kept answer may be made from. There is no cookie here, nor who is asking. Fields: `path: str`, `query: str`, `per: str`, `now: u64`, `step: str`, `answers: Vec<WebReply>`.
- `Picker`: The state of a `View.menu` or a `View.combobox`.
- `PickerView`: What a `View.menu` or a `View.combobox` shows. Fields: `id: str`, `text: str`, `offered: Vec<str>`, `open: bool`, `at: u64`, `error: str`.
- `Order`: Which column a table is sorted by, and which way.
- `OrderView`: What a `View.sort_heading` shows. Make one yourself to keep the order in the address. Fields: `by: str`, `down: bool`.
- `Toasts`: Short messages that show over the page for a while.
- `Toast`: One message. It goes by itself, unless it offers something to press. Fields: `id: u64`, `text: str`, `action: str`.
- `ToastsView`: What a `View.toasts` shows. Fields: `id: str`, `all: Vec<Toast>`, `label: str`, `close: str`.
- `Live`: One visitor's app, running on the server. `js/platelix-server.js` keeps one for each, in an instance of WebAssembly of its own, through the three functions of `exports.blood`; a server written in Blood can keep them itself.  Whatever comes from a browser can be made up. `Live.event` runs only handlers that are on the page at that moment, but their input is whatever was sent.
- `LongList`: The state of a `View.long_list` or `View.long_rows`.
- `LongView`: The rows of a long list that exist now. Fields: `keys: Vec<u64>`, `places: Vec<u64>`, `before: str`, `after: str`, `total: u64`, `held: u64`, `held_top: str`, `go: str`.
- `More`: Where a list that loads as the person scrolls has got to. Made with `Cx.more`.
- `MoreView`: What `View.load_more` shows. Fields: `next: str`, `busy: bool`, `failed: bool`.
- `MoreWords`: The texts of `View.load_more`, for an app in another language. Fields: `more: str`, `loading: str`, `failed: str`, `again: str`, `end: str`.
- `Names`: The names of signals. A signal knows only its number, so its name is the way to it from the app's state, such as `books[3].read`.
- `Outbox`: Whether there is a connection, and how many changes wait for one. Made with `Cx.outbox`.
- `Paging`: Where a `View.pagination` is. Fields: `page: u64`, `pages: u64`, `earlier: str`, `later: str`.
- `Photo`: A picture for `View.photo`.
- `Route`: Where the app is: a path and the query text after `?`. Kept as two signals, so typing in a search box that lives in the address does not touch parts that only follow the path.
- `Gpu`: What draws in a `View.scene`: `g` in its closures. What `make` makes has a name, and `draw` uses it by that name.
- `Matrix`: Sixteen numbers, column by column, that move and turn points in space. In `Matrix.perspective(...).translate(...).rotate_y(...)` a point is first turned, then moved, then seen.
- `Outcome`: What a server function answers.
- `Calls`: The calls that a request can be. Only what is named with `Calls.on` can be called.
- `FormCall`: What became of a form that was sent before JavaScript had arrived.
- `Signal`: A value the page can depend on. Fields are private, so every write goes through `Cx` and every tracked read goes through `Reader`; a change cannot be missed.
- `Choice`: Which one of many is selected, open or current. Keys are the `u64` keys of a list; 0 is none.
- `Part`: One running copy of a component. Only `View.component` makes them.
- `Parts`: State owned by the running copies of a component. Keep one in the app's state per component, and fill it from `View.component`. A closed part's state is dropped when its place is reused.
- `Site`: The pages that `platelix build` writes as HTML. An app names them in a function of its own:  `pub fn site(content: str) -> platelix.Site { ... }`  `content` is the text of `app/content.json`, or "" without one.
- `TestSite`: A site in a test. `handle` is the server's own handler.  `let site = platelix.TestSite.open(shop_server.handle)` `let first = site.get("/prices", "session=ann") { ask => store.reply(ask) }` `assert first.status == 200 && site.made() == 1`
- `Sounds`: What an app plays, and how loud. Make it with `Cx.sounds`, and put one `View.sounds` in the app.
- `SoundsView`: What a `View.sounds` plays.
- `Sound`: A sound, and how to play it: `Sound.file("/hit.mp3").volume(0.5)` or `Sound.tone(440.0, 200)`. Give it to `Cx.play`.
- `ServerPage`: A page a server has rendered, and what it is still waiting for. Fields: `html: str`, `head: str`, `needs: Vec<str>`, `html_attrs: str`, `live: bool`, `islands: bool`, `helpers: bool`.
- `Start`: What a page starts from when a server or a static build has made it: its address, the app's own data, and what was in a form that was sent without JavaScript. Read it with `Cx.start`. Fields: `address: str`, `data: str`, `problem: str`, `form: Vec<StartField>`.
- `StartField`: One field of a form that came back. A password is never in here. Fields: `name: str`, `text: str`, `error: str`.
- `TreeNode`: One entry of a tree. Fields: `id: u64`, `parent: u64`, `text: str`, `more: bool`.
- `TreeStep`: What a person did in a tree that the app may want to act on.
- `Tree`: The state of a `View.tree`.
- `TreeView`: What a `View.tree` shows. Fields: `id: str`, `keys: Vec<u64>`.
- `TrustedHtml`: HTML that may go on the page with `View.trusted_html`. Only `clean_html` and `trust_html_dangerously` make one.
- `Posted`: What a form sent, in order. Names can repeat.
- `Visit`: An app on the server, used by someone whose browser runs no JavaScript. It fills in what was sent and submits, so that the checks and the handlers of the app itself decide.
- `Note`: What one event did. Fields: `event: str`, `on: str`, `node: u32`, `input: str`, `changed: Vec<NoteSignal>`, `ran: Vec<NoteRun>`, `rest: u64`, `text: str`.
- `NoteSignal`: A signal that changed, who changed it, and how many things on the page follow it. Fields: `name: str`, `by: str`, `followers: u64`.
- `NoteRun`: Something that ran because of the event. `now` is empty when it came to the same as before. Fields: `kind: str`, `on: str`, `node: u32`, `because: Vec<NoteSignal>`, `changed: bool`, `was: str`, `now: str`, `set: Vec<str>`.
- `Numerals`: How a language writes whole numbers. Fields: `zero: u32`, `sep: str`, `first: u64`, `rest: u64`, `least: u64`, `minus: str`.
- `DateStyle`: How a language writes a date: `{d}`, `{dd}`, `{m}`, `{mm}`, `{name}`, `{y}` and `{yy}` in a text. Fields: `pattern: str`, `months: Vec<str>`.
- `Date`: A day of the Gregorian calendar. Months count from 1. Fields: `year: u32`, `month: u32`, `day: u32`.
- `WebRequest`: A request to a server, and what has come of it so far. Fields: `method: str`, `path: str`, `query: str`, `headers: Vec<(str, str)>`, `body: std.bytes.Bytes`, `settings: Vec<(str, str)>`, `now: u64`, `random: str`, `step: str`, `answers: Vec<WebReply>`.
- `WebReply`: What another server has answered. Status 0 is no answer at all.
- `WebAnswer`: What to answer.

## `v`: building the page

Elements: `v.div`, `v.span`, `v.p`, `v.h1`, `v.h2`, `v.h3`, `v.ul`, `v.ol`, `v.li`, `v.button`, `v.input`, `v.label`, `v.form`, `v.header`, `v.footer`, `v.main`, `v.section`, `v.nav`, `v.a`, `v.strong`, `v.em`, `v.small`, `v.table`, `v.thead`, `v.tbody`, `v.tr`, `v.td`, `v.th`, `v.textarea`, `v.select`, `v.option`, `v.img`, `v.h4`, `v.h5`, `v.h6`, `v.article`, `v.aside`, `v.figure`, `v.figcaption`, `v.blockquote`, `v.pre`, `v.code`, `v.kbd`, `v.mark`, `v.sub`, `v.sup`, `v.abbr`, `v.time`, `v.dl`, `v.dt`, `v.dd`, `v.br`, `v.hr`, `v.fieldset`, `v.legend`, `v.caption`, `v.tfoot`, `v.details`, `v.summary`, `v.picture`, `v.source`, `v.video`, `v.audio`, `v.track`, `v.progress`, `v.meter`, `v.output`, `v.svg`, `v.g`, `v.path`, `v.circle`, `v.ellipse`, `v.rect`, `v.line`, `v.polyline`, `v.polygon`, `v.defs`, `v.use`, `v.svg_text`, `v.tspan`, `v.clip_path`, `v.linear_gradient`, `v.radial_gradient`, `v.stop`, each with a body `{ v => ... }`. For any other, `v.el("tag") { v => ... }`.

- `v.dialog(title: str, open: (S, mut Reader) -> bool, body: (mut View<S>) -> ())`  
  A dialog over the page while `open` holds, named by `title`. The rest of the page cannot be reached until it closes, and then the cursor goes back to where it was.  Put `v.on_dismiss` in the body to let the person leave with the Escape key.
- `v.on_dismiss(run: (mut S, mut Cx) -> ())`  
  Runs when the person asks to leave the dialog with the Escape key. Close it here, or not: without this, or if it does nothing, the dialog stays.
- `v.on_attempt(name: str, run: (mut S, mut Cx) -> ())`  
  Runs for each answer to a `Cx.attempt` on the cache called `name`. Put it on an element that is always there: `v.on_attempt("items") { s, cx => let _ = cx.attempted(mut s.items, changed) }`.
- `v.on_drag(run: (mut S, mut Cx) -> ())`  
  Press, move and let go, with a mouse, a pen or a finger; `cx.pointer()` says which and where. The element keeps the pointer until it is let go, also outside it, and hears of a move once a frame at most. A finger on it no longer scrolls the page. Buttons, links and fields inside work as before. Offer the keyboard another way to do the same.
- `v.on_hover(run: (mut S, mut Cx) -> ())`  
  The pointer comes over the element, moves on it, and goes; `cx.pointer()` says where. For looks alone, use `:hover` in CSS.
- `v.drop_zone(name: str)`  
  A place to drop what is dragged with `View.on_drag`: `over` is `name` while the pointer is on it.
- `v.on_drop_files(run: (mut S, mut Cx) -> ())`  
  Files from outside are dropped on the element. `cx.files()` has them, as after a file input.
- `v.on_wheel(run: (mut S, mut Cx) -> ())`  
  The wheel or a touchpad, over the element. The page does not scroll there any more, so use it for something such as zoom. At most once a frame, with what has added up.
- `v.on_key(run: (mut S, mut Cx) -> ())`  
  Any key while the cursor is in the element. `cx.key()` is the whole of it, where `View.on_keydown` gives the name alone. List in `data-keys` what the browser should not do itself.
- `v.shortcut(keys: str, run: (mut S, mut Cx) -> ())`  
  A key combination that works anywhere on the page while the element is there: `v.shortcut("Mod+K") { s, cx => ... }`. `Mod` is Cmd on a Mac and Ctrl elsewhere; there are also `Ctrl`, `Alt`, `Shift` and `Meta`. The browser does not act on it. One without Mod, Ctrl, Alt or Meta is not taken while the person types in a field, or while a dialog is open that the element is not in.
- `v.on_held_keys(codes: str, run: (mut S, mut Cx) -> ())`  
  The keys that are held now, anywhere on the page, for a game: runs when one goes down or up. `codes` names those that count by their place on the keyboard, and the browser does nothing with them, except while the person types in a field. All are let go when the person leaves the window.  `v.on_held_keys("ArrowLeft ArrowRight Space") { s, cx => cx.set(mut s.left, cx.held("ArrowLeft")) }`
- `v.on_frame(on: (S, mut Reader) -> bool, run: (mut S, mut Cx) -> ())`  
  Runs before every picture the screen shows, about 60 times a second, while `on` holds and the element is in view: for games, drawings that move and clocks. `Cx.frame` says how long the last one took. It rests while the tab is hidden. For moving things from one place to another, CSS is cheaper.
- `v.on_seen(run: (mut S, mut Cx) -> ())`  
  The element comes into view, or goes out of it; `Cx.seen` says which. Also runs at the start.
- `v.on_size(run: (mut S, mut Cx) -> ())`  
  The size of the element, at the start and when it changes. `Cx.rect` has it. For layout alone, use container queries in CSS.
- `v.on_scroll(run: (mut S, mut Cx) -> ())`  
  The element was scrolled, by its own scroll bar; put it on the element that has one. At most once a frame. `Cx.scrolled_to` says how far.
- `v.on_page_scroll(run: (mut S, mut Cx) -> ())`  
  The whole page was scrolled. At most once a frame. `Cx.scrolled_to` says how far.
- `v.on_window_focus(run: (mut S, mut Cx) -> ())`  
  The person went to another window, or came back, where `Cx.matches` is true. To pause a game, for example. A tab that cannot be seen is `hidden` in `Reader.screen`.
- `v.follow_screen(run: (mut S, mut Cx) -> ())`  
  Keep a `Screen` up to date: `v.follow_screen { s, cx => cx.screened(mut s.screen) }`, once, on `v.main`. Prefer media queries in CSS where they are enough: they also work before the app has started.
- `v.on_media(query: str, run: (mut S, mut Cx) -> ())`  
  Any other media query, at the start and when its answer changes: `v.on_media("(orientation: landscape)")`. `Cx.matches` is the answer.
- `v.on_broadcast(topic: str, run: (mut S, mut Cx) -> ())`  
  Another tab called `Cx.broadcast` with this topic. `cx.input()` is the text.
- `v.popover(id: str, label: str, body: (mut View<S>) -> ())`  
  A button that opens something small over the page, such as filters. The Escape key and a press elsewhere close it, and the browser does all of that itself. `id` names it for `Cx.hide_popover`. For a list of commands use `v.menu`, and for something that must be answered `v.dialog`.
- `v.disclosure(label: str, body: (mut View<S>) -> ())`  
  A line that shows and hides what is below it. It is a `<details>`, so it works before the app has started, and the browser's own search opens it.
- `v.css_var(name: str, read: (S, mut Reader) -> str)`  
  Set a CSS variable on the element, for what only the app knows, such as where something was dragged to: `v.css_var("--x") { s, r => "${r.get(s.x)}px" }`, with `translate: var(--x)` in the CSS. The value may hold letters, digits, spaces and `# % . , + - ( )`, and not `url`; anything else is left out. A server does not print it, as a strict content policy forbids styles in HTML, so give the CSS a fallback. On a page without any script, use `v.bind("style")`.
- `v.prevent_default(events: str)`  
  The browser does not do its own thing for these events on this element or inside it: open a link, tick a box, show its own menu, drop a file into the page. Handlers still run. Several events go in one text with a space between.  `v.on("contextmenu") { s, cx => cx.set(mut s.menu, true) }; v.prevent_default("contextmenu")`  Forms are never sent by the browser, so `submit` needs none of this. For keys, list in `data-keys` those that the app uses, and leave the others, Tab above all, to the browser.
- `v.stop_propagation(events: str)`  
  These events stay with this element: handlers on it and inside it run, those on what is around it do not. For a button on a card that can be pressed as a whole: `v.stop_propagation("click")`. A link around it is still followed, unless `v.prevent_default("click")` stands here too.
- `v.date_picker(label: str, read: (S, mut Reader) -> DateView, act: (mut S, mut Cx) -> ())`  
  A field for a date, which can be typed, and a button that opens a calendar.  `v.date_picker("Due", { s, r => r.date_picker(s.due) }) { s, cx => let _ = cx.pick_date(mut s.due) }`  In the calendar the arrow keys move by a day or a week, Home and End to the ends of the week, and Page Up and Page Down by a month.
- `v.on_called(f: ServerFn<Q, A>, run: (mut S, mut Cx, move Called<A>) -> ())`  
  Runs for each answer to `f`. Put it on an element that is always there: `v.on_called(tasks_api.add()) { s, cx, move got => match move got { .Done(task) => ..., .Refused(no) => ..., .Failed => ... } }`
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
- `v.canvas(label: str, width: f64, height: f64, draw: (S, mut Reader, mut Pen) -> (), body: (mut View<S>) -> ())`  
  A picture drawn from Blood. `width` and `height` are the units you draw in, whatever size it has on the page: CSS decides that (as wide as its place, if you say nothing), and the drawing is made to fit and sharp on any screen. `label` says in words what the picture shows, for everyone who cannot see it. It is drawn again when a signal that was read in `draw` changes.  `v.canvas("Sales by month", 640.0, 320.0, { s, r, p => p.fill_rect(0.0, 0.0, r.get(s.wide), 20.0) }) { _ => {} }`  The last closure is for attributes and for `View.on_frame`, `View.on_point`, `View.on_still` and `View.on_trouble`. `mount` needs the `widgets` of `platelix-draw.js`.
- `v.on_point(run: (mut S, mut Cx) -> ())`  
  Runs when a finger, a pen or the mouse goes down on the canvas, moves over it or goes up; `Cx.point` says where. What can only be done so is out of reach by keyboard, so offer buttons for it too.
- `v.on_still(run: (mut S, mut Cx) -> ())`  
  Runs at the start if this person has asked their system for less motion, and when that changes. Keep it: `cx.set(mut s.still, cx.still())`, and leave out what moves by itself while it holds.
- `v.on_trouble(run: (mut S, mut Cx) -> ())`  
  Runs when something cannot be drawn, once for each: an image that does not load, a mistake in a shader, a browser without WebGL 2. `cx.input()` says what, for you and not for the person. The console has it too.
- `v.before_click(run: (S, mut Ahead) -> ())`  
  Fetch what the page behind this link or button will need, when a press seems near: the pointer rests on it, a finger comes down, or the cursor arrives. Say the same address as the page does:  `v.link("/item/3") { v => v.before_click { s, soon => soon.want(s.items, "/api/items/3") }; v.text("Tea") }`  The page still asks for itself, and that request gets the answer that is here or on its way, so the server is asked once. An answer is used once and thrown away after 30 seconds, or as soon as the app sends a change. Nothing is fetched early for someone who has asked the browser to save data.
- `v.check_field(label: str, read: (S, mut Reader) -> bool, change: (mut S, mut Cx) -> ())`  
  A checkbox with its label.  `v.check_field("Send me news", { s, r => r.get(s.news) }) { s, cx => cx.set(mut s.news, cx.ticked()) }`
- `v.switch_field(label: str, read: (S, mut Reader) -> bool, change: (mut S, mut Cx) -> ())`  
  The same, drawn as a switch: for a setting that works at once, without a button to save it.  `v.switch_field("Dark mode", { s, r => r.get(s.dark) }) { s, cx => cx.set(mut s.dark, cx.ticked()) }`
- `v.segments(label: str, options: Vec<str>, read: (S, mut Reader) -> str, pick: (mut S, mut Cx) -> ())`  
  Radio buttons drawn as one bar, for two to five short choices.  `v.segments("View", ["List", "Board"], { s, r => r.get(s.view) }) { s, cx => cx.set(mut s.view, cx.input()) }`  It is one stop for the Tab key, and the arrow keys change it.
- `v.slider(label: str, least: i64, most: i64, step: i64, read: (S, mut Reader) -> i64, change: (mut S, mut Cx) -> ())`  
  A slider from `least` to `most`, and the number beside its label.  `v.slider("Volume", 0, 100, 5, { s, r => r.get(s.volume) }) { s, cx => cx.set_number(mut s.volume) }`  `set_number` runs all the time while it is moved. For a number that people know, use `View.number_field`.
- `v.number_field(label: str, least: i64, most: i64, step: i64, read: (S, mut Reader) -> i64, change: (mut S, mut Cx) -> ())`  
  A field for a whole number, with a button for less and one for more. What is typed is brought between `least` and `most` when the person leaves the field.  `v.number_field("Seats", 1, 8, 1, { s, r => r.get(s.seats) }) { s, cx => cx.set_number(mut s.seats) }`
- `v.chip_field(label: str, read: (S, mut Reader) -> ChipsView, act: (mut S, mut Cx) -> ())`  
  A field for several short texts. Enter or a comma adds what was typed, and Backspace in the empty field takes the last one away.  `v.chip_field("Tags", { s, r => r.chips(s.tags) }) { s, cx => cx.edit_chips(mut s.tags) }`
- `v.file_field(label: str, hint: str, take: (mut S, mut Cx) -> (), extra: (mut View<S>) -> ())`  
  A place to drop files on, or to press and choose them. `hint` says so. `take` has them in `cx.files()` both ways; show there what was chosen. The last closure adds fixed attributes to the input.  `v.file_field("Photos", "Drop photos here, or press to choose", { s, cx => cx.set(mut s.photos, cx.files()) }) { v => v.attr("accept", "image/*"); v.attr("multiple", "") }`  `accept` and `multiple` do not hold back what is dropped, so check the files in the handler.
- `v.field(label: str, read: (S, mut Reader) -> FieldView, enter: (mut S, mut Cx) -> (), extra: (mut View<S>) -> ())`  
  A label, its input and its error, tied together for screen readers.  `v.field("Email", { s, r => r.field(s.email) }, { s, cx => cx.enter(mut s.email) }) { v => v.attr("type", "email") }`  The last closure adds fixed attributes to the input; `{ _ => {} }` for none.
- `v.text_area(label: str, read: (S, mut Reader) -> FieldView, enter: (mut S, mut Cx) -> (), extra: (mut View<S>) -> ())`  
  The same around a `<textarea>`.
- `v.select_field(label: str, options: Vec<str>, read: (S, mut Reader) -> str, pick: (mut S, mut Cx) -> ())`  
  A drop-down with its label. `options` are the values, which are also what is shown.  `v.select_field("Sort by", ["Name", "Date"], { s, r => r.get(s.sort) }) { s, cx => cx.set(mut s.sort, cx.input()) }`
- `v.radio_field(legend: str, options: Vec<str>, read: (S, mut Reader) -> str, locked: (S, mut Reader) -> bool, pick: (mut S, mut Cx) -> ())`  
  A group of radio buttons called `legend`. `locked` stops them from changing.  `v.radio_field("Size", ["S", "M"], { s, r => r.get(s.size) }, { _, _ => false }) { s, cx => cx.set(mut s.size, cx.input()) }`
- `v.keep_fresh(seconds: u32, run: (mut S, mut Cx) -> ())`  
  Keep the answers in a `Cx.cache` up to date: none that the page shows gets much older than `seconds`. They are asked for again after that time, when the person comes back to the tab, and when the connection is back. What is shown stays until the new answer is here. Nothing is asked while the tab is out of sight. Put it on an element that is always there, with a line for each cache:  `v.keep_fresh(60) { s, cx => cx.freshen(mut s.items) }`
- `v.grid(label: str, columns: Vec<str>, read: (S, mut Reader) -> GridView, act: (mut S, mut Cx) -> (), body: (mut View<S>) -> ())`  
  A `<table>` in which the arrow keys go from cell to cell, and Enter, F2 or a second press changes one. `columns` are the names of the columns, which the headings show too.  ``` v.grid("Stock", ["Item", "Price"], { s, r => r.grid(s.stock) }, { s, cx => stock_step(mut s, mut cx) }) { v =>     v.thead { v => ... }     v.tbody { v => v.each({ s, r => r.get(s.ids) }) { v, id =>         v.tr { v =>             v.grid_cell(id, 1) { s, r => name(s, mut r, id) }             v.grid_cell(id, 2) { s, r => price(s, mut r, id) }         }     } } } ```  It needs `Cx.grid_rows` in a `derive`. The headings can be `View.sort_heading`, and the body `View.long_rows`, and then the handler also calls `Cx.grid_follow`.
- `v.grid_cell(row: u64, column: u64, text: (S, mut Reader) -> str)`  
  One cell of a `View.grid`, in the row with this key and the column with this number, from 1. Give every column one, or the arrow keys stop short.
- `v.preview(read: (S, mut Reader) -> Preview)`  
  Everything a shared link needs in one go: the tags "description", "canonical", "og:…" and "twitter:card". What is "" is left out. The title of the tab is `View.title`.  `v.preview { s, r => platelix.Preview { title: r.get(s.title), image: "https://example.com/hill.jpg" } }`
- `v.structured_data(name: str, read: (S, mut Reader) -> str)`  
  Facts about the page in the form that search engines read (JSON-LD), such as the price of a thing or the date of an event. Give JSON: from `facts`, or from `std.json.encode`. Text in it cannot end the tag that it stands in. `name` is yours and tells one set of facts from another. "" takes it away.  `v.structured_data("note") { s, r => platelix.facts("Article").with("headline", r.get(s.title)).json() }`
- `v.preload(name: str, kind: str, read: (S, mut Reader) -> str)`  
  Has the browser fetch a file now that the page needs in a moment, such as its large picture. `kind` is "image", "font", "style", "script" or "module". One that is not used is a waste. `name` is yours. "" takes it away.  `v.preload("photo", "image") { s, r => "/photos/${r.get(s.id)}.webp" }`
- `v.alternate(language: str, read: (S, mut Reader) -> str)`  
  The full address of this same page in another language, such as "hi", or "x-default" for everyone else. Name every language, the page's own too.
- `v.head_link(name: str, how: str, read: (S, mut Reader) -> str)`  
  Any other `<link>` in the page's head. `how` holds its fixed attributes with a space between, and `read` gives the address. `name` is yours. "" takes the link away.  - A feed: `v.head_link("feed", "rel=alternate type=application/rss+xml") { s, r => "/feed.xml" }` - A style sheet for a part of the app: `v.head_link("chart", "rel=stylesheet") { s, r => if r.get(s.charts) { "/chart.css" } else { "" } }`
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
- `v.island(name: str, wake: Wake, init: fn(mut Cx) -> I, app: fn(mut View<I>) -> (), data: (S, mut Reader) -> str)`  
  A small app inside a page that `platelix build` or a server makes, such as a `Site.plain_page`: `v.island("cart", .Seen, cart.init, cart.app) { s, r => s.cart_id.clone() }`. The page shows it at once, and the browser loads and starts it when `wake` says.  `name` is the one it has in the app's `islands` function; see `Islands.add`. Its `init` reads what the closure gives with `Cx.input`; everyone can see that in the page. Later changes to it do not reach the island. In an app that runs as a whole, use `View.component`.
- `v.on_told(run: (mut S, mut Cx) -> ())`  
  Something was sent to this island with `Cx.tell`. `cx.input()` is the text.
- `v.plain_tabs(label: str, names: Vec<str>, panel: (mut View<S>, u64) -> ())`  
  Tabs on a page that has no app: `v.plain_tabs("Install", ["Linux", "macOS"]) { v, i => ... }` makes what is under each. They work with the arrow keys. In an app, use `View.tabs`.
- `v.copy_button(label: str, done: str, read: (S, mut Reader) -> str)`  
  A button for a page that has no app, which copies what `read` gives. It says `label`, and `done` for two seconds after.  `v.copy_button("Copy", "Copied") { s, r => s.command.clone() }`
- `v.theme_button(label: str)`  
  A button for a page that has no app, which changes between light and dark and remembers it. It sets `color-scheme` and `data-theme` on `<html>`: write colours with `light-dark()`, as a media query does not follow it.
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
- `v.on_server(topic: str, run: (mut S, mut Cx) -> ())`  
  Runs when the server tells the app something with `tell(topic, text)`, such as what another visitor did; `cx.input()` is the text. Only for an app that runs on the server. A browser cannot call it.
- `v.scroll_area(label: str, body: (mut View<S>) -> ())`  
  A part of the page that scrolls by itself, called `label`. `kit.css` makes it at most 70% of the window tall.
- `v.long_list(read: (S, mut Reader) -> LongView, act: (mut S, mut Cx) -> (), row: (mut View<S>, u64) -> ())`  
  A list of any length, of which only the rows near the visible part exist. The body fills one `<li>`. It scrolls with whatever it is in: a `View.scroll_area`, or the page.  `v.long_list({ s, r => r.long_list(s.log) }, { s, cx => cx.scrolled(mut s.log) }) { v, id => ... }`  It needs `Cx.fit` in a `derive`, and `kit.css`.
- `v.long_rows(read: (S, mut Reader) -> LongView, act: (mut S, mut Cx) -> (), row: (mut View<S>, u64) -> ())`  
  The same for a table: a `<tbody>`, where the body fills one `<tr>`. Give the `<table>` `v.bind("aria-rowcount") { s, r => "${r.long_list(s.log).total + 1}" }`, and `table-layout: fixed` in CSS, so that columns keep their width as rows come and go.
- `v.load_more(read: (S, mut Reader) -> MoreView, act: (mut S, mut Cx) -> ())`  
  Put this after a list, in whatever it scrolls with. It asks for the next page when the person gets near the end, and has a button that does the same. It says when a page is on its way, when it failed, and when that was all.  `v.load_more({ s, r => r.more(s.more) }, { s, cx => cx.load_more(mut s.more) })`
- `v.on_outbox(run: (mut S, mut Cx) -> ())`  
  Runs at the start, and when the connection, the changes that wait or the version of the app change. Put it on an element that is always there, with a line for each `Cx.offline_cache`:  `v.on_outbox { s, cx => cx.outbox_news(mut s.out); cx.resume(mut s.items, changed) }`
- `v.drawer(title: str, open: (S, mut Reader) -> bool, body: (mut View<S>) -> ())`  
  A dialog that comes in from the side, for filters, a menu or details. Everything about `View.dialog` holds here too; put `v.on_dismiss` in the body.
- `v.confirm(title: str, text: str, yes: str, no: str, open: (S, mut Reader) -> bool, answer: (mut S, mut Cx) -> ())`  
  A question that must be answered before something is done that cannot be undone. `yes` and `no` are the words on the buttons: say what happens, such as "Delete" and "Keep it".  `v.confirm("Delete this list?", "Its 12 tasks go too.", "Delete", "Keep it", { s, r => r.get(s.asking) }) { s, cx => cx.set(mut s.asking, false); if cx.agreed() { ... } }`  The cursor starts on `no`, and the Escape key means `no`.
- `v.tooltip(text: str)`  
  A few words that show beside this element while the pointer or the cursor is on it. Call it inside a button, a link or a field's wrapper, after its attributes: `v.button { v => v.attr("aria-label", "Copy"); v.tooltip("Copies the link"); v.text("⧉") }`  Screen readers read it as a description. On a phone it is easily missed, so what people must know belongs on the page.
- `v.fold(group: str, label: str, body: (mut View<S>) -> ())`  
  One line of an accordion: `View.disclosure`, where opening one closes the others with the same `group`. Put them in an element with the class `kit-folds`. The browser does the rest.
- `v.progress_bar(label: str, read: (S, mut Reader) -> Option<u64>)`  
  How far something has got, in percent, or `.None` while nobody can say.  `v.progress_bar("Sending photo.jpg") { s, r => .Some(r.get(s.sent)) }`
- `v.pagination(label: str, read: (S, mut Reader) -> Paging, go: (mut S, mut Cx) -> ())`  
  Buttons for the pages of a long list: the first, the last, and those around the one that shows.  `v.pagination("Orders", { s, r => platelix.Paging.new(r.get(s.page), 12) }) { s, cx => cx.set(mut s.page, cx.number().to_u64()) }`  To keep the page in the address, read it with `r.query` and use `cx.set_query` in the handler.
- `v.carousel(label: str, count: u64, read: (S, mut Reader) -> u64, act: (mut S, mut Cx) -> (), slide: (mut View<S>, u64) -> ())`  
  `count` slides in a row that a finger, a wheel or the arrow keys move, and a dot for each. It never moves by itself.  `v.carousel("Photos", 3, { s, r => r.get(s.slide) }, { s, cx => cx.slide(mut s.slide) }) { v, i => v.img { v => ... } }`  `s.slide` is a `Signal<u64>` that starts at 1, and `i` counts from 1.
- `v.photo(p: Photo, body: (mut View<S>) -> ())`  
  A picture that keeps its room and loads when the person gets near it. The body is for more attributes, such as a class:  `v.photo(platelix.Photo.new("/tea.jpg", "A cup of tea", 1200, 800)) { _ => {} }`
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
- `v.scene(label: str, width: f64, height: f64, make: (S, mut Reader, mut Gpu) -> (), draw: (S, mut Reader, mut Gpu) -> (), body: (mut View<S>) -> () )`  
  A picture made by the graphics processor. `make` says what there is, such as shaders, shapes and textures, and `draw` draws one frame of it. Each runs again when a signal it read changes, so read what moves only in `draw`: then the shapes are sent once. What `make` no longer names is freed. `label`, `width` and `height` are as for `View.canvas`, and so is the last closure.  If the browser takes the graphics away for a while, everything is made again by itself. Where there is no WebGL 2, or a shader has a mistake, `View.on_trouble` runs.
- `v.sounds(read: (S, mut Reader) -> SoundsView, act: (mut S, mut Cx) -> ())`  
  Where the sounds come from. It shows nothing; put one in the app, outside every `when` and page.  `v.sounds({ s, r => r.sounds(s.sounds) }) { s, cx => cx.sounded(mut s.sounds) }`  `mount` needs the `widgets` of `platelix-sound.js`.
- `v.tree(label: str, read: (S, mut Reader) -> TreeView, act: (mut S, mut Cx) -> ())`  
  Entries inside entries, such as folders.  `v.tree("Files", { s, r => r.tree(s.files) }) { s, cx => if cx.tree_step(mut s.files) is .Some(.Pick { id }) { ... } }`  Works with the arrow keys, Home, End, Enter and first letters. All rows that are open exist, so it is for hundreds of them and not for many thousands.
- `v.trusted_html(tag: str, read: (S, mut Reader) -> TrustedHtml)`  
  An element called `tag` that holds HTML: `v.trusted_html("div") { s, r => platelix.clean_html(r.get(s.comment)) }`. Handlers and bindings cannot be put inside it. A server prints it too, but leaves out, for the browser to add, HTML from `trust_html_dangerously` in which it finds anything besides ordinary content.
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
- `r.screen(screen: Screen) -> ScreenView`  
  `r.screen(s.screen).dark`
- `r.date(p: DatePicker) -> Option<Date>`  
  The date in the field, or `.None` if it is empty, is no date or is not allowed.
- `r.date_picker(p: DatePicker) -> DateView`  
  What `v.date_picker` needs to know.
- `r.data(c: Cache<T>, url: str, move missing: R, f: T -> R) -> R`  
  Read an answer in place. `missing` is for when there is none yet.
- `r.waiting(c: Cache<T>, url: str) -> bool`  
  Nothing to show yet, and no failure.
- `r.failed(c: Cache<T>, url: str) -> bool`  
  The last attempt failed. An older answer may still be there to show.
- `r.asking(c: Cache<T>, url: str) -> bool`  
  A request for this address is on its way.
- `r.chips(c: Chips) -> ChipsView`  
  What `v.chip_field` needs to know.
- `r.chip_texts(c: Chips) -> Vec<str>`  
  The texts, in a binding or a `derive`.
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
- `r.grid(g: Grid) -> GridView`  
  What `v.grid` needs to know.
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
- `r.more(m: More) -> MoreView`  
  What `View.load_more` needs to know.
- `r.online(o: Outbox) -> bool`  
  Is there a connection, as far as the browser can tell? It finds out by asking, so it can be a moment late.
- `r.unsent(o: Outbox) -> u64`  
  How many changes have not been sent, of all caches together.
- `r.held(o: Outbox) -> u32`  
  Why changes wait although there is a connection: 401 when the server wants the person to sign in again, or 429, 502, 503 or 504 when it is busy. 0 if it is neither.
- `r.new_version(o: Outbox) -> bool`  
  A newer version of the app is ready. It starts when the page is loaded again with no other tab open, or once all of them have been closed.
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
- `r.sounds(s: Sounds) -> SoundsView`  
  What `v.sounds` needs to know.
- `r.muted(s: Sounds) -> bool`  
  Whether `Cx.mute` is on.
- `r.tree_chosen(t: Tree) -> u64`  
  The entry picked last, or 0.
- `r.tree(t: Tree) -> TreeView`  
  What `v.tree` needs to know.

## `cx`: changing things, in `init`, handlers and `derive`

- `cx.say(text: str)`  
  Have a screen reader say something, once it has finished what it is saying: "3 results", or "Saved". It does not show on the page, so show it as well if everyone should know.
- `cx.attempt(mut c: Cache<T>, address: str, method: str, url: str, body: str, change: (mut T, Request) -> ())`  
  Send a change and show it at once. `change` does to the answer for `address` what the server will do. It gets the request, so that it can read `method`, `url` and `body`. If the server refuses, this change goes and those made after it stay. Needs `View.on_attempt`.  `cx.attempt(mut s.items, "/api/items", "DELETE", "/api/items/$id", "", changed)`  `fn changed(mut all: Vec<Item>, sent: platelix.Request) { ... }`
- `cx.attempted(mut c: Cache<T>, change: (mut T, Request) -> ()) -> Option<Request>`  
  The handler of `View.on_attempt`: keeps the change, or takes it back if the server refused. `change` is the same as for `Cx.attempt`, as what was changed since is worked out afresh. Answers what had been sent. Then `Cx.ok` says which it was, and `Cx.input` is the server's answer. After no answer, or a 5xx, nobody knows what the server did, so the address is asked for again once no other change is open.
- `cx.pointer() -> Pointer`  
  In `View.on_drag` and `View.on_hover`.
- `cx.wheel() -> Wheel`  
  In `View.on_wheel`.
- `cx.key() -> Key`  
  In `View.on_key`.
- `cx.held(code: str) -> bool`  
  Whether this key is held, in `View.on_held_keys`.
- `cx.frame() -> f64`  
  In `View.on_frame`: seconds since the frame before, at most 0.1, so that nothing leaps after a pause. Multiply speeds by it.
- `cx.seen() -> bool`  
  In `View.on_seen`: is any of it in view?
- `cx.mark_page(name: str, value: str)`  
  Write an attribute on the page's `<html>` element for the style sheet to read, such as `cx.mark_page("data-theme", "dark")`. The name begins with `data-`.
- `cx.choose_theme(to: str)`  
  Show the page in "light" or "dark" and remember it, or "" to follow the person's system again. It sets `color-scheme` and `data-theme` on `<html>`, so write colours with `light-dark()`. At the next visit `theme_script` does it before anything is drawn. What was chosen is `cx.saved()` in `v.on_saved("platelix-theme")`, also when it is chosen in another tab.
- `cx.scrolled_to() -> Scrolled`  
  In `View.on_scroll`.
- `cx.measure(tag: str, id: str)`  
  Ask where the element with this `id` is. `on_reply(tag)` runs, where `Cx.rect` has the answer, or `cx.ok()` is false if there is no such element.
- `cx.rect() -> Rect`  
  The answer to `Cx.measure`, or the size in `View.on_size`.
- `cx.scroll_to(id: str)`  
  Bring the element with this `id` into view, or the top of the page for "". It glides, unless the person has asked for less motion. It does not move the cursor; `cx.focus(id)` does.
- `cx.screen() -> Screen`  
  State for `init` that follows the window and the person's settings. See `View.follow_screen`.
- `cx.screened(mut screen: Screen)`  
  For the handler of `View.follow_screen`.
- `cx.peek_screen(screen: Screen) -> ScreenView`  
  The same in a handler.
- `cx.matches() -> bool`  
  In `View.on_media`.
- `cx.select_text(id: str)`  
  Put the cursor in the field with this `id` and select its text.
- `cx.fullscreen(tag: str, id: str)`  
  Show the element with this `id` on the whole screen; "" leaves that. Then `on_reply(tag)` runs, and `cx.ok()` says whether it worked. Call it in the handler of a click, as browsers refuse it otherwise.
- `cx.share(tag: str, title: str, text: str, url: str)`  
  Open the system's share sheet, from a click. `on_reply(tag)` runs, and `cx.ok()` is false if the person closed it or the browser has none, as many on desktops; then offer `cx.copy_text`. `url` may be a path.
- `cx.await_fonts(tag: str)`  
  `on_reply(tag)` runs once the page's fonts have loaded, for sizes that depend on them.
- `cx.broadcast(topic: str, text: str)`  
  Tell the app's other open tabs something, which `View.on_broadcast` hears there. Nothing is kept; for what should be, use `cx.save`.
- `cx.show_popover(id: str)`  
  Open the `View.popover` with this `id`, as its button does.
- `cx.hide_popover(id: str)`  
  Close it.
- `cx.date_picker(start: Option<Date>, today: Date) -> DatePicker`  
  A field that holds `start`, or nothing. `today` is marked in the calendar, which also opens there when the field is empty. Give the page the date with the data it starts from, as in `examples/office`.
- `cx.date_words(mut p: DatePicker, move words: DateWords)`  
  Give it other words, in `init` or in a `derive` that follows the language. A date that is in the field is written anew.
- `cx.date_range(mut p: DatePicker, least: Option<Date>, most: Option<Date>)`  
  Allow only days from `least` to `most`, both included; `.None` for no limit.
- `cx.set_date(mut p: DatePicker, day: Option<Date>)`  
  Put a date in the field, or empty it.
- `cx.refuse_date(mut p: DatePicker, error: str)`  
  Show an error under the field, until the person changes it. `Cx.focus_error` finds it.
- `cx.date(p: DatePicker) -> Option<Date>`  
  The same, inside a handler.
- `cx.pick_date(mut p: DatePicker) -> Option<Date>`  
  The handler of a `View.date_picker`. `.Some` with the day when one is picked in the calendar. For what is typed as well, follow `r.date` in a `derive`.
- `cx.call(f: ServerFn<Q, A>, q: Q)`  
  Call `f` on the server. The answer goes to `View.on_called`. A newer call of a `Read` takes the place of the one before it; each `Change` is answered.
- `cx.submit_call(mut form: Form, f: ServerFn<Q, A>, q: Q)`  
  Call a `Change` for a form, unless the form is already on its way. In `View.on_called` say `Cx.finish`.
- `cx.called() -> Called<A>`  
  The answer to a call that did not come through `View.on_called`, such as after `Cx.attempted`.
- `cx.called_with(_f: ServerFn<Q, A>) -> Option<Q>`  
  In `View.on_called` of a `Change`: what it was called with, to tell which row it was about.
- `cx.header(name: str, value: str)`  
  Send this header with every later `cx.fetch`, `cx.request` and request of a cache, until it is set again; "" takes it off. It goes to the page's own origin only: a request that is sent on to another one fails instead. Uploads, `cx.listen` and `cx.connect` do not carry it.
- `cx.header_for(origin: str, name: str, value: str)`  
  The same for one other origin, such as `https://api.example.com`. Nothing set with `Cx.header` goes there.
- `cx.request_with(tag: str, method: str, url: str, body: str, headers: Vec<(str, str)>)`  
  `Cx.request` with headers for this request alone. They come on top of those set with `Cx.header` and `Cx.header_for`, and in place of one with the same name. A server that sends the request on to another site makes it fail, as with those.  `cx.request_with("save", "PUT", "/api/items/3", json, [("If-Match", version)])`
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
- `cx.point() -> Point`  
  In `View.on_point`.
- `cx.still() -> bool`  
  In `View.on_still`: this person wants less motion.
- `cx.ticked() -> bool`  
  In the handler of a checkbox or a switch: is it on now?
- `cx.number() -> i64`  
  The whole number in the field, or 0 if there is none.
- `cx.set_number(mut to: Signal<i64>)`  
  The handler of a `View.slider` or a `View.number_field`: keeps the number, and has the field show it.
- `cx.chips(start: Vec<str>, remove: str) -> Chips`  
  Chips that start with these. `remove` is the word for taking one away, for screen readers.
- `cx.chip_texts(mut c: Chips) -> Vec<str>`  
  The texts, inside a handler. One that was typed and not yet added counts too.
- `cx.set_chips(mut c: Chips, texts: Vec<str>)`  
  Put these in, in place of what was there.
- `cx.edit_chips(mut c: Chips)`  
  The handler of a `View.chip_field`.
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
- `cx.freshen(mut c: Cache<T>)`  
  In `View.keep_fresh`: ask again for what the page shows and is too old. An old answer that is not shown is asked for when it is next wanted, and is let go after ten times as long.
- `cx.grid() -> Grid`  
  A grid with no rows yet. `Cx.grid_rows` says which there are.
- `cx.grid_rows(mut g: Grid, rows: Vec<u64>)`  
  Say which rows there are, in the order they show. Call it in a `derive` that reads the same keys as the `each`. Keys must be below 2^48.
- `cx.grid_edit(mut g: Grid, text: str)`  
  Let the person change the cell they asked for. The field starts with `text`.
- `cx.grid_refuse(mut g: Grid, error: str)`  
  Keep the field open, with this error under it. Escape still gives up the change.
- `cx.grid_step(mut g: Grid) -> Option<GridStep>`  
  The handler of a `View.grid`.  `match cx.grid_step(mut s.stock) { .Some(.Edit { row, column }) => ..., .Some(.Save { row, column, text }) => ..., .None => {} }`
- `cx.grid_follow(g: Grid, mut rows: LongList)`  
  After `Cx.grid_step`, when the rows are a long list: see that the row a key led to exists.  `cx.grid_follow(s.stock, mut s.log)`
- `cx.start_instrument(mut s: Sounds, name: str, url: str)`  
  Start the instrument at `url`, a program whose `fill` makes the samples, and play it under `name` until `Cx.stop_sound`. Another sound of that name ends. Like every sound it begins when the person has pressed something on the page.  If the browser cannot, or the program is not there or fails, the console says why, and `View.on_trouble` on an element around `View.sounds` runs with the reason in `cx.input()`.
- `cx.tell_instrument(mut s: Sounds, name: str, what: str, values: Vec<f64>)`  
  Tell an instrument something: its `hear` gets `what` and the numbers before it makes the next samples. What is told before it has started waits for it. Its volume is `Cx.change_sound`.  `cx.tell_instrument(mut s.sounds, "synth", "press", [440.0])`
- `cx.tell(island: str, text: str)`  
  Send `text` to every island called `island` on this page, or to all with "". One that has not started yet gets it when it does. JavaScript on the page can hear it as the event `platelix-tell` of `document`, and send the same.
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
- `cx.more(tag: str, address: str) -> More`  
  For `init`. `address` is where the first page is. It is asked for once `View.load_more` comes near. `tag` ties it to its `on_reply`, so give each list its own.
- `cx.more_words(mut m: More, move words: MoreWords)`  
  Say it in other words, in `init` or when the language changes.
- `cx.load_more(mut m: More)`  
  The handler of `View.load_more`: ask for the next page, unless one is on its way. After a failure only the button asks again.
- `cx.loaded(mut m: More, decode: (move str) -> Option<T>) -> Option<T>`  
  In `on_reply`: the page that came, or `.None` if it failed, which `View.load_more` then says. This was the last page unless `Cx.next_page` follows.
- `cx.next_page(mut m: More, address: str)`  
  There is more, at `address`. It is asked for when the person gets there.
- `cx.start_over(mut m: More, address: str)`  
  Begin again from `address`, such as after a search. Empty your own list first.
- `cx.outbox() -> Outbox`  
  For `init`. Needs `View.on_outbox`, and `mount` needs the option `offline`.
- `cx.offline_cache(name: str) -> Cache<T>`  
  A `Cx.cache` that works without a connection. The last answer of each address is kept in the browser and shown when there is no newer one. A `Cx.attempt` waits in the browser, also after the page has been closed, and is sent when there is a connection. So do not use it for what a shared computer should not keep.
- `cx.outbox_news(mut o: Outbox)`  
  In `View.on_outbox`: take in how things stand.
- `cx.resume(mut c: Cache<T>, change: (mut T, Request) -> ())`  
  In `View.on_outbox`: show the changes from before the page was loaded, and those made in other tabs. `change` is the same as for `Cx.attempt`.
- `cx.request_later(tag: str, method: str, url: str, body: str)`  
  Like `Cx.request`, for what may wait: it is kept in the browser and sent in its turn. `url` must be on the page's own origin. `on_reply(tag)` hears the answer if the app is open then.
- `cx.send_outbox()`  
  Try now to send what waits, such as after the person has signed in again.
- `cx.offline_owner(who: str)`  
  Say who is using the app, before anything is asked for. What another person left behind in this browser is then neither shown nor sent. Any text that tells people apart will do, such as an account number. It is no protection from someone who opens the browser's own tools.
- `cx.clear_offline()`  
  Remove every kept answer and every change that waits, whoever's they are. Call it when a person signs out. What was waiting is lost, so ask first if `Reader.unsent` is not 0.
- `cx.new_id(mut o: Outbox) -> u64`  
  A number for something made without a connection, that nobody else will pick. It is random and fits in a JavaScript number. For handlers, as `View.on_outbox` has to run first.
- `cx.agreed() -> bool`  
  In the handler of a `View.confirm`: did the person say yes?
- `cx.slide(mut at: Signal<u64>)`  
  The handler of a `View.carousel`.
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
- `cx.sounds() -> Sounds`  
  Nothing yet, at full volume.
- `cx.sounded(mut s: Sounds)`  
  The handler of `View.sounds`: forget what has been done.
- `cx.play(mut s: Sounds, sound: Sound)`  
  Play a sound. A browser allows none before the person has pressed something on the page: until then short sounds are skipped, and one that repeats waits for that moment.
- `cx.load_sound(mut s: Sounds, url: str)`  
  Load a file now, so that it plays without delay later.
- `cx.make_sound(mut s: Sounds, name: str, rate: u32, samples: Vec<f64>)`  
  Make a sound from numbers between -1 and 1, `rate` of them for each second, usually 44100. Play it with `Sound.made(name)`.
- `cx.stop_sound(mut s: Sounds, name: str, fade: u32)`  
  End the sound called `name`, over `fade` milliseconds. `""` ends all of them.
- `cx.change_sound(mut s: Sounds, name: str, volume: f64, rate: f64, fade: u32)`  
  Change the volume and the speed of a sound that is playing, over `fade` milliseconds.
- `cx.set_volume(mut s: Sounds, volume: f64)`  
  How loud everything is, from 0.0 to 1.0.
- `cx.mute(mut s: Sounds, muted: bool)`  
  No sound at all, or sound again. Offer it wherever there is more than a click.
- `cx.muted(s: Sounds) -> bool`  
  The same in a handler, to turn it round.
- `cx.start() -> Start`  
  In `init`: what the page starts from. Without a server this is the address "/" and the data that `mount` was given.
- `cx.field_from(start: Start, name: str) -> Field`  
  A field that starts with what was sent as `name`, and with what was wrong with it. The input needs `v.attr("name", name)`. See `Visit`.
- `cx.form_from(start: Start) -> Form`  
  A form that starts with what went wrong with it as a whole.
- `cx.tree(move nodes: Vec<TreeNode>) -> Tree`  
  A tree with every branch closed.
- `cx.set_tree(mut t: Tree, move nodes: Vec<TreeNode>)`  
  Put in other entries. What was open stays open where it is still there.
- `cx.tree_add(mut t: Tree, parent: u64, nodes: Vec<TreeNode>)`  
  Add what was loaded for `parent`, which then has no more to come. With no entries it becomes one that cannot be opened.
- `cx.choose_in_tree(mut t: Tree, id: u64)`  
  Mark an entry as picked, and open the branches that it is in.
- `cx.tree_step(mut t: Tree) -> Option<TreeStep>`  
  The handler of a `View.tree`.  `match cx.tree_step(mut s.files) { .Some(.Pick { id }) => ..., .Some(.Load { id }) => ..., .None => {} }`

## `Parts`: state of a component's copies

- `Parts.new<T>() -> Parts<T>`  
  For `init`.
- `parts.open(part: Part, move start: T)`  
  Give `part` its starting state.
- `parts.at(part: Part) -> view T`  
  Read a part's state, in a binding or a handler. Stops the app if the part was never opened.
- `parts.edit(part: Part, f: (mut T) -> ())`  
  Change a part's state, in a handler.

## `p` in a `v.canvas`: drawing

Colours, lines and what is moved hold for all that follows, until the end of a `p.with`.

- `p.clear_rect(x: f64, y: f64, width: f64, height: f64)`  
  Make this part see-through again.
- `p.fill_rect(x: f64, y: f64, width: f64, height: f64)`  
  A filled rectangle.
- `p.stroke_rect(x: f64, y: f64, width: f64, height: f64)`  
  The outline of a rectangle.
- `p.fill_rects(all: Vec<f64>)`  
  Many filled rectangles of one colour, four numbers for each: quicker than one by one.
- `p.begin_path()`  
  Begin a path. Then add to it, and end with `Pen.fill`, `Pen.stroke` or both.
- `p.close_path()`  
  Go back to where this part of the path began.
- `p.move_to(x: f64, y: f64)`  
  Go on from here, without a line.
- `p.line_to(x: f64, y: f64)`  
  A straight line to here.
- `p.quadratic_curve_to(cx: f64, cy: f64, x: f64, y: f64)`  
  A curve to `x`, `y` that bends towards one point.
- `p.bezier_curve_to(ax: f64, ay: f64, bx: f64, by: f64, x: f64, y: f64)`  
  A curve to `x`, `y` that bends towards two points.
- `p.arc(x: f64, y: f64, radius: f64, start: f64, end: f64)`  
  Part of a circle, clockwise from `start` to `end`. To go the other way, give an `end` before `start`.
- `p.ellipse(x: f64, y: f64, radius_x: f64, radius_y: f64, turn: f64, start: f64, end: f64)`  
  Part of an ellipse whose axes are turned by `turn`.
- `p.rect(x: f64, y: f64, width: f64, height: f64)`  
  Add a rectangle to the path.
- `p.round_rect(x: f64, y: f64, width: f64, height: f64, radius: f64)`  
  Add a rectangle with round corners to the path.
- `p.fill_circle(x: f64, y: f64, radius: f64)`  
  A whole circle, filled. The same as a path with one `arc`.
- `p.fill()`  
  Fill the path.
- `p.stroke()`  
  Draw a line along the path.
- `p.clip()`  
  From here on, draw only inside the path. Put it in a `Pen.with` to end that.
- `p.fill_style(color: str)`  
  Fill with any CSS colour: `"#c3152d"`, `"rgb(195 21 45 / 50%)"`, `"tomato"`.
- `p.stroke_style(color: str)`  
  The colour of lines.
- `p.fill_linear(x0: f64, y0: f64, x1: f64, y1: f64, stops: Vec<(f64, str)>)`  
  Fill with colours that run from one point to another. Each stop is a place from 0 to 1 and a colour.
- `p.fill_radial(x: f64, y: f64, radius: f64, stops: Vec<(f64, str)>)`  
  Fill with colours that run out from a point.
- `p.line_width(width: f64)`  
  How wide lines are.
- `p.line_cap(cap: str)`  
  How lines end: `"butt"`, `"round"` or `"square"`.
- `p.line_join(join: str)`  
  How lines meet: `"miter"`, `"round"` or `"bevel"`.
- `p.line_dash(all: Vec<f64>)`  
  Dashes: the length of a dash, of a gap, and so on. An empty list for a whole line.
- `p.alpha(alpha: f64)`  
  How solid all that follows is, from 0 to 1.
- `p.blend(how: str)`  
  How new colours meet those below: `"source-over"`, `"multiply"`, `"screen"`, `"lighter"`, `"destination-out"` and the others of the canvas.
- `p.shadow(color: str, blur: f64, x: f64, y: f64)`  
  A shadow under all that follows. `""` as the colour for none.
- `p.font(font: str)`  
  A CSS font, with its size in the units of the drawing: `"bold 16px system-ui"`.
- `p.text_align(align: str)`  
  Where `x` is in the text: `"start"`, `"center"`, `"end"`, `"left"` or `"right"`.
- `p.text_baseline(line: str)`  
  Where `y` is in the text: `"alphabetic"`, `"middle"`, `"top"` or `"bottom"`.
- `p.fill_text(text: str, x: f64, y: f64)`  
  Write a text.
- `p.stroke_text(text: str, x: f64, y: f64)`  
  The outline of a text.
- `p.draw_image(url: str, x: f64, y: f64, width: f64, height: f64)`  
  An image from an address. It shows once it has loaded, and is loaded once.
- `p.draw_image_part(url: str, from: (f64, f64, f64, f64), to: (f64, f64, f64, f64))`  
  Part of an image, such as one figure of a sheet: `from` is x, y, width and height in the image's own pixels, and `to` is the same on the canvas.
- `p.pixels(x: f64, y: f64, width: f64, height: f64, columns: u32, rows: u32, rgba: Vec<u8>)`  
  A picture made of `columns` times `rows` pixels, four bytes for each: red, green, blue and how solid it is.
- `p.layer(name: str, width: f64, height: f64, draw: (mut Pen) -> ())`  
  Draw something once and use it many times, with `Pen.use_layer`: a map under moving things, or one tree of a wood. The browser keeps the layer until what is in it, its size or its name changes.
- `p.use_layer(name: str, x: f64, y: f64, width: f64, height: f64)`  
  Put a `Pen.layer` here.
- `p.with(draw: (mut Pen) -> ())`  
  Whatever `draw` moves, turns, colours or clips is undone after it.
- `p.translate(x: f64, y: f64)`  
  Move all that follows.
- `p.rotate(angle: f64)`  
  Turn all that follows, clockwise around the current origin.
- `p.scale(x: f64, y: f64)`  
  Stretch all that follows.
- `p.transform(a: f64, b: f64, c: f64, d: f64, e: f64, f: f64)`  
  Any other change of the plane, as the six numbers of a CSS `matrix()`.
- `p.reset_transform()`  
  Undo every move, turn and stretch.
- `p.size(width: f64, height: f64)`  
  Draw in other units from here on: this wide and this high, for a drawing whose own size changes. Put it first.

## `g` in a `v.scene`: WebGL 2

What `make` makes has a name, and `draw` uses it.

- `g.program(name: str, vertex: str, fragment: str)`  
  A pair of shaders, in GLSL ES 3.00. `#version` and `precision` are added if they are missing. `uniform vec2 u_size`, if there is one, is the size in pixels of what is drawn to.
- `g.screen_program(name: str, fragment: str)`  
  A shader for every pixel of the canvas, drawn with `Gpu.draw_screen`. `in vec2 uv` runs from 0, 0 at the bottom left to 1, 1.
- `g.buffer(name: str, all: Vec<f64>)`  
  Numbers for the points of a shape, as 32-bit floats. In `draw` it may be given again, for a shape that changes.
- `g.indices(name: str, all: Vec<u32>)`  
  Which points make up each triangle or line, for `Gpu.draw_indices`.
- `g.texture(name: str, width: u32, height: u32, rgba: Vec<u8>, how: str)`  
  A texture of `width` times `height` pixels, four bytes for each. `how` is `""`, or any of `"smooth"` and `"repeat"`, with a space between. The first row is at the bottom.
- `g.picture(name: str, url: str, how: str)`  
  A texture from an image. It is see-through until it has loaded. An image from another origin must allow it, with CORS.
- `g.volume(name: str, width: u32, height: u32, depth: u32, all: Vec<u8>, how: str)`  
  A texture with depth, one byte for each point, for a `sampler3D`.
- `g.target(name: str, width: u32, height: u32, how: str)`  
  A texture that can be drawn to, with `Gpu.draw_to`, and then used like any other.
- `g.clear(red: f64, green: f64, blue: f64, alpha: f64)`  
  Paint everything in one colour, each part from 0 to 1.
- `g.use_program(name: str)`  
  Draw with this program from here on. The calls below set its inputs.
- `g.attribute(name: str, buffer: str, size: u32, stride: u32, offset: u32)`  
  Fill the shader's `in` called `name` from a buffer: `size` numbers for each point, 1 to 4, the first after `offset` numbers, and the next `stride` numbers further on.
- `g.attribute_each(name: str, buffer: str, size: u32, stride: u32, offset: u32)`  
  The same with one value for each copy of a shape, for `Gpu.draw_many`.
- `g.uniform(name: str, all: Vec<f64>)`  
  Set a `float`, `vec2`, `vec3` or `vec4`, by how many numbers there are.
- `g.uniform_int(name: str, value: i32)`  
  Set an `int` or a `bool`.
- `g.uniform_matrix(name: str, m: Matrix)`  
  Set a `mat4`.
- `g.uniform_array(name: str, size: u32, all: Vec<f64>)`  
  Set an array such as `float x[8]` or `vec4 x[8]`: `size` numbers for each.
- `g.sampler(name: str, texture: str)`  
  Give a `sampler2D` or `sampler3D` one of the textures.
- `g.blend(how: str)`  
  How colours meet those below: `"none"`, as every frame begins, `"alpha"` or `"add"`.
- `g.depth(on: bool)`  
  Whether what is nearer hides what is behind it. Off as every frame begins.
- `g.draw(shape: str, first: u32, count: u32)`  
  Draw `count` points as `"triangles"`, `"triangle_strip"`, `"triangle_fan"`, `"lines"`, `"line_strip"`, `"line_loop"` or `"points"`.
- `g.draw_many(shape: str, first: u32, count: u32, copies: u32)`  
  Draw a shape many times at once. See `Gpu.attribute_each`.
- `g.draw_indices(shape: str, indices: str, copies: u32)`  
  Draw the points that an `Gpu.indices` names, all of it.
- `g.draw_screen()`  
  Run a `Gpu.screen_program` for every pixel.
- `g.draw_to(target: str)`  
  Draw to a `Gpu.target` from here on, or to the canvas again with `""`.
- `g.viewport(x: f64, y: f64, width: f64, height: f64)`  
  Draw in this part only: x and y of its lower left corner, width and height, each as a share of the whole from 0 to 1.

## `Matrix`: moving and turning in space

- `Matrix.identity() -> Matrix`  
  Changes nothing.
- `Matrix.perspective(angle: f64, aspect: f64, near: f64, far: f64) -> Matrix`  
  Farther things look smaller. `angle` is how much is seen from top to bottom, in radians, and `aspect` the width divided by the height. You look towards negative z.
- `Matrix.times(a: Matrix, b: Matrix) -> Matrix`  
  First `b`, then `a`.
- `Matrix.translate(m: Matrix, x: f64, y: f64, z: f64) -> Matrix`  
  Move.
- `Matrix.scale(m: Matrix, x: f64, y: f64, z: f64) -> Matrix`  
  Stretch.
- `Matrix.rotate_x(m: Matrix, angle: f64) -> Matrix`  
  Turn around the x axis, by radians.
- `Matrix.rotate_y(m: Matrix, angle: f64) -> Matrix`  
  Turn around the y axis.
- `Matrix.rotate_z(m: Matrix, angle: f64) -> Matrix`  
  Turn around the z axis.

## `Sound`: what `cx.play` plays

- `Sound.file(url: str) -> Sound`  
  A sound file, such as MP3, WAV or Ogg. It is loaded once. An address on another origin must allow it, with CORS.
- `Sound.made(name: str) -> Sound`  
  What `Cx.make_sound` made under this name.
- `Sound.tone(pitch: f64, ms: u32) -> Sound`  
  A plain tone of `pitch` Hertz, for `ms` milliseconds. 440.0 is the A that orchestras tune to.
- `Sound.noise(ms: u32) -> Sound`  
  A burst of noise, for `ms` milliseconds: a hit, a step, the wind.
- `Sound.wave(move x: Sound, shape: str) -> Sound`  
  The wave of a tone: `"sine"`, `"square"`, `"sawtooth"` or `"triangle"`.
- `Sound.slide_to(move x: Sound, pitch: f64) -> Sound`  
  Let a tone slide to another pitch.
- `Sound.volume(move x: Sound, volume: f64) -> Sound`  
  How loud, from 0. More than 1 makes it louder than it was recorded.
- `Sound.rate(move x: Sound, rate: f64) -> Sound`  
  How fast: 2.0 is twice as fast, and an octave higher.
- `Sound.pan(move x: Sound, pan: f64) -> Sound`  
  From -1.0, all the way left, to 1.0, all the way right.
- `Sound.repeat(move x: Sound) -> Sound`  
  Play it over and over, until `Cx.stop_sound`. Give it a name with `Sound.called`.
- `Sound.after(move x: Sound, ms: u32) -> Sound`  
  Begin after so many milliseconds. Notes given together with different waits keep exact time.
- `Sound.called(move x: Sound, name: str) -> Sound`  
  A name, for `Cx.stop_sound` and `Cx.change_sound`. A new sound of that name ends the old one.

## Plain functions, called as `platelix.name(...)`

- `theme_script() -> str`  
  A `<script>` for the page's `<head>`, before the style sheets: it sets what `Cx.choose_theme` or `View.theme_button` has remembered before anything is drawn, so that a dark page does not flash white. `platelix build` puts it in the pages of an app that needs it, and allows it in the content policy. This is for a server that makes its pages itself; allow it there with `theme_policy`.
- `theme_policy() -> str`  
  What a content policy needs in its `script-src` for `theme_script`.
- `days_after(day: Date, n: i64) -> Date`  
  The day that is `n` days after `day`, or before it if `n` is less than 0.
- `weekday(day: Date) -> u64`  
  The day of the week: 0 for Sunday to 6 for Saturday.
- `date_text(day: Date) -> str`  
  "2026-12-28", which sorts by date and which `date_of` reads.
- `facts(kind: str) -> Facts`  
  Facts about a thing of `kind`, one of the names at schema.org such as "Article", "Product" or "Event". The other names are found there too.  ``` platelix.facts("Product")     .with("name", "Tea")     .with_part("offers", platelix.facts("Offer").with_number("price", 4.5).with("priceCurrency", "INR"))     .json() ```
- `island_script() -> str`  
  The `<script>` that starts the islands of a page, for a server that makes its pages itself. Put it after the HTML if `ServerPage``.islands` holds. `platelix build` does so by itself.
- `plain_script() -> str`  
  The same for `View.plain_tabs`, `View.copy_button` and `View.theme_button`, if `ServerPage``.helpers` holds.
- `is_island(data: str) -> bool`  
  For `exports.blood`: is this what an island starts from?
- `open_island(data: str, islands: fn(mut Islands) -> ()) -> u64`  
  For `exports.blood`: open an island. Answers 0 if `islands` has none of that name.
- `island_event(handle: u64, scope: u32, slot: u32, status: u32, input: str, islands: fn(mut Islands) -> ()) -> u32`  
  For `exports.blood`: an event in an island. Answers the length of the changes.
- `island_frame(handle: u64, mut out: [u8]) -> u32`  
  For `exports.blood`: copy an island's changes out. Answers their full length.
- `matching(options: Vec<str>, text: str) -> Vec<str>`  
  Those of `options` that contain `text`, whatever the capitals.
- `address(path: str, key: str, value: str) -> str`  
  `path` with one more query field, safely encoded: `address("/login", "next", "/a?b=c")`.
- `match_path(pattern: str, path: str) -> Option<Vec<str>>`  
  Match a path against a pattern such as `/users/:id`. Answers the `:` parts in order. They are percent-decoded, and one that is not valid text matches nothing. A trailing slash is ignored. A final `*` matches the rest of the path, even if there is none, and is not answered.
- `render_site<S>(site: Site, init: fn(mut Cx) -> S, app: fn(mut View<S>) -> ()) -> str`  
  What `platelix build` reads: every page as HTML, as JSON.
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
- `start_data(address: str, data: str) -> str`  
  What to give `render_page` and `data_script`, for an app that reads it with `Cx.start`.
- `clean_html(text: str) -> TrustedHtml`  
  Keep the plain formatting of HTML that someone else wrote, such as a comment: paragraphs, headings from `h2` down, lists, quotes, code, emphasis and links. All else is dropped: other elements, every attribute but a link's address, and any address that is not `http`, `https`, `mailto`, or on this site. What comes out is written afresh, so nothing that was not understood gets through.
- `trust_html_dangerously(move text: str) -> TrustedHtml`  
  Take HTML as it is. **Whoever wrote it can do on this page nearly all that you can**, so never pass text that came from a person, a request or another site; `clean_html` is for that. It is for HTML that your own build or server made, such as highlighted code. Scripts, frames, style sheets, `on...` attributes and `javascript:` addresses are taken out all the same, but forms, images and look-alike pages are not.
- `read_form(body: str, most: u64) -> Option<Posted>`  
  Read the body of a post with the type `application/x-www-form-urlencoded`. `.None` if it is longer than `most` bytes, has more than 200 fields, or is not validly written. Stop reading from the connection at `most` too.
- `same_origin(fetch_site: str, origin: str, host: str) -> bool`  
  Did a post come from a page of this site? Give the request's `Sec-Fetch-Site`, `Origin` and `Host` headers, "" for one that is missing. Any site can have a visitor's browser send a form here, with their cookies, so refuse the post with status 403 when this is false. Behind a proxy, `host` is the name that people see in the address bar.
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
- `web_call(b: [u8], handle: (WebRequest) -> WebAnswer) -> std.bytes.Bytes`  
  Answer what `platelix-server.js` sends. This is the whole of `platelix_web` in a worker's `exports.blood`.

## `Names`: what `p.watch` gives you, to name signals

- `n.add(path: str, x: T)`  
  Call the signal, or everything with signals in it, `path`. For `Page.watch`.

## `Page`: driving an app in a test

The page an app shows, used by the names a person sees.

- `p.did() -> Vec<str>`  
  What the app has asked with `cx.scroll_to`, `cx.share`, `cx.fullscreen` and the like, oldest first, such as "scroll results" or "share Tea /tea".
- `p.browser_says(what: str, ok: bool)`  
  The answer to `cx.share`, `cx.fullscreen` or `cx.await_fonts`: `p.browser_says("share", true)`.
- `p.measured(id: str, at: Rect)`  
  The answer to `cx.measure`.
- `p.drag(name: str, dx: i64, dy: i64)`  
  Drag the element called `name`, or whose text begins with it, this far, and let go. It is 100 by 100, and pressed at its corner.
- `p.drag_to(name: str, zone: str)`  
  Drag it onto the `v.drop_zone` called `zone`, and let go.
- `p.hover(name: str, x: i64, y: i64, on: bool)`  
  Bring the pointer over an element with `v.on_hover`, at this place in it, or with `false` away.
- `p.wheel(name: str, down: i64)`  
  Turn the wheel over an element with `v.on_wheel`, this many pixels down.
- `p.shortcut(keys: str)`  
  Press a combination that the app has as a `v.shortcut`, written the same way.
- `p.frames(ms: u32)`  
  Let `ms` milliseconds pass, as frames of 20 milliseconds, for every `View.on_frame` that is on.
- `p.see(name: str, seen: bool)`  
  Bring an element with `v.on_seen` into view, or out of it.
- `p.resize(name: str, width: i64, height: i64)`  
  Give an element with `v.on_size` this size.
- `p.scroll_in(name: str, down: i64, height: i64)`  
  Scroll inside an element with `v.on_scroll`: `down` of `height` pixels, of which 100 show.
- `p.set_screen(to: ScreenView)`  
  Give the window another size, or the person other settings, for `v.follow_screen`. Nothing is known of them before this is called.
- `p.set_media(query: str, matches: bool)`  
  The answer to the media query of a `v.on_media`.
- `p.tell(text: str)`  
  Something is sent to this island with `cx.tell`. What it sends itself is in `Page.did`.
- `p.scroll_to_end()`  
  Scroll to the end of the list, so that `View.load_more` asks for the next page.
- `p.pass_time(seconds: u32)`  
  Let `seconds` pass while the person looks at the page, for `View.keep_fresh`.
- `p.reconnect(seconds: u32)`  
  The connection was lost and is back, for `View.keep_fresh` with these `seconds`.
- `p.broadcast(topic: str, text: str)`  
  Another tab of the app calls `cx.broadcast`.
- `p.drop_file(name: str, file: str, size: u64, kind: str)`  
  Drop a file from outside on the element called `name`, which has `v.on_drop_files`.
- `p.event(name: str, event: str, text: str)`  
  Any other event that the app hears with `View.on`, such as "contextmenu" or "dblclick", on the element called `name`, or whose text begins with it. `text` is what `cx.input()` gives, "" for what the browser would say.
- `p.hold_keys(codes: str)`  
  These keys are held now, and no others, for `View.on_held_keys`: `p.hold_keys("ArrowLeft Space")`. "" lets go of all.
- `p.scroll_page(down: i64)`  
  The page is scrolled down by `down` pixels in all, for `View.on_page_scroll`.
- `p.focus_window(on: bool)`  
  The person leaves the window (`false`) or comes back, for `View.on_window_focus`.
- `p.serve(mut cookie: str, handle: (WebRequest) -> WebAnswer, others: (Request) -> WebReply)`  
  Have `handle`, the server's own handler, answer the calls that are waiting. `cookie` is what the browser sends, such as "session=ann", so it says who is asking; a `set-cookie` in an answer changes it. `others` stands in for the servers that `handle` asks, such as a database.  `p.serve(mut cookie, tasks_server.handle) { ask => store.reply(ask) }`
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
- `p.drawn(label: str) -> Vec<str>`  
  What the canvas or scene called `label` shows now: each call of the last drawing on a line, as `fill_rect 0 0 10 20` or `fill_text "Tea" 4 12`. For a scene, what `make` made comes first.
- `p.sounds() -> Vec<str>`  
  What the app has asked to be played and loaded, oldest first, such as `play "" "sine" "" 440 440 200 1 1 0 0 0`: the name, the kind, the address, the pitch from and to, milliseconds, volume, speed, side, whether it repeats, and the wait. The first line is how loud everything is.
- `p.point(label: str, what: str, x: f64, y: f64)`  
  Use a pointer on the canvas called `label`: `what` is `"down"`, `"move"` or `"up"`, and `x` and `y` are in the units of the drawing.
- `p.prefer_still(still: bool)`  
  This person now asks for less motion, or no longer does.
- `p.point_at(name: str)`  
  The person is about to press what is called `name`, or whose text begins with it, for `View.before_click`. `Page.early` says what is fetched then.
- `p.early() -> Vec<str>`  
  The addresses fetched before a click that no page has asked for yet. When one does, the address goes from here to `Page.waiting`, for `Page.answer` as always: it is one request.
- `p.go_offline()`  
  Lose the connection. Every request that waits for an answer fails, and so does each new one. What is in an outbox waits.
- `p.go_online()`  
  The connection is back. What waited is sent, one at a time: answer each with `Page.answer`. Status 0, 401, 429, 502, 503 or 504 leaves it waiting, and it is sent again.
- `p.reopen(init: (mut Cx) -> S)`  
  Close the app and open it again at the same address, in the same browser: with what it has saved there, and with the changes that wait.
- `p.unsent() -> Vec<Request>`  
  The changes in the outbox that have not been sent, or not been answered, oldest first.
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
- `p.fill_in(near: str, label: str, text: str)`  
  The same for one of several fields with that label: the one nearest to the text `near`.
- `p.focus(name: str)`  
  Put the cursor on the field, button or link called `name`, without typing or pressing.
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
- `p.server_says(topic: str, text: str)`  
  Tell the app something from the server, for `View.on_server`.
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
  The text of each list item, in order. For the rows of a table, see `Page.rows`.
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
