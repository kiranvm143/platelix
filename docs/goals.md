# Goals

Platelix aims to be the best UI framework for Blood. We expect most Blood code to be written by AI agents and reviewed by people, so it is designed for both. This is how we judge that. A goal counts as met only when a test or a measurement in this repository shows it.

| Goal | What it means | Where it stands |
| --- | --- | --- |
| Made for agents | An AI agent can write an app, find its own mistakes and prove the result, and a person can review it quickly | Met for five small apps: a small model met 85 of 85 requirements with 0.7, against 79 with 0.6. [How we measured, and the limits](../bench/agents/README.md). |
| Lightweight | Smaller than the alternatives, and no JavaScript to write | Met. The benchmark app is 39.1 KB gzipped, against 60.0 KB for Blood Web. |
| Fast | Work follows what changed, not the size of the page | Mostly met. Ahead of Blood Web when making or changing many rows, and level with it on the rest ([benchmark](benchmark.md)). An ordinary list still checks each row, though very cheaply. A long list has only the visible rows, and 100,000 of them scroll without gaps. |
| Correct | The page always matches the state, and nothing leaks | Met. Random changes to nested lists, components and derived values are compared with a model of the page on every step (`tests/stress.mjs`). |
| Safe | Text is never HTML, and unsafe links and attributes are refused | Met for the attacks in `tests/security.mjs`, in the browser and on the server. No outside review yet. |
| Easy | Small API, clear errors, a new app in one command | Partly. A lint finds most breaks of the fixed-shape rule at build time, and the app stops with a message on any it misses. |
| Complete | Pages, data, forms, server rendering, component state, tools | Partly. Server pages, component state, derived values and forms, pages, data and accessibility are in, and apps in several languages. A component kit has a menu, combobox, tabs, sortable headings, toasts, a date picker, a tree and a grid. So are server functions, and large apps load in two parts. What is still missing is in the [roadmap](roadmap.md). |

What comes next is in the [roadmap](roadmap.md).
