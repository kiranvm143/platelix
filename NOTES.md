# Resilience: notes for the merge

## For docs/guide.md

Replace "There is no way yet to hold someone back from leaving unsaved work." at the end of **Pages** with a link to the section below. In **Elements** and **The one rule**, a wrong shape no longer stops the app after the first page: the event is undone and the console names the cause.

---

## When things go wrong

**A failure the app knows of** stays in its part of the page. While the first closure answers a message, `v.guard` shows it in place of the part, with a button to try again:

```blood
v.guard("Try again",
    { s, r => if r.failed(s.tasks, TASKS) { "Could not load the tasks." } else { "" } },
    { s, cx => cx.refresh(mut s.tasks, TASKS) },
) { v => list(mut v) }
```

For a failure in the app's own work, keep the message in a signal, and clear it in the second closure.

**A failure it did not foresee**, such as a failed `assert` or a division by zero, undoes the event it happened in. State, page and address are as they were before the click, and nothing was sent. The rest of the page goes on. The browser console has the error, and so has anything that listens for `error` events. Tell the person:

```blood
v.on_crash { s, cx => cx.toast(mut s.toasts, "That did not work. Nothing has changed.") }
```

A page that fails while it opens leaves the person on the page before. [How it works](how-it-works.md#when-the-app-fails) says why this is safe and what it cannot do. In a test, `p.crash()` runs `on_crash`; a real failure ends a test, so try those in a browser.

## Unsaved work

```blood
v.unsaved("Leave without saving?", "Stay", "Leave") { s, r => r.changed(s.name) }
```

Put it in the page it is about. While the closure answers true, links, `cx.go`, Back and Forward open this dialog if they lead to another path, and the address stays if the person does. Before a reload, a closed tab or another site, the browser asks in words of its own; no page can change those. `cx.redirect` and a change of the query do not ask.

`r.changed(field)` compares a field with what `cx.field` or `cx.reset` last put in it. After a save, call `cx.reset(mut s.name, saved_text)`, before `cx.go`. Any other signal will do as well, and so will `r.saving(...)` below. The state outlives the page, so reset the field in `on_route` if left text should not come back.

In a test: `p.press("Leave")`, `p.key("Escape")`, and `p.unsaved()` for whether the browser would ask.

## Changes that show at once

`cx.attempt` sends a change and shows it without waiting. Write what the change does as a plain function, which gets the request:

```blood
fn changed(mut all: Vec<Task>, sent: platelix.Request) {
    let id = id_in(sent.url)      // platelix.match_path("/api/tasks/:id", url)
    if sent.method == "DELETE" { let kept = all.filter { t => t.id != id }; all = move kept }
}

cx.attempt(mut s.tasks, "/api/tasks", "DELETE", "/api/tasks/$id", "", changed)

// Once, on an element that is always there:
v.on_attempt("tasks") { s, cx =>
    if cx.attempted(mut s.tasks, changed) is .Some(sent) && !cx.ok() { cx.toast(mut s.toasts, "Could not save that.") }
}
```

Give both calls the same function. If the server refuses, that change goes and the others stay, whatever order the answers come in. A GET of the same address that is on its way is called off and made again afterwards, so an old answer cannot undo a new change. After no answer or a 5xx, the address is asked for again, as nobody knows what the server did. `r.saving(cache, address)` says whether anything is still open.

For a new item let the app pick the id, or call `cx.refresh` once the server has agreed.

## What link previews read

```blood
v.meta("description") { s, r => about(s, mut r) }
v.meta("canonical") { s, r => "https://example.com${path(s, mut r)}" }
v.meta("og:title") { s, r => title(s, mut r) }
```

Put them beside `v.title` at the top of the app and have them follow the address. `""` takes a tag away. On a server, `platelix.render_page(...)` has them and the title as `head`; put that in `<head>`, with no other `<title>`. Preview robots rarely run WebAssembly, so without a server they see only what `index.html` says. `examples/steady` uses everything on this page.

---

## For docs/reference.head.md

- **Failures.** `v.guard("Try again", { s, r => message or "" }, { s, cx => try again }) { v => part }` for those you know of. `v.on_crash { s, cx => ... }` runs after any other: the event was undone, so only say so.
- **Unsaved work.** `v.unsaved("Leave without saving?", "Stay", "Leave") { s, r => r.changed(s.name) }` inside the page. After a save, `cx.reset(mut s.name, text)` before `cx.go`.
- **Show at once, undo if refused.** `cx.attempt(mut s.items, address, method, url, body, changed)`, and `v.on_attempt("items") { s, cx => let _ = cx.attempted(mut s.items, changed) }` beside `on_data`. `changed` is `fn(mut all: Vec<Item>, sent: platelix.Request)`.

## For CHANGELOG.md

Resilience: a failure stays small.

- **An app that fails goes on.** The event that failed is undone as a whole and the rest of the page keeps working. `v.on_crash` lets the app say so. In `tests/stress.mjs`, 804 events stop halfway with a real trap among 5,000 random changes, and the page matches the model after every one.
- **`v.guard`** shows a message and a button in place of a part that could not do its work.
- **`v.unsaved`** asks before the person leaves, also with Back. `r.changed` says whether a field was edited.
- **`cx.attempt`** shows a change at once and takes it back if the server refuses, with any number under way and answers in any order.
- **`v.meta`** sets the description, the canonical link and social tags. `render_page` gives a server the whole head.
- The browser half is about 0.6 KB larger, minified and gzipped.

## Known limits

- An endless loop is not a trap, and still freezes the page.
- The undone event is lost. A form whose answer could not be handled stays busy until `cx.finish`, a cache stays waiting, and a timer that failed is not set again. A field may show text that the app has not taken in, until the next key.
- An app that fails while it starts does not start. If the very first address fails to open, the app shows its starting page and the address stays.
- An error while `platelix.js` itself changes the page, such as an attribute name the browser refuses, is not undone.
- From about 200 events on, the browser holds a copy of the app's memory: 1.2 MB for a small app and 5 MB for the long-list example. Making it took about 1 ms for those 5 MB in Node.
- Two writes to one thing can reach the server in another order than they were sent. The page shows the order they were made in. A change belongs to one address; if the item is also in another answer, use `cx.edit_data` or `cx.refresh` there.
- `cx.put` while a change is open hides that change until its answer, or that of another, is in.
- While a dialog asks about a step Back, the address has already moved and come back, so it changes for a moment.
- The `beforeunload` listener is always there. Some browsers may then not keep the page in their back/forward cache.
- Tried in Chromium only.
