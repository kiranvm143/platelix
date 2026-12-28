// A browser without a window, for pictures of the app and for a page that an agent can use. It is
// the Chrome (or Edge, or Chromium) that is on this computer already. Nothing is downloaded, no
// port is opened, and it starts with an empty profile that is thrown away afterwards.
import { spawn } from "node:child_process";
import { accessSync, constants, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";

const runs = (file) => { try { accessSync(file, constants.X_OK); return true; } catch { return false; } };
const inside = (dir) => { try { return readdirSync(dir); } catch { return []; } };

/** The path of a browser that can be used, or null. `PLATELIX_BROWSER` wins; "none" is for doing without. */
export function findBrowser(env = process.env) {
  if (env.PLATELIX_BROWSER) return env.PLATELIX_BROWSER !== "none" && runs(env.PLATELIX_BROWSER) ? env.PLATELIX_BROWSER : null;
  const all = [];
  if (process.platform === "darwin") {
    for (const dir of ["/Applications", join(homedir(), "Applications")]) for (const name of ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"]) all.push(join(dir, `${name}.app`, "Contents", "MacOS", name));
  } else if (process.platform === "win32") {
    for (const dir of [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean)) all.push(join(dir, "Google", "Chrome", "Application", "chrome.exe"), join(dir, "Microsoft", "Edge", "Application", "msedge.exe"));
  } else {
    for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]) for (const dir of (env.PATH ?? "").split(delimiter).filter(Boolean)) all.push(join(dir, name));
  }
  // What Playwright has installed for the person's own tests.
  const store = [env.PLAYWRIGHT_BROWSERS_PATH, join(homedir(), ".cache", "ms-playwright"), join(homedir(), "Library", "Caches", "ms-playwright"), env.LOCALAPPDATA && join(env.LOCALAPPDATA, "ms-playwright")].filter(Boolean);
  for (const dir of store) for (const name of inside(dir).filter((n) => /^chromium(_headless_shell)?-\d+$/.test(n)).sort().reverse()) for (const sub of inside(join(dir, name)).filter((n) => /^chrome-/.test(n))) {
    const at = join(dir, name, sub);
    all.push(join(at, "chrome"), join(at, "chrome.exe"), join(at, "headless_shell"), join(at, "chrome-headless-shell"), join(at, "chrome-headless-shell.exe"), join(at, "Chromium.app", "Contents", "MacOS", "Chromium"),
      join(at, "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"));
  }
  return all.find(runs) ?? null;
}

/** Start `file`. Answers `{ open(options), close() }`. */
export async function openBrowser(file) {
  const profile = mkdtempSync(join(tmpdir(), "platelix-browser-"));
  const args = ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-component-update", "--disable-sync",
    "--disable-extensions", "--disable-default-apps", "--disable-client-side-phishing-detection", "--disable-domain-reliability", "--no-pings", "--metrics-recording-only", "--no-service-autorun", "--password-store=basic", "--use-mock-keychain",
    "--disable-features=OptimizationHints,MediaRouter,Translate,AutofillServerCommunication,CertificateTransparencyComponentUpdater,InterestFeedContentSuggestions,DialMediaRouteProvider,AcceptCHFrame", "--mute-audio", "--hide-scrollbars", "--force-color-profile=srgb"];
  // What Chrome asks its makers for by itself. The app's own requests go through.
  args.push(`--host-resolver-rules=${["www.google.com", "accounts.google.com", "clients*.google.com", "*.gvt1.com", "update.googleapis.com", "optimizationguide-pa.googleapis.com", "content-autofill.googleapis.com", "safebrowsing.googleapis.com"].map((h) => `MAP ${h} ~NOTFOUND`).join(",")}`);
  // Chrome refuses to run as root with its sandbox. That is so in containers, where the container is the sandbox.
  if (process.getuid?.() === 0) args.push("--no-sandbox");
  const child = spawn(file, args, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
  let count = 0, rest = [], gone = null;
  const waiting = new Map(), tabs = new Map();
  const over = (why) => {
    if (gone) return;
    gone = new Error(why);
    for (const w of waiting.values()) w.fail(gone);
    waiting.clear();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
  };
  child.on("error", (e) => over(`The browser could not be started: ${e.message}`));
  child.on("exit", () => over("The browser has closed."));
  child.stdio[3].on("error", () => {});
  child.stdio[4].on("error", () => {}).on("data", (d) => {
    for (let end; (end = d.indexOf(0)) >= 0; d = d.subarray(end + 1)) {
      const text = Buffer.concat([...rest, d.subarray(0, end)]).toString("utf8");
      rest = [];
      let m;
      try { m = JSON.parse(text); } catch { continue; }
      const w = waiting.get(m.id);
      if (w) { waiting.delete(m.id); if (m.error) w.fail(new Error(m.error.message)); else w.done(m.result); } else tabs.get(m.sessionId)?.(m.method, m.params);
    }
    if (d.length) rest.push(d);
  });
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    if (gone) return fail(gone);
    const id = ++count;
    waiting.set(id, { done, fail });
    child.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) })}\0`);
  });
  const close = () => {
    over("The browser has closed.");
    // Its helpers too.
    try { if (process.platform === "win32") child.kill(); else process.kill(-child.pid, "SIGKILL"); } catch {}
  };
  const orphan = () => close();
  process.once("exit", orphan);
  try { await Promise.race([send("Browser.getVersion"), new Promise((_, no) => setTimeout(() => no(new Error("The browser did not answer within 20 seconds.")), 20000).unref())]); } catch (e) { close(); throw e; }

  /** A page of its own, sharing nothing with other pages. `name` becomes `window.name`. */
  async function open({ width = 1200, height = 800, phone = false, dark = false, name = "", scripts = [] } = {}) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId, width, height });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const say = (method, params) => send(method, params, sessionId);
    const errors = [];
    let loaded = () => {};
    tabs.set(sessionId, (method, p) => {
      if (method === "Runtime.exceptionThrown") errors.push((p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).split("\n")[0]);
      if (method === "Runtime.consoleAPICalled" && p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description ?? "").join(" ").split("\n")[0]);
      if (method === "Log.entryAdded" && p.entry.level === "error" && !/\/favicon\.ico$/.test(p.entry.url ?? "")) errors.push(`${p.entry.text}${p.entry.url && !p.entry.text.includes(p.entry.url) ? ` (${p.entry.url.replace(/^https?:\/\/(localhost|127\.0\.0\.1):\d+/, "")})` : ""}`);
      if (method === "Page.loadEventFired") loaded();
      // A question from the page would stop it for ever.
      if (method === "Page.javascriptDialogOpening") say("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
    });
    await Promise.all(["Page.enable", "Runtime.enable", "Log.enable"].map((m) => say(m)));
    await say("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: phone });
    if (phone) await say("Emulation.setTouchEmulationEnabled", { enabled: true });
    await say("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: "reduce" }] });
    if (name) await say("Page.addScriptToEvaluateOnNewDocument", { source: `if (window === top) window.name = ${JSON.stringify(name)};` });
    for (const source of scripts) await say("Page.addScriptToEvaluateOnNewDocument", { source });
    const tab = {
      errors, say,
      async go(url) {
        const done = new Promise((ok) => { loaded = ok; setTimeout(ok, 15000).unref(); });
        const { errorText } = await say("Page.navigate", { url });
        if (errorText) throw new Error(`${url}: ${errorText}`);
        await done;
      },
      /** The value of an expression in the page; a promise is waited for. */
      async run(expression) {
        const { result, exceptionDetails: wrong } = await say("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (wrong) throw new Error((wrong.exception?.description ?? wrong.text).split("\n")[0]);
        return result.value;
      },
      /** The whole page as a JPEG, up to `most` pixels high. */
      async picture(most = 2000) {
        const { cssContentSize: size } = await say("Page.getLayoutMetrics");
        const { data } = await say("Page.captureScreenshot", { format: "jpeg", quality: 72, captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(Math.max(size.height, height), most), scale: 1 } });
        return Buffer.from(data, "base64");
      },
      async press(x, y) {
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await say("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
      },
      async key(key, code, number) {
        for (const type of ["keyDown", "keyUp"]) await say("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: number, ...(key === "Enter" && type === "keyDown" && { text: "\r" }) });
      },
      async close() {
        tabs.delete(sessionId);
        await send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
      },
    };
    return tab;
  }
  return { open, close: () => { process.off("exit", orphan); close(); }, get closed() { return !!gone; } };
}
