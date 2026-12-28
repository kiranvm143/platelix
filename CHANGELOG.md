# Release notes

## 0.1.0

First release. Tested with Blood 0.0.25.

- Signals with tracked dependencies. Only bindings that read a changed signal run again.
- `choice` for lists: selecting one of many refreshes two rows, not all of them.
- Conditional parts and keyed lists that move only the rows out of order.
- Forms, keyboard events, pages and links, requests, timers, SVG.
- `render_html` for a first page from a server.
- A stopped app explains the likely cause in the console.

Known limits are listed in the README.
