# Your first app

In about ten minutes you will make a small app that counts the glasses of water you drink today. You do not need to know Blood yet.

## 1. Get ready

You need three things:

- **Blood**, the language. [How to install it](../README.md#quick-start).
- **Node** and **Git**, to install and run Platelix. Get them from [nodejs.org](https://nodejs.org) and [git-scm.com](https://git-scm.com).
- **Platelix** itself:

```sh
npm install -g github:kiranvm143/platelix
```

## 2. Make the app

```sh
platelix new water
cd water
platelix dev
```

Open the address it prints. You see a button that counts its clicks.

Leave this running. Each time you save a file, the page in your browser follows.

## 3. Change it

Open `app/water.blood` and replace everything in it with this:

```blood
namespace water

// What the app remembers.
pub struct State {
    pub glasses: platelix.Signal<u64>
}

// How it starts: no glasses yet.
pub fn init(mut cx: platelix.Cx) -> State {
    State { glasses: cx.signal(0) }
}

// What the page shows.
pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.h1 { v => v.text("Water today") }

        v.p { v => v.show { s, r => "Glasses: ${r.get(s.glasses)}" } }

        v.button { v =>
            v.class("count")
            v.on_click { s, cx => cx.update(mut s.glasses) { n => n += 1 } }
            v.text("I drank one")
        }

        v.when({ s, r => r.get(s.glasses) >= 8 }) { v =>
            v.p { v => v.text("Well done, that is enough for today!") }
        }
    }
}
```

Save it, and press the button eight times.

Every Platelix app has these three parts:

| Part | What it is for |
| --- | --- |
| `State` | What the app remembers |
| `init` | What it starts with |
| `app` | What the page shows, and what happens on a click |

And these are the pieces you just used:

| Piece | What it does |
| --- | --- |
| `v.h1`, `v.p`, `v.button` | Put a heading, some text or a button on the page |
| `v.text("...")` | Text that stays the same |
| `v.show { ... }` | Text that changes |
| `v.class("count")` | Gives the button its looks, from `app/water.css` |
| `v.on_click { ... }` | What to do when someone clicks |
| `v.when(...) { ... }` | Something that shows only some of the time |

The app already has good looks, also in the dark and on a phone. They come from `public/style.css`. Change `--accent` at the top of that file to a colour you like, and save.

You never tell the page to change. You change `glasses`, and everything that shows it follows.

## 4. Test it

A test says what a person would do and what they should see. Replace what is in `app/water_tests.blood` with this:

```blood
namespace water

test "eight glasses are enough" {
    let p = platelix.Page.open(init, app, "/")
    p.expect("Glasses: 0")
    for _ in 0..8 { p.press("I drank one") }
    p.expect("Well done, that is enough for today!")
}
```

Open a second terminal in the `water` folder and run it:

```sh
platelix test
```

## 5. Put it online

```sh
platelix build
```

This makes a folder called `dist`. Upload it to any web host. The guide has the details for [each kind of host](guide.md#putting-it-online).

## Working with an AI agent

Your project already has what your agent needs. Open the `water` folder in it and ask for what you want, such as:

> Add a button that takes one glass away again, and a test for it.

It finds `AGENTS.md` and `PLATELIX.md` in the folder, which teach it Platelix. It can run the test itself before it tells you it is done.

## Where to go next

- [Forms](guide.md#forms), to let people type something in
- [Pages](guide.md#pages), for an app with more than one
- [Loading data](guide.md#loading-data) from a server
- [Ready-made components](guide.md#ready-made-components), such as menus and dialogs
- [The examples](../examples), to copy from

Did something not work? [Tell us](https://github.com/kiranvm143/platelix/issues). If a step here was unclear, that is a mistake in this page, and we want to know that too.
