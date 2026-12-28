# Notes for merging "Tools"

## For docs/guide.md, before "Testing without a browser"

## Seeing why something ran

While `platelix dev` runs, press **Alt+Shift+P** on the page. The inspector lists each event, newest first. For each one it shows:

- which signals the handler changed,
- every binding, list and derived value that ran because of it, which signal made it run, and who set that signal,
- what it changed on the page, or that it came to the same as before,
- how long it took.

What an event changes is outlined on the page for a moment. **Pick an element** shows what is bound to an element, which signals that follows, and why it last ran. Click the element, or go through them with the arrow keys and press Enter. Everything in the inspector works by keyboard, and Escape closes it.

Signals have numbers, not names. The names you see are the way to them from `State`, such as `books[2].read`, worked out from the types of the fields. A signal that cannot be reached that way shows as `signal 12 (no name)`. That happens inside generic types, and inside a signal that holds other signals. A derived value is called after what it has set. An `each` and a `when` work the same way inside, so the inspector says "each or when".

### The same as text

In a test, `p.watch` starts taking notes and `p.why()` explains the last step. Name the signals you want to read about:

```blood
p.watch { s, n =>
    n.add("total", s.total)
    n.add("title", s.title)     // a Field, a Cache or a Picker names all its signals
}
p.press("Add")
dbg(p.why())
assert false                    // a passing test prints nothing
```

```text
submit on <form>
  The handler changed order.
  - derived value of total: it set total. Why: order, set by the handler
  - text of <p> "400 pages": "0 pages" became "400 pages". Why: total, set by derived value of total
  12 others did not run: nothing they follow changed.
```

`p.notes()` has the same as data. While `platelix dev` runs, `http://localhost:4173/__platelix/why` has the last 50 events of the page as JSON, each with this text in `text`. What is typed in a password field is left out.

### Edits keep the state

When you save, the page reloads with the new code and does everything again that was done since it started: the same presses, the same typing, the same answers from the server. Nothing that was sent is sent again; only a GET still on its way is asked for once more. So the state is always one that the new code made itself. The address, the scroll position, the cursor and what is typed in fields stay too.

It is all or nothing. The app starts afresh, and says why, if one of those events no longer has a place, if it could be any of several, if the new code asks the server something else, or if a file was chosen. Text that was typed is then typed again. The page always says which of the two happened. **Start afresh**, or a reload, drops the state.

An element is found again by its kind, its name and the row it is in. If its name has changed, it is taken for the same one only when it is the only one of its kind there, and the message names both.

## For docs/reference.head.md, under "How to work"

- To see why something did or did not change in a test, call `p.watch { s, n => n.add("total", s.total) }`, do the step, then `dbg(p.why())` and `assert false`. It names every handler that ran, the signals it changed, and what ran because of them.
- While `platelix dev` runs, `curl localhost:4173/__platelix/why` gives the same for what was done in the browser, as JSON.

## For CHANGELOG.md

Tools: see why something ran, and keep your place when you save. None of it is in a production build: the WebAssembly is the same to the byte with the tools' files left out of the framework.

- **An inspector in `platelix dev`** (Alt+Shift+P): what each event changed, everything that ran because of it and why, and how long it took. Pick an element to see what it follows.
- **The same as text**: `p.watch` and `p.why()` in a test, and `/__platelix/why` as JSON from the dev server.
- **Edits keep the state.** After a save, everything that was done runs again on the new code. If that cannot be done with certainty, the app starts afresh and says why.

Changed: after a save, `platelix dev` used to start the app afresh. Reload the page for that.

## Known limits

- The inspector needs the usual `app/exports.blood`, and a `vendor/platelix` from this version. Without them the app runs as before, and the terminal says why.
- The first build in `platelix dev` took 11 s in place of 8 on our machine, and one after an edit 1.8 s in place of 1.3.
- Times include the inspector's own notes, so the app is quicker than they say.
- It shows no line of the source for a binding. A slot is known by its place in the view, and finding the line would take help from the compiler.
- Several derived values are told apart by what they set. One that has set nothing yet has no name. More than 64 that are due at once run together, and then it is not known which of them set what.
- Typing in the inspector takes the cursor from the app, which the app hears as leaving a field.
- State is not kept after 3,000 events, after a file was chosen, while a POST is on its way, or after the app has stopped. The events are in the tab's session storage for the moment of the reload, with anything typed in a password field.
- An element that was renamed and is the only one of its kind may have been given another purpose in the same edit. Its handler then runs. The message says which names were taken for the same.
- State of JavaScript outside the app is not kept, nor are ticked boxes and drop-downs that the app does not listen to.

## Shared files that changed

- `pkg/platelix/view.blood`: `event`, `settle` and `mount` go through `View.run`, which has a hook around each pass. `pass` is no longer `priv`. In a production build the hook is empty.
- `pkg/platelix/page.blood`: one field, three lines in `run`, one in `settle`.
- `cli/dev.mjs`: the reload, two addresses under `/__platelix/`, and `inspected` in place of `compile`.
- `scripts/reference.mjs`: the `Names` group, and comments above `@derive` are no longer lost.
- `tests/cli.mjs`: two expectations, as an edit now keeps the count.

**A new op** needs a line in `page_part` in `pkg/platelix/replay.blood`; without it the state is not kept and the page says so. **A new `DomAsk`** needs an arm in `Watched.follow_up`; without it the code does not compile. **A change to `examples/todo/exports.blood`** needs the same change in `DOORS` in `cli/inspect.mjs`. **A new part of the state with signals in it** needs an `impl Named` in `names.blood` and its name in `MADE_HERE` in `cli/inspect.mjs`.
