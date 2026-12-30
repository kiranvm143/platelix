# Release notes

## Unreleased

- **Platelix in VS Code.** [An extension](editors/vscode) runs `platelix check` when you save and shows what it finds as problems, puts the `// platelix:` comment a finding asks for on the line above with one click, puts the commands in the Command Palette and adds snippets for the usual parts. Deploy opens a fresh terminal in the chosen project folder. See [In your editor](docs/guide.md#in-your-editor).
- **Online in one command.** `platelix deploy netlify` builds the app and puts it online, and so do `cloudflare`, `vercel` and `github`. Platelix adds what each host needs, such as the headers for Vercel or the `gh-pages` branch for GitHub Pages, and then runs the host's own tool, which does the signing in. Next time `platelix deploy` alone is enough. `--dry-run` says what would run. For GitHub Pages, it keeps credentials in the Git origin URL out of the preview. See [Putting it online](docs/guide.md#putting-it-online).
- **Coming from Blood Web.** [A new page](docs/from-blood-web.md) shows what each part of a Blood Web app becomes in Platelix, the same counter and to-do list in both, and the steps to move an app across. Its examples are compiled and tested, in `examples/switching`.

## 0.24.0

Answers kept on the server, pages that are ready before the click, and a fuller component kit. Platelix is now on npm: `npm install -g platelix`.

### Answers kept on the server

**A server can keep an answer for everyone.** When many people ask for the same page or the same server function, it is made once and sent to all of them for as long as you say: `req.kept("front", platelix.Keep.seconds(60)) { r => ... }`, or `c.keep(...)` in place of `c.on(...)`. [Keeping an answer for everyone](docs/guide.md#keeping-an-answer-for-everyone) has the rest.

- **Nothing is kept unless the code says so,** and nobody gets what belongs to another person. What makes the answer cannot see who is asking: the compiler refuses it, and reading or setting a cookie there is an error that says what to do.
- It can send the old answer while a new one is made, keep one for each language, and drop what a change has made old, with `.changed("prices")`.
- It works in Node, under `platelix dev` and in Cloudflare's own runtime. It has not run on Cloudflare itself.
- `platelix.TestSite` is new: several people ask your server in a test, and you can let time go by.

### Pages and requests

- **The next page's data is there when it opens.** `v.before_click { s, soon => soon.want(s.items, "/api/items/3") }` on a link fetches what its page will need when the pointer rests on it, a finger comes down or the cursor arrives. The page takes that answer, so the server is asked once. Nothing is fetched for people who save data. [How it works](docs/guide.md#the-next-page-at-once).
- **Headers for one request:** `cx.request_with("save", "PUT", url, json, [("If-Match", version)])`.
- **Light or dark without a flash.** `cx.choose_theme("dark")` changes the colours and remembers it, and `platelix build` adds a short script that sets it before the page is drawn, also for `v.theme_button`. [Light or dark](docs/guide.md#light-or-dark).
- For tests: `p.point_at("Tea")` and `p.early()`. New example: `teas`.

### Component kit

**More than twenty new parts in the component kit**, by category in [the guide](docs/guide.md#ready-made-components), and `examples/gallery` shows each one with its code.

- **Fields:** checkbox, switch, segments, slider, number, chips and files to drop.
- **Over the page:** a drawer from the side, a question before something that cannot be undone, tooltips, and lines where opening one closes the others.
- **Finding the way:** pages of a list, steps, a path, and a list of pages beside the page.
- **Telling and showing:** progress, spinner, skeleton, alerts, badges, empty states, cards, avatars, facts and slides.
- In tests, a switch is found and pressed like a checkbox.

### When you upgrade

- A test that writes out a whole `platelix.WebRequest { ... }` no longer compiles. Use `platelix.TestSite` in its place.
- `platelix upgrade` brings the new `public/kit.css`, which is 2.6 KB larger with gzip. All new classes begin with `kit-`. Radio buttons look tidier in new projects; to have that too, copy the rules for `fieldset` and `legend` from `css/start.css`.
- An app grows by about 0.6 KB with gzip.

Tested in Chromium. The new parts have not been tried in Firefox, in Safari or on a real phone.

## 0.23.2

**Better in Safari and on phones.** Tried in WebKit, the engine of Safari, on Linux. Safari itself and real phones still wait to be tried.

- **Pages that a server sends in parts** answer to a press at once in Safari. Before, the app started only when the last part was there.
- **Apps that work offline** take a new version when the page is loaded again. In Safari they could stay on the old one until every tab was closed.
- **WebGL scenes** come back when Safari takes their graphics away, which it does once 16 have been on the page, also if most of them are gone.
- **Signing in under `platelix dev`** works in Safari, which refuses cookies marked `Secure` from an address without https.
- **Menus and the date picker** close when their button is pressed a second time in Safari.
- **For a finger**: everything to press in the ready-made components is at least 44 pixels tall, and fields have text of at least 16 pixels, as an iPhone zooms into the page for anything smaller. Messages at the bottom keep clear of the line at the bottom of an iPhone.

**When you upgrade**: run `platelix upgrade`. The change to fields in your own `public/style.css` comes only with new projects: copy the part `@media (pointer: coarse)` from `css/start.css` if you want it.

## 0.23.1

- **The same app always builds the same files.** For large apps, which load in two parts, `platelix build` could choose slightly different parts each time. The app worked either way, but an offline app could tell people that a new version was there when nothing had changed. The choice no longer depends on chance, on the clock or on how busy your computer is.
- The page about [working with an AI agent](docs/agents.md) is new: how to start, what your agent can check by itself, and how to look over its work.

## 0.23.0

Large apps open sooner, and the last larger gaps are closed: search details, events and live sound.

**Large apps show their first page sooner.** `platelix build` runs the first pages of your app, sees which code they use, and puts the rest in a second file. The browser shows the page with the first file and brings the other one right after it. You do not have to change anything.

- A press that needs the second file before it is there waits, and then happens. A file that does not arrive is asked for again.
- It is done only where it helps: when the first page then waits for at least 15 KB less. Small apps stay in one file, and `platelix build --whole` keeps any app in one.
- On a slow phone connection, the first page of our `kit`, `tasks` and `office` examples was there 12 to 16% sooner, and on a very slow one 16 to 23%. On a good connection you will hardly see it, and the app in full arrives a little later than before.
- Apps with islands stay in one file, and so does `platelix dev`.
- `app.wasm` gets 2 to 3% smaller for every app, as the build now writes the numbers in it as short as they can be. `platelix.js` grew by 0.8 KB for the second file, so a small app weighs the same as before.
- An app that fails while it hands over a change to the page now goes back to before the event, as with any other failure.

To get this, run `platelix upgrade`: it needs the new `platelix.js`.

### Search details, events and sound

- **Search engines and shared links.** `v.preview` writes the text, address and picture that a shared link shows. `v.structured_data` states facts, such as a price or a date, in the form that search engines read. `v.preload`, `v.alternate` and `v.head_link` cover the rest of the page's head: a file fetched early, the same page in another language, a style sheet that only one page needs. All work in the browser, on a server and in the pages that `platelix build` writes.
- **Events.** `v.prevent_default("contextmenu")` keeps the browser from doing its own thing, so you can show a menu of your own. `v.stop_propagation("click")` lets a button sit on a card that can be pressed as a whole.
- **Sound from your own code.** An instrument or an engine can make its samples in Blood while it plays. It runs beside the page, so a busy page does not make it stutter. Put it in a `sound/` folder and `platelix build` does the rest. `examples/synth` is a small keyboard.
- **For games and small needs.** `v.on_held_keys` knows which keys are down, `v.on_window_focus` when the person has left, `v.on_page_scroll` how far the page is scrolled. `cx.mark_page` writes an attribute that a style sheet can read.
- **Sites** get a `robots.txt` that names the sitemap, unless `public/` has one.

**When you upgrade**: nothing to change. Copy the new `platelix.js`, `platelix-browser.js` and `platelix-sound.js` with the package, or run `platelix upgrade`. A project that has a folder called `sound/` with a `package.blood` of its own will now have it built to `/sound.wasm`.

Tested on Linux with Chromium. Sound from your own code has not been tried in Firefox or Safari.

## 0.22.1

Small things that stood in the way of newcomers. We had three apps made by AI agents that had never seen Platelix, and put right what they ran into.

- A new project no longer has a style that `platelix check` complains about once you replace the starter app.
- `platelix dev` lets a style pass that you do not use yet. `check` and `build` still name it.
- `platelix look` tells you when two words run together because there is no space between two elements. New projects have looks that keep them apart in lists.
- `PLATELIX.md` says how to count letters, in any language, and how to read a number that a person typed.

## 0.22.0

Data that stays fresh, lists that load as you scroll, and pictures that load quickly.

- **Data that stays fresh.** `v.keep_fresh(60)` asks again for what the page shows when it is older than a minute, when the person comes back to the tab, and when the connection returns. What is on the page stays until the new answer is there. Nothing is asked while nobody looks, and answers that are no longer needed are let go.
- **Lists that load as you scroll.** `v.load_more` asks for the next page when the person gets near the end, by page number or by a marker from the server. It has a button for the keyboard, says when a page failed and tries again, and says when that was all. It works with long lists too.
- **Pictures that do not make the page jump.** `v.photo` keeps their room and loads them when they are needed. With `.smaller([480, 960], "100vw")`, `platelix build` makes smaller copies for phones, if ImageMagick is there or on a Mac.
- **Fonts load sooner.** The build has pages ask at once for the fonts in `public/style.css`, and reminds you of `font-display: swap`.
- `platelix look` tells you when a picture is far larger than it is shown.
- For tests: `p.pass_time(60)`, `p.reconnect(60)` and `p.scroll_to_end()`. New example: `feed`.

**Put right**: `platelix test` beside `platelix dev` could still stop with "superseded by a newer owner". The command now waits for the other one and tries again.

Nothing changes in an app until it uses these. Tested in Chromium. Making copies was tried with ImageMagick on Linux, not on a Mac or Windows.

## 0.21.0

Apps look good from the start, and start with one command.

- **Good looks without writing styles.** A new project comes with a style sheet for plain elements: headings, links, forms, fields, buttons, lists, tables and dialogs, in light and dark and on a phone. Its colours are at the top of `public/style.css`, and the ready-made components follow them. Your own rules always win.
- **One command to install**: `npm install -g github:kiranvm143/platelix`, then `platelix new my_app`.
- **The guide in plainer words**, in the order that people need it.

**When you upgrade**: a project that you have keeps its own `public/style.css`. To use the new one, copy `css/start.css` from this repository.

## 0.20.0

Tools for agents, and every page on one sheet.

Your agent can now see and use what it makes, and you can see every page at once.

- **`platelix look`** makes one sheet with every page of your app: while it loads, with nothing in it, when the server fails, with very long words, on a phone, in the dark and from right to left. What looks wrong is named under the picture, with the line of your code. No server is asked: Platelix makes the answers from your tests and your types.
- **`platelix see` and `platelix do`** let an agent use the running app: read the page as text or as a picture, press, type and go to an address. `platelix why` says what changed and why. It has a page of its own, so your tab is left alone.
- **`platelix mcp`** gives the same to agents that take tools that way, with `check`, `test` and `review`. Eight tools in all.
- **`platelix upgrade`** brings a project to a newer Platelix, runs your tests, and puts everything back if they fail. It stops if the copy in your project was edited.

Pictures and `see` need Chrome, Edge or Chromium on your computer. Nothing is downloaded. Without one, `platelix look` shows the pages live in your own browser.

**When you upgrade**: a project now has `vendor/platelix/platelix.json`, which says how its copy of Platelix came. For a project from before this version, run `platelix upgrade` from a clone of Platelix that has its tags.

**Put right**: `platelix test` beside a running `platelix dev` could stop with "superseded by a newer owner". It now tries again.

Built apps are the same as before. Tested on Linux with Chromium; finding a browser on macOS and Windows has not been tried.

## 0.19.0

A bug becomes a test, a change fits on one page, and Platelix works in more browsers.

**When your app fails, Platelix writes the test for it.** Use the app while `platelix dev` runs. If something you do makes it fail, the page tells you what went wrong and in which line, and hands you a test that does the same again. It fails until the bug is fixed, and passes from then on.

- **Copy as a test** on the page, or `platelix bug --save` in a terminal.
- The test uses the names you see on the page, and has only the steps that are needed.
- Nothing leaves your computer, and a password is never written down.

**Also new**

- **Links to pages that are not there are found before you publish.** `platelix check` names the line and suggests the right address.
- **Failures say why** in the browser console, such as "division by zero", also in a built app.
- **Pages start sooner**: the app is made ready while it is still downloading, if the server sends it as `application/wasm`.
- **Early presses are kept.** On a page from a server, a button that is pressed while the app is still downloading does its work once the app is there.
- For tests: `p.fill_in("Tea", "Amount", "3")` for one of several fields with the same label, and `p.focus("Email")`.

**When you upgrade**: `platelix check` may now stop at a link that it did not look at before. If the address is right, put `// platelix: link` on the line above.

Apps are the same size as before; `platelix.js` is 0.4 KB larger with gzip. A press before `platelix.js` itself has arrived is still lost. A bug in a small app on a plain page is not written as a test yet. 

### Looking at a change, and at what happened

Tools for the person who looks over what an agent has made.

- **`platelix review`** says what a change adds that you should look at, on one short page, with the most important things first: server functions that anyone can call, other sites, HTML that is not cleaned, new JavaScript and packages, tests that were removed or check less, what is kept in the browser, pages, images and fields without a name, and the size before and after. Each has its file and line. `--html` makes a page to open, `--json` is for tools. It also says what it did not look at, and never says that a change is safe.
- **Go back in time.** In the inspector of `platelix dev`, move a slider through everything that happened and see the page as it was. **Go on from here** continues from an earlier step, without asking a server anything again.
- **From the page to the code.** Pick an element on the page and see the file and line it comes from. **Copy for my agent** copies the place, the code and what you want changed.

Nothing of this is in what `platelix build` writes: a built app is the same to the byte with and without it.

Tested in Chromium. `platelix review` needs Git. It reads the code and does not run it, so it can miss things and can be wrong.

### More browsers

- The browser tests now also run in Firefox and in WebKit, the engine of Safari, and every example is tried on a small phone's screen.
- Found that way: buttons that were hard to read in the dark, and a file field that was wider than a phone, both in the examples.

## 0.18.0

Builds that are ready for any web host, and a first lesson.

- **[Your first app](docs/start.md)** takes a new person from nothing to a tested app in about ten minutes.

**What `platelix build` writes can go on any static host as it is.**

- **Names that change with the contents.** `app.wasm`, `app.css` and the framework's scripts are written as `app.4f3a9c1b2d.wasm` and so on, and every page and script that names them is changed to match. A browser never mixes two releases. A tab that is older than the release offers to load the page again when it needs a file that is gone. `--plain-names` leaves the names alone, for a server of your own that writes them into its pages.
- **`dist/_headers`** for Netlify and Cloudflare: a content policy, long caching for files with a hash, none for pages. Other sites that the app loads from are named with `<meta name="platelix-allow" content="https://api.example.com">`, and the build says so when it finds one that is missing.
- **A site in a folder**: `platelix build --base /shop/`, and `platelix dev --base /shop/`. The app does not know of it: links, requests, styles, static pages, the sitemap, offline use and server functions all follow, and tests stay as they are.
- **What it weighs.** The build ends with every file, plain and with gzip, and what the front page loads before it runs. `--most 60kb` fails the build when that is more.
- The guide has a section on putting an app online, also with nginx and GitHub Pages.

**When you upgrade**: if a script or server outside the project looks for `dist/app.wasm` or `dist/platelix.js`, build with `--plain-names`.

`platelix.js` is 0.3 KB larger with gzip. The WebAssembly is the same.

Tested in Chromium with a server that follows `_headers` as Cloudflare does. Not tried on Netlify, Cloudflare, GitHub Pages or nginx themselves. An app that runs on the server (`live`) cannot be in a folder yet.

## 0.17.0

Server functions.

**A page can call a function on the server, with its types checked on both sides when they are built.** You write no address, no JSON and no status code.

- `platelix.ServerFn<Q, A>` is `.Read("name")` or `.Change("name")`, written once in a package that both sides use. In a page `cx.call`, `cx.submit_call` for a form, and `v.on_called`, which gets `.Done`, `.Refused` or `.Failed`. On the server `req.calls(most)`, `c.on(f) { given => ... }` and `c.answer()`, with `platelix.Outcome.done`, `.refuse`, `.fail` and `.ask`.
- A `Refusal` has a message, and one for each field, to show beside it.
- A change is a POST that is taken only from this site's own pages, and is never repeated by itself. A read is a GET and works with `cx.cache` through `.at(given)` and `.decode(text)`. Nothing is cached unless the app says so.
- Forms work before JavaScript has arrived: `req.form_call`.
- `platelix dev` runs `server/` too, `platelix build` writes it to `dist-server/`, and `platelix check` refuses an app that depends on it (`platelix_server_in_app`).
- In a test, `p.serve(mut cookie, server.handle) { r => db.reply(r) }` puts the page and the real server together.
- `worker(module, { services: ["STORE"] })`: a handler can ask `service://STORE/path`, a service binding on Cloudflare or an object with `fetch` elsewhere.
- New examples: `tasks`, `tasks_api` and `tasks_server`.

Apps that do not use it are the same to the byte: `todo`, `kit`, `signup` and `platelix.js` were compared with 0.16.0.

Tested in Chromium and Node, there also with 66 requests that no page of the site would send. A few calls were tried by hand in workerd, the program that Cloudflare runs. Not tried on Cloudflare itself. There is no limit on how often a function is called.

## 0.16.0

Small apps on a plain page, whole apps on your server, and Cloudflare Workers.

- **Apps that run on the server.** The same app can run on your server, once for each visitor. The browser gets the HTML, `platelix.js` and what changes, and never the app itself. Events run in order and once, typing is never undone by a late answer, and a page whose connection was lost comes back to the same state within a minute, or starts again and says so. There are limits on size, rate, idle time, memory and visitors, connections from other sites are refused, and an event for something that is not on the page runs nothing. `v.on_server` hears from the server. New: `platelix-live.js` for the page (2.9 KB gzipped) and `platelix-server.js` for Node 22 or later, without packages. `examples/live_server`.
- **Cloudflare Workers.** `fn handle(req: platelix.WebRequest) -> platelix.WebAnswer` answers pages, forms, files and JSON, asks other servers, and sends parts later. `examples/worker` has the few lines of JavaScript and the `wrangler.toml`. It passes its tests in workerd, the program that Cloudflare runs, and has not run on Cloudflare itself.

- An app on the server lives in one process. When that stops, its pages start again.
- Every event travels to the server and back.
- A browser can send any event for what is on the page, so check what matters on the server.

**Islands**

- **Small apps on a plain page.** `v.island("cart", .Seen, cart_init, cart) { s, r => ... }` in a `site.plain_page`, or in a page from your own server. The page is HTML, and the browser loads WebAssembly only when an island is wanted. A page where none is loads a script of 1.5 KB and nothing else.
- **You choose when each starts**: with the page, when the browser is idle, when it comes into view, on a media query, at the first press or key, or when another island sends it something. A press that comes before it runs is not lost.
- **`cx.tell` and `v.on_told`** send text from one island to another, and to and from scripts on the page.
- One that fails leaves the others working.
- All islands of an app are one file, since most of a small app is the framework: three are 42 KB with gzip, and would be 92 KB as three files.
- `platelix check` names an island that the browser could not find, and `platelix build` stops at one on a page that runs as a whole.
- `examples/islands` is a tea shop with three.

**Without any WebAssembly**

- **`v.plain_tabs`, `v.copy_button` and `v.theme_button`** work on plain pages with a script of 1 KB, added only where one of them is used.

**On Windows**

- `scripts/build-windows.ps1` builds and checks everything. Nobody has run it on Windows yet, so please tell us what happens.
- `platelix check` reads Blood's messages with Windows line ends and drives, shows paths with `/`, and joins style sheets in the same order as elsewhere.

Not done: islands in the inspector, a title or an address of their own, and islands inside a page that runs as a whole. Tried in Chromium only.

**Also**

- `platelix --version`, and what npm needs to carry Platelix.
- The home page is now made with Platelix. `site/page` is a complete example of a page in Blood.

Fixed: the README and the guide for agents denied things that 0.15 has, such as static sites and a way to insert HTML.

Changed: `ServerPage` has two new fields, `islands` and `helpers`. Dialogs have other ids.

## 0.15.0

Five large pieces at once: offline use, a date picker with a tree and a grid, static sites, graphics and sound, and all that a pointer can do.

**Offline**

- **Apps work without a connection.** Give `mount` the option `offline` and `platelix build` adds a service worker and a manifest, so the app opens offline and can be installed.
- **`cx.offline_cache`** keeps the last answers, and `cx.attempt` on it keeps changes, also after the page is closed. They are sent in order, by one tab, when the connection is back. `cx.outbox` says how many wait and why. `cx.request_later` is for other requests.
- **A change whose answer was lost is sent again** with the same `Idempotency-Key`. The server must allow for that.
- **An update is whole or not at all.** Every file is compared with the one that was built, and a page never gets files of two versions.
- **`cx.clear_offline` and `cx.offline_owner`** are for signing out and shared computers. Request headers are never kept.
- In tests, `p.go_offline`, `p.go_online`, `p.reopen` and `p.unsent`.
- `examples/offline` is a to-do list that works without a connection.

Not done: merging changes by two people, sending while the app is closed, notifications, encryption of what is kept. Tried in Chromium only; not on a phone, in Safari or in Firefox.

**Components**

- **`v.date_picker`**: a field to type a date in, and a calendar for the arrow keys, Page Up and Page Down, with a first and a last day.
- **`v.tree`**: entries inside entries, which may load when they are opened.
- **`v.grid`** and **`v.grid_cell`**: a table where the arrow keys go from cell to cell and Enter changes one. It works with `v.long_rows` and `v.sort_heading`.
- All three work from right to left and in any language. `words.lang_calendar` has the names of months and days, the first day of the week and how a date is typed, compared with `Intl` for 38 languages.
- `platelix.days_after`, `platelix.weekday` and `platelix.date_text` reckon with dates.
- `examples/office` uses them in English and Arabic. The Arabic has not been checked by a native speaker, and none of it has been tried with a screen reader.

**Static sites**

- **`platelix build` writes pages as HTML** for the addresses that the app names in `site`, each with its own data, title, description, language and direction, and a `sitemap.xml`. The browser takes each page over as it stands.
- **`site.plain_page`** is a page with no script and no WebAssembly at all.
- The build refuses an address that would leave `dist/`, share a file with another or write over a file of `public/`. `platelix dev` shows the same pages.
- `examples/site` is a complete one.

**Forms without JavaScript**

- **A form with a `method`, an `action` and names works before the app arrives, or without it.** On the server, `platelix.Visit` fills in and submits the app's own form, so its checks are used as they are, and gives the page to send back with what was typed and what was wrong. Passwords are never sent back.
- **`platelix.read_form`** reads a posted form with limits, and **`platelix.same_origin`** tells a post from this site from one of another.
- `examples/signup_server` answers such posts for `examples/signup`.

Tested in Chromium with JavaScript off and on (`tests/static.mjs`). The 26 attacks of `tests/security.mjs` are now also tried on built pages and on forms that come back.

**Graphics and sound**, none of which is in an app that does not use it

- **`v.canvas`** draws from Blood: shapes, paths, text, images, gradients, shadows, pixels and layers. It is drawn again only when a value it read changes, is sharp on every screen, and has to say in words what it shows.
- **`v.scene`** does the same with WebGL 2: shaders, buffers, textures, drawing to a texture and many copies at once. What has not changed is not sent again. If the browser drops the graphics, all of it is made again. A mistake in a shader is reported with its line.
- **`v.on_point`** hears fingers, pens and the mouse, and **`v.on_still`** says that a person wants less motion.
- **`v.sounds` and `cx.play`** play files, tones, noise and sounds made from numbers, with volume, speed, side, repeat and exact waits.
- `platelix.Page` shows what was drawn and played as text, and `tests/draw.mjs` checks every command by its pixels, and sounds at the loudspeaker.
- `examples/draw` has a game, a chart, a turning cube and sounds.

**Pointers, keys and sizes**, in a file of 4 KB that only apps which use it load

- `v.on_drag` with `v.drop_zone`, `v.on_hover`, `v.on_wheel`, `v.on_key`, `v.shortcut` and `v.on_drop_files`, for mouse, pen, finger and keyboard.
- `v.on_frame` runs before each frame while you want it and the element is in view.
- `v.on_seen`, `v.on_size`, `v.on_scroll` and `v.on_media`.
- `cx.screen` follows the window's size, dark mode, less motion and touch.
- `cx.scroll_to`, `cx.measure`, `cx.select_text`, `cx.share`, `cx.fullscreen`, `cx.await_fonts`, and `cx.broadcast` to the app's other tabs.
- `v.popover`, `v.disclosure`, and `v.css_var` to place things under a strict content policy.
- 52 more HTML and SVG elements by name.
- `platelix.Page` can do all of it in a test without a browser.

**HTML from text**

- `platelix.clean_html` keeps the plain formatting of HTML that someone else wrote and drops the rest.
- `platelix.trust_html_dangerously` takes HTML as it is. `platelix check --json` lists every use, under `trusted_html`.
- `tests/security.mjs` now runs 50 attacks, 24 of them new, in 200 pages.

New file: `platelix-browser.js` belongs beside `platelix.js`. `platelix new` and `platelix build` put it there; a project made earlier must copy it.

**Size**: the benchmark app is 37.9 KB gzipped, 0.3 KB more than before. Drawing, sound, offline use and the pointer code are files of their own, which only apps that use them load.

Fixed:

- `cx.focus` on a row of a long list, or any element on a page with one, now scrolls to it. The list used to scroll back.
- `p.leave` and moving the cursor in tests tell the new element that it has the cursor, also when none had it before.

Changed: `ServerPage` has a new field, `live`.

## 0.14.0

An app in several languages, checked when it is built.

- **`words/en.json`, `words/mr.json` and so on** hold the texts. Each becomes a function with checked values, such as `words.items(lang, 3)`. A text that is missing in one language, not used, or has a misspelt value or the wrong plural forms fails `platelix check`.
- **Plurals, numbers and dates** follow the language: "३ वस्तू", "१,२३,४५०", "5 يناير 2027". `tests/languages.mjs` compares 12,540 results in 38 languages with those of `Intl`, and they are the same. An app carries the rules of its own languages only.
- **`v.language`** sets the language of the page and which way it is written. In Arabic, Hebrew, Persian or Urdu the page turns round, and the arrow keys in tabs with it.
- **On a server**, `render_page` has `html_attrs` for the `<html>` tag, and `words.lang_pick` reads the `Accept-Language` header.
- `cx.toast_words` translates what the toasts say. All other words of the component kit were yours already.
- `examples/languages` is in English, Marathi and Arabic. The Marathi and Arabic texts have not been checked by native speakers yet.

Fixed:

- A text that was worked out, such as a translation, can now be the title of `v.dialog`, the path of `v.link` or the label of `v.tab_panel` and `v.scroll_area`. The compiler used to refuse some of these.

Changed: `ServerPage` has a new field, `html_attrs`.

Corrected: we said that Platelix is ahead of or level with Blood Web on all nine operations of the benchmark. Repeated runs show it about a tenth behind on replacing and clearing 1,000 rows. That was so in 0.13 too.

## 0.13.0

What an app needs in earnest: the browser and JavaScript libraries, failures that stay small, and a way to see why something ran.

**Connect**

- **`v.widget`** gives a JavaScript library, such as a chart or a map, an element of its own. It gets a text that follows signals, and `api.send` runs a handler in Blood. It may load late, moves with its row, and is taken down with its element.
- **`cx.header`** sends a header such as `Authorization` with every request to your own server, and never to another origin. `cx.header_for` names one that may have its own.
- **`v.on_saved`, `cx.save` and `cx.forget`** keep things in the browser and follow other tabs.
- **`cx.copy_text`** copies, and says whether it worked.
- **`cx.connect` and `cx.send`** use a WebSocket, which is opened again when it is lost.
- `platelix.Page` can test all of it without a browser.

**Resilience**

- **An app that fails goes on.** The event that failed is undone as a whole and the rest of the page keeps working. `v.on_crash` lets the app say so. In `tests/stress.mjs`, 804 events stop halfway with a real trap among 5,000 random changes, and the page matches the model after every one.
- **`v.guard`** shows a message and a button in place of a part that could not do its work.
- **`v.unsaved`** asks before the person leaves, also with Back. `r.changed` says whether a field was edited.
- **`cx.attempt`** shows a change at once and takes it back if the server refuses, with any number under way and answers in any order.
- **`v.meta`** sets the description, the canonical link and social tags. `render_page` gives a server the whole head.

**Tools**, none of which are in a production build

- **An inspector in `platelix dev`** (Alt+Shift+P): what each event changed, everything that ran because of it and why, and how long it took. Pick an element to see what it follows.
- **The same as text**: `p.watch` and `p.why()` in a test, and `/__platelix/why` as JSON from the dev server.
- **Edits keep the state.** After a save, everything that was done runs again on the new code. If that cannot be done with certainty, the app starts afresh and says why.

**Size.** The browser half grew by 1.4 KB, to 7.9 KB, for every app. The benchmark app is 37.5 KB, against 36.3 before and 60.0 for Blood Web. Loading such parts only when they are used is on the roadmap.

Tested in Chromium only. Chart.js and Leaflet were tried by hand, under a strict content policy: they draw, follow changes, move with their row and are taken down.

Changed:

- After a save, `platelix dev` used to start the app afresh. It now keeps the state where it can; reload the page to start afresh.
- `platelix.Request`, which `p.waiting()` answers, has a new field, `headers`.
- `cx.put` needs a type that can be cloned.

The limits are in the guide, next to each feature. The main ones: an endless loop still freezes the page, an app that fails while it starts does not start, and uploads, server-sent events and WebSockets carry no headers.

## 0.12.0

Streaming: a server sends the page at once, and slow answers as they are ready.

- **`render_page`** gives the HTML and the addresses the app is waiting for. `late_script` tells the browser which answers will follow, and `answer_script` carries one.
- **Apps do not change.** Where an app would make a request, it takes the answer that is already on its way.
- Works under a strict content policy, and markup in an answer stays text.

Measured with two queries of 0.7 seconds, one after the other, on the same machine: the page was there after 41 to 82 ms and answered clicks after 45 to 98 ms, over 15 loads. Each answer showed within 21 ms of its arrival. A real network adds its own time.

**Smaller:** `platelix build` now optimises the whole program at once. The benchmark app went from 37.7 to 36.3 KB, streaming included. We build Blood Web's side of the benchmark the same way, and it went from 60.7 to 60.0 KB.

## 0.11.0

Styles that are checked. Nothing new runs in the browser.

- **CSS beside the code.** `app/card.css` belongs to `app/card.blood`. The build joins such files into `/app.css`, and the dev server reloads when one changes.
- **`platelix check` compares class names.** It refuses a class that no style sheet has, one that is never used, one that belongs to another file, the same one in two files, and a rule that would apply to the whole app. For a slip it names the nearest class.
- Names stay as they are written, so there is nothing to undo in the browser's inspector.

Changed: a project that already sets a class for which there is no CSS now fails the check. Add the CSS, or put `// platelix: class` on the line above. Style sheets elsewhere in the project, and `<style>` in HTML files, count.

Fixed: after a file in `public/` changed, `platelix dev` stopped rebuilding until it was restarted. This was there from 0.2.

## 0.10.0

Motion, nearly all of it in CSS.

- **`v.animate`** fades an element in when it is added, and out before it is removed. While it leaves, nobody can press it, reach it by keyboard or have it read out, and tests take it as gone.
- **`v.animate_moves`** slides rows to their new places when a list changes order, gains a row or loses one.
- **Pages cross-fade** with `mount(root, wasm, { fadePages: true })`.
- **Dialogs, menus and toasts** have motion with `kit.css`. A closed dialog gives the page back at once and fades for the eye only.
- Nothing moves for people who have asked their system for less motion, and no inline styles are needed, so a strict content policy still works.

The browser half grew by another 0.5 KB, to 6.4 KB, and the benchmark app is now 37.7 KB. Making it smaller is on the roadmap.

Tested in Chromium only. Browsers without the newer CSS add and remove parts at once.

In an existing project, copy `kit.css` again.

## 0.9.0

Long lists. Only the rows near the visible part exist, so 100,000 rows open and scroll like fifty.

- **`v.long_list` and `v.long_rows`**, for a list and for a table. Rows may differ in height, and the list may scroll by itself or with the page.
- **Nothing jumps.** Rows added above, or guessed too tall or too short, do not move what is being read.
- **The cursor stays.** A field that scrolls out of sight keeps the cursor and what is typed.
- `cx.go_to_row` brings a row into view, `v.scroll_area` is a part of the page that scrolls by itself, and `p.scroll` scrolls in tests.

Measured in headless Chromium at 120 and 400 pixels a frame, with rows of five different heights: no gaps, and with the processor slowed four times at most 1 frame in 200 was late, over eight runs. Slowed six times there were still no gaps, but up to 18 frames in 200 were late. (These notes first said 2, from a single run.) That is scripted scrolling on a desktop engine. We have not tried real phones, Safari or Firefox.

The browser's own Find and printing see only the rows that exist. The [guide](docs/guide.md#long-lists) lists the limits.

The browser half grew by 0.6 KB for every app, and the benchmark app is now 37.2 KB. The rest is only in apps that have a long list.

`kit.css` has new rules that long lists need. In an existing project, copy it again.

## 0.8.0

A component kit. Each part has the roles and keys of the ARIA Authoring Practices, works in tests without a browser, and is audited with axe-core in light and dark. An app that does not use the kit does not carry it.

- **Menu** with `v.menu`: arrows, Home, End, first letters and Escape.
- **Combobox** with `v.combobox`: suggestions as the person types, from a list or a server, and an error under it with `cx.refuse`.
- **Tabs** with `v.tabs` and `v.tab_panel`: the open one in a signal or in the address.
- **Sortable headings** with `v.sort_heading`.
- **Toasts** with `v.toasts` and `cx.toast`: they wait under the pointer, and can offer "Undo".
- **Looks** in `css/kit.css`, which new projects get as `public/kit.css`. Light, dark and high contrast.
- **A shorter guide for agents.** `PLATELIX.md` is half as long, and `PLATELIX-API.md` lists every function, to search rather than read.
- `data-keys` on an element lists the keys the app handles in place of the browser. `data-value` on a child tells a handler further out, such as one on a list, what was pressed.

In tests, `p.key("Enter")` now presses the button that has the cursor.

Fixed:

- Keys used while composing a letter, as with Hindi or Japanese keyboards, no longer reach `on_keydown`.
- `platelix check` took an `if` in the last handler of `v.select_field` and `v.radio_field` for a shape mistake.

Not yet tried with a real screen reader. The words "Notifications" and "Close" are in English until there is support for translation.

## 0.7.0

Made for agents. We gave coding agents only a new project and a plain request, let them finish, and tested what they built in a real browser. The results are in [bench/agents](bench/agents/README.md), and most of what follows is what they ran into.

- **Tests without a browser** with `platelix.Page`: press, type and read by the names a person sees. When something is missing, the page is printed. `platelix test` runs them.
- **One file with everything**, [docs/PLATELIX.md](docs/PLATELIX.md): the rules, three complete apps and every function. It is made from the source, and a test fails when it is out of date. Each new project gets a copy and an `AGENTS.md`.
- **Errors that say what to do.** `platelix check` adds a fix for the common mistakes, and `--json` gives code, file, line, message and fix.
- **Choices**: `v.text_area`, `v.select_field` and `v.radio_field`.
- **Attributes that come and go** with `v.bind_opt`, such as `aria-sort`.
- **A row that moves keeps the cursor**, so a table can be sorted by keyboard. New example: `examples/ranking`.
- `cx.data` and `cx.edit_data` read and change loaded data in a handler. `cx.focus_field` puts the cursor in a field, and `cx.path` gives the current path. `cx.busy` tells a handler whether a form is on its way, and `cx.stop` now calls off a timer too.

Changed: `cx.reset(mut field, text)` now takes the new text. Use `""` for what it did before.

Fixed:

- Two `cx.set_query` calls in one handler: the second undid the first.
- A form refused by the server could not be sent again without a change.
- An announcement from `cx.say` stayed in the page after it was spoken, where a screen reader could find it again. It goes after seven seconds.
- `r.failed` stayed true while trying again.
- `platelix check` took an `if` in some closures of `v.field`, `v.page`, `v.title` and `v.derive` for a shape mistake.

## 0.6.0

- **Dialogs** with `v.dialog`: named, holding the cursor, closing with Escape, and giving the cursor back.
- **The cursor follows a page change** to the new page's heading.
- **Announcements** with `cx.say`.
- **Every example is audited** with axe-core. It found a missing main landmark, a page without a heading and two unnamed menus in ours.
- **Smaller**: the benchmark app went from 38.3 to 36.2 KB, new features included.

Not yet tried with a real screen reader.

## 0.5.0

- **Shared data** with `Cache`: parts that need the same address share one request, a save can refresh what it changed, and old answers stay up while new ones load.
- **Retries** for a GET that fails on the way or meets a busy server. Nothing else is repeated.
- **File uploads** with progress.
- **Live updates** over server-sent events, closed when their part of the page goes.
- `cx.stop` gives up on a request, an upload or a connection.

Changed: `cx.fetch` now retries. A failed one takes about a second longer to say so.

## 0.4.0

- **Pages** with `Route` and `v.page`: parameters, pages inside pages, and a page for unknown addresses.
- **Scroll position** is kept for Back, Forward and reload, also when content arrives late.
- **Search in the address** with `set_query` and `r.query`.
- **Guards** in `on_route`, with `cx.redirect`.
- `v.title` sets the tab's title, and `r.current` marks the open link.
- An address that cannot be read no longer raises an error in `cx.go`.
- `match_path` accepts a final `*`.

`cx.input()` in `on_route` is still the path alone, so 0.3 apps need no change.

## 0.3.0

- **Forms**: `Field`, `Form` and `v.field`, with errors that wait their turn, server errors on the right field, and no double sending.
- `cx.focus(id)` and `cx.focus_error()` move the cursor once the page is up to date.
- New example: a sign-up form.
- **Security**: more ways to run script from an attribute are refused (page refresh, `<base>`, SVG link animation, XML and SVG data addresses in frames). An attack test runs with the others, and SECURITY.md says what is covered.

## 0.2.0

- **Server pages are taken over.** The browser keeps the server's HTML as it stands, with no markers in it, and keeps what was typed before the app was ready.
- **Components can own state**, with `component` and `Parts`.
- **Derived values** with `derive`. They settle before the page is written.
- **A command-line tool**: `platelix new`, `dev` with live reload, `build` and `check`.
- **A lint for the fixed-shape rule**, run by `check`, `dev` and `build`.
- The first page is sent settled, so nothing flickers from its starting value.

Change needed in 0.1 apps: `platelix_open` in `exports.blood` now takes `data: [u8]`. Copy the file from the to-do example.

## 0.1.0

First release. Tested with Blood 0.0.25.

- Signals with tracked dependencies. Only bindings that read a changed signal run again.
- `choice` for lists: selecting one of many refreshes two rows, not all of them.
- Conditional parts and keyed lists that move only the rows out of order.
- Forms, keyboard events, pages and links, requests, timers, SVG.
- `render_html` for a first page from a server.
- A stopped app explains the likely cause in the console.

Known limits are listed in the README.
