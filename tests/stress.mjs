// Random list changes in real Chromium, each compared with a plain model of the page.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const STEPS = Number(process.env.STEPS ?? 5000), SEED = Number(process.env.SEED ?? 1);
const server = await serve("todo");
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${server.address().port}/examples/todo/index.html`);
  const result = await page.evaluate(async ([steps, seed]) => {
    const { mount } = await import("/js/platelix.js");
    const root = document.createElement("div");
    document.body.append(root);
    const app = await mount(root, "/dist/stress.wasm");
    const box = root.querySelector("textarea"), out = root.querySelector("#out");
    let x = seed;
    const rand = (n) => { x = (x * 48271) % 2147483647; return x % n; };
    const some = (max) => {
      const all = Array.from({ length: max }, (_, i) => i + 1);
      for (let i = all.length - 1; i > 0; i--) { const j = rand(i + 1); [all[i], all[j]] = [all[j], all[i]]; }
      return all.slice(0, rand(max + 1));
    };
    const edit = (list, max) => {
      if (rand(4) === 0) return some(max);
      const next = [...list];
      const at = rand(next.length + 1);
      switch (rand(3)) {
        case 0: next.splice(at, 1); break;
        case 1: { const k = 1 + rand(max); if (!next.includes(k)) next.splice(at, 0, k); break; }
        case 2: if (next.length > 1) next.splice(rand(next.length), 0, next.splice(rand(next.length), 1)[0]);
      }
      return next;
    };
    let s = { outer: [], inner: [], open: 0, picked: 0 }, peak = 0;
    const want = () => "[" + s.outer.map((a) =>
      (s.open ? `o${a}` : "") +
      (a % 2 ? "" : s.inner.map((b) => `<b class="${s.picked === a * 100 + b ? "on" : ""}">${a}.${b}</b>`).join("")) +
      (Math.floor(s.picked / 100) === a ? "*" : "-") +
      (s.open && a % 3 === 0 ? `<i>c${a}</i>` : "")).join("") + "]<svg>" +
      s.inner.map((b) => `<circle r="${b}"></circle>`).join("") + "</svg>";
    for (let i = 0; i < steps; i++) {
      const cells = out.querySelectorAll("b");
      if (cells.length && rand(5) === 0) {
        const c = cells[rand(cells.length)];
        const [a, b] = c.textContent.split(".").map(Number);
        s.picked = a * 100 + b;
        c.click();
      } else {
        s = { outer: edit(s.outer, 12), inner: edit(s.inner, 8), open: rand(2), picked: rand(1300) };
        box.value = `${s.outer}|${s.inner}|${s.open}|${s.picked}`;
        box.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const got = out.innerHTML.replaceAll("<!---->", "");
      if (got !== want()) return { step: i, got, want: want(), s };
      if ([...out.querySelectorAll("circle")].some((c) => !(c instanceof SVGCircleElement))) return { step: i, svg: true };
      peak = Math.max(peak, app.liveNodes());
    }
    const link = root.querySelector("#hostile a");
    for (const [open, href] of [[0, "/safe"], [1, null], [0, "/safe"]]) {
      box.value = `||${open}|0`;
      box.dispatchEvent(new Event("input", { bubbles: true }));
      if (link.getAttribute("href") !== href || link.hasAttribute("onclick") || link.childElementCount) return { step: "hostile", html: link.outerHTML };
    }
    box.value = "||0|0";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    return { left: app.liveNodes(), peak };
  }, [STEPS, SEED]);
  assert.equal(result.step, undefined, JSON.stringify(result, null, 1));
  // The textarea, the hostile link, and the markers of the two lists that are always there.
  assert.equal(result.left, 4, `nodes leaked: ${JSON.stringify(result)}`);
  console.log(`ok: ${STEPS} random steps, seed ${SEED}, at most ${result.peak} live nodes, none leaked`);
} finally { await browser.close(); server.close(); }
