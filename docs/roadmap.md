# Roadmap

One theme for each release. The order may change with what people ask for. A release goes out when its tests pass, not on a date.

| Release | Theme | Done when |
| --- | --- | --- |
| 0.1 | Values that update the page, lists, pages, requests | Released |
| 0.2 | Server pages taken over, component state, derived values, command-line tool | Released |
| 0.3 | Forms: validation, errors, submit state | Released |
| 0.4 | Routing: nested pages, query text, guards, scroll position | Released |
| 0.5 | Data: shared requests, retries, file uploads, live updates | Released |
| 0.6 | Accessibility: dialogs, announcements, cursor after a page change, audits | Released. Still to do: a person trying it with a screen reader |
| 0.7 | Made for agents: tests without a browser that find things by name, errors an agent can act on, one reference file, measured with real agents | Released. [What we measured](../bench/agents/README.md) |
| 0.8 | Component kit: dialog, menu, tabs, combobox, table, toast | Released. The table part is sortable headings |
| 0.9 | Large lists: only the visible rows exist | Released. No gaps, and at most 1 late frame in 200 with the processor slowed four times (`tests/log.mjs`) |
| 0.10 | Motion: enter, leave and move transitions | Released |
| 0.11 | Styles: scoped CSS checked at build time | Released |
| 0.12 | Streaming: the server sends slow parts later | Released. Shown in under 0.1 s and usable, with queries of 0.7 s still running (`tests/stream.mjs`) |
| 0.13 | Connect: JavaScript libraries, request headers, storage, clipboard, WebSockets. Resilience: failures undone, unsaved work, changes that show at once. Tools: an inspector, edits that keep the state | Released |
| 0.14 | Languages: translated text, plurals, dates, right-to-left | Released. `examples/languages` is in English, Marathi and Arabic. Still to do: native speakers checking the texts |
| 0.15 | Offline: installable apps, changes sent when the connection is back | Released, with more components, static sites, forms without JavaScript, graphics, sound and pointers |
| 0.16 | Several apps on one page, apps on the server, Cloudflare Workers | Released. Workers have been tried in workerd, not on Cloudflare itself |
| 0.17 | Server functions: a page calls server code directly, with checked types | Released. Tried by hand in workerd, not on Cloudflare itself |
| 0.18 | Builds that are ready for any web host, apps in a folder, a size limit, a first lesson | Released. Not yet tried on the hosts themselves |
| 0.19 | Trust and review: a crash that becomes a failing test, a change on one page, going back through what happened, from an element to its code, checked links, tests in Firefox, in Safari's engine and at phone sizes | Released |
| 0.20 | Agents: every page in the states that people forget (empty, loading, failed, very long, on a phone) on one sheet, the running app as an agent sees it, `platelix upgrade` | Released. We still have to measure agents again, with new tasks |
| 0.21 | Good looks from the start, one command to install, a plainer guide | Released |
| 0.22 | Data that is fetched again when it is old, lists that load as you scroll, pictures and fonts that load quickly | Released |
| 0.23 | Large apps in two parts, search details for each page, events of the browser stopped, sound made by your own code | Released |
| 0.24 | Answers kept on the server, pages that are ready before the click, a fuller component kit | Released |
| 0.25 | Projects that start as an admin site, a shop or a blog, and one command that adds a page to list, add, change and delete | Each starts, passes its tests and builds without a change |
| 0.26 | Examples in the guide that you can change and run in the browser | The first lesson works without installing anything |
| 0.27 | Trust: a public comparison of agents that build the same apps, with every run and failure, and a security check in each build | The method and all results are in the repository |
| Later | An entry in the public js-framework-benchmark, which is ready in `bench/`. Row templates for faster lists | Results are published by someone other than us |

**1.0** follows when Blood itself promises compatibility, three apps by other people run on Platelix, and the API has gone two releases without a breaking change.
