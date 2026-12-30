// Platelix in VS Code: what `platelix check` finds shows as problems while you type and save, and
// the commands of the platelix tool are a click away. The tool itself does the work.
"use strict";
const vscode = require("vscode");
const { execFile } = require("node:child_process");
const { HOSTS, findingsByFile, line, marker, projectRoot, usesPlatelix } = require("./findings.js");

const WATCHED = /\.(blood|css|html|json)$/;

/** The command for each item of the menu, as `platelix ARGS`. */
const RUN = {
  "platelix.dev": ["dev"],
  "platelix.test": ["test"],
  "platelix.look": ["look"],
  "platelix.review": ["review"],
  "platelix.build": ["build"],
  "platelix.upgrade": ["upgrade"],
};

function activate(context) {
  const problems = vscode.languages.createDiagnosticCollection("platelix");
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 10);
  status.command = "platelix.check";
  context.subscriptions.push(problems, status);
  const terminals = new Map();
  const program = () => vscode.workspace.getConfiguration("platelix").get("command") || "platelix";

  /** The Platelix project of the open file, or of the first folder. */
  function rootNow(uri) {
    const from = uri ?? vscode.window.activeTextEditor?.document.uri;
    const dirs = [from && from.scheme === "file" ? require("node:path").dirname(from.fsPath) : null, ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath)];
    for (const dir of dirs) { const root = dir && projectRoot(dir); if (usesPlatelix(root)) return root; }
    return null;
  }

  /** Run `platelix` in a terminal of its own for each kind, so that `dev` keeps running. */
  function inTerminal(root, args) {
    const name = args[0] === "dev" ? "Platelix dev" : "Platelix";
    // A reused terminal may have changed folders since it opened.
    const deploy = args[0] === "deploy";
    const key = `${name}:${root}`;
    let t = deploy ? undefined : terminals.get(key);
    if (!t || t.exitStatus !== undefined) {
      t = vscode.window.createTerminal({ name: deploy ? "Platelix deploy" : name, cwd: root });
      if (!deploy) terminals.set(key, t);
    }
    t.show(true);
    t.sendText(line(program(), args));
  }

  let running = null, again = false;
  /** Run `platelix check --json` and show what it finds. Saves that come during a check run it once more after. */
  function check(root, loud = false) {
    if (!root) { if (loud) vscode.window.showInformationMessage("No Platelix project here. Make one with: platelix new NAME"); return; }
    if (running) { again = true; return; }
    status.text = "$(sync~spin) Platelix";
    status.show();
    running = execFile(program(), ["check", "--json"], { cwd: root, maxBuffer: 1 << 26, shell: process.platform === "win32" }, (error, stdout, stderr) => {
      running = null;
      const files = findingsByFile(root, stdout);
      if (!files) {
        status.text = "$(error) Platelix";
        status.tooltip = (stderr || error?.message || "").trim() || "platelix check gave no answer";
        if (loud || error?.code === "ENOENT") vscode.window.showErrorMessage(error?.code === "ENOENT" ? `The platelix command was not found. Install it with: npm install -g platelix, or set platelix.command.` : `platelix check: ${status.tooltip}`);
      } else {
        problems.clear();
        let n = 0;
        for (const [file, list] of files) {
          problems.set(vscode.Uri.file(file), list.map((f) => {
            const d = new vscode.Diagnostic(new vscode.Range(f.line, 0, f.line, Number.MAX_SAFE_INTEGER), f.message, vscode.DiagnosticSeverity.Error);
            d.source = "platelix";
            d.code = f.code;
            return d;
          }));
          n += list.length;
        }
        status.text = n ? `$(error) Platelix ${n}` : "$(check) Platelix";
        status.tooltip = n ? `platelix check found ${n} ${n === 1 ? "problem" : "problems"}` : "platelix check: ok";
      }
      if (again) { again = false; check(root); }
    });
  }

  context.subscriptions.push(
    vscode.commands.registerCommand("platelix.check", () => check(rootNow(), true)),
    ...Object.entries(RUN).map(([id, args]) => vscode.commands.registerCommand(id, () => {
      const root = rootNow();
      if (!root) return vscode.window.showInformationMessage("No Platelix project here. Make one with: platelix new NAME");
      inTerminal(root, args);
    })),
    vscode.commands.registerCommand("platelix.deploy", async () => {
      const root = rootNow();
      if (!root) return vscode.window.showInformationMessage("No Platelix project here. Make one with: platelix new NAME");
      const picked = await vscode.window.showQuickPick(HOSTS.map((h) => ({ label: h.label, host: h.host })), { placeHolder: "Where should it go online?" });
      if (picked) inTerminal(root, ["deploy", picked.host]);
    }),
    vscode.commands.registerCommand("platelix.new", async () => {
      const name = await vscode.window.showInputBox({ prompt: "Name of the new app", placeHolder: "my_app", validateInput: (t) => (/^[a-z][a-z0-9_]{0,63}$/.test(t) ? null : "Lowercase letters, digits and _, starting with a letter.") });
      if (!name) return;
      const where = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: "Make it here" });
      if (where?.[0]) inTerminal(where[0].fsPath, ["new", name]);
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (!vscode.workspace.getConfiguration("platelix").get("checkOnSave") || !WATCHED.test(doc.fileName)) return;
      const root = rootNow(doc.uri);
      if (root) check(root);
    }),
    // A finding whose fix is a comment on the line above can be put there with one click.
    vscode.languages.registerCodeActionsProvider({ language: "blood" }, {
      provideCodeActions(doc, range, ctx) {
        // The editor hands back copies of the problems, so the comment is read again from the message.
        return ctx.diagnostics.filter((d) => d.source === "platelix" && marker(d.message)).map((d) => {
          const at = d.range.start.line, indent = /^\s*/.exec(doc.lineAt(at).text)[0];
          const comment = marker(d.message);
          const action = new vscode.CodeAction(`Put "${comment}" on the line above`, vscode.CodeActionKind.QuickFix);
          action.edit = new vscode.WorkspaceEdit();
          action.edit.insert(doc.uri, new vscode.Position(at, 0), `${indent}${comment}\n`);
          action.diagnostics = [d];
          return action;
        });
      },
    }, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }),
  );
  check(rootNow());
}

function deactivate() {}

module.exports = { activate, deactivate, RUN };
