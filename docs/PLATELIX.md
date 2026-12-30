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
7. Text is never HTML. The one way to insert HTML is `v.trusted_html`; use it with `platelix.clean_html` for anything that a person wrote.

## How to work

```sh
platelix check          # type errors and shape errors; --json for one JSON object
platelix test           # runs *_tests.blood without a browser
platelix bug            # the last failure in the browser, as a test; --save puts it in app/bugs_tests.blood
platelix look           # every page: loading, empty, failed, very long, on a phone, in the dark; --json for the list and the pictures
platelix review         # what the change adds that a person will want to look at; fix what it finds first
platelix build          # check, then write dist/; --most 60kb fails when the front page needs more
platelix deploy HOST    # build and put it online: cloudflare, netlify, vercel or github; the person signs in to the host
platelix upgrade        # take the version of Platelix that this command has; undone if the tests then fail
```

Write a test for each thing the app must do, as in the apps below. `platelix.Page` presses, types and reads by the names a person sees. When it cannot find something it prints the page. To see the page at some point, write `dbg(p.outline())` and then `assert false`: a passing test prints nothing. A function that takes or opens a `Page` for several tests is written `fn opened() -> platelix.Page<State> needs { std.test.Asserts } { ... }`.

- To see why something did or did not change in a test, call `p.watch { s, n => n.add("total", s.total) }`, do the step, then `dbg(p.why())` and `assert false`. It names every handler that ran, the signals it changed, and what ran because of them.
- When the app fails in the browser while `platelix dev` runs, run `platelix bug --save` first: the test it writes fails now and passes when the bug is fixed. Keep the test.
- `platelix check` refuses `v.link`, `cx.go` and `cx.redirect` to an address that no page has. If it is right all the same, put `// platelix: link` on the line above.
- While `platelix dev` runs, `platelix see` prints the page of the running app, `platelix do press "Add"`, `do type "Name" "Ann"` and `do go /about` use it, and `platelix why` explains the last steps. `platelix mcp` gives the same as MCP tools.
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
- `??` gives a default for a failure or `.None`: `std.num.parse_u64(s) ?? 0`. `try f()` turns a failure into a `Result`, and `(try f()).ok()` into an `Option`. Reading a number can fail in two ways, so give the type: `let n: Option<u64> = try std.num.parse_u64(s)`.
- Text: `"${n} left"`, `s.trim()`, `s.contains(t)`, `s.split(",")`, `std.text.lower(s)`. A `str` has no `+`; use `s.push(t)` or `"$a$b"`.
- Conditions have values: `let word = if n > 5 { "many" } else if n > 0 { "few" } else { "none" }`.
- A list of numbers needs a type: `[1u64, 2, 3]`.
- `std.num.parse_u64` refuses spaces and `_`, and accepts a leading `+`.
- Sorting: `xs.sort()` for numbers, text and tuples; otherwise `xs.sort_by { a, b => b.hits.cmp(a.hits).then(a.name.cmp(b.name)) }`.
- `text.len()` counts bytes, and "पाणी" has 12. To count letters: `let n: u64 = 0`, then `for _ in text.chars() { n += 1 }`.
- Nothing puts a space between two elements side by side: `v.a {...}` and then `v.span {...}` read as one word. Put `v.text(" ")` between them, or a gap in the style.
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

// in State: due: platelix.DatePicker, files: platelix.Tree, grid: platelix.Grid      in init: cx.date_picker(.None, today), cx.tree(nodes), cx.grid()
v.date_picker("Due", { s, r => r.date_picker(s.due) }) { s, cx => let _ = cx.pick_date(mut s.due) }   // the date: r.date(s.due); in a handler cx.date(s.due)
v.tree("Files", { s, r => r.tree(s.files) }) { s, cx => if cx.tree_step(mut s.files) is .Some(.Pick { id }) { ... } }   // .Load { id }: cx.tree_add
v.derive { s, r, cx => cx.grid_rows(mut s.grid, r.get(s.ids)) }                              // for v.grid; see examples/office for the rest
```

- **Smaller parts of the kit.** One value in a `Signal`, or only a class. `examples/gallery/gallery.blood` has the code of each:

```blood
v.switch_field("Alerts", { s, r => r.get(s.alerts) }) { s, cx => cx.set(mut s.alerts, cx.ticked()) }          // also v.check_field
v.segments("View", ["Day", "Week"], { s, r => r.get(s.span) }) { s, cx => cx.set(mut s.span, cx.input()) }
v.number_field("Seats", 1, 8, 1, { s, r => r.get(s.seats) }) { s, cx => cx.set_number(mut s.seats) }         // Signal<i64>; also v.slider
v.chip_field("Tags", { s, r => r.chips(s.tags) }) { s, cx => cx.edit_chips(mut s.tags) }                     // cx.chips([], "Remove"); r.chip_texts(s.tags)
v.file_field("Photos", "Drop them here, or choose", { s, cx => cx.set(mut s.photos, cx.files()) }) { _ => {} }
v.pagination("Orders", { s, r => platelix.Paging.new(r.get(s.page), 12) }) { s, cx => cx.set(mut s.page, cx.number().to_u64()) }
v.confirm("Delete this?", "It cannot be undone.", "Delete", "Keep it", { s, r => r.get(s.asking) }) { s, cx => cx.set(mut s.asking, false); if cx.agreed() { ... } }
v.drawer("Basket", { s, r => r.get(s.open) }) { v => v.on_dismiss { s, cx => cx.set(mut s.open, false) }; ... }
v.progress_bar("Sending") { s, r => .Some(r.get(s.percent)) }      v.fold("help", "A question") { v => ... }      v.tooltip("Copies the link")   // inside a button
```

  Classes: buttons `kit-primary`, `kit-danger`, `kit-quiet`, `kit-icon`, `kit-toggle`, in a row `kit-buttons`; `kit-card`, `kit-cards`, `kit-figure`, `kit-badge`, `kit-alert` with `kit-good`, `kit-warn` or `kit-bad`; `kit-empty`, `kit-spinner`, `kit-skeleton`, `kit-avatar`, `kit-facts` (`dl`), `kit-folds`, `kit-path` (`nav`), `kit-steps` (`ol`), `kit-side` (a `nav` and the page).
- **Styles.** `public/style.css` already gives plain elements good looks, in light and dark and on a phone: `main`, headings, `nav`, `form`, `label`, fields, buttons, lists with buttons, tables and dialogs. Use those elements and look at the page before writing CSS. The button that sends a form stands out by itself. Its colours are at the top of the file. Put the CSS for `app/card.blood` in `app/card.css`; it is loaded by itself. Each class in it must be used in `card.blood` and nowhere else, and `platelix check` says so if one is misspelt, unused or borrowed. Start each rule with a class. What the whole page shares goes in `public/style.css`. Write class names out: `if on { "card open" } else { "card" }`, or `"kind-${kind}"`. For a class that has no CSS, put `// platelix: class` on the line above. There is no way to write inline styles that a strict content policy allows, so set a class.
- **Languages.** Put texts in `app/words/en.json`, `app/words/mr.json` and so on, with the same names in each: `{ "hello": "Hello, {who}", "items": { "one": "{n} item", "other": "{n} items" }, "due": "Due {day:date}", "total": "{sum:number} in all" }`. `platelix check` makes `words.blood` from them; do not edit it. It says what is missing, unused or misspelt, and which plural forms a language needs.

```blood
// in State: lang: platelix.Signal<words.Lang>       in init: cx.signal(words.lang_pick(cx.input())), with { data: navigator.languages.join() } given to mount
v.language { s, r => words.lang_tag(r.get(s.lang)) }                                   // first in v.main
v.each({ s, r => [words.lang_key(r.get(s.lang))] }) { v, key => page(mut v, words.lang_at(key)) }   // builds the page again in the new language
v.text(words.hello(lang, "Asha"))   words.items(lang, 3)   words.format_number(lang, 123450)   words.format_date(lang, platelix.date_of("2026-12-28") ?? today)
```

  State that is compared, such as the open tab, must not be a translated text. In CSS use `margin-inline-start` and `text-align: start`, not left and right.
- **Motion.** `v.animate()` on the outermost element of a row or a `when` fades it in and out. `v.animate_moves()` on the parent of an `each` slides its rows. Dialogs and toasts do this already. Tests take a part that is leaving as gone.
- **Lists from a server, a page at a time.** `more: platelix.More` (`cx.more("posts", address)`), after the list `v.load_more({ s, r => r.more(s.more) }, { s, cx => cx.load_more(mut s.more) })`, and in `v.on_reply("posts")` first `cx.loaded(mut s.more) { move text => ... }`, then `cx.next_page(mut s.more, address)` if there is more. New search: `cx.start_over`. In a test `p.scroll_to_end()`.
- **Data that others change too:** `v.keep_fresh(60) { s, cx => cx.freshen(mut s.items) }` beside `on_data`. In a test `p.pass_time(60)`.
- **The next page's data before the click:** on the link, `v.before_click { s, soon => soon.want(s.items, "/api/items/3") }` with the same cache and address as the page's own `cx.want`, which stays; `soon.fetch(url)` for a `cx.fetch`. The server is asked once. In a test `p.point_at("Tea")`, then `p.early()`.
- **Pictures:** `v.photo(platelix.Photo.new("/tea.jpg", "A cup of tea", 1200, 800)) { _ => {} }`; `.at_once()` for one at the top, `.smaller([480, 960], "100vw")` for copies that the build makes.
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
- **Drawing.** `v.canvas("What it shows", 320.0, 100.0, { s, r, p => p.fill_style("red"); p.fill_rect(0.0, 0.0, r.get(s.wide), 20.0) }) { v => v.attr("class", "chart") }`. The numbers are the units you draw in; CSS sets the size. The calls are the canvas's own in snake_case, and `p.with { p => ... }` saves and restores. In the last closure `v.on_frame({ s, r => playing }) { s, cx => cx.frame() ... }` runs before each frame, and `v.on_point { s, cx => cx.point() ... }` hears the pointer; offer buttons too. `v.scene(label, w, h, make, draw) { ... }` is the same for WebGL 2. In `start.js`: `import { drawing } from "/platelix-draw.js"` and `widgets: { ...drawing }`.
- **Sound.** `cx.sounds()` in `init`, `v.sounds({ s, r => r.sounds(s.sounds) }) { s, cx => cx.sounded(mut s.sounds) }` once in `v.main`, then `cx.play(mut s.sounds, platelix.Sound.tone(440.0, 200))` or `Sound.file("/hit.mp3")`. In `start.js`: `import { sound } from "/platelix-sound.js"` and `widgets: { ...sound }`.
- **Sound from code.** Samples made while they play: a second package in `sound/` with `init(rate)`, `hear(mut s, what, values)` and `fill(mut s, mut left, mut right)`, and the `exports.blood` of `examples/synth_sound`. Add `"sound"` to `workspace.blood`; `dev` and `build` make `/sound.wasm`. In a handler: `cx.start_instrument(mut s.sounds, "synth", "/sound.wasm")`, then `cx.tell_instrument(mut s.sounds, "synth", "press", [440.0])` and `cx.stop_sound`. No texts or lists in `fill`. `v.on_trouble` around `v.sounds` hears why it cannot play.
- **Pointers, keys and sizes.** `v.on_drag { s, cx => let at = cx.pointer() ... }` with `at.phase` `.Start`, `.Move`, `.End` or `.Cancel`, `at.dx`, `at.dy` and `at.over`, the name of the `v.drop_zone("Done")` under it; also `v.on_hover`, `v.on_wheel` (`cx.wheel()`), `v.on_key` (`cx.key()`), `v.shortcut("Mod+K")`, `v.on_seen` (`cx.seen()`), `v.on_size` (`cx.rect()`), `v.on_scroll` (`cx.scrolled_to()`) and `v.on_drop_files` (`cx.files()`). Give the keyboard another way to do what dragging does. To place something, `v.css_var("--x") { s, r => "${r.get(s.x)}px" }` and `translate: var(--x)` in CSS.
- **Keys that are held, the window, the page.** `v.on_held_keys("ArrowLeft Space") { s, cx => … cx.held("Space") }` for games, `v.on_window_focus` with `cx.matches()`, `v.on_page_scroll` with `cx.scrolled_to()`, and `cx.mark_page("data-theme", "dark")` for CSS. In a test: `p.hold_keys("Space")`, `p.focus_window(false)`, `p.scroll_page(300)`.
- **An event kept from the browser or from what is around.** `v.prevent_default("contextmenu")` and `v.stop_propagation("click")`, beside the handler, for this element and what is in it. Forms and `v.link` need neither. For keys: `v.attr("data-keys", "ArrowUp ArrowDown")`. In a test, `p.event("Tea", "contextmenu", "")`.
- **Frames.** `v.on_frame({ s, r => r.get(s.playing) }) { s, cx => let took = cx.frame() ... }` on any element runs before each picture while the first closure holds and it is in view; `took` is in seconds.
- **The screen.** `screen: platelix.Screen` made with `cx.screen()`, `v.follow_screen { s, cx => cx.screened(mut s.screen) }` in `v.main`, then `r.screen(s.screen).dark`, `.still`, `.touch`, `.width`. Prefer media queries in CSS.
- **Small things that open.** `v.popover("filters", "Filters") { v => ... }` makes the button too; `cx.hide_popover("filters")`. `v.disclosure("More") { v => ... }`.
- **Asking the browser.** `cx.scroll_to(id)`, `cx.select_text(id)`, `cx.broadcast(topic, text)` with `v.on_broadcast(topic)`; and answered in `v.on_reply(tag)`: `cx.measure(tag, id)`, `cx.share(tag, title, text, url)`, `cx.fullscreen(tag, id)`.
- **HTML from text.** `v.trusted_html("div") { s, r => platelix.clean_html(r.get(s.comment)) }` for HTML that a person wrote. `platelix.trust_html_dangerously` takes it as it is: only for HTML that your own build or server made, never for text from a person, a request or another site. `platelix check --json` lists every use of it.
- **The browser.** `cx.header("Authorization", "Bearer $token")` for all later requests to your own server, and `cx.request_with("save", "PUT", url, json, [("If-Match", version)])` for one alone; `v.on_saved("key") { s, cx => ... cx.saved() ?? "" ... }` with `cx.save` and `cx.forget`; `cx.choose_theme("dark")`, "light" or "" for the system's, which is remembered as `platelix-theme`; `cx.copy_text("tag", text)`, answered in `on_reply` with `cx.ok()`.
- **Offline.** `import { offline } from "/offline.js"` in `start.js` and give `mount` the option `offline`; `platelix build` does the rest. In State `out: platelix.Outbox` (`cx.outbox()`), and `cx.offline_cache("items")` in place of `cx.cache`. At the top of `v.main`: `v.on_outbox { s, cx => cx.outbox_news(mut s.out); cx.resume(mut s.items, changed) }`. Then `cx.attempt` waits for a connection by itself. New ids: `cx.new_id(mut s.out)`. Show `r.online(s.out)` and `r.unsent(s.out)`. On sign-out `cx.clear_offline()`. A change may arrive twice with the same `Idempotency-Key`, so the server must allow for that. In a test: `p.go_offline()`, `p.go_online()`, `p.reopen(init)`.
- **WebSockets.** `cx.connect("chat", "/api/chat")`, `cx.send("chat", text)`, and in `v.on_reply("chat")` a `match cx.socket() { .Open => ..., .Message(text) => ..., .Closed => ..., .Unsent(text) => ... }`. It reconnects by itself.
- **Failures.** `v.guard("Try again", { s, r => message or "" }, { s, cx => try again }) { v => part }` for those you know of. `v.on_crash { s, cx => ... }` runs after any other: the event was undone, so only say so.
- **Unsaved work.** `v.unsaved("Leave without saving?", "Stay", "Leave") { s, r => r.changed(s.name) }` inside the page. After a save, `cx.reset(mut s.name, text)` before `cx.go`.
- **Show at once, undo if refused.** `cx.attempt(mut s.items, address, method, url, body, changed)`, and `v.on_attempt("items") { s, cx => let _ = cx.attempted(mut s.items, changed) }` beside `on_data`. `changed` is `fn(mut all: Vec<Item>, sent: platelix.Request)`.
- **Islands.** Small apps on a `site.plain_page`: `v.island("cart", .Seen, cart_init, cart) { s, r => text for its cx.input() }`, each also named in `pub fn islands(mut all: platelix.Islands) { all.add("cart", cart_init, cart) }`; `app/exports.blood` changes too, see the guide. Starts: `.Load`, `.Idle`, `.Seen`, `.Touch`, `.Called`, `.Media("(min-width: 60rem)")`. `cx.tell("cart", text)` and `v.on_told { s, cx => cx.input() }`. On plain pages with no app: `v.plain_tabs`, `v.copy_button`, `v.theme_button`.
- **On a server**, `platelix.render_page` gives the HTML and the addresses the app is waiting for. Send the page at once, then a `platelix.answer_script` for each. The app itself does not change.
- **Static pages.** `pub fn site(content: str) -> platelix.Site` beside `init`: `let site = platelix.Site.new("https://example.org")`, `site.page("/notes/tea", json)` for each page, `site.plain_page("/about", "")` for one without any script. `init` reads both with `let start = cx.start()`: `start.address`, `start.data`. `content` is `app/content.json`. Link between them with `v.a`. `platelix build` writes the HTML.
- **A form that works without JavaScript** has `method`, `action` and a `name` on each input, and `init` uses `cx.field_from(cx.start(), "email")` and `cx.form_from`. The server uses `platelix.same_origin`, `platelix.read_form` and `platelix.Visit`; copy `examples/signup_server`.
- **The whole app on the server**, one for each visitor, so that its code and keys never reach the browser: copy `examples/live_server`. `live(module, { data, who, answer })` from `platelix-server.js`, and `mount(element, live())` with `platelix-live.js` in the page. `guests.tell("topic", text)` runs `v.on_server("topic") { s, cx => ... }`. A browser can send any event for what is on the page, so check in the handler or in `answer`.
- **Server functions.** In a package that both sides use: `pub fn add() -> platelix.ServerFn<NewTask, Task> { .Change("add") }`, or `.Read("mine")` for one that changes nothing; the structs have `@derive(std.Json)`. In the page: `cx.call(tasks_api.add(), given)` or `cx.submit_call(mut s.form, tasks_api.add(), given)`, and `v.on_called(tasks_api.add()) { s, cx, move got => match move got { .Done(task) => ..., .Refused(no) => cx.fault(mut s.title, no.about("title")), .Failed => ... } }`. In `server/`: `let c = req.calls(10_000)`, `c.on(tasks_api.add()) { given => add(req, given) }`, `c.answer()`, where `add` returns `platelix.Outcome.done(task)` or `.refuse(platelix.Refusal.new("").on_field("title", "Taken."))`. Find who is asking from the request's cookie in every function, never from `given`. The app must not depend on `server/`. In a test: `p.serve(mut cookie, tasks_server.handle) { r => db.reply(r) }`. Copy `examples/tasks`, `tasks_api` and `tasks_server`.
- **Kept answers (caching).** Only for what is the same for everyone, and only if asked for: `req.kept("front", platelix.Keep.seconds(60)) { r => front(mut r) }` for a page, `c.keep(market.prices(), platelix.Keep.seconds(60)) { given, r => ... }` for a `.Read`. The closure cannot use `req` or anything around it, and reading a cookie in it is an error. Check who may see it before. Each name stands in one place. For a language: `.per(language(req))`. What changes the data says `platelix.Outcome.done(x).changed("prices")`. In a test: `platelix.TestSite.open(handle)`, `site.get("/", "session=ann") { ask => db.reply(ask) }`, `site.made()`, `site.pass(61)`. Copy `examples/market` and `market_server`.
- **A Cloudflare Worker**: `pub fn handle(req: platelix.WebRequest) -> platelix.WebAnswer`, with `WebAnswer.page`, `html`, `json`, `file`, `redirect`, `proxy`, and `ask` or `.then` to be called again with `req.step`. Copy `examples/worker`.
- **Search and link previews.** Beside `v.title`: `v.preview { s, r => platelix.Preview { title: …, description: …, address: "https://…", image: "https://…", image_alt: … } }`, or one tag with `v.meta("robots") { … }`. Facts for search engines: `v.structured_data("tea") { s, r => platelix.facts("Product").with("name", …).with_part("offers", platelix.facts("Offer").with_number("price", 4.5)).json() }`. Also `v.preload("photo", "image") { … }`, `v.alternate("hi") { … }` and `v.head_link("report", "rel=stylesheet") { … }`. `""` takes any of them away.
- **Online.** `platelix deploy cloudflare` (or `netlify`, `vercel`, `github`) builds and puts the app online with the host's own tool; `--dry-run` only gets `dist/` ready and says what would run. `dist/` goes on any static host as it is, with `_headers` for Netlify and Cloudflare. Another site that the app loads from must be named in `public/index.html`: `<meta name="platelix-allow" content="https://api.example.com">`. For a site in a folder: `platelix build --base /shop/`, also for `dev`. The code stays as it is: `/` is where the app begins, in links, requests and tests. A large app comes in two files by itself, `app.wasm` for the first page and `app-rest.wasm` right after it; there is nothing to do for this, and `platelix build --whole` keeps one file.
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
