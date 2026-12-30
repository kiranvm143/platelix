# Platelix guide

New here? Make [your first app](start.md) first. It takes about ten minutes, and this guide will make more sense afterwards. Coming from Blood Web? Read [what each part becomes](from-blood-web.md).

You do not have to read this from start to end. The first group is what almost every app needs. Come back for the rest when you need it.

- **The basics:** [What an app is made of](#what-an-app-is-made-of) · [What the page shows](#what-the-page-shows) · [Clicks and typing](#clicks-and-typing) · [Lists, and parts that come and go](#lists-and-parts-that-come-and-go) · [Values worked out from others](#values-worked-out-from-others) · [Forms](#forms) · [Pages](#pages) · [Loading data](#loading-data) · [Styles](#styles) · [Testing without a browser](#testing-without-a-browser) · [Letting your agent use the app](#letting-your-agent-use-the-app) · [Putting it online](#putting-it-online)
- **Growing your app:** [Parts of a page](#parts-of-a-page) · [Components with their own state](#components-with-their-own-state) · [Ready-made components](#ready-made-components) · [Changes that show at once](#changes-that-show-at-once) · [Unsaved work](#unsaved-work) · [Remembering things in the browser](#remembering-things-in-the-browser) · [When things go wrong](#when-things-go-wrong) · [Long lists](#long-lists) · [Pictures and fonts](#pictures-and-fonts) · [Motion](#motion) · [Languages](#languages) · [Accessibility](#accessibility)
- **Talking to a server:** [Server functions](#server-functions) · [Sending files](#sending-files) · [Live updates](#live-updates) · [WebSockets](#websockets) · [Request headers](#request-headers) · [Offline](#offline)
- **Tools for you and your agent:** [When something breaks: a bug becomes a test](#when-something-breaks-a-bug-becomes-a-test) · [Seeing every page at once](#seeing-every-page-at-once) · [Looking over a change](#looking-over-a-change) · [Seeing why something ran](#seeing-why-something-ran) · [A newer Platelix](#a-newer-platelix) · [In your editor](#in-your-editor)
- **Other ways to deliver a page:** [Static sites](#static-sites) · [Islands](#islands) · [Rendering on a server](#rendering-on-a-server) · [Forms without JavaScript](#forms-without-javascript) · [Cloudflare Workers](#cloudflare-workers) · [Apps that run on the server](#apps-that-run-on-the-server) · [What link previews read](#what-link-previews-read)
- **Special things in the browser:** [Pointers, keys and sizes](#pointers-keys-and-sizes) · [Copying](#copying) · [Graphics and sound](#graphics-and-sound) · [Charts, maps and other JavaScript libraries](#charts-maps-and-other-javascript-libraries) · [HTML from text](#html-from-text)

## What an app is made of

An app has three parts:

- `State`, a struct with everything the app remembers
- `init`, a function that says what it starts with
- `app`, a function that describes the page. Such a function is called a **view**

Most of what an app remembers should show on the page, and the page should follow when it changes. Put such a value in a `platelix.Signal`:

```blood
pub struct State { pub count: platelix.Signal<u64> }

pub fn init(mut cx: platelix.Cx) -> State {
    State { count: cx.signal(0) }
}
```

`Signal<u64>` holds a whole number, and `cx.signal(0)` makes one that starts at 0. When it changes, everything that shows it changes too. You never tell the page to update.

You read a value in one place and change it in another, so a view cannot change something by accident:

| Where | What you get | What you can do |
| --- | --- | --- |
| Where the page shows something | `r`, a reader | `r.get(s.count)` gives a copy of the value. `r.with(s.items) { x => ... }` looks at it without copying, which is better for long lists |
| When something happens, and in `init` | `cx`, the context | `cx.set(mut s.count, 5)` puts in a new value. `cx.update(mut s.count) { n => n += 1 }` changes the one that is there. `cx.peek(s.count)` reads it, and `cx.signal(value)` makes a new one |

If you `set` a value to what it already is, nothing happens. An `update` always counts as a change.

You can also keep plain fields in `State`, without a `Signal`. They work, but the page does not follow them. If the page shows a plain field, let it also read a value that changes at the same time.

## What the page shows

Every HTML tag is a function that takes what goes inside it. For a tag that has none, write `v.el("tag") { v => ... }`.

```blood
v.button { v =>
    v.class("primary")
    v.attr("type", "button")
    v.on_click { s, cx => cx.update(mut s.count) { n => n += 1 } }
    v.show { s, r => "Clicked ${r.get(s.count)} times" }
}
```

Some things stay the same, and others follow your values:

| Write | Follows your values | For |
| --- | --- | --- |
| `v.text("...")` | no | Text that stays the same |
| `v.attr(name, value)`, `v.class(name)` | no | An attribute or class that stays the same |
| `v.show { s, r => str }` | yes | Text that changes |
| `v.bind(name) { s, r => str }` | yes | An attribute that changes |
| `v.value { s, r => str }` | yes | What is in a field |
| `v.flag(name) { s, r => bool }` | yes | Something that is on or off, such as `checked` or `disabled` |

The part between `{` and `}` is a **closure**: a small function that Platelix runs when it needs to. `s` is your `State`, and `r` is the reader.

**Always put these inside an element.** Placed directly in a row of a list or in a `when`, they fail: a test stops, and in the browser the app does not start, or the click is undone with a message in the console.

Text is always shown as text, never as HTML, so nothing a person types can turn into code on your page. Attributes that start with `on`, `srcdoc` and links that start with `javascript:` are refused.

## Clicks and typing

Say what should happen with `on_click`, `on_input`, `on_change`, `on_submit` or `on_keydown`. For any other event, write `v.on("name")`. The function you give is called a **handler**. It gets your state and `cx`.

In the handler, `cx.input()` is:

- the text in the field
- the name of the key, for a key event
- `"true"` or `"false"`, for a checkbox

Sending a form never loads the page again.

## Lists, and parts that come and go

Use `v.when` for something that shows only some of the time, and `v.each` for a list:

```blood
v.when({ s, r => r.get(s.open) }) { v => v.p { v => v.text("Hello") } }

v.each({ s, r => r.get(s.order) }) { v, id =>
    v.li { v => v.show { s, r => title(s, mut r, id) } }
}
```

There is no `else`. Write a second `when` with the opposite condition.

`v.each` takes a list of numbers, one for each row, called its **keys**. Keep the items themselves in a `Map<u64, Item>` and their order in a `Signal<Vec<u64>>`. Then changing one item touches only its row. Each key must be there only once; a repeated one is shown once.

### The one rule: a fixed shape

**Do not put `if` or `for` around the calls that build the page.** Use `v.when` and `v.each` instead.

Platelix knows each part of the page by its place in your function, so that function must always make the same calls in the same order. Blood cannot check this for you when it builds the app. `platelix check` looks for it, and the running app stops and names the likely cause in the browser console.

An `if` *inside* a closure is fine, as in `v.show { s, r => if r.get(s.open) { "Hide" } else { "Show" } }`. Around calls that build the page it is safe only when it asks about something that never changes while the row is there, such as its `id`.

### Selecting one of many

For a selected row or an open tab, use a `Choice`. When the selection moves, only the two rows it is about are updated.

```blood
pub struct State { pub selected: platelix.Choice }   // cx.choice() in init

v.bind("class") { s, r => if r.chosen(s.selected, id) { "on" } else { "" } }
v.on_click { s, cx => cx.choose(mut s.selected, id) }
```

`r.choice(s.selected)` gives the key that is chosen, or 0 if there is none. So do not use 0 as the key of a row here.

## Values worked out from others

A total, a filtered list or a "is this form right?" follows from other values. Say how once, with `v.derive`:

```blood
v.derive { s, r, cx =>
    let sum: u64 = 0
    for p in r.get(s.prices) { sum += p }
    cx.set(mut s.total, sum)
}
```

It runs at the start, and again whenever a value that it read changes. The page is updated after all of them are done, whatever order they depend on each other in.

Use `cx.set` in it, and do not change a value that the same `derive` reads.

It is also the place to react to a change. For example, read the search text in it and call `cx.fetch`.

## Forms

A `Field` holds what a person typed, what is wrong with it, and whether it is time to say so.

```blood
pub struct State { pub email: platelix.Field, pub form: platelix.Form }   // cx.field(""), cx.form() in init

v.derive { s, r, cx => cx.check(mut s.email, email_error(r.text(s.email))) }

v.field("Email", { s, r => r.field(s.email) }, { s, cx => cx.enter(mut s.email) }) { v =>
    v.attr("type", "email")
}
```

`v.field` makes the label, the input and the error message, joined so that a screen reader reads them together. The error shows when the person leaves the field or sends the form, and goes as soon as it is put right. In the last closure you can add attributes to the input. In your CSS, the classes are `.field` and `.field-error`.

When the form is sent:

| In a handler | |
| --- | --- |
| `cx.passes(mut s.email)` | Shows this field's error, and answers whether the field is right. Call it for every field before you decide |
| `cx.focus_error()` | Goes to the first field with an error |
| `cx.submit(mut s.form, tag, url, json)` | Sends the form, unless it is already on its way |
| `cx.finish(mut s.form, problem)` | Call this in `on_reply`, when the answer is there. `problem` is about the form as a whole, or `""` |
| `cx.fault(mut s.email, message)` | Shows an error from the server beside a field |

On the page, `r.busy(s.form)` says whether the form is on its way, and `r.problem(s.form)` what was wrong with it.

To empty a field for the next entry, call `cx.reset(mut s.email, "")`. To put the cursor in it, call `cx.focus_field(s.email)`.

**Other kinds of field.** `v.text_area` works the same way. `v.select_field` and `v.radio_field` offer a fixed list, and keep the choice in a `Signal<str>`:

```blood
v.select_field("Show", ["All", "Read", "Unread"], { s, r => r.get(s.show) }) { s, cx => cx.set(mut s.show, cx.input()) }
```

`v.radio_field` takes one more closure before the last, which answers whether the choice is locked.

`examples/signup` is a complete form.

## Pages

An app can have many pages, each with its own address. Moving between them does not load anything again, and Back and Forward work.

```blood
pub struct State { pub at: platelix.Route }   // cx.route("/") in init

v.on_route { s, cx => cx.arrive(mut s.at) }
v.link("/item/3") { v => v.text("Tumbler") }

v.page({ s, r => r.at(s.at, "/") }) { v => home(mut v) }
v.page({ s, r => r.at(s.at, "/item/:id") }) { v =>
    v.h1 { v => v.show { s, r => r.param(s.at, "/item/:id", "id") } }
}
v.when({ s, r => r.lost(s.at, ["/", "/item/:id"]) }) { v => v.text("There is no such page") }
```

`:id` stands for one part of the address, and `r.param` reads it. A `*` at the end stands for everything that is left. Going from one item to another builds a new page; a change after the `?` does not.

**Pages inside pages.** For settings with tabs, say, put more `v.page` calls inside the one for `/settings/*`. Its heading and tabs stay while the page in them changes.

**Pages that need a sign-in.** `on_route` runs before anything is shown. Let the person in with `cx.arrive`, or send them elsewhere:

```blood
v.on_route { s, cx =>
    if needs_sign_in(cx.input()) && !cx.peek(s.signed_in) {
        cx.redirect(platelix.address("/sign-in", "next", cx.input()))
    } else {
        cx.arrive(mut s.at)
    }
}
```

**This decides what is shown, not what is allowed.** Anyone can read the app's code, so the server must check too. `cx.go` and `cx.redirect` never leave your site, so it is safe to follow a `next` from the address.

**Search in the address.** Read it with `r.query(s.at, "q")` and write it with `cx.set_query(s.at, "q", text)`. Writing it adds no step to the Back button.

| Also | |
| --- | --- |
| `cx.go(address)` | Opens a page from a handler |
| `cx.redirect(address)` | The same, but Back does not return to the page you were on |
| `cx.query_of(s.at, key)`, `cx.opening_query(key)` | Reads the query in a handler, and in `on_route` before arriving |
| `r.current(s.at, pattern)` | Marks the link to the page that is open, for `aria-current` |
| `v.title { s, r => str }` | The title in the browser's tab |

**Links that lead nowhere** are found by `platelix check`. If you write `v.link("/setings")` and the page is at `/settings`, it says so and suggests the right one. It looks at `v.link`, `cx.go` and `cx.redirect` when the address is written out in full. If an address is right all the same, put `// platelix: link` on the line above.

A new page opens at the top, or at its `#part`. Back, Forward and a reload return to where the person was, even when the page fills in late, unless they scroll first. To ask before someone leaves unsaved work, see [Unsaved work](#unsaved-work).

`examples/pages` has all of this.

## Loading data

A `Cache` keeps what the server said, by address. Any part of the page can say that it needs an address, and the server is asked once.

```blood
pub struct State { pub items: platelix.Cache<Vec<Item>> }   // cx.cache("items") in init

// Once, on an element that is always there:
v.on_data("items") { s, cx =>
    cx.received(mut s.items) { move text => (try std.json.decode<Vec<Item>>(text)).ok() }
}

// In any part that needs it:
v.derive { s, r, cx => cx.want(mut s.items, "/api/items") }
v.show { s, r =>
    if r.waiting(s.items, "/api/items") { "Loading" }
    else { r.data(s.items, "/api/items", "", { all => "${all.len()} items" }) }
}
```

You can build the address from your values. When they change, the new address is asked for, and each answer goes with the address it was for.

| Also | |
| --- | --- |
| `r.data(cache, url, missing, { x => ... })` | Reads the answer, or gives `missing` if there is none |
| `r.waiting`, `r.failed`, `r.asking` | There is nothing yet; the last try failed; a request is on its way |
| `cx.refresh(mut cache, "/api/items")` | Asks again, for every address that starts like this. Call it after a save. The old answer stays until the new one is there |
| `cx.put(mut cache, url, value)` | Puts in an answer without asking, such as data that came with the page |

In a handler, `cx.data` reads an answer in the same way as `r.data`, and `cx.edit_data(mut s.items, url) { x => ... }` changes it.

**Keeping it fresh.** Once an answer is here, it is not asked for again. If other people can change it too, say how old it may get, in seconds:

```blood
// On an element that is always there, with a line for each cache:
v.keep_fresh(60) { s, cx => cx.freshen(mut s.items) }
```

What the page shows is then asked for again when it gets too old, when the person comes back to the tab, and when a lost connection returns. The old answer stays on the page until the new one is there. Nothing is asked while nobody is looking.

An answer that the page no longer shows is asked for the next time someone wants it. After ten times as long it is let go, so an app that stays open all day does not grow. If only a handler needs an answer, show it somewhere or ask for it again there.

In a test, `p.pass_time(60)` lets a minute pass and `p.reconnect(60)` brings the connection back.

Without `keep_fresh`, the cache keeps everything until the page is closed.

### The next page at once

A page that loads its data shows "Loading" first. To have the data there when the page opens, fetch it when a click seems near. Say on the link what the page will need:

```blood
v.link("/item/3") { v =>
    v.before_click { s, soon => soon.want(s.items, "/api/items/3") }
    v.text("Tumbler")
}
```

It runs when the pointer rests on the link, when a finger comes down on it, or when the cursor gets to it with the Tab key. It works on a button too, and on several addresses: write a line for each.

- The page itself stays as it was, with its own `cx.want` for the same address. It takes the answer that is there or on its way, so your server is asked once.
- It can only fetch. `soon` has no way to send a change, and `s` can be read but not changed.
- What the cache has already is not fetched, unless `keep_fresh` says that it is too old.
- An answer that nobody uses is thrown away after 30 seconds. So is every one when the app sends a change, or when a header set with `cx.header` has changed since.
- Nothing is fetched early for people whose browser is set to save data.
- For a page that asks with `cx.fetch`, write `soon.fetch(address)`.

It makes requests for some pages that are never opened, so use it where the server can take that. In a test, `p.point_at("Tumbler")` rests the pointer on the link, and `p.early()` lists what was fetched. `examples/teas` has all of this.

**One request, without a cache:**

```blood
cx.fetch("products", "/api/products")          // in init, a handler or a derive
cx.request("save", "POST", "/api/items", json) // any method; the body is sent as JSON
cx.after("saved-note", 2000)                   // a timer
cx.stop("save")                                // give up on it

v.on_reply("products") { s, cx => if cx.ok() { ... cx.input() ... } }
```

The first text is a **tag**, a name of your choice that joins the request to its answer. `cx.status()` is the server's status, or 0 if no answer came.

- A newer request with the same tag takes the place of the older one.
- If the element with `on_reply` has left the page, the answer is dropped.
- A GET with no answer, or with a 429, 502, 503 or 504, is tried twice more, with a longer wait each time. Nothing else is repeated, so a save is never sent twice.

## Styles

A new app already looks good. `public/style.css` gives plain elements their looks: headings, links, forms, fields, buttons, lists, tables and dialogs, in light and dark, and on a phone. Its colours are at the top of the file. Change `--accent` and the whole app follows, the ready-made components too.

Two elements side by side have no space between them, so `v.a { ... }` and then `v.span { ... }` can read as one word. Put `v.text(" ")` between them, or a `gap` in your style. `platelix look` tells you when words run together.

On a phone, everything to press is at least 44 pixels tall, and fields have text of at least 16 pixels, because an iPhone zooms into the page for anything smaller. Keep that in mind when you write a smaller `font-size` of your own. To get the right keyboard, say what a field is for: `v.attr("type", "email")` for an address, `v.attr("type", "tel")` for a phone number and `v.attr("inputmode", "numeric")` for digits.

What you write yourself always wins over those looks. Write ordinary CSS, in a file beside the Blood file it belongs to:

```
app/card.blood      v.attr("class", "card")
app/card.css        .card { padding: 1rem; }  .card h2 { margin: 0; }
```

The build joins these files into `/app.css`, which `index.html` loads. Names stay as you wrote them.

`platelix check` finds names that do not match, and keeps files from getting in each other's way:

| It refuses | |
| --- | --- |
| A class in Blood that no style sheet has | It gives the nearest name, if it looks like a slip |
| A class in `card.css` that `card.blood` does not use | |
| A class of `card.css` used in another file | Use the component, or move the class to `public/style.css` |
| The same class in two such files | |
| A rule in `card.css` without a class, such as `li { }` | It would apply to the whole app |

`public/style.css` is for the whole page, and its classes may be used anywhere. So may those of `kit.css`, of other style sheets in the project and of a `<style>` in an HTML file. Unused classes there are not reported.

The check reads names where they are written: `v.attr("class", "card wide")`, or a choice such as `if on { "open" } else { "" }`. In `"kind-${kind}"` it checks that some class starts so. A name that comes from elsewhere is not checked, but its text counts as used if it is in the file. When something other than CSS needs a class, put `// platelix: class` on the line above.

### Light or dark

A new app follows the person's system. To let them choose, call `cx.choose_theme` from a button:

```blood
v.on_saved("platelix-theme") { s, cx =>
    cx.set(mut s.theme, cx.saved() ?? "")
    cx.choose_theme(cx.saved() ?? "")       // also when another tab changes it
}
v.button { v =>
    v.on_click { s, cx =>
        cx.choose_theme("dark")             // or "light", or "" to follow the system again
        cx.set(mut s.theme, "dark")
    }
    v.text("Dark")
}
```

It is remembered for the next visit. It sets `color-scheme` and `data-theme` on `<html>`, so write your colours with `light-dark()`, as `public/style.css` does. A media query does not follow it.

**No flash.** When an app uses `cx.choose_theme` or `v.theme_button`, `platelix build` puts a short script in the head of its pages, and allows it in the content policy. It sets the choice before the page is drawn, so a dark page does not start out white. `platelix dev` leaves it out, so there you can see a flash. If your server makes the pages, put `platelix.theme_script()` in the head, before the style sheets, and add `platelix.theme_policy()` to `script-src` in your content policy.

## Testing without a browser

A test uses your app the way a person does, by the names they see. No browser opens, so tests are quick.

```blood
test "a click counts" {
    let p = platelix.Page.open(init, app, "/")
    p.press("Clicked 0 times")
    p.expect("Clicked 1 times")
}
```

`platelix test` runs every file whose name ends in `_tests.blood`. When something is not there, the message says what the test looked for and prints the page as it is.

| To do something | |
| --- | --- |
| `p.press("Save")`, `p.press_in("Tea", "Delete")` | Press a button, link, checkbox or radio button, or the one in the row that mentions Tea |
| `p.fill("Email", "a@b.c")`, `p.choose("Size", "Large")` | Fill in a field, by its label |
| `p.fill_in("Tea", "Amount", "3")` | Fill in the field nearest to the text "Tea", when several have the same label |
| `p.key("Escape")`, `p.focus("Email")`, `p.leave()` | Press a key, or come to or leave a field |
| `p.visit("/about")`, `p.back()`, `p.forward()` | Go to an address |
| `p.answer("/api/items", 200, json)` | Answer a request, as the server would. `p.waiting()` lists the requests that wait for one |
| `p.point_at("Tea")` | Rest the pointer on a link with `v.before_click`. `p.early()` lists what is fetched |
| `p.wait(2000)` | Let time pass for `cx.after` |

| To look | |
| --- | --- |
| `p.expect("Saved")`, `p.expect_gone("Saved")` | Text on the page |
| `p.heading()`, `p.items()`, `p.value("Email")`, `p.disabled("Save")`, `p.ticked("Done")` | One thing |
| `p.focused()`, `p.address()`, `p.title()`, `p.said()` | Where the cursor is, the address, the tab's title, and what a screen reader was told |
| `p.outline()` | The whole page as text. Print it with `dbg` |

| What the browser offers | |
| --- | --- |
| `p.widgets("chart")`, `p.widget_sends("chart", 0, "Monday")` | The texts the widgets have, and an event from one |
| `p.waiting()[0].headers` | Such as `["authorization: Bearer x"]` |
| `platelix.Page.open_saved(init, [("theme", "dark")], app, "/")`, `p.saved("theme")` | What the browser remembers at the start, and now |
| `p.save_elsewhere("theme", "dark")`, `p.forget_elsewhere("theme")` | Another tab |
| `p.copied()`, `p.deny_copy()` | The clipboard |
| `p.accept(url)`, `p.message(url, text)`, `p.disconnect(url)`, `p.sent(url)`, `p.connections()` | WebSockets |

**What a test does not see:** how the page looks, your CSS, and the browser's own checks of a form. Look at those in a browser, or with [`platelix look`](#seeing-every-page-at-once).

`examples/connect` uses all of this, and `tests/connect.mjs` has a server for it.

## Letting your agent use the app

An agent can write code without ever seeing what it made. With these commands it can use the app as a person would. Keep `platelix dev` running, and then:

```sh
platelix see                        # the page as text: headings, buttons, links and fields by name
platelix see --picture              # and a picture of it
platelix do press "Add"             # press something; add "text near it" if several have that name
platelix do type "Name" "Ann"       # fill in a field, or pick an option; --enter presses Enter too
platelix do go /about               # open another page
platelix why                        # what the last steps changed, and why
```

```text
address /
main
  heading "Shopping"
  textbox "What to buy" = "Milk"
  button "Add"
```

Every `do` prints the page as it is afterwards. If a name is wrong, the message says which names there are. After you save a file, the next command waits for the new version.

The agent has a page of its own, in a browser without a window. Your tab stays as you left it. But it is the real app: what it saves goes to the server that you run.

This needs Chrome, Edge or Chromium on your computer. Only a program on your computer that can read your project can ask.

**As an MCP server.** If your agent takes tools that way, give it the command `platelix mcp`, to be run in the project's folder. It has eight tools: `see`, `press`, `type`, `go`, `why`, `check`, `test` and `review`. It uses the `platelix dev` that is running, or starts one itself.

## Putting it online

One command builds the app and puts it online:

```sh
platelix deploy netlify
```

It works with `cloudflare`, `netlify`, `vercel` and `github`. Platelix builds the app, adds what that host needs, and then runs the host's own tool, which asks you to sign in and to pick or make a site the first time. Platelix never sees your password or keys. Next time, `platelix deploy` alone is enough: it remembers the host.

- **Cloudflare Pages** and **Netlify** read the `_headers` that the build writes. On Netlify every address that is not a file gets `index.html`, unless the site has a `404.html`.
- **Vercel** does not read `_headers`, so the same headers go in `dist/vercel.json`. A `vercel.json` of your own in `public/` is used instead.
- **GitHub Pages** gets the site on a branch called `gh-pages` of the repository that `origin` points to, in the folder named after the repository. Turn it on once in the repository's settings, under Pages: "Deploy from a branch", `gh-pages`. A site with its own domain has `public/CNAME`, and is served from the top.
- `--name` gives the site another name on Cloudflare than the app's. `--base`, `--most` and `--whole` are those of `platelix build`.
- `--dry-run` builds and gets `dist/` ready, and says what it would run, without running it.
- A project with a server in `server/` has to put that on its own host. See [Cloudflare Workers](#cloudflare-workers) and [Rendering on a server](#rendering-on-a-server).

To put it somewhere else, build it yourself:

```sh
platelix build
```

This writes a folder called `dist/`. Put it on any host that serves a folder. The build ends with a table of what every file weighs, and what a visitor loads before the front page runs. To keep it small, use `platelix build --most 60kb`: it fails when the front page needs more, and leaves the last build as it was.

**A page for every address.** If the app has pages that are not HTML files, the host should answer them with `index.html`. Cloudflare does unless there is a `404.html`. For Netlify, put a file `_redirects` in `public/` with the line `/* /index.html 200`.

**File names.** `app.wasm`, `app.css` and the framework's scripts get a name that changes with their contents, such as `app.4f3a9c1b2d.wasm`, so a browser never mixes two versions. Go on writing `/app.wasm` and `/platelix.js` in `public/`: the build changes them in your pages and scripts. Files of your own keep their names, and pages ask for your scripts and styles with a version, as in `/start.js?v=8c1f...`. A tab that is still open from an older version asks whether to load the page again when it needs a file that is gone. If a server of your own writes pages that name these files, build with `--plain-names`.

**Safety and speed.** Netlify and Cloudflare read `dist/_headers`. It says which scripts may run (the **content policy**), lets browsers keep the files whose name changes for a year, and has pages and `sw.js` asked for again each time. A script or style inside your `index.html` is allowed by its contents. If the app loads something from another site, say so in the head of `index.html`, or the browser refuses it there:

```html
<meta name="platelix-allow" content="https://api.example.com wss://live.example.com">
```

Lines of your own go in `public/_headers`. They are added. A header that you name there for the whole site, under `/*`, is left out of ours.

**In two parts.** A large app does not have to arrive in full before the first page shows. The build runs your app's first pages, sees which functions they use, and puts the others in a file of their own, `app-rest.wasm`. The browser shows the page with the first file and brings the second one right after it.

There is nothing to do for this, and the app does not notice. If somebody presses a button that needs the second file a moment too early, the press waits and then happens. If the file does not arrive, the browser asks for it again until it does.

The build does this by itself when the first page then waits for at least 15 KB less. The todo app stays in one file. Over a slow phone connection (1.6 megabits a second), the first page of three larger examples was there 12 to 16% sooner, and over a very slow one (0.4 megabits) 16 to 23%. On a good connection it makes hardly any difference. The app in full takes a little longer, as there are two files to ask for.

- `platelix build --whole` keeps it in one file.
- `platelix dev` and pages with islands always use one file.
- Has `mount` been given data that differs from visitor to visitor, and does that lead to another first page? Then that page may wait for both files. Try `--whole` and see which is quicker.

**In a folder.** For a site at `https://example.org/shop/`:

```sh
platelix dev --base /shop/
platelix build --base /shop/
```

The app never sees the folder. In Blood, in tests and in `public/`, `/` is where the app begins: `v.link("/cart")` leads to `/shop/cart`, and `cx.request("got", "GET", "/api/items", "")` asks `/shop/api/items`. The same goes for style sheets, static pages, the sitemap, offline use and server functions.

- Give anything outside the folder its full address, with `https://`.
- Your own JavaScript has to look after itself: write `new URL("./data.json", import.meta.url)` in place of `"/data.json"`.
- A canonical address that you write yourself has to include the folder.
- Put the contents of `dist/` in that folder on the host, and the lines of `_headers` in the file at the top of the site.

**GitHub Pages** serves a project at `/NAME-OF-THE-REPOSITORY/`, so give that as `--base`. It has no way to set headers: browsers keep every file for ten minutes, and there is no content policy unless you put it in the head of `index.html` as `<meta http-equiv="Content-Security-Policy" content="...">`, copied from `_headers`. For unknown addresses it shows `404.html`: copy `index.html` to that name.

**nginx**:

```nginx
location / {
    root /srv/site;                 # what is in dist/
    try_files $uri $uri/index.html /index.html;
    include mime.types;             # must have application/wasm
    gzip_static on;                 # or: gzip on; gzip_types application/wasm text/css text/javascript;
    add_header Cache-Control "no-cache";
    add_header Content-Security-Policy "...";   # from dist/_headers
    add_header X-Content-Type-Options "nosniff";
}
location ~ "\.[0-9a-f]{10}\.(wasm|js|css)$" {
    root /srv/site;
    add_header Cache-Control "public, max-age=31536000, immutable";
    add_header X-Content-Type-Options "nosniff";
}
location = /_headers { return 404; }
```

## Parts of a page

When a page gets long, or you need the same thing twice, make a function of it. Such a part is called a **component**:

```blood
fn field(mut v: platelix.View<State>, label: str, body: (mut platelix.View<State>) -> ()) {
    v.label { v =>
        v.text(label)
        body(mut v)
    }
}
```

Use it with `field(mut v, "Name") { v => ... }`. It remembers nothing itself: what it needs is in `State`.

## Components with their own state

Sometimes each copy of a part has something of its own to remember, such as whether a card is open. Keep one `Parts` in the app's state for each kind of component, and open one for each copy:

```blood
pub struct Card { pub open: platelix.Signal<bool> }
pub struct State { pub cards: platelix.Parts<Card> }   // Parts.new() in init

fn card(mut v: platelix.View<State>) {
    v.component({ s, cx, me => s.cards.open(me, Card { open: cx.signal(false) }) }) { v, me =>
        v.button { v =>
            v.on_click { s, cx => s.cards.edit(me) { c => cx.update(mut c.open) { x => x = !x } } }
            v.show { s, r => if r.get(s.cards.at(me).open) { "Hide" } else { "Show" } }
        }
    }
}
```

Each copy keeps its state while it stays on the page, even when its row moves. If it leaves and comes back, it starts again.

## Ready-made components

Platelix comes with a kit of parts that look alike, in light and dark, on a phone, and from right to left. They work with the keyboard and follow the [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/), the usual rules for such parts. `examples/gallery` shows every one, with its code.

An app carries only the code of those it uses. New projects have `public/kit.css` for their looks: change the values at its top, or replace the file.

There are three kinds:

- **A class on plain HTML.** `v.button { v => v.class("kit-primary"); v.text("Save") }`. All these names begin with `kit-`.
- **A value and a handler**, for one value that you keep in a `Signal`:

```blood
v.switch_field("Notifications", { s, r => r.get(s.alerts) }) { s, cx => cx.set(mut s.alerts, cx.ticked()) }
```

- **A state of its own**, for parts that remember more than one thing. A closure reads it, and the handler passes on what the person did:

```blood
v.menu("More", ["Rename", "Delete"], { s, r => r.picker(s.more) }) { s, cx =>
    if cx.pick(mut s.more) is .Some(item) { ... }
}
```

### Actions

| What | How |
| --- | --- |
| Buttons | The classes `kit-primary`, `kit-danger`, `kit-quiet`, and `kit-icon` for one with only a sign, which needs an `aria-label` |
| Several in a row | `kit-buttons` around them |
| A button that stays pressed | `kit-toggle`, with `v.bind("aria-pressed")` |
| Menu | `v.menu`, state `cx.picker("")`. Arrows, Home, End, first letters, Escape |
| A hint | `v.tooltip("Copies the link")` inside the button, after its attributes. Shows for the pointer and for the cursor; Escape hides it |

### Fields

| What | How | In the handler |
| --- | --- | --- |
| Text | `v.field`, `v.text_area`, see [Forms](#forms) | `cx.enter(mut s.name)` |
| Drop-down | `v.select_field` | `cx.input()` |
| One of a few | `v.radio_field`, or `v.segments` for a bar | `cx.input()` |
| On or off | `v.check_field`, or `v.switch_field` for what works at once | `cx.ticked()` |
| A number | `v.number_field("Seats", 1, 8, 1, ...)`, or `v.slider` when the exact number matters less. Least, most and step, all `i64` | `cx.set_number(mut s.seats)` |
| Suggestions | `v.combobox`, state `cx.picker("")`. Arrows, Enter, Escape | `cx.pick(mut s.city)` |
| Several short texts | `v.chip_field`, state `cx.chips([], "Remove")`. Enter or a comma adds, Backspace takes the last away | `cx.edit_chips(mut s.tags)` |
| A date | `v.date_picker`, state `cx.date_picker(.None, today)`. Arrows, Home, End, Page Up, Page Down, Enter, Escape | `cx.pick_date(mut s.due)` |
| Files | `v.file_field("Photos", "Drop them here, or choose", ...)`, see [Sending files](#sending-files) | `cx.files()` |

Read chips with `r.chip_texts(s.tags)`, and in a handler with `cx.chip_texts(mut s.tags)`, which also takes what was typed and not yet added.

### Finding the way

| What | How |
| --- | --- |
| Tabs | `v.tabs` and a `v.tab_panel` for each. The open one is any `Signal<str>`, or in the address. Left, Right, Home, End |
| Pages of a list | `v.pagination("Orders", { s, r => platelix.Paging.new(r.get(s.page), 12) }) { s, cx => ... cx.number() ... }` |
| Where you are | `<nav class="kit-path">` with an `<ol>` of links |
| Steps | `<ol class="kit-steps">`; the one in use has `aria-current="step"` |
| A list of pages beside the page | `kit-side` around a `<nav>` and the page. On a phone the list goes on top |

### Over the page

| What | How |
| --- | --- |
| Dialog | `v.dialog`, see [Accessibility](#accessibility) |
| A question before something that cannot be undone | `v.confirm("Delete this list?", "Its 12 tasks go too.", "Delete", "Keep it", ...)`, with `cx.agreed()` in the handler. The cursor starts on the safe answer |
| Drawer, from the side | `v.drawer`, used like `v.dialog` |
| Popover | `v.popover("filters", "Filters") { v => ... }` |
| Lines that fold | `kit-folds` around several `v.fold("help", "Question") { v => ... }`. Opening one closes the others with the same first word |

### Telling

| What | How |
| --- | --- |
| Short messages | `v.toasts`, state `cx.toasts()` |
| Alert on the page | `kit-alert` with `kit-good`, `kit-warn` or `kit-bad`. Give it `role="alert"` if it appears while the page is in use |
| Badge | `kit-badge`, with the same three |
| How far | `v.progress_bar("Sending") { s, r => .Some(percent) }`, or `.None` while nobody can say |
| Waiting | `kit-spinner` on a text with `role="status"`, or `kit-skeleton` where something will be |
| Nothing here yet | `kit-empty` around a heading, a sentence and a button |

### Things

| What | How |
| --- | --- |
| Cards | `kit-card`, and `kit-cards` around several. `kit-figure` for a large number |
| A person | `kit-avatar` on a picture, or on a `<span>` with their first letters |
| Facts | `kit-facts` on a `<dl>` |
| Table that sorts | `v.sort_heading`, state `cx.order("Name")` |
| Tree | `v.tree`, state `cx.tree(nodes)`. Arrows, Home, End, Enter, first letters |
| Grid to edit | `v.grid` and `v.grid_cell`, state `cx.grid()`. Arrows, Home, End, Page Up, Page Down, Enter, F2, Escape |
| Slides | `v.carousel("Photos", 3, { s, r => r.get(s.slide) }, { s, cx => cx.slide(mut s.slide) }) { v, i => ... }`. `s.slide` is a `Signal<u64>` that starts at 1. It never moves by itself |

### More about some of them

**Combobox.** It shows what `cx.offer` gave it, 50 at most. For a list you have, use `platelix.matching`. For a list on a server, ask with a `Cache` in the same `derive`. The person can also type something that is not on the list, and then `r.picked` is `""`. To refuse that, show an error under it with `cx.refuse(mut s.city, "Pick a city from the list.")`.

**Toasts.** They go after six seconds, and wait while the pointer or the cursor is on them. One with a button stays until it is pressed or closed: `let id = cx.toast_with(mut s.toasts, "Removed Tea", "Undo")`, and `cx.toasted` answers `.Some(id)` when it is pressed. While a dialog is open nothing outside it can be reached, toasts included, so show what matters inside the dialog.

**Sorting.** To keep the order in the address, give `v.sort_heading` a `platelix.OrderView` made from `r.query`, and use `cx.input()`, the column's label, in the handler.

**Date picker.** It is a field that can be typed in, with a calendar beside it. `r.date(s.due)` is the date, or `.None` while there is none or it is not allowed. `cx.date_range` sets the first and last day. The app has no clock, so give it today's date with the data the page starts from: `data: new Date().toLocaleDateString("sv")` in `mount`, and `platelix.date_of(cx.input())` in `init`. The field shows its own errors. `cx.refuse_date` shows yours, such as for a date that is missing.

It speaks English until `cx.date_words` gives it other words. `words.lang_calendar(lang)` has the names of months and days, the day a week starts with and how a date is typed. The few sentences are yours:

```blood
v.derive { s, r, cx =>
    let lang = r.get(s.lang)
    cx.date_words(mut s.due, platelix.DateWords {
        calendar: words.lang_calendar(lang), choose: words.choose(lang), earlier: words.earlier(lang), later: words.later(lang)
        wrong: words.wrong(lang, "{date}"), outside: words.outside(lang, "{date}")
    })
}
```

**Tree.** It is made from a flat list of `platelix.TreeNode { id, parent, text, more }`. `more: true` is for a branch whose entries come later: opening it answers `.Load`, and `cx.tree_add` puts them in. Every open row is on the page, so use it for hundreds of entries, not thousands.

```blood
v.tree("Files", { s, r => r.tree(s.files) }) { s, cx =>
    match cx.tree_step(mut s.files) {
        .Some(.Pick { id }) => cx.set(mut s.shown, id),
        .Some(.Load { id }) => cx.fetch("files", "/api/files/$id"),
        .None => {}
    }
}
```

**Grid.** It is a table whose cells are reached with the arrow keys. Enter, F2 or a second press asks to change one. Your handler decides: `cx.grid_edit` opens a field with a text, and `.Save` brings back what was typed. Leaving the cell saves too, and `cx.grid_refuse` keeps the field open with an error.

```blood
v.derive { s, r, cx => cx.grid_rows(mut s.grid, r.get(s.ids)) }
v.grid("Stock", ["Item", "Price"], { s, r => r.grid(s.grid) }, { s, cx => change(mut s, mut cx) }) { v =>
    v.thead { v => v.tr { v => heading(mut v, "Item"); heading(mut v, "Price") } }
    v.tbody { v => v.each({ s, r => r.get(s.ids) }) { v, id =>
        v.tr { v =>
            v.grid_cell(id, 1) { s, r => name(s, mut r, id) }
            v.grid_cell(id, 2) { s, r => price(s, mut r, id) }
        }
    } }
}
```

For thousands of rows use `v.long_rows` as its body, and end the handler with `cx.grid_follow(s.grid, mut s.rows)`. A person can change only whole cells of text so far, and cannot select or copy several cells.

`examples/gallery` shows all of them. `examples/kit` is a small app with some, and `examples/office` has the date picker, the tree and the grid, in English and Arabic.

## Changes that show at once

When a person ticks a task, they should not have to wait for the server. `cx.attempt` shows the change straight away and sends it. If the server refuses, the change is taken back.

Write what the change does as a function of its own, which gets the request:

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

Give both calls the same function.

- If the server refuses one change, that one goes and the others stay, whatever order the answers come in.
- If the same address is being loaded at that moment, that request is called off and made again afterwards, so an old answer cannot undo a new change.
- If there is no answer, or the server fails with a 5xx, the address is asked for again, as nobody knows what the server did.

`r.saving(cache, address)` says whether anything is still on its way.

For a new item let the app pick the id, or call `cx.refresh` once the server has agreed.

## Unsaved work

Ask before a person leaves a page with something they have not saved:

```blood
v.unsaved("Leave without saving?", "Stay", "Leave") { s, r => r.changed(s.name) }
```

Put it in the page it is about. While the closure answers true, links, `cx.go`, Back and Forward open this dialog if they lead to another path, and the address stays if the person does. Before a reload, a closed tab or another site, the browser asks in words of its own; no page can change those. `cx.redirect` and a change after the `?` do not ask.

`r.changed(field)` compares a field with what `cx.field` or `cx.reset` last put in it. After a save, call `cx.reset(mut s.name, saved_text)`, before `cx.go`. You can also ask about any other value, or use `r.saving(...)` from above.

The app still remembers what was typed after the page is left. If it should not come back, reset the field in `on_route`.

In a test: `p.press("Leave")`, `p.key("Escape")`, and `p.unsaved()` for whether the browser would ask.

## Remembering things in the browser

Keep a choice, such as light or dark, for the next visit:

```blood
v.on_saved("theme") { s, cx => cx.set(mut s.theme, cx.saved() ?? "light") }

cx.save("theme", "dark")
cx.forget("theme")
```

`on_saved` runs straight after the first page, before the person sees it unless a server made that page, and again when another tab changes the value. `cx.saved()` is `.None` when there is nothing.

- Put it above an `on_route` that needs the value. If a first request needs the value, make it inside `on_saved`.
- If the browser's storage is full or not allowed, nothing is kept. The console says so, and the app goes on.
- **Any script on your site can read what is saved.** For a sign-in, an `HttpOnly` cookie is safer.

## When things go wrong

**If you can foresee it,** such as a list that does not load, show the problem in that part of the page, with a button to try again:

```blood
v.guard("Try again",
    { s, r => if r.failed(s.tasks, TASKS) { "Could not load the tasks." } else { "" } },
    { s, cx => cx.refresh(mut s.tasks, TASKS) },
) { v => list(mut v) }
```

While the first closure answers a message, `v.guard` shows that message in place of the part. For a failure in the app's own work, keep the message in a `Signal`, and clear it in the second closure.

**If you cannot,** as with a failed `assert` or a division by zero, Platelix undoes the one click or key that caused it. The state, the page and the address are as they were before, and nothing was sent. The rest of the page goes on. The browser console has the error, and so has anything that listens for `error` events. Tell the person:

```blood
v.on_crash { s, cx => cx.toast(mut s.toasts, "That did not work. Nothing has changed.") }
```

A page that fails while it opens leaves the person on the page before.

An endless loop is not caught, and freezes the page. [How it works](how-it-works.md#when-the-app-fails) has the other limits, and says why going on is safe.

In a test, `p.crash()` runs `on_crash`. A real failure ends a test, so try those in a browser.

## Long lists

`v.each` makes every row. For thousands of rows use `v.long_list`, which makes only the rows near the part that is in view:

```blood
pub struct State { pub ids: platelix.Signal<Vec<u64>>, pub log: platelix.LongList }   // cx.long_list(40) in init

v.derive { s, r, cx => cx.fit(mut s.log, mut r, s.ids) }
v.scroll_area("Log") { v =>
    v.long_list({ s, r => r.long_list(s.log) }, { s, cx => cx.scrolled(mut s.log) }) { v, id =>
        v.p { v => ... }
    }
}
```

- **Height.** Give `cx.long_list` the usual height of a row in pixels. Rows may differ, as each is measured when it is first seen. A close guess makes the scroll bar truer.
- **What scrolls.** The list follows whatever scrolls around it: a `v.scroll_area`, an element of your own, or the page.
- **Changes above** what is being read do not push it. `cx.go_to_row(mut s.log, id)` brings a row to the middle.
- **Typing in a row.** The row with the cursor is kept when it scrolls out of sight, so nothing typed is lost. Other rows are made again when they come back, so keep what matters in state, not in the page.
- **Screen readers** are told each row's place and how many there are.
- **Tables.** Use `v.long_rows` in place of `v.tbody`, with `table-layout: fixed`. Its comment in [the function list](PLATELIX-API.md) says what the `<table>` needs.

What it cannot do:

- The browser's own Find and printing see only the rows that are there, so give a long list a search field.
- Browsers limit how tall a page can be, which comes to roughly 400,000 rows of 40 pixels.
- Do not put one long list inside another.

It needs the last rules of `kit.css`. `examples/log` has long rows of differing height, in a list and in a table.

### Loading more as you scroll

When a list comes from a server a page at a time, keep the items yourself and let a `platelix.More` keep track of what comes next:

```blood
pub struct State { ..., pub more: platelix.More }   // cx.more("posts", "/api/posts") in init

// Straight after the list, in whatever it scrolls with:
v.load_more({ s, r => r.more(s.more) }, { s, cx => cx.load_more(mut s.more) })

// On an element that is always there:
v.on_reply("posts") { s, cx =>
    let .Some(page) = cx.loaded(mut s.more) { move text => (try std.json.decode<Posts>(text)).ok() } else { return }
    for post in page.posts { ... }                       // put them in your list
    if page.next > 0 { cx.next_page(mut s.more, "/api/posts?from=${page.next}") }
}
```

The next page is asked for when the person gets near the end, one at a time. There is also a "Load more" button, for a keyboard or a screen reader. If a page fails, the list says so, and the button tries again.

- **What comes next** is any address, so it can hold a page number or a marker from the last answer. If you do not call `cx.next_page`, that was the last page, and the list says so.
- **A new search:** empty your list and call `cx.start_over(mut s.more, address)`. An answer to the old search is not taken.
- **In another language:** `cx.more_words(mut s.more, platelix.MoreWords { ... })`.
- **In a test,** `p.scroll_to_end()` does what scrolling does.

It works after `v.each` and after `v.long_list`. `examples/feed` has all of this.

## Pictures and fonts

```blood
v.photo(platelix.Photo.new("/tea.jpg", "A cup of tea", 1200, 800)) { v => v.class("cover") }
```

Give the address, what the picture shows, and the width and height of the file. The page then keeps room for the picture and does not jump when it arrives. It loads when the person gets near it. For a picture at the top of the page, add `.at_once()`.

**Smaller copies for phones.** Say which widths you want, and how wide the picture is on the page:

```blood
platelix.Photo.new("/tea.jpg", "A cup of tea", 1200, 800).smaller([480, 960], "100vw")
```

`platelix build` makes the copies, and each browser picks the one that fits. This needs ImageMagick on the computer that builds, or `sips`, which every Mac has. Without either, everything still works, but phones load the large picture, and the build tells you. Write the address and the widths out in full, or `platelix check` stops: the build could not find them.

`platelix look` tells you when a picture is much larger than it is shown.

**Fonts.** Put the `.woff2` file in `public/` and an `@font-face` in `public/style.css`. The build has the page ask for the first two at once, so text changes its looks sooner. Add `font-display: swap;` to each `@font-face`, or the text stays invisible until the font is there. The build reminds you.

## Motion

Let things fade in and out, and slide to their new places:

```blood
v.ul { v =>
    v.animate_moves()                 // rows slide to their new places
    v.each({ s, r => r.get(s.order) }) { v, id =>
        v.li { v =>
            v.animate()               // fades in when added, and out before it is removed
            ...
        }
    }
}
```

Put `v.animate` on the outermost element of a row or a `when`. When something is removed, its state is gone at once. Only a picture of it stays until the animation ends, and nobody can press it or reach it. Dialogs and toasts have both already.

`kit.css` sets how it looks. For something else, write rules for `[data-leave]`, `[data-leaving]` and `@starting-style`:

```css
.card[data-leave] { transition: scale .2s; }
.card[data-leaving] { scale: .9; }
```

Without a transition in CSS a part leaves at once. To cross-fade between pages, pass `{ fadePages: true }` as the third argument of `mount` in `start.js`. Browsers that cannot do this switch at once.

Nothing moves for people who have asked their system for less motion. `v.animate_moves` measures every row on each change, so keep it to a few hundred rows, and do not use it on a long list. In a browser test, an element with `data-leaving` is on its way out.

`examples/motion` uses all of this.

## Languages

Offer your app in several languages. Put the texts of each language in a file named after it, in a folder `words` beside `package.blood`. This is `words/en.json`:

```json
{
  "hello": "Hello, {who}",
  "items": { "one": "{n} thing to buy", "other": "{n} things to buy" },
  "total": "{sum:number} in all",
  "due": "Due on {day:date}"
}
```

`words/mr.json` has the same names in Marathi, and `words/ar.json` in Arabic. `platelix check`, `build` and `dev` turn them into `words.blood`, where every text is a function:

```blood
words.hello(lang, "Asha")
words.items(lang, 3)                       // "3 things to buy", "३ वस्तू घ्यायच्या आहेत"
words.total(lang, 123450)                  // "123,450 in all", "१,२३,४५०"
words.format_date(lang, day)               // "January 5, 2027", "५ जानेवारी, २०२७"
```

So a misspelt name or a value of the wrong kind does not compile. The check also refuses:

| | |
| --- | --- |
| A text that one language lacks, or has and the others do not | |
| A text that the app does not use | |
| `{hwo}` in one language where the others have `{who}` | |
| A plural without a form that the language needs, or with one it never uses | English has 2 forms, Arabic has 6 |

In a text, `{x}` is a text, `{n}` in a plural is its count, `{x:number}` a number, `{x:date}` and `{x:short_date}` a `platelix.Date`, and `{{` a brace. Texts are never HTML. The main language is the `lang` of `index.html`, and the others are compared with it.

**In the app**, keep the language in a `Signal` and build the page from it:

```blood
v.main { v =>
    v.language { s, r => words.lang_tag(r.get(s.lang)) }
    v.each({ s, r => [words.lang_key(r.get(s.lang))] }) { v, key => page(mut v, words.lang_at(key)) }
}

fn page(mut v: platelix.View<State>, lang: words.Lang) {
    v.h1 { v => v.text(words.title(lang)) }
}
```

What is inside the `each` is built again when the language changes. Your state stays, but the state of components in it starts again. For a part that must not be built again, such as the language menu itself, use `v.show { s, r => words.title(r.get(s.lang)) }`. Do not compare state with a translated text: keep "is the second tab open" and not the tab's name.

**Right to left.** `v.language` sets `lang` and `dir` on `<html>`. In a language that is written from right to left the page turns round, and the left and right keys of tabs do too. `kit.css` follows, and your own CSS does if it says `margin-inline-start` and `text-align: start` in place of left and right.

**To start in the reader's language**, give `mount` the option `data: navigator.languages.join()`, and in `init` use `words.lang_pick(cx.input())`. Keep their choice with `cx.save`. On a server, give `lang_pick` the `Accept-Language` header, and send `<html${page.html_attrs}>`.

**The ready-made components** say only what you give them, except in toasts: `cx.toast_words(mut s.toasts, words.messages(lang), words.close(lang))` in a `derive`. What the browser asks when an app cannot go on at all is the option `stopped` of `mount`.

Numbers are whole, and dates are of the Gregorian calendar without a time. For money, write the sign in the text. Every language is part of the build, so a dozen long ones make it larger.

`examples/languages` and `examples/languages_server` are a complete pair, in English, Marathi and Arabic.

## Accessibility

An app should also work for people who use a keyboard or a screen reader, a program that reads the page aloud. Some of it needs nothing from you:

- After a page change the cursor goes to the new page's `<h1>`, as it would after a page load, so give each page one. It stays put when the heading and the pressed link both remain, as with tabs inside a page, or when your handler moved it.
- `v.field` joins its label and error to the input, and `cx.focus_error()` goes to the first problem.

**Dialogs.** The rest of the page cannot be reached while one is open, and closing it returns the cursor.

```blood
v.dialog("Delete this list?", { s, r => r.get(s.asking) }) { v =>
    v.on_dismiss { s, cx => cx.set(mut s.asking, false) }   // the Escape key
    v.button { v =>
        v.on_click { s, cx => delete(mut s, mut cx) }
        v.text("Delete")
    }
}
```

**Say what changed.** `cx.say("3 results")` has a screen reader say something that changed out of sight.

Give a page one `v.main`, and an `aria-label` to each `v.nav` when there are several.

Every example passes an automatic check for the WCAG 2.2 A and AA rules, but such a check finds only part of what can be wrong. **Nobody has tried Platelix with a screen reader yet**; reports are very welcome.

## Server functions

A page can call a function that runs on your server. You write no address, no JSON and no status codes, and if the two sides do not match, the app does not compile.

**1. Say what can be called**, in a package that both sides use. It has the name, what it takes and what it gives back:

```blood
namespace tasks_api

@derive(std.Json)
pub struct NewTask { pub title: str }

pub fn mine() -> platelix.ServerFn<platelix.Nothing, Mine> { .Read("mine") }
pub fn add() -> platelix.ServerFn<NewTask, Task> { .Change("add") }
```

**2. Call it from the page**, and say what to do with the answer:

```blood
v.on_submit { s, cx => cx.submit_call(mut s.form, tasks_api.add(), tasks_api.NewTask { title: cx.text(s.title) }) }

v.on_called(tasks_api.add()) { s, cx, move got =>          // on an element that is always there
    match move got {
        .Done(task) => { ... }
        .Refused(no) => {
            cx.finish(mut s.form, no.message)              // about the whole
            cx.fault(mut s.title, no.about("title"))       // beside the field
            cx.focus_error()
        }
        .Failed => cx.finish(mut s.form, "We could not reach the server. Try again."),
    }
}
```

**3. Answer on the server:**

```blood
pub fn handle(req: platelix.WebRequest) -> platelix.WebAnswer {
    if req.is_call() {
        let c = req.calls(10_000)                          // bytes at most
        c.on(tasks_api.mine()) { _ => mine(req) }
        c.on(tasks_api.add()) { given => add(req, given) }
        return c.answer()
    }
    ...
}

fn add(req: platelix.WebRequest, given: tasks_api.NewTask) -> platelix.Outcome<tasks_api.Task> {
    if given.title.is_empty() { return platelix.Outcome.refuse(platelix.Refusal.new("").on_field("title", "Write what is to be done.")) }
    ...
    platelix.Outcome.done(task)
}
```

`handle` is the function under [Cloudflare Workers](#cloudflare-workers), which also runs in Node.

**Reading and changing.** Choose one for each function:

| `.Read` | `.Change` |
| --- | --- |
| Looks something up | Saves, sends or deletes something |
| May be repeated after a failure | Is never repeated by itself |
| A newer call takes the place of the one before it | Each one is answered |
| What it takes is in the address, so in logs too | Is taken only from this site's own pages |

After `.Failed`, nobody knows whether a change was made. `cx.called_with(tasks_api.add())` says which change an answer is about.

**What stays yours to check, in every function:**

- **Who is asking, and whether they may.** Anyone can write a request by hand, with any values of the right types. Find out who it is from the cookie, never from what was sent, and look up whose the thing is before you change it.
- **The values.** Only their types are checked.
- **What goes back.** All of `Outcome.done` and of a `Refusal` can be read in the browser. For a fault that is yours use `Outcome.fail()`: the page gets `.Failed` and no reason.
- **How often.** There is no limit on the number of calls.

**In a project**, make three packages: `app/`, one such as `api/` for the types, and `server/`, with `platelix_web` in its `exports.blood`. Name them in `workspace.blood`. `platelix dev` then runs the server as well, with `env` from what `server/dev.mjs` exports, and `platelix build` puts it in `dist-server/`, apart from `dist/`. `platelix check` refuses an app that depends on `server/`, also by way of another package, so nothing of the server ends up in the browser. To copy: `examples/tasks`, `examples/tasks_api` and `examples/tasks_server`.

**With a database.** A function asks for what it needs as `handle` does: `platelix.Outcome.ask([request], "got")`, and it is called again with `req.answers`. A request to `service://STORE/path` goes to `env.STORE.fetch`, if `worker` was given `services: ["STORE"]`: on Cloudflare a service binding, elsewhere an object of your own.

**Kept in the page.** The page keeps no answer unless you say so: `cx.want(mut s.tasks, tasks_api.mine().at(platelix.Nothing {}))`, and in its `on_data` `cx.received(mut s.tasks) { move text => tasks_api.mine().decode(text) }`. For [changes that show at once](#changes-that-show-at-once), `add().at(x)` and `add().body(x)` are what `cx.attempt` sends.

**Before JavaScript has arrived,** a form with `method`, `action` and names does the same. `req.form_call(10_000, tasks.init, data, tasks.app, "/", calls)` fills in the app, has the same `calls` answer what it sends, and gives back an answer to send or the data to show the page again.

**In a test,** the page can use the real server. The cookie says who is asking, and the last closure stands in for the database:

```blood
let cookie = "session=ann1"
p.press("Add")
p.serve(mut cookie, tasks_server.handle) { r => db.reply(r) }
p.expect("That is on your list already.")
```

### Keeping an answer for everyone

If many people ask for the same thing, the server can make it once and send it to all of them for a while. This is often called caching. Nothing is kept unless you say so, in the place where the page or function is answered:

```blood
// A page:
"/" => req.kept("front", platelix.Keep.seconds(60)) { r => front(mut r) },

// A server function, in place of c.on:
c.keep(market.prices(), platelix.Keep.seconds(60)) { _, r => prices(mut r) }
```

`front` and `prices` run only when there is no answer, or when it is too old. If many people ask at the same time, they run once and everyone waits for that.

**Nobody gets what belongs to another person.** What makes the answer gets `r`, a `SharedRequest`. It has the address, the settings and the answers of other servers, and it has no cookie.

- It cannot use `req` or anything else from around it. `platelix check` refuses that.
- Reading `cookie` or `authorization`, or setting a cookie, gives an error. The log says what to do.
- For any other header that you read with `r.header("...")`, one answer is kept for each value.
- The code around `req.kept` still runs for every request. Check there who may see the answer: people whom you turn away stay turned away.
- A header that you add outside goes to that person only: `req.kept(...) { r => ... }.header("set-cookie", ...)`.

What *you* write in the answer is not checked. If you give `Keep.per` a name or a number that says who is asking, keep that text exact, or better, do not keep the answer at all.

| | |
| --- | --- |
| `Keep.seconds(60)` | How long an answer is good |
| `.show_old(300)` | For 300 seconds more, send the old answer at once while a new one is made |
| `.per(language(req))` | One answer for each of these texts. Inside, the field `per` has it. Use it for a language or a country, chosen from a short list |
| `.about("prices")` | What it shows, for `changed` |

**When something changes,** say so, and the answers of that name, or about it, are dropped:

```blood
platelix.Outcome.done(platelix.Nothing {}).changed("prices")        // or on a WebAnswer
```

Whoever made the change then sees the new page. An answer that was being made from the old data is not kept either.

**What is never kept:** answers to anything but `GET`, a `Change`, files, answers in parts, and every answer whose status is not from 200 to 299. An error is sent, and the next person tries again.

**Where it is kept.** Each place has its own copy, so `changed` reaches only the place where it is called. The others go on until the time is over, so choose a time that you can live with.

- **In Node,** in the memory of the process: 50 MB, or `worker(module, { keep: { most: 200_000_000 } })`. What was used longest ago goes first, and one answer can take a quarter of it at most. A restart begins empty.
- **On Cloudflare,** in the cache of each data centre. There, several people can have the same answer made at the same time. It is tested with workerd and has not run on Cloudflare itself, where this cache may do nothing on some addresses, such as previews.

Browsers are not told to keep anything. `platelix dev` adds the header `x-platelix-kept` with `new`, `kept` or `old`, and `platelix review` names every answer that a change begins to keep.

**In a test,** several people can ask the same server, and you can let time go by:

```blood
let site = platelix.TestSite.open(market_server.handle)
let ann = site.get("/", "session=ann") { ask => db.reply(ask) }
let bob = site.get("/", "session=bob") { ask => db.reply(ask) }
assert ann.text() == bob.text() && site.made() == 1
site.pass(61)
```

`site.call(market.prices(), platelix.Nothing {}, "") { ... }` calls a server function. `examples/market` and `examples/market_server` have all of this.

## Sending files

```blood
v.input { v =>
    v.attr("type", "file")
    v.on_change { s, cx => cx.set(mut s.chosen, cx.files()) }
}
```

`cx.files()` gives each file's name, size and kind. The contents stay in the browser until `cx.upload(tag, url, "field", file)` sends them. The answer goes to `on_reply(tag)`, and `v.on_progress(tag)` runs along the way with `cx.percent()`. Check the size and kind again on the server.

## Live updates

Let the server send news to an open page, such as a new order. `cx.listen("live", "/api/live")` stays connected, and each message runs `on_reply("live")`. The server sends **server-sent events**, a simple kind of answer that never ends.

If the connection breaks, the browser makes a new one by itself. It closes with `cx.stop("live")`, or when the element with `on_reply` leaves the page.

`examples/files` has this and sending files, and `tests/files.mjs` has a server for it.

## WebSockets

A WebSocket sends both ways, for a chat or a game:

```blood
cx.connect("chat", "/api/chat")
cx.send("chat", text)
cx.stop("chat")

v.on_reply("chat") { s, cx =>
    match cx.socket() {
        .Open => cx.set(mut s.online, true),
        .Message(text) => add(mut s, mut cx, text),
        .Closed => cx.set(mut s.online, false),
        .Unsent(text) => cx.reset(mut s.line, text),
    }
}
```

- A lost connection is opened again after about half a second, then one, two and so on up to 30 to 45. `.Closed` runs at every failed try. After `.Open`, ask for what you may have missed.
- The connection closes when the element with `on_reply` leaves the page. Without such an element `cx.connect` does nothing.
- It carries text only.
- `.Unsent` is what you sent while there was no connection. What was on its way when it broke is lost, and nothing tells you so.

## Request headers

Send something with every request, such as a key that says who is asking:

```blood
cx.header("Authorization", "Bearer $token")     // with every later request to your own server
cx.header("Authorization", "")                  // no longer
cx.header_for("https://api.example.com", "X-Key", key)
```

They go with `cx.fetch`, `cx.request` and every `Cache`. A request takes the headers as they are when it is made.

**For one request alone**, use `cx.request_with`. This one saves only if nobody else has changed the item since it was read:

```blood
cx.request_with("save", "PUT", "/api/items/3", json, [("If-Match", version)])
```

Its headers come on top of the others, and in place of one with the same name.

What `cx.header` sets goes only to your own site, and `cx.header_for` names the one other site that gets its header. If a server sends such a request on to another site, the request fails with status 0 and the headers are not sent there. (With `cx.header_for`, any redirect fails.)

`cx.upload`, `cx.listen` and `cx.connect` do not carry them. Use a cookie for those.

## Offline

Your app can open and be used without a connection, and people can install it like any other app on a phone or computer. What they change waits in the browser and is sent when the connection is back. In `start.js`:

```js
import { mount } from "/platelix.js";
import { offline } from "/offline.js";
await mount(document.getElementById("app"), "/app.wasm", { offline });
```

That is enough for `platelix build` to add a service worker (`sw.js`), a script that keeps the app's files in the browser, and a manifest, which lets browsers offer to install it.

- Put `icon.svg`, or `icon-192.png` and `icon-512.png`, in `public/`. Some browsers offer to install only with the PNG files.
- If you have a manifest of your own, link it in `index.html` and none is made.
- The site must use HTTPS. `platelix dev` keeps no files.
- Safari does not say whether a page is loaded again or opened in a new tab. The app therefore asks for the new version itself after such a load, and the page loads once more. With a second tab open, the old version stays until that tab is closed.

**In the app**, use `cx.offline_cache` in place of `cx.cache`, and an outbox, which holds the changes that wait:

```blood
pub struct State { pub out: platelix.Outbox, pub todos: platelix.Cache<Vec<Todo>> }
// in init: State { out: cx.outbox(), todos: cx.offline_cache("todos") }

v.on_outbox { s, cx =>
    cx.outbox_news(mut s.out)
    cx.resume(mut s.todos, changed)      // one for each offline_cache
}
v.derive { s, _, cx => cx.want(mut s.todos, "/api/todos") }
```

The last answer for each address is kept, and shown when there is no newer one. `cx.attempt` works as under [Changes that show at once](#changes-that-show-at-once), but its change waits, also after the page has been closed. `changed`, the same function that `attempt` gets, puts waiting changes back on the page. For a request that belongs to no cache use `cx.request_later`. Give new things an id with `cx.new_id(mut s.out)`, as the server cannot be asked for one.

| To show | |
| --- | --- |
| `r.online(s.out)` | Did the last request get through? A browser cannot know sooner |
| `r.unsent(s.out)` | How many changes wait |
| `r.held(s.out)` | 401 if the server wants a new sign-in; then call `cx.send_outbox()`. 429, 502, 503 or 504 if it is busy |
| `r.new_version(s.out)` | A newer version of the app is ready |

**Sending.** One change at a time, in order, by one tab for all. No answer, 401, 429, 502, 503 and 504 leave it waiting. Any other answer that is not a success is a refusal: only that change is taken back, and `on_attempt` hears of it.

**A change can arrive twice.** If the answer is lost, nobody can tell whether the server did it, so it is sent again with the same `Idempotency-Key` header. The server must remember the keys it has done and answer those again without doing them. Or make requests that can be repeated, such as `PUT /api/todos/7` with the whole item. Platelix cannot do this part for you.

**Two people changing the same thing** are not merged. The server decides, as it sees the changes in the order they arrive.

**Updates.** The files of one version stay together: each is compared with the one that was built, and if any differs the new version is not used. It starts when the page is loaded again with no other tab open, or after all have been closed. Files over 2 MB, other than the app itself, are not kept. Send `sw.js` with `Cache-Control: no-cache`.

**Paths that belong to the server.** Addresses without a dot show the app, except those that start with `/api/`. Name others in `index.html`, or a sign-in link will show the app instead: `<meta name="platelix-server" content="/auth/ /files/">`.

### Shared computers and signing out

Kept answers and waiting changes are in the browser's `localStorage`, unencrypted. Anyone who can use that browser profile can read them, and so can any script on your page. So use `offline_cache` only for what may stay there.

- When a person signs out, call `cx.clear_offline()`. It removes everything, so ask first if `r.unsent` is not 0. Requests under way cannot be called back.
- Before asking for anything, call `cx.offline_owner(account)`. What another account left is then neither shown nor sent.
- Headers from `cx.header`, such as `Authorization`, are never kept. Those of the moment are used when a change is sent. Do not put secrets in an address or a body.

There is room for about 5 MB in all. When it is full, `attempt` is refused at once with status 507 and the change is taken back.

In a test, `p.go_offline()`, `p.go_online()` and `p.reopen(init)` play it through, and `p.unsent()` lists what waits. `examples/offline` is a complete app.

## When something breaks: a bug becomes a test

Use your app while `platelix dev` runs. When something you do makes it fail, a box on the page tells you:

- what you did, and what went wrong, such as "a number was divided by zero"
- the file and line where it happened
- a **test** that does the same thing again

Press **Copy as a test**, or put it in the project from a terminal:

```sh
platelix bug          # show the last bug, and its test
platelix bug --save   # add the test to app/bugs_tests.blood
```

A test looks like this:

```blood
test "pressing \"Share\" works" {
    // The app failed here: a number was divided by zero.
    let p = platelix.Page.open(init, app, "/")
    p.fill("Total", "120")
    p.press("Share")
}
```

It has only the steps that are needed, so what you did before and what had nothing to do with it is left out. The test fails now. Fix the bug, and it passes. From then on, `platelix test` tells you if the same bug ever comes back.

Good to know:

- **Your data stays with you.** The test holds what was typed on the page, and nothing leaves your computer. Look at it before you share it. A password is never written down: the word "secret" stands for it.
- **Some things cannot be written down**, such as dragging, choosing a file, or pressing something that has no name. The test then says what is missing.
- It works for apps that run as a whole page, not yet for small apps on a plain page.

Once an app is built, nothing of this is in it. The browser console still says why it failed.

## Seeing every page at once

A page usually looks right with the data you tried it with. It is easy to forget how it looks while it loads, when a list is empty, when the server fails, with a very long name, or on a phone. Run this in the project:

```sh
platelix look
```

It makes one sheet with a picture of every page in each of those states, and also in the dark and from right to left. Open the file that it names. What looks wrong is under the picture in red, with the line of your code where there is one:

- something is wider than the screen, cut off, or lies over something else
- text can hardly be seen
- nothing says that a list is empty, or that something has failed
- something to press has no name
- the page is blank, or the browser reports an error

Your app really runs for this, but no server is asked. Platelix answers in its place. It takes the answers from your tests, from files in `public/`, or from your own `server/`, and otherwise makes them up from the types that your code reads them into. If it cannot make an answer, it says which.

To give a true answer, or to name a page that no link leads to, make a file `look.json` in the project:

```json
{
  "pages": ["/item/3"],
  "answers": { "GET /api/items": [{ "id": 3, "name": "Assam" }], "GET /api/items/*": { "id": 3, "name": "Assam" } }
}
```

The pictures are taken with the Chrome, Edge or Chromium on your computer. If you have none, the sheet shows the pages live in your own browser. `platelix look --json` gives the same as data, with the path of each picture, for an agent that can see pictures.

It opens pages and does not press anything, so it does not see what comes after a click. If your own `server/` writes a page with its data already in it, you see that page only as the server gives it.

## Looking over a change

An agent has changed your app, and you want to know what to look at. Run this in the project:

```sh
platelix review
```

It compares the project with your last commit, and prints a short list with the most important things first. If you have committed everything, it looks at the last commit instead. `platelix review main` compares with another branch or commit.

| It tells you about | For example |
| --- | --- |
| The server | A new function that anyone can call, or one that no longer looks at who is asking |
| Other sites | An address that was not there before, or code from another site |
| HTML and JavaScript | Text that goes on the page without being cleaned, and new JavaScript |
| Code by others | New packages, more rights for one, and changes in `vendor/` |
| Tests | New ones, removed ones, and those that check less than before |
| What is kept | Cookies, and what is stored in the browser |
| The rest | Pages that came or went, images and fields without a name, and the size before and after |

Each comes with its file and line. `platelix review --html` makes a page that you can open or send to someone, and `--json` gives the same to a tool. It builds both versions to compare their size; `--no-size` leaves that out and is quicker.

**It cannot tell you that a change is right.** It reads the code and looks for things that are easy to miss. It ends with what it did not look at, such as whether the app does what you asked for. So open the app and try it, too.

## Seeing why something ran

While `platelix dev` runs, press **Alt+Shift+P** on the page. This opens the inspector, which lists everything that happened, newest first. For each click or key it shows:

- which values the handler changed
- every part of the page that ran because of it, and which value made it run
- what changed on the page, or that it came to the same as before
- how long it took

What changes is outlined on the page for a moment. **Pick an element** shows what an element follows, and why it last ran. Click the element, or go through them with the arrow keys and press Enter. Everything in the inspector works by keyboard, and Escape closes it.

Values are named by the way to them from `State`, such as `books[2].read`. One that cannot be reached that way shows as `signal 12 (no name)`. A derived value is called after what it has set. The inspector says "each or when" for both, as it cannot tell them apart.

### Going back in time

**Go back in time** lists everything that has happened since the app started: what was pressed and typed, and the answers that came. Move the slider, or press a step, and the page looks as it did then. It is a picture. You can scroll it, but not use it, and the real page behind it stays as it was.

**Go on from here** makes the picture the real page, and drops the later steps. No server is asked anything:

- What was sent before is still on the server. Going back does not take it back.
- If an answer was on its way at that moment, the app gets the one that came the first time. If none ever came, the request counts as failed.
- Live updates stay off until you load the page again. The page says so.

What you do from then on is real again, and is sent.

This is not possible after a file was chosen, as a browser lets no page keep a file.

### From the page to the code

**Pick an element** also shows the file and line that the element comes from, and the code there. Write what you want under **What should change?** and press **Copy for my agent**. Paste that to your agent, and it knows which button you mean, where it is and what to do.

If a ready-made part such as `v.menu` made the element, you get the line of that part. If it cannot tell which part it was, it says "made somewhere inside" and gives the line around it.

To know this, `platelix dev` runs a copy of your app in which each element carries its line, as `data-platelix-line`. What `platelix build` writes has none of it.

### The same as text

In a test, `p.watch` starts taking notes and `p.why()` explains the last step. Name the values you want to read about:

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

When you save a file, the page loads your new code and does again everything that was done since it started: the same presses, the same typing, the same answers from the server. So you stay where you were. The address, the scroll position, the cursor and what is typed in fields stay too. Nothing that was sent is sent again; only a GET still on its way is asked for once more.

It is all or nothing. The app starts afresh, and says why, if

- something you pressed is no longer there, or could now be any of several
- the new code asks the server something else
- a file was chosen

Text that was typed is then typed again. The page always says which of the two happened. **Start afresh**, or a reload, drops the state.

An element is found again by its kind, its name and the row it is in. If its name has changed, it is taken for the same one only when it is the only one of its kind there, and the message names both.

## A newer Platelix

Each project has its own copy of Platelix in `vendor/platelix`, so a new version never surprises you. To take it, first bring the `platelix` command up to date with `npm install -g platelix`, and then run this in the project:

```sh
platelix upgrade
```

It brings the new copy, runs your check and your tests, and says what is new and what to watch for. If they do not pass, it puts everything back as it was and shows you why. To take the new version anyway and put your app right yourself, or have your agent do it, add `--keep`.

It stops before doing anything if a file in `vendor/platelix` was changed, as that would be lost. If you have changed `public/kit.css`, `PLATELIX.md` or `PLATELIX-API.md`, it leaves that file alone and tells you.

Commit your work first, and look at the result with `platelix review`.

## In your editor

The Platelix extension for VS Code, in [`editors/vscode`](../editors/vscode), runs `platelix check` each time you save and shows what it finds as problems, under the line where they are. A finding whose answer is a comment on the line above, such as `// platelix: fixed`, can be put right with one click. The commands of `platelix` are in the Command Palette under Platelix, and snippets that start with `pl` write the usual parts: `plapp` a whole app, `plbutton` a button and its click, `plwhen` a part that comes and goes, `pleach` a list and `pltest` a test.

The extension runs the same `platelix` command you would, so it always says what the command says. [Its page](../editors/vscode/README.md) says how to install it.

## Static sites

For a blog, docs or a shop window, `platelix build` can write your pages as HTML files, for any host that serves a folder. Name the pages in a function next to `init` and `app`:

```blood
pub fn site(content: str) -> platelix.Site {
    let site = platelix.Site.new("https://example.org")
    site.page("/", content)
    for n in notes_in(content) { site.page("/notes/${n.id}", std.json.encode(n)) }
    site.plain_page("/about", "")
    site.plain_page("/404", "")
    site
}
```

There are two kinds of page:

| | |
| --- | --- |
| `site.page` | HTML that shows at once. The browser then loads the app and makes the same page work |
| `site.plain_page` | HTML and CSS only, with nothing else to download. Links work, handlers do not |

`content` is the text of `app/content.json`, if there is one. Each page has an address and its own data, both of which `init` reads:

```blood
let start = cx.start()
State { at: cx.route(start.address), note: read(start.data) }
```

The files are made from `public/index.html`. Each gets its own title, `v.meta`, language and direction in place of those there. `/notes/tea` becomes `notes/tea/index.html`, and `/404` becomes `404.html`, which most hosts show for an address that is not there. With an address in `Site.new` there are a `sitemap.xml` and a `robots.txt` that names it. A file of that name in `public/` is kept, and a site in a folder gets no `robots.txt`, as nobody reads it there.

To fade from one of these pages to the next, one line in the style sheet is enough: `@view-transition { navigation: auto; }`. A browser that does not know it changes pages as before.

- `site` runs on your computer, during the build. It cannot read files or use the network, so fetch what it needs into `content.json` first.
- Between static pages use ordinary links, `v.a`, so that each brings its own data. `v.link` stays within the page that is open.
- **What is in a page's data can be read by anyone who opens it.** Give each page only what it shows.
- The build stops if an address would leave the folder, share a file with another, or write over something in `public/`. It says so when a plain page has a handler, and when a page asks for data as it starts, since its HTML would show the waiting state.
- `platelix dev` shows the same pages, made again after every save.

`examples/site` is a complete one.

## Islands

An island is a small app on a page that is otherwise plain HTML: a basket, a search box or a form in an article. The page shows at once, and the browser loads your code only when an island is wanted. When most of a page is interactive, use `site.page` instead, which runs the whole page as one app.

```blood
// In the view of a page made with site.plain_page:
v.island("basket", .Called, basket_init, basket) { _, _ => "" }
v.island("tea", .Seen, tea_init, tea) { s, _ => s.teas[0].clone() }

// Beside init and app: every island by its name, for the browser.
pub fn islands(mut all: platelix.Islands) {
    all.add("basket", basket_init, basket)
    all.add("tea", tea_init, tea)
}
```

An island has a state, an `init` and a view of its own, like any app. The closure at the end gives it text to begin with, which its `init` reads with `cx.input()`. That text is in the page, where anyone can read it. The same island may be on a page many times.

| It starts | |
| --- | --- |
| `.Load` | As soon as the page is there |
| `.Idle` | When the browser has nothing else to do |
| `.Seen` | Shortly before it scrolls into view |
| `.Media("(min-width: 60rem)")` | When the media query holds |
| `.Touch` | At the first press or key in it |
| `.Called` | When another island sends it something |

Whichever you choose, a press starts it at once. That press is kept and done as soon as the island runs, and so is a form that was sent. Text already typed stays.

**Sending to each other.** `cx.tell("basket", text)` sends text to every island of that name, or to all with `""`. The other reads it in `v.on_told { s, cx => ... cx.input() ... }`. An island that has not started gets it when it does. A script on the page can take part: it is the event `platelix-tell` on `document`, with `{ to, text }` as `detail`. In a test, `p.tell(text)` sends to the island that is open.

**When one fails**, the others go on, and the error is in the console. What it showed stays there.

### The exports of an app with islands

`app/exports.blood` is the file through which the browser reaches your app. If all pages are plain, it opens islands and nothing else, so the browser does not load the code of the page itself:

```blood
@export("platelix_open")
pub fn platelix_open(data: [u8]) -> u64 { platelix.open_island(std.text.from_utf8_lossy(data), islands) }

@export("platelix_event")
pub fn platelix_event(handle: u64, scope: u32, slot: u32, status: u32, input: [u8]) -> u32 {
    platelix.island_event(handle, scope, slot, status, std.text.from_utf8_lossy(input), islands)
}

@export("platelix_frame")
pub fn platelix_frame(handle: u64, mut out: [u8]) -> u32 { platelix.island_frame(handle, mut out) }

@export("platelix_root")
pub fn root() -> u32 { 1 }
```

If other pages run as a whole, keep the file from `platelix new` and add three lines, as `examples/hostile/exports.blood` does: `if platelix.is_island(text) { return platelix.open_island(text, islands) }` at the top of the first function, and `island_event` and `island_frame` in place of `return 0` in the `else` of the other two.

### Good to know about islands

- All islands are in one `app.wasm`, loaded once.
- `platelix build` and `platelix dev` add the script. To give options, such as your own words for `stopped`, write `public/islands.js`, which is then used instead: `import { start } from "/platelix-islands.js"; start({ stopped: "Try again" })`. The options are those of `mount`.
- A server that makes its pages itself adds `platelix.island_script()` after the HTML if `ServerPage.islands` holds, and `platelix.plain_script()` if `helpers` holds.
- An island has no address or title of its own: leave routes, `v.title` and `v.language` to the page. On a page that runs as a whole, use `v.component`; `platelix build` stops at an island there.
- `platelix check` names an island that is missing from `islands`. The inspector does not show islands yet.

### Without any WebAssembly

WebAssembly is what your Blood code becomes for the browser. Three things work on a plain page without it, with one small script that is added only when it is needed:

```blood
v.plain_tabs("Order from", ["Linux", "Windows"]) { v, i => v.pre { v => v.text(lines[i]) } }
v.copy_button("Copy", "Copied") { s, r => s.command.clone() }
v.theme_button("Light or dark")
```

The tabs work with the arrow keys, and show everything when JavaScript is off. The theme button remembers what was chosen: see [Light or dark](#light-or-dark).

`examples/islands` has all of this.

## Rendering on a server

A server can send the page already filled in, so people see it before the app has loaded. The browser then takes that page over as it stands. This is a server written in Blood:

```blood
let html = platelix.render_with(shop.init, data, shop.app)
std.sys.Stdio.write_out("<div id=\"app\">$html</div>${platelix.data_script(data)}")?
```

`data` is JSON that `init` reads with `cx.input()`. `data_script` puts the same JSON in the page and `mount` finds it, so both sides build the same page. `examples/shop_server` is a complete one.

### Slow answers later

A page need not wait for its slowest part. Send the page at once, and let each answer follow when it is ready:

```blood
let page = platelix.render_page(dash.init, data, dash.app)
// Send this at once.
send("<div id=\"app\">${page.html}</div>${platelix.data_script(data)}${platelix.late_script(page.needs)}<script type=\"module\" async src=\"/start.js\"></script>")
// Then each of these as it is ready, in any order.
for url in page.needs { send(platelix.answer_script(url, 200, query(url))) }
```

`render_page` says in `page.needs` which addresses the app asks for as it starts. The app itself does not change: it uses `cx.want` or `cx.fetch` as ever, and shows that it is waiting. When it would ask for an address that is on its way, it takes that answer instead of making a request.

- **`async` matters.** A plain module script waits for the end of the page, which is when the last answer is in.
- The answers are only text, so they cannot run as code, and a strict content policy still works.
- An answer that never comes is asked for in the usual way once the page is complete. Each is used once; `cx.refresh` asks again.
- Without JavaScript a person sees the page as it waits. For what must be there without it, wait for the answer and pass it in `data`.
- Something between the server and the browser may hold a page back until it is complete. Turn off buffering there for these pages.

`examples/stream` and `examples/stream_server` are a complete pair.

### Good to know about server pages

- If the HTML does not match what the app would build, Platelix builds the page again and says so in the console. `mount` answers `tookOver: false`.
- What someone typed before the app was ready is kept, and its `on_input` or `on_change` runs.
- Browsers add a `<tbody>` to tables that lack one, which does not match, so write it yourself.
- Requests and timers started in `init` do not run on the server.

## Forms without JavaScript

A form can also be sent before the app has arrived, or in a browser that will never run it. The server then does with your own app what the person would have done, so you write your checks and your page only once.

In the app, give the form an address, give its inputs names, and have `init` read what came back:

```blood
pub fn init(mut cx: platelix.Cx) -> State {
    let start = cx.start()
    State { email: cx.field_from(start, "email"), form: cx.form_from(start) }
}

v.form { v =>
    v.attr("method", "post")
    v.attr("action", "/signup")
    v.on_submit { s, cx => send(mut s, mut cx) }          // as ever
    v.field("Email", { s, r => r.field(s.email) }, { s, cx => cx.enter(mut s.email) }) { v => v.attr("name", "email") }
}
```

On the server, for a `POST` to that address:

```blood
if !platelix.same_origin(fetch_site, origin, host) { return forbidden() }       // three request headers
let .Some(form) = platelix.read_form(body, 10_000) else { return bad_request() }
let visit = platelix.Visit.open(signup.init, platelix.start_data(path, ""), signup.app)
if !visit.post("/signup", form) { return not_found() }
if visit.request() is .Some(ask) {
    let (status, said) = handle(ask)                      // what serves POST /api/signup already
    if status == 200 { return see_other("/welcome") }     // status 303, so that reloading does not send again
    visit.answer(status, said)
}
let data = visit.data("/signup")                          // status 422: render_page and data_script with this
```

`visit.post` fills in the form and submits it. If the app's checks pass, `visit.request` is the request the app would have sent. If they do not, or the answer is no, `visit.data` holds what was typed and what was wrong, and the page made from it shows both. A password is never sent back. When the app itself moves on with `cx.go`, `visit.redirect` says where to, and only ever within the site.

**What the server must do itself:**

- **Refuse posts from other sites.** Any page on the web can have a visitor's browser send a form to yours, with their cookies. `same_origin` looks at `Sec-Fetch-Site`, and at `Origin` in browsers without it. When both are missing it says no. Behind a proxy, give it the host that people see.
- **Stop reading a body that is too long.** `read_form` refuses more than the length you name, more than 200 fields, and anything not validly written, but by then the text is in memory.
- **Handle `visit.request` as it would from a browser,** with its own checks of who is asking and what. A post can hold anything, whatever the page offers. `visit` fills in only controls that are there and enabled, and a drop-down only with one of its options.

Files cannot be sent this way. A handler that needs an answer to a `GET` finds none, so give what it needs as data. `examples/signup` and `examples/signup_server` are a complete pair.

## Cloudflare Workers

Your site's server can be a Blood function that takes a request and gives an answer. It runs on Cloudflare Workers, and in Node:

```blood
pub fn handle(req: platelix.WebRequest) -> platelix.WebAnswer {
    match req.path {
        "/" => platelix.WebAnswer.page(signup.init, platelix.start_data(req.address(), ""), signup.app, "/style.css", "/start.js"),
        "/api/hello" => platelix.WebAnswer.json(200, "{}"),
        "/old" => platelix.WebAnswer.redirect(301, "/"),
        _ => platelix.WebAnswer.file(),
    }
}
```

- `WebAnswer.page` gives the app's first page, with headers that let no script from elsewhere run.
- `WebAnswer.file` is the file at that address from the site's static files.
- `req.form(10_000)` reads a form, if it was sent from a page of this site.
- `.header("set-cookie", ...)` adds a header, and nothing in it can begin another.

**Asking for something.** A handler cannot wait. It says what it needs, and is called again with it:

- `WebAnswer.ask([request], "got")` asks other servers. The next call has `req.step == "got"` and `req.answers`. A status of 0 is no answer.
- `answer.then("rest", 300)` sends this now and calls again in 300 ms with `req.step == "rest"`, for a slow part or for `text/event-stream`. Compression may hold small parts back.
- `WebAnswer.proxy(url)` passes the request on. Cookies and `authorization` stay behind unless you add them. Do not let a visitor choose the host.

**On Cloudflare**, a few lines of JavaScript start it:

```js
import module from "./worker.wasm";
import { worker } from "./platelix-server.js";
export default worker(module, { settings: ["RATES", "RATES_KEY"] });
```

Only the settings named there reach `req.setting("RATES_KEY")`. `examples/worker` has all of it, with `wrangler.toml` and `build.sh`.

**In Node**, the same handler runs with `http.createServer(forNode((request) => site.fetch(request, env)))`.

It is tested with workerd, the program that Cloudflare runs. **It has not run on Cloudflare itself.**

- Requests share one instance, so keep nothing about a visitor in it. For what is the same for everyone there is [`req.kept`](#keeping-an-answer-for-everyone).
- With `services: ["STORE"]` a request to `service://STORE/path` goes to that service binding. KV and D1 need a little JavaScript of your own behind one.
- An app that runs on the server for each visitor would need a Durable Object there, which nobody has tried.

## Apps that run on the server

The same app can run on your server, once for each visitor. The browser then gets the page and what changes on it, but not the app, so its code, its keys and its data stay with you:

```js
import { forNode, live } from "./platelix-server.js";

const guests = live(new WebAssembly.Module(readFileSync("dist/live_server.wasm")), {
  data: (request) => JSON.stringify(book),               // what init reads with cx.start().data
  who: (request) => userOf(request),                     // from your own signed cookie
  answer: ({ method, url, body }, { who }) => ({ status: 200, body: "{}" }),
});
const handle = async (request) => (await guests.handle(request)) ?? pageOrFile(request);
http.createServer(forNode(handle)).listen(4173);
```

`pageOrFile` is yours: it answers a page with `const { html, head } = await guests.page(request)`. In the page:

```js
import { mount } from "/platelix.js";
import { live } from "/platelix-live.js";
await mount(document.getElementById("app"), live());
```

`examples/live_server` is a complete one; copy its `exports.blood`. It needs Node 22 or later, or anything else with `Request` and `Response`, and no packages.

**What to know before you choose it.** Every click travels to the server and back, so a page is only as quick as the connection. Each visitor takes about a megabyte of memory or more, and their state lives in one process: it is gone when that stops, and with several processes a visitor has to reach the same one each time. An app that loops without end stops all visitors. Put a server in front for `https` and for limits on each address; it must not hold answers back.

- `cx.fetch` and `cx.request` to your own site go to `answer`, on the server. The browser never hears of them.
- `guests.tell("entry", text)` runs `v.on_server("entry") { s, cx => ... cx.input() ... }` for every visitor whose page has it. `guests.tell("entry", text, (who) => who === "Asha")` chooses. In a test: `p.tell("entry", text)`.
- Events run in order and once. What someone types is never undone by an answer that is late.
- While the connection is away the element has `data-live="off"`, and what a person does waits. Within a minute they come back to the same state. After that the page starts again and says so.

**What a browser can do.** Someone can send events by hand, so they can press a button that is hidden by a style or disabled, and send any text for a field, however long `maxlength` says. An event for something that is not on the page is refused. So look again, in the handler or in `answer`, at whatever matters. Ids are 256 random bits, a page of another site cannot connect, and a connection opened by one `who` is of no use to another.

**Limits.** `limits` holds what one visitor and all together may use: `sessions` 500, `event` 64,000 bytes, `rate` 40 events a second with `burst` 200, `away` 60,000 ms without a connection, `idle` 30 minutes without an event, `backlog` 4,000,000 bytes that wait for the browser, and `memory` 64,000,000 bytes for each. `platelix-server.js` explains each.

A server written in Blood can hold the app itself: `platelix.Live.open`, `event`, `answer`, `tell` and `frame`.

## What link previews read

When someone shares a link, the chat or social site shows a title, a text and a picture. Say what they should be:

```blood
v.meta("description") { s, r => about(s, mut r) }
v.meta("canonical") { s, r => "https://example.com${path(s, mut r)}" }
v.meta("og:title") { s, r => title(s, mut r) }
```

Put them beside `v.title` at the top of the app and have them follow the address. `""` takes a tag away. Any name works, such as `robots` with `noindex` for a page that searches should leave out.

`v.preview` writes the usual ones at once: the text, the page's full address, the picture and what it shows.

```blood
v.preview { s, r => platelix.Preview {
    title: title(s, mut r)
    description: about(s, mut r)
    address: "https://example.com${path(s, mut r)}"
    image: "https://example.com/photos/hill.jpg"
    image_alt: "A green hill after rain"
} }
```

### Facts for search engines

A search engine can show the price of a thing, the date of an event or the answers to questions, if the page states them in a form it can read, called JSON-LD. The names are at [schema.org](https://schema.org).

```blood
v.structured_data("tea") { s, r =>
    platelix.facts("Product")
        .with("name", r.get(s.name))
        .with_part("offers", platelix.facts("Offer").with_number("price", 4.5).with("priceCurrency", "INR"))
        .json()
}
```

`"tea"` is a name of your own, so that a page can have several. The closure may give any JSON. Text from a person cannot end the tag that it stands in.

### Files the page is about to need

| | |
| --- | --- |
| `v.preload("photo", "image") { s, r => "/hill.webp" }` | Fetched at once, before anything on the page asks for it. Also `"font"`, `"style"`, `"script"` and `"module"` |
| `v.alternate("hi") { s, r => "https://example.com/hi" }` | The same page in another language |
| `v.head_link("report", "rel=stylesheet") { s, r => … }` | Any other `<link>`: a style sheet that only one page needs, a feed, an icon |

All of these work in the browser, on a server, and on the pages of a site that `platelix build` writes. A preload helps most on the last two, where the browser sees it before it has the app. A style sheet that comes and goes is loaded when it is first wanted, so preload it a page earlier.

The programs that make previews rarely run an app, so without a server they see only what `index.html` says. On a server, `platelix.render_page(...)` has these tags and the title as `head`; put that in `<head>`, with no other `<title>`.

`examples/steady` has this, unsaved work, changes that show at once and what to do when things go wrong.

## Pointers, keys and sizes

These are for what an ordinary button or field cannot do, such as dragging. They need one more small file, `platelix-browser.js`, which is loaded the first time an app uses one of them. Keep it beside `platelix.js`; `platelix build` does.

| | Runs | In the handler |
| --- | --- | --- |
| `v.on_drag` | Pressed, moved and let go: mouse, pen or finger | `cx.pointer()` |
| `v.on_hover` | The pointer comes, moves and goes | `cx.pointer()` |
| `v.on_wheel` | The wheel, or a pinch on a touchpad | `cx.wheel()` |
| `v.on_key` | A key, with those held beside it | `cx.key()` |
| `v.shortcut("Mod+K")` | A key combination, anywhere on the page | |
| `v.on_held_keys("ArrowLeft Space")` | One of these keys goes down or up, anywhere on the page: for a game | `cx.held("Space")` |
| `v.on_drop_files` | Files from outside are dropped | `cx.files()` |
| `v.on_frame({ s, r => r.get(s.on) })` | Before every picture on the screen, while that holds and the element is in view | `cx.frame()`, in seconds |
| `v.on_seen` | It comes into view, or goes | `cx.seen()` |
| `v.on_size`, `v.on_scroll` | Its size changes; it is scrolled | `cx.rect()`, `cx.scrolled_to()` |
| `v.on_page_scroll` | The whole page is scrolled | `cx.scrolled_to()` |
| `v.on_window_focus` | The person goes to another window, or comes back | `cx.matches()` |
| `v.on_media("(orientation: landscape)")` | At the start, and when the answer changes | `cx.matches()` |

Moves, turns of the wheel and scrolling arrive at most once for each picture on the screen, and the last one is never left out.

**Keeping an event from the browser, or from what is around.** Both are said beside the handler and hold for the element and everything in it:

| | |
| --- | --- |
| `v.prevent_default("contextmenu")` | The browser does not do its own thing: show its menu, follow a link, tick a box. Your handlers still run |
| `v.stop_propagation("click")` | Handlers further out do not hear it. For a button on a card that can be pressed as a whole |

```blood
v.li { v =>
    v.on_click { s, cx => cx.go("/tasks/$id") }
    v.on("contextmenu") { s, cx => cx.choose(mut s.menu, id) }
    v.prevent_default("contextmenu")
    v.button { v => v.stop_propagation("click"); v.on_click { s, cx => remove(mut s, mut cx, id) }; v.text("Remove") }
}
```

Several events go in one text, as in `"dragover drop"`. Some cases need neither: a form is never sent by the browser, `v.link` never loads a page, and for keys `v.attr("data-keys", "ArrowUp ArrowDown")` names those that the app uses, so that Tab goes on working. A right click has no equal on many phones and on the keyboard, so offer a button too. In a test, `p.event("Buy tea", "contextmenu", "")` sends any event.

**To drag something from one place to another**, name the places:

```blood
v.section { v => v.drop_zone("Done") ... }

v.li { v =>
    v.css_var("--x") { s, r => "${r.get(s.x)}px" }          // translate: var(--x, 0) in the CSS
    v.on_drag { s, cx =>
        let p = cx.pointer()
        cx.set(mut s.x, if p.phase == .Move { p.dx } else { 0 })
        if p.phase == .End && p.over.len() > 0 { put(mut s, mut cx, id, p.over) }
    }
}
```

`.Cancel` means that the browser took the pointer away, so put everything back. **Not everyone can drag**, so offer buttons that do the same, and say what happened with `cx.say`.

**The screen.** Media queries in CSS are the first choice, as they work before the app has started. Where the app itself must know, keep a `platelix.Screen`:

```blood
v.follow_screen { s, cx => cx.screened(mut s.screen) }     // once, in v.main; s.screen is cx.screen() in init
r.screen(s.screen).dark                                     // also width, height, still, touch and hidden
```

A server knows none of it, so the first page has the width 0 and light colours.

`cx.mark_page("data-theme", "dark")` writes an attribute on the page's `<html>` element, where CSS can read it as `[data-theme=dark]`.

**Asking the browser for something:** `cx.scroll_to(id)`, `cx.select_text(id)`, `cx.show_popover(id)` and `cx.hide_popover(id)`, and `cx.broadcast(topic, text)`, which the app's other tabs hear with `v.on_broadcast(topic)`. Four have an answer, in `v.on_reply(tag)`: `cx.measure`, `cx.share`, `cx.fullscreen` and `cx.await_fonts`. Sharing and full screen work only from a click, and many desktop browsers cannot share.

**Things that open.** `v.popover("filters", "Filters") { v => ... }` is a button and what it opens. `v.disclosure("Details") { v => ... }` is a line that shows and hides what is under it.

In a test: `p.drag`, `p.drag_to("Tea", "Done")`, `p.hover`, `p.wheel`, `p.shortcut`, `p.hold_keys`, `p.frames`, `p.see`, `p.resize`, `p.scroll_in`, `p.set_screen`, `p.set_media`, `p.broadcast`, `p.drop_file`, and `p.did()` for what the app asked for. `examples/board` uses all of this.

## Copying

Put a text on the clipboard, and say whether it worked:

```blood
v.on_click { s, cx => cx.copy_text("copied", link) }
v.on_reply("copied") { s, cx => cx.set(mut s.note, if cx.ok() { "Copied." } else { "Copy it by hand." }) }
```

## Graphics and sound

Make charts, games and 3D scenes in Blood. `v.canvas` draws a picture, `v.scene` draws with WebGL 2, the browser's way to the graphics card, and `v.sounds` plays. An app that uses none of them carries nothing of them. One that does gives their browser half to `mount`:

```js
// start.js
import { mount } from "/platelix.js";
import { drawing } from "/platelix-draw.js";      // for v.canvas and v.scene
import { sound } from "/platelix-sound.js";       // for v.sounds
await mount(document.getElementById("app"), "/app.wasm", { widgets: { ...drawing, ...sound } });
```

`platelix dev` serves both files, and `platelix build` adds those that a script in `public/` names.

### Drawing

```blood
v.canvas("Sales this week: 12, 30 and 25.", 320.0, 100.0, { s, r, p =>
    let x = 0.0
    p.fill_style("#c3152d")
    for sold in r.get(s.sales) {
        p.fill_rect(x, 100.0 - sold, 60.0, sold)
        x += 80.0
    }
}) { v => v.attr("class", "chart") }
```

- **It is drawn again when a value it read changes.** Each drawing begins empty.
- **The two numbers are the units you draw in**, not a size on the page. The picture is as wide as its place unless CSS says otherwise, keeps its shape, and is as sharp as the screen allows.
- **The label is required**, as a picture says nothing to someone who cannot see it. Put in it what the picture shows, or point to the same numbers as text.
- The calls are those of the browser's canvas in small letters: `begin_path`, `move_to`, `arc`, `fill_text`, `draw_image` and so on. `p.with { p => ... }` takes the place of saving and restoring. [PLATELIX-API.md](PLATELIX-API.md) has them all.
- For thousands of shapes, `p.layer` draws something once for many uses, and `p.fill_rects` draws many boxes at once.

### Things that move

The last closure takes handlers for the picture:

```blood
{ v =>
    v.on_frame({ s, r => r.get(s.playing) }) { s, cx =>
        let took = cx.frame()                                  // seconds since the last one
        cx.update(mut s.x) { x => x += 90.0 * took }
    }
    v.on_point { s, cx => let at = cx.point() ... }            // at.x, at.y, at.what, at.held
    v.on_still { s, cx => cx.set(mut s.still, cx.still()) }    // this person wants less motion
}
```

`on_frame` runs before each picture on the screen, while its condition holds and the drawing is in view. For what moves by itself, say `r.get(s.playing) && !r.get(s.still)`, as motion makes some people ill. What can be done with `on_point` must also be possible with buttons, since a picture cannot be used by keyboard.

### WebGL

```blood
v.scene("A turning cube", 200.0, 200.0, { _, _, g =>
    g.program("lit", VERTEX, FRAGMENT)          // what there is
    g.buffer("cube", points())
}, { s, r, g =>
    g.clear(0.0, 0.0, 0.0, 1.0)                 // one frame
    g.use_program("lit")
    g.uniform_matrix("turn", platelix.Matrix.identity().rotate_y(r.get(s.angle)))
    g.attribute("at", "cube", 3, 3, 0)
    g.draw("triangles", 0, 36)
}) { _ => {} }
```

The first closure makes shaders, buffers and textures, and what has not changed is not sent again. So read what moves only in the second. Shaders, the small programs that run on the graphics card, are GLSL ES 3.00; `#version` and `precision` are added for you. `g.screen_program` and `g.draw_screen` run one shader for every pixel, without any shapes.

- A mistake in a shader is in the console with its line, and runs `v.on_trouble`, as does a browser without WebGL 2. Offer something else there.
- When a computer sleeps or its driver restarts, the browser drops all graphics. Platelix makes everything again.
- Browsers allow about 16 scenes on a page at once. Safari also counts those that have just gone, and may then take the graphics from one that is still there. Platelix asks for them back, so that scene is empty for a moment. With more than 8 on the page it does not ask, as that would only empty another one.

### Sound

```blood
v.sounds({ s, r => r.sounds(s.sounds) }) { s, cx => cx.sounded(mut s.sounds) }     // once, outside every page

cx.play(mut s.sounds, platelix.Sound.file("/hit.mp3").volume(0.5))                // in any handler
cx.play(mut s.sounds, platelix.Sound.tone(440.0, 200))
cx.play(mut s.sounds, platelix.Sound.file("/song.mp3").repeat().called("song"))
cx.stop_sound(mut s.sounds, "song", 500)
```

Browsers allow no sound before the person has pressed something. Until then short sounds are skipped, and one that repeats begins at the first press. Offer `cx.mute` wherever there is more than a click, and never let a sound be the only sign of something.

### Sound that your code makes

For an engine that follows the speed, or an instrument that someone plays, the samples themselves can come from Blood, a few hundred times a second. That code is a second, small program in the project's `sound/` folder. The browser runs it beside the page, in its audio thread, so a busy page does not make it stutter.

It has three functions:

```blood
namespace sound

pub struct Synth { priv rate: f64, priv pitch: f64, priv at: f64 }

/// `rate` is how many samples the browser wants for each second.
pub fn init(rate: f64) -> Synth { Synth { rate: rate, pitch: 0.0, at: 0.0 } }

/// What the app says.
pub fn hear(mut s: Synth, what: str, values: [f64]) { if what == "pitch" { s.pitch = values[0] } }

/// The next samples, from -1 to 1, for the left and the right.
pub fn fill(mut s: Synth, mut left: [f32], mut right: [f32]) {
    for i in 0..left.len() {
        s.at = (s.at + s.pitch / s.rate) % 1.0
        left[i] = (0.2 * std.f64.sin(s.at * 2.0 * std.f64.PI)).to_f32()
        right[i] = left[i]
    }
}
```

The app starts it and tells it things:

```blood
cx.start_instrument(mut s.sounds, "engine", "/sound.wasm")
cx.tell_instrument(mut s.sounds, "engine", "pitch", [110.0])
cx.change_sound(mut s.sounds, "engine", 0.5, 1.0, 200)          // half as loud
cx.stop_sound(mut s.sounds, "engine", 500)
```

To set it up, copy `package.blood` and `exports.blood` from `examples/synth_sound` to `sound/`, write `sound` for `synth_sound` in both, and add `"sound"` to the members in `workspace.blood`. `platelix dev` and `platelix build` then make `/sound.wasm`. `start.js` needs `platelix-sound.js`, as above.

- **Make no texts and no lists in `fill`.** It has about three thousandths of a second for each call.
- **Test it by its samples.** `fill` is an ordinary function: `examples/synth_sound` counts the waves in a second and looks for clicks.
- **When it cannot play**, because the page is not on `https`, the browser is too old or the program failed, the console says why. `v.on_trouble { s, cx => ... cx.input() ... }` on an element around `v.sounds` hears it too.
- It works under the content policy that `platelix build` writes. It has been tested in Chromium only.

`examples/synth` is a keyboard with it.

### In a test

```blood
assert p.drawn("Sales this week: 12, 30 and 25.").contains("fill_rect 0 88 60 12")
p.frames(1_000)                                 // a second passes
p.point("The board", "down", 40.0, 20.0)
assert p.sounds().contains("load \"/hit.mp3\"")
```

This shows what was asked for, and not how it looks: look at it once in a browser. `examples/draw` has a game, a chart, a cube and sounds.

## Charts, maps and other JavaScript libraries

Use any JavaScript library in a part of your page. In Blood, say where it goes and what it gets:

```blood
v.widget("chart", { s, r => std.json.encode(r.get(s.points)) }) { v =>
    v.attr("class", "chart")
    v.on_widget { s, cx => cx.set(mut s.picked, cx.input()) }
}
```

In JavaScript, start the library:

```js
// start.js
await mount(root, "/app.wasm", { widgets: {
  async chart(element, api) {
    const { Chart } = await import("./chart.js");       // or a plain function, without async
    const chart = new Chart(element, { onPick: (name) => api.send(name) });
    return { update(text) { chart.data(JSON.parse(text)); }, destroy() { chart.remove(); } };
  },
} });
```

`v.widget` makes a `<div>` that belongs to the library. Platelix never looks inside it, so put only attributes and handlers in the last closure. Give it a size in CSS, and an `aria-label` where the drawing says something.

- `update` gets the text once at the start and again when it changes. While a library is still loading, only the newest text waits for it.
- `destroy` runs when the element leaves the page, also if the library had not finished loading. Moving a row of a list keeps the element and what is drawn in it.
- `api.send(text)` runs `on_widget`. After the element has gone it does nothing.
- An error in the library is reported in the console, and the app goes on.
- A page from a server has the element empty, and the browser fills it.
- **The text comes from your app and may hold what a person typed.** A library that treats it as HTML undoes the protection you have elsewhere.

## HTML from text

Text in Platelix is only ever text. When you do have HTML to show, there are two ways:

```blood
v.trusted_html("div") { s, r => platelix.clean_html(r.get(s.comment)) }
v.trusted_html("div") { s, r => platelix.trust_html_dangerously(r.get(s.page)) }
```

**`clean_html` is for HTML that someone else wrote**, such as a comment. It keeps paragraphs, headings, lists, quotes, code, emphasis and links to ordinary addresses, and writes the result afresh. Everything else goes, pictures and styles included.

**`trust_html_dangerously` takes the HTML as it is.** Use it only for what your own build or server made. Whoever writes that text can show a false sign-in form, load pictures that report who is reading, and cover the page. Scripts, frames, style sheets, `on...` attributes and `javascript:` addresses are taken out even then, but do not lean on that. `platelix check --json` lists every use under `trusted_html`, and the name is easy to search for in a review.

`tests/security.mjs` tries known attacks on both, in the browser and from a server. Nobody outside has reviewed it. Keep a strict content policy as well.

Nothing in Blood can listen to what is inside such an element. A server prints the HTML too, but leaves out what `trust_html_dangerously` was given if there is anything unusual in it; the browser then adds it.
