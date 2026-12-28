// A form's errors, focus, server refusals and double sending, in real Chromium.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("signup");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
  const errors = [], sent = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let answer, release;
  await page.route("**/api/signup", async (r) => {
    sent.push(r.request().postDataJSON());
    await new Promise((ok) => { release = ok; });
    await (answer === "drop" ? r.abort() : r.fulfill(answer));
  });
  await page.goto(`http://localhost:${server.address().port}/`);
  const email = page.getByLabel("Email"), password = page.getByLabel("Password"), button = page.getByRole("button");
  const said = (f) => f.evaluate((n) => document.getElementById(n.getAttribute("aria-describedby")).textContent);
  const invalid = (f) => f.getAttribute("aria-invalid");
  await email.waitFor();

  // Nobody is told off before they have had a go.
  await email.pressSequentially("kiran");
  assert.equal(await said(email), "");
  await page.keyboard.press("Tab");
  assert.equal(await said(email), "An email address has an @ in it.");
  assert.equal(await invalid(email), "true");
  assert.equal(await invalid(password), "false");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("End");
  await email.pressSequentially("@example.com");
  assert.equal(await said(email), "");

  // Submitting shows the rest, sends nothing and goes to the first problem.
  await page.keyboard.press("Enter");
  assert.equal(await said(password), "Use at least 8 characters.");
  assert(await password.evaluate((n) => n === document.activeElement));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  assert.equal(sent.length, 0);

  // One request however often it is submitted, then the server's refusal lands on its field.
  await password.fill("correct horse");
  answer = { status: 422, json: { field: "email", message: "That address already has an account." } };
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("button").disabled);
  await page.evaluate(() => document.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  assert.equal(await button.textContent(), "Signing up");
  release();
  await page.waitForFunction(() => !document.querySelector("button").disabled);
  assert.deepEqual(sent, [{ email: "kiran@example.com", password: "correct horse" }]);
  assert.equal(await said(email), "That address already has an account.");
  assert(await email.evaluate((n) => n === document.activeElement));

  // No answer at all is a problem with the form, and the text is still there.
  await email.fill("other@example.com");
  assert.equal(await said(email), "");
  answer = "drop";
  await button.click();
  await page.waitForFunction(() => document.querySelector("button").disabled);
  release();
  await page.getByText("We could not reach the server. Try again.").waitFor();
  assert.equal(await password.inputValue(), "correct horse");

  answer = { status: 200, body: "{}" };
  await button.click();
  await page.waitForFunction(() => document.querySelector("button")?.disabled);
  release();
  await page.getByText("Welcome, other@example.com.").waitFor();
  assert.equal(await page.locator("form").count(), 0);
  assert.equal(sent.length, 3);
  assert.deepEqual(errors, []);
  console.log("ok: sign-up form in Chromium");
} finally { await browser.close(); server.close(); }
