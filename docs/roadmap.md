# Roadmap

One theme for each release. The order may change with what people ask for. A release goes out when its tests pass, not on a date.

| Release | Theme | Done when |
| --- | --- | --- |
| 0.1 | Signals, lists, pages, requests | Released |
| 0.2 | Server pages taken over, component state, derived values, command-line tool | Released |
| 0.3 | Forms: validation, errors, submit state | Released |
| 0.4 | Routing: nested pages, query text, guards, scroll position | Released |
| 0.5 | Data: shared requests, retries, file uploads, live updates | Released |
| 0.6 | Accessibility: dialogs, announcements, cursor after a page change, audits | Released. Still to do: a person trying it with a screen reader |
| 0.7 | Made for agents: tests without a browser that find things by name, errors an agent can act on, one reference file, measured with real agents | Released. [What we measured](agents.md) |
| 0.8 | Component kit: dialog, menu, tabs, combobox, table, toast | Released. The table part is sortable headings |
| 0.9 | Large lists: only the visible rows exist | Released. No gaps, and at most 1 late frame in 200 with the processor slowed four times (`tests/log.mjs`) |
| 0.10 | Motion: enter, leave and move transitions | Released |
| 0.11 | Styles: scoped CSS checked at build time | Released |
| 0.12 | Streaming: the server sends slow parts later | Released. Shown in under 0.1 s and usable, with queries of 0.7 s still running (`tests/stream.mjs`) |
| 0.13 | Connect: JavaScript libraries on the page, request headers, storage, clipboard, WebSockets | A chart library and a signed-in API work in one example |
| 0.14 | Resilience: a failure stays in its part of the page, a warning about unsaved work, changes that show at once and undo themselves | One broken part leaves the rest of the page working |
| 0.15 | Tools: inspector for signals and what they refresh, edits that keep the app's state | You can see why a binding ran |
| 0.16 | Languages: translated text, plurals, dates, right-to-left | One example ships in English, Marathi and Arabic |
| 0.17 | Offline: installable apps, changes sent when the connection is back | The to-do example works without a connection |
| 0.18 | Server functions: a page calls server code directly, with checked types | Decided after a design study |
| 0.19 | Speed: smaller builds, parts loaded when needed, entry in the public js-framework-benchmark | Results are published by someone other than us |

**1.0** follows when Blood itself promises compatibility, three apps by other people run on Platelix, and the API has gone two releases without a breaking change.
