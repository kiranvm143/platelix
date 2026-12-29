# Working with an AI agent

Tell your coding agent what you want, and it writes the app. You try it and read the code. This page shows how to do that with Platelix.

It works with any agent that can read files and run commands. New to Platelix? Do [Your first app](start.md) first; it takes about ten minutes.

## Start

```sh
platelix new my_app
cd my_app
git init && git add -A && git commit -m "Start"
```

Open the `my_app` folder in your agent. Three files in it are there for the agent:

- `AGENTS.md` says how to work in the project, step by step. Many agents read it by themselves. If yours does not, begin with "Read AGENTS.md first."
- `PLATELIX.md` teaches Platelix. Your agent does not have to know it, or Blood, beforehand.
- `PLATELIX-API.md` lists every function, to search in.

## Ask

Say what a person should be able to do, not how to build it. For example:

> Make a list of things that neighbours can borrow. I can add a thing with its owner. Each thing has a Borrow button that asks for a name, and a Return button. The list is still there after a reload. It must be easy to use on a phone. Write a test for each of these.

Name the things that matter to you: what happens when a field is empty, what should be kept, which pages there are.

## What your agent can do by itself

It can check and try its own work before it tells you that it is done.

| Command | What it does |
| --- | --- |
| `platelix check` | Finds mistakes in the code. Each comes with its line and how to fix it. |
| `platelix test` | Runs the tests, without a browser. They use the names on the page: press "Add", expect "Milk". |
| `platelix see` | Prints the page of the running app as text. `--picture` makes a picture. |
| `platelix do press "Add"` | Uses the app as a person would. Also `do type "Name" "Ann"` and `do go /about`. |
| `platelix why` | Says what the last steps changed, and why. |
| `platelix look` | Puts every page on one sheet: loading, empty, failed, with very long words, on a phone and in the dark. It names what looks wrong. |
| `platelix build` | Writes the finished app to `dist/`. |

`see`, `do` and `why` need `platelix dev` running in the background. Pictures and `see` need Chrome, Edge or Chromium on your computer. The agent has a page of its own, so your tab stays as you left it.

**Agents that use MCP** can have most of this as tools. Give yours the command `platelix mcp`, to be run in the project's folder. The tools are `see`, `press`, `type`, `go`, `why`, `check`, `test` and `review`.

## Look over what it made

1. **Use the app.** Run `platelix dev` and try it.
2. **See every page at once** with `platelix look`.
3. **Read the change on one page** with `platelix review`. It puts first what you should look at most: other sites the app talks to, server functions that anyone can call, tests that were removed. It can miss things, so read the code that matters to you as well.
4. **Read the tests.** They say in plain words what the app does.

Then commit, and ask for the next thing.

## When something is wrong

- **The app fails while you use it.** The page shows what went wrong and offers it **as a test**. `platelix bug --save` puts that test in the project. Ask your agent to make it pass.
- **Something on the page should be different.** In the inspector of `platelix dev`, choose **Pick an element**, write what you want, and press **Copy for my agent**. Your agent then knows which element you mean and where its code is.

More about each of these is in the [guide](guide.md#letting-your-agent-use-the-app).

## A newer Platelix

`platelix upgrade` brings a project up to date, the agent's guide included. It runs your tests, and puts everything back if they fail.

## How well does it work?

We gave agents that had never seen Platelix a new project and a page of requirements, and checked what they built in a real browser. [What we measured](../bench/agents/README.md) has the results, the limits and the tasks, so that you can try them with your own agent.
