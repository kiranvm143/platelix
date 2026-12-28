# Release notes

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
