# Platelix for VS Code

For apps made with [Platelix](https://github.com/kiranvm143/platelix), the web UI framework for Blood.

- **Problems as you save.** Each time you save a file of the project, the extension runs `platelix check` and shows what it finds in the Problems panel and under the line. The status bar says how many there are; click it to check again.
- **A one-click fix** for a finding whose answer is a comment on the line above, such as `// platelix: fixed` for a condition that never changes while the page is open.
- **The commands** in the Command Palette, under Platelix: run the app, run the tests, see every page at once, look over what changed, build, put it online, upgrade Platelix and make a new app. Each runs in a terminal, so you see what it says.
- **Snippets** that start with `pl`: `plapp` for a whole app, `plbutton`, `plshow`, `plwhen`, `pleach`, `plinput`, `plform`, `plpage` and `pltest`.

It needs the `platelix` command (`npm install -g platelix`) and Blood. The extension does no work of its own: it runs the same command you would run.

## Settings

- `platelix.command`: the command, or its full path if it is not on your PATH. Default: `platelix`.
- `platelix.checkOnSave`: run the check when you save. Default: on.

## Installing it from the source

In this folder:

```sh
npx @vscode/vsce package
code --install-extension platelix-0.1.0.vsix
```
