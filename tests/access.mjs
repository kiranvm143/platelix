// Every example against axe-core's rules, in the states a person meets, and then what the rules
// cannot see: where the cursor goes, and what is announced. This is not a screen-reader test.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const repo = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const browser = await chromium.launch();
const servers = [];
const problems = [];
let audits = 0;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const audit = async (what) => {
    // Halfway through a fade, text is pale. Judge what is there when it has ended.
    await page.evaluate(() => Promise.allSettled(document.getAnimations({ subtree: true }).map((a) => a.finished)));
    await page.evaluate(axe);
    const look = () => page.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] })).violations
      .map((v) => `${v.id}: ${v.help}\n    ${v.nodes.map((n) => n.html.slice(0, 160)).join("\n    ")}`));
    let found = await look();
    // WebKit may not have painted the last change yet.
    if (found.length) { await page.waitForTimeout(400); found = await look(); }
    if (found.length) problems.push(`${what}:\n  ${found.join("\n  ")}`);
    audits++;
  };
  const open = async (app, path = "/") => {
    const server = await serve(app);
    servers.push(server);
    await page.goto(`http://localhost:${server.address().port}${path}`);
    await page.getByRole("heading").first().waitFor();
  };
  const button = (name) => page.getByRole("button", { name, exact: true });

  await open("todo");
  await audit("to-do, empty");
  await page.getByLabel("New task").fill("Milk");
  await button("Add").click();
  await page.getByRole("checkbox").check();
  await audit("to-do, one done");

  await page.route("**/api/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: `[{"id":1,"name":"a.txt"}]` }));
  await open("signup");
  await audit("sign-up");
  await button("Sign up").click();
  await page.getByText("Enter your email address.").waitFor();
  await audit("sign-up, with errors");
  // As it comes back from a server without JavaScript.
  const [, , ...refused] = execFileSync(repo("dist/signup_server"), ["/signup", "same-origin", "", "", repo("package.json")], { encoding: "utf8" }).split("\n");
  await page.setContent(`<!doctype html><html lang=en><title>Sign up</title><meta name=viewport content="width=device-width">${refused.join("\n")}</html>`);
  assert.equal(await page.locator("[aria-invalid=true]").count(), 2);
  await audit("sign-up, refused by a server");

  await open("files");
  await page.getByText("Stored: 1").waitFor();
  await audit("files");
  await page.unroute("**/api/**");
  await page.route("**/api/sales", (r) => r.fulfill({ status: 200, contentType: "application/json", body: `[{"name":"Monday","sold":3}]` }));
  await open("connect");
  await button("Monday: 3").click();
  await button("Join the chat").click();
  await page.getByRole("heading", { name: "Chat" }).waitFor();
  await audit("sales board, with a chart and a chat");
  await page.unroute("**/api/sales");
  await open("shop", "/item/2");
  await audit("shop, an item");
  await page.getByRole("link", { name: "Corner Shop" }).click();
  await page.getByLabel("Search products").waitFor();
  await audit("shop, the list");

  await open("ranking", "/?by=points");
  await page.locator("[aria-sort]").waitFor();
  await audit("ranking, sorted");

  await open("kit");
  await audit("kit");
  await button("More").click();
  await audit("kit, menu open");
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Person" }).fill("a");
  await page.keyboard.press("ArrowDown");
  await audit("kit, suggestions open");
  await page.keyboard.press("Enter");
  await button("Add").click();
  await button("Remove Dev").click();
  await audit("kit, two messages");
  await page.emulateMedia({ colorScheme: "dark" });
  await button("More").click();
  await audit("kit, dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("menuitem", { name: "Remove everyone" }).click();
  await audit("kit, dialog");
  await button("Keep them").click();
  await page.getByRole("tab", { name: "About" }).click();
  await audit("kit, the other tab");

  await open("log");
  await page.getByLabel("Star entry 1", { exact: true }).waitFor();
  await audit("long list");
  await page.getByRole("link", { name: "Table" }).click();
  await page.getByRole("cell", { name: "No. 1", exact: true }).waitFor();
  await audit("long table");

  await open("languages");
  for (const lang of ["en", "mr", "ar"]) {
    await page.getByRole("combobox").selectOption(lang);
    await page.locator("li button").first().click();
    await audit(`market list, ${lang}`);
  }
  await page.getByRole("tab").nth(1).click();
  await audit("market list, about");

  await open("draw");
  await button("Mute").click();
  await button("Right").click();
  await audit("game, chart and cube");
  await open("office");
  for (const lang of ["en", "ar"]) {
    await page.getByRole("combobox").selectOption(lang);
    await page.getByRole("treeitem").nth(1).click();
    await audit(`order desk, ${lang}`);
    await page.locator(".date-line button").click();
    await audit(`order desk, calendar, ${lang}`);
    await page.keyboard.press("Escape");
    await page.getByRole("gridcell").nth(1).click();
    await page.keyboard.press("Enter");
    await page.keyboard.type("x");
    await page.keyboard.press("Enter");
    await page.locator(".grid-field .field-error").waitFor();
    await audit(`order desk, a cell refused, ${lang}`);
    await page.keyboard.press("Escape");
    await page.getByRole("button").last().click();
    await audit(`order desk, no date, ${lang}`);
  }
  await open("board");
  await page.locator("code").waitFor();
  await page.emulateMedia({ colorScheme: "light" });
  await audit("board");
  await page.emulateMedia({ colorScheme: "dark" });
  await button("Light colours").waitFor();
  await audit("board, dark");
  await button("Help").click();
  await button("Got it").waitFor();
  await audit("board, help");
  await page.emulateMedia({ colorScheme: null });
  await page.route("**/api/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: `[{"id":1,"title":"Tea","done":false}]` }));
  await open("offline");
  await page.getByText("Tea").waitFor();
  await audit("offline to-do");
  await button("Clear this browser").click();
  await audit("offline to-do, asking");
  await button("Keep it").click();

  await open("motion");
  await audit("motion");

  await page.route("**/api/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: `[{"id":1,"name":"Tea","done":false}]` }));
  await open("steady");
  await page.getByText("Tea").waitFor();
  await audit("tasks");
  await page.getByRole("link", { name: "Report" }).click();
  await page.getByLabel("Numbers").fill("x");
  await button("Work out").click();
  await button("Try again").waitFor();
  await audit("a part that failed");
  await page.getByRole("link", { name: "New task" }).click();
  await page.getByLabel("Name").fill("Bread");
  await page.getByRole("link", { name: "Report" }).click();
  await page.getByRole("dialog", { name: "Leave without saving?" }).waitFor();
  await audit("unsaved work");
  await button("Leave").click();
  await page.getByRole("heading", { name: "Report" }).waitFor();
  await page.unroute("**/api/**");

  // A new page is read from its heading; the first page leaves the cursor alone.
  await open("pages");
  const at = () => page.evaluate(() => document.activeElement.textContent);
  assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
  await audit("articles");
  await page.getByRole("link", { name: "article 7", exact: true }).press("Enter");
  await page.getByRole("heading", { name: "Article 7" }).waitFor();
  assert.equal(await at(), "Article 7");
  await page.goBack();
  await page.getByRole("heading", { name: "Articles" }).waitFor();
  assert.equal(await at(), "Articles");

  // Typing in a search that lives in the address does not lose the cursor, and is announced.
  const search = page.getByLabel("Search articles");
  await search.pressSequentially("e 20");
  assert(await search.evaluate((n) => n === document.activeElement));
  await page.waitForFunction(() => document.querySelector("body > [role=status]")?.textContent === "2 articles");
  await audit("articles, searched");

  // Tabs inside a page keep the cursor on the tab.
  await page.getByRole("link", { name: "Settings" }).click();
  await button("Continue").click();
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  assert.equal(await at(), "Settings");
  await page.getByRole("link", { name: "Alerts" }).press("Enter");
  await page.getByText("Your alerts").waitFor();
  assert.equal(await at(), "Alerts");
  await page.getByRole("link", { name: "Profile" }).press("Enter");
  await audit("settings");

  // A dialog: named, holds the cursor, leaves with Escape, and gives the cursor back.
  await button("Sign out").press("Enter");
  const dialog = page.getByRole("dialog", { name: "Sign out?" });
  await dialog.waitFor();
  await audit("a dialog");
  for (let i = 0; i < 5; i++) {
    assert(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest("dialog")), "the cursor left the dialog");
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await page.waitForFunction(() => document.activeElement.textContent === "Sign out");
  await button("Sign out").press("Enter");
  await button("Stay").click();
  await page.waitForFunction(() => document.activeElement.textContent === "Sign out");
  await button("Sign out").press("Enter");
  await button("Leave").click();
  await page.getByRole("heading", { name: "Articles" }).waitFor();
  await page.waitForFunction(() => document.activeElement.textContent === "Articles");
  await page.waitForFunction(() => document.querySelector("body > [role=status]").textContent === "Signed out");
  assert.deepEqual(errors, []);
  assert(!problems.length, problems.join("\n"));
  console.log(`ok: ${audits} audits with nothing found, and the cursor where it should be`);
} finally { await browser.close(); for (const s of servers) s.close(); }
