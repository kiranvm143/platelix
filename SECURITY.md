# Security

Platelix is young and has not been reviewed by an outside security expert. Do not rely on it to protect anything important yet.

## Reporting a problem

Use the private [report form](https://github.com/kiranvm143/platelix/security/advisories/new), not a public issue. Say what someone could do with it, and how to see it happen. Expect a first answer within three days, and news at least every week until it is settled.

When a fix is out, we publish an advisory and thank you by name if you like. Please keep it private until then, for 90 days at most.

**Which versions get fixes:** only the latest release, until 1.0.

## What Platelix does for you

- **Text is never HTML**, unless you ask for it by name. `clean_html` keeps the plain formatting of HTML from other people and drops the rest. `trust_html_dangerously` takes HTML as it is, and `platelix check --json` lists every use of it. Search for that name in a review.
- **Dangerous attributes are refused**, whoever wrote them: `on...` handlers, `srcdoc`, page-refresh tags, `<base href>`, SVG animation of links, and `javascript:`, `vbscript:` and script-carrying `data:` addresses. The browser and the server use the same rules.
- **`data_script` cannot be broken out of** by what is in the data.
- **`cx.go` stays on your site.** An address elsewhere is refused.
- **It works under a strict content security policy**: `script-src 'self' 'wasm-unsafe-eval'`. It uses no `eval`.
- **The framework package is given no access** to files, network, clock or environment (`caps: []`), and Blood checks that.
- **An answer that a server keeps for everyone cannot see who is asking.** What makes it can use nothing from around it, and it is refused if it reads or sets a cookie or reads `authorization`. `tests/kept.mjs` tries to get at another person's answer in many ways.
- **No dependencies.** The `platelix` npm package brings no other package with it, and runs no script when it is installed.

`tests/security.mjs` tries known injection text in every place an app can put text, built by the browser and printed by the server, with and without a policy.

## What stays your job

- **Check everything again on the server.** Form checks in the browser are for the person's convenience, and anyone can skip them.
- **Sign-in, permissions and request forgery** (CSRF). Platelix sends requests; your server decides what they may do.
- **Check who may see a kept answer before `req.kept` or `c.keep`.** Everyone who gets that far gets the same one.
- **Do not put secrets in the app or in `data_script`.** Everyone who opens the page can read both.
- **Choose where requests go.** `cx.fetch` calls the address you give it, so do not build one from text you were sent.
- **Tag and attribute names, and the contents of `style` elements**, should come from your code and not from users.
- **Check uploads on the server.** A file's name, size and kind are what the browser says they are.
- **Set the policy above** on your server, as a second line of defence.

Blood is pre-alpha, and its own TLS and cryptography are unaudited. Put an established web server in front.
