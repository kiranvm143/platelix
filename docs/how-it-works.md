# How Platelix works

Most signal libraries store a closure for every binding. Blood can store only closures that capture nothing, so that design does not carry over. Platelix stores no closures at all. It runs the view function again and skips what has not changed.

1. **First run.** Each binding takes the next numbered slot, runs its closure, and remembers which signals it read and what text it produced.
2. **An event.** JavaScript sends a scope number and a slot number. The view is replayed, and the handler closure at that slot runs. A list follows only the row the event came from.
3. **A refresh.** If a signal changed, the view is replayed once more. A binding none of whose signals changed is skipped without calling its closure. One that did is run, and if its text differs, one change is sent to the page.

No tree of the page is built, and none is compared. The price is that the view must keep a fixed shape, because a slot is recognised only by its position.

## Scopes

The app is a scope with its own slots. So is each list row and each open `when`.

A scope remembers every signal its own bindings have read. On a refresh, a row that has read none of the changed signals is not replayed. A row that itself holds a list or a `when` is always replayed, because the rows inside it have signals of their own.

So a refresh costs one replay of the app's outer level, a short check per row, and a replay of the rows affected.

## Lists

Rows that match at the start and end of the old and new lists are left alone. In the part between, Platelix finds the longest run of rows already in order and moves only the others. Swapping two rows moves two. New rows next to each other are built as one group and inserted together.

## What crosses to the browser

Changes travel as one block of bytes, described in [`ops.blood`](../pkg/platelix/ops.blood).

- **Building uses a stack.** Opening an element pushes it, and closing it appends it to the one below. Only nodes that something will touch again get an id.
- **Ids are reused.** When a row goes, its ids are freed for the next one.
- **Repeated names are sent once.** Short tags, attribute names and fixed attribute values get a number the first time. The table stops at 64 names; after that, strings are sent whole.

## The browser side

`js/platelix.js` is the only JavaScript. WebAssembly cannot touch the DOM by itself, so it applies each block and sends events back.

- **Listeners are shared.** Events that bubble, such as `click` and `input`, have one listener on the mount element, and each element holds only its slot number. Other events get a listener on the element.
- **Events wait their turn.** Changing the DOM can cause events: removing a focused field blurs it. Those wait until the current change is finished, and are dropped if their element has gone.

## Server rendering

`render_html` runs the first render natively and turns the same bytes into HTML, escaping text and refusing the same unsafe attributes as the browser side.

## The inspector

`platelix dev` compiles a copy of the project with one more file, which exports a watched version of the app. `platelix build` compiles the project itself, so nothing of the inspector can be in it.

- **Notes are taken around the passes, not in them.** Before each pass the watcher works out from the slots what is due, and afterwards what came of it. Derived values get a pass each, so that it is known which of them set what.
- **A slot does not say what it is.** For new parts of the page, the watcher runs their bindings once more and reads what they write. Then it puts everything back.
- **State survives an edit by doing the events again.** Blood code in a page has no clock and no other way to see the outside, so the same events on the same code always give the same state. After an edit they run on the new code, each at the element of the same kind and name.
