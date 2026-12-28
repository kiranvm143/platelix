# Roadmap

One theme for each release. The order may change with what people ask for. A release goes out when its tests pass, not on a date.

| Release | Theme | Done when |
| --- | --- | --- |
| 0.1 | Signals, lists, pages, requests | Released |
| 0.2 | Server pages taken over, component state, derived values, command-line tool | See the release notes |
| 0.3 | Forms: validation, errors, submit state, file inputs | A sign-up form with server errors needs no hand-written state |
| 0.4 | Routing: nested pages, query text, guards, scroll position | Back and forward return to the same place on a long page |
| 0.5 | Data: cached requests, retries, live updates over server-sent events | Two parts asking for the same data make one request |
| 0.6 | Accessibility: focus handling, announcements, dialogs | The examples pass an automated audit and a screen-reader check |
| 0.7 | Component kit: dialog, menu, tabs, combobox, table, toast | Each one works by keyboard and has tests |
| 0.8 | Large lists: only the visible rows exist | 100,000 rows scroll without dropped frames |
| 0.9 | Motion: enter, leave and move transitions | Leaving rows finish their animation before they go |
| 0.10 | Styles: scoped CSS checked at build time | An unused or misspelt class fails the build |
| 0.11 | Streaming: the server sends slow parts later | First content does not wait for the slowest query |
| 0.12 | Tools: inspector for signals and what they refresh | You can see why a binding ran |
| 0.13 | Offline: saved state, installable apps | The to-do example works without a connection |
| 0.14 | Languages: translated text, plurals, dates, right-to-left | One example ships in English, Marathi and Arabic |
| 0.15 | Speed: smaller builds, entry in the public js-framework-benchmark | Results are published by someone other than us |

**1.0** follows when Blood itself promises compatibility, three apps by other people run on Platelix, and the API has gone two releases without a breaking change.
