// Tabs, copying and light or dark on a page that has no app: see `View.plain_tabs`,
// `View.copy_button` and `View.theme_button`.
const html = document.documentElement, KEY = "platelix-theme";
const theme = (to) => { html.style.colorScheme = html.dataset.theme = to; };
try { const kept = localStorage.getItem(KEY); if (/^(light|dark)$/.test(kept)) theme(kept); } catch {}

function choose(tab) {
  for (const t of tab.parentNode.children) {
    const on = t === tab;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  }
}
const tabOf = (e) => e.target.closest?.("[data-plain=tabs] > [role=tablist] > [role=tab]");
document.addEventListener("click", async (e) => {
  const tab = tabOf(e), b = e.target.closest?.("button[data-plain]");
  if (tab) choose(tab);
  if (b?.dataset.plain === "theme") {
    const to = (html.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark" ? "light" : "dark";
    theme(to);
    try { localStorage.setItem(KEY, to); } catch {}
  }
  if (b?.dataset.plain === "copy" && !b.$said) {
    try { await navigator.clipboard.writeText(b.dataset.text); } catch { return; }
    b.$said = b.textContent;
    b.textContent = b.dataset.done;
    setTimeout(() => { b.textContent = b.$said; b.$said = ""; }, 2000);
  }
});
document.addEventListener("keydown", (e) => {
  const tab = tabOf(e);
  if (!tab || e.ctrlKey || e.metaKey || e.altKey) return;
  const all = [...tab.parentNode.children], n = all.length, i = all.indexOf(tab), on = getComputedStyle(tab).direction === "rtl" ? -1 : 1;
  const to = { ArrowRight: i + on, ArrowLeft: i - on, Home: 0, End: n - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  const next = all[(to + n) % n];
  choose(next);
  next.focus();
});
