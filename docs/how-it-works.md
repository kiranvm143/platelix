# How Platelets works

Most signal libraries store a closure for every binding. Blood can store only closures that capture nothing, so that design does not carry over. Platelets does not store closures at all.

1. **First run.** The view function runs once. Each binding takes the next numbered slot, runs its closure, and remembers which signals it read and what text it produced. The DOM changes go to the browser as one block of bytes.
2. **An event.** JavaScript sends a scope and slot number. The view function is replayed until that slot, and the handler closure found there runs. Lists follow only the branch that leads to the right row.
3. **A refresh.** The view is replayed again. A binding whose signals did not change is skipped without calling its closure. One that did is run, and if its text differs, one DOM change is sent.

There is no virtual DOM: no tree is built and none is compared.

## What this costs

Each event walks every live binding to check it, so work grows with the number of bindings on the page, not only the number that changed. The check is a small integer lookup. See the benchmark for how that behaves with 1,000 and 10,000 rows.

It is also why the view must have a fixed shape: a slot is recognised only by its position.

## Lists

A row is a scope with its own slots, found by key. When the order changes, Platelets finds the longest run of rows already in order and moves only the others, so swapping two rows moves two.

## The browser side

`js/platelets.js` is the only JavaScript. It reads the block of bytes, changes the DOM, and sends events back. WebAssembly cannot touch the DOM by itself, so every WebAssembly framework has a piece like it.

Changing the DOM can itself cause events (removing a focused field blurs it). Those wait until the current change is finished, and are dropped if their element has gone.
