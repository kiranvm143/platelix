# Goals

Platelix aims to be the best UI framework for Blood. This is how we judge that. A goal counts as met only when a test or a measurement in this repository shows it.

| Goal | What it means | Where it stands |
| --- | --- | --- |
| Lightweight | Smaller than the alternatives, and no JavaScript to write | Met. The benchmark app is 35.2 KB gzipped, against 60.7 KB for Blood Web. |
| Fast | Work follows what changed, not the size of the page | Mostly met. Ahead of or level with Blood Web on all nine measured operations. A list still checks each row, though very cheaply. |
| Correct | The page always matches the state, and nothing leaks | Met for lists: random changes to nested lists are compared with a model of the page on every step (`tests/stress.mjs`). |
| Safe | Text is never HTML, and unsafe links and attributes are refused | Met in the browser and on the server. |
| Easy | Small API, clear errors, a new app in one command | Partly. The fixed-shape rule is checked when the app runs, not when it compiles. |
| Complete | Pages, data, forms, server rendering, component state, tools | Partly. See below. |

## Next

1. **Hydration**, so a server-rendered page becomes interactive without being rebuilt.
2. **Component state**, so a component can own signals that go away with it.
3. **Derived signals**, computed once and shared.
4. **A published package**, so an app does not have to live in this repository.
5. **A dev server** that rebuilds and reloads on save.
6. **A compile-time check** for the fixed-shape rule.
