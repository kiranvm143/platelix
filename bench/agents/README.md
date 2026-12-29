# What we measured with coding agents

We expect agents to write most Platelix apps, so we watched some do it. These are results from versions 0.6 to 0.8. How to work with an agent today is in [Working with an AI agent](../../docs/agents.md).

**How.** Each agent got a new project made by `platelix new`, a page of plain requirements, and nothing else: no web, no browser, no other folder. It had never seen Platelix. When it said it was done, a browser test it knew nothing about checked each requirement in Chromium. Every run counted; none was repeated to get a better number.

Five tasks: an expense list, a quiz, a contact book, a stock table and seat booking. Two models from one vendor, a large one and a small, cheap one. One run for each task, model and version, 28 December 2026.

| | 0.6 | 0.7 |
| --- | ---: | ---: |
| **Small model**: requirements met | 79 of 85 | **85 of 85** |
| Apps with nothing wrong | 2 of 5 | **5 of 5** |
| Tokens, all five tasks | 613,000 | 543,000 |
| **Large model**: requirements met | 85 of 85 | 85 of 85 |
| Tokens, all five tasks | 574,000 | **432,000** |
| Tool calls, all five tasks | 62 | **40** |

The large model already got everything right on 0.6, by reading the framework's source. On 0.7 it needed a quarter fewer tokens.

The small model shipped three faulty apps on 0.6. It had no way to try them, and said so. On 0.7 it wrote tests and ran them. That took more tool calls, 98 against 79, though fewer tokens.

## What to make of it

- **It is a small sample.** One run each cannot tell a real difference of a few percent from luck.
- **We wrote the tasks and the judge.** Both are in this folder, so you can run them with your own agent.
- **Three tasks are easier on 0.7 than they should be.** We wrote its example apps after seeing the expense list, quiz and contact book on 0.6. The stock table and seat booking came after the examples. On those two, the small model went from 32 to 35 of 35, and used 4% more tokens.
- **0.7 changed while we measured.** The first four tasks ran on an early build. We fixed what the agents ran into, and seat booking ran on the result. The small model then did the stock table again: 20 of 20, with 117,000 tokens in place of 150,000. That repeat is not in the table. The last fixes, from seat booking, have not been measured.
- **We corrected the judge once.** It read hidden screen reader text as if it were on the page, and marked that repeat run 19 of 20. We judged every app again with the correction, and no other result changed.
- **It says nothing about other frameworks.** We have not run these tasks on any.

## With 0.8

Two single runs of the small model on 0.8, just before release. An order desk with tabs, a menu, a search field with suggestions, sorting and Undo met 17 of 17 requirements, for 116,000 tokens. The stock table met 20 of 20 again. We tried the order desk on 0.7 too, but stopped that run before the agent had finished, so there is no fair comparison to give.

## What the agents found

Each was asked for a blunt list of what confused it. These led to changes in 0.7:

| They said | Now |
| --- | --- |
| There are no docs, so I read the source | `PLATELIX.md` in every project |
| I cannot test without counting slot numbers | `platelix.Page` uses the names a person sees |
| An attribute cannot be taken off | `v.bind_opt` |
| A second `set_query` undoes the first | They add up |
| A row that moves loses the cursor | It keeps it |
| I cannot tell in a handler whether the form is on its way | `cx.busy` |
| A timer cannot be called off | `cx.stop` |
| The guide is too long to read in one go | Half as long since 0.8, with the function list in a file to search |
| A combobox has nowhere to show an error | `cx.refuse` |
