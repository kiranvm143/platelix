// `platelix mcp`: the same tools for an agent that speaks the Model Context Protocol, one JSON
// message on each line of standard input and output. It uses the `platelix dev` that runs for the
// project, or starts one of its own.
import { createInterface } from "node:readline";
import { ask } from "./agent.mjs";
import { dev } from "./dev.mjs";
import { Stop, check, test, version } from "./project.mjs";
import { asText, review } from "./review.mjs";

const KNOWN = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const text = (description) => ({ type: "string", description });
const tool = (name, description, properties = {}, required = [], reads = true) => ({ name, description, inputSchema: { type: "object", properties, required, additionalProperties: false }, annotations: { readOnlyHint: reads, openWorldHint: false } });
const TOOLS = [
  tool("see", "The page of the running app as text: every heading, button, link and field by its name. Uses the code as it is now.", { picture: { type: "boolean", description: "Also give a picture of the page." } }),
  tool("press", "Press a button, link, checkbox or radio button, as a person would. Answers the page afterwards.", { name: text("Its name, as `see` shows it."), near: text("Some text near it, if several have that name.") }, ["name"], false),
  tool("type", "Replace what is in a field, or pick an option of a drop-down. Answers the page afterwards.", { label: text("The name of the field, as `see` shows it."), text: text("What to put in, or the option."), enter: { type: "boolean", description: "Press Enter afterwards." } }, ["label", "text"], false),
  tool("go", "Open an address of the app, such as /about. The app starts afresh.", { address: text("The address, starting with /.") }, ["address"], false),
  tool("why", "What the last things done on the page changed, and why each part of the page ran."),
  tool("check", "Find mistakes in the code, each with its file, line and how to fix it."),
  tool("test", "Run the project's tests.", { only: text("Only tests whose name has this in it.") }),
  tool("review", "What has changed since the last commit that a person will want to look at.", { base: text("Compare with this commit or branch instead.") }),
];

/** Serve `root` until the input ends. */
export async function mcp(root, input = process.stdin, output = process.stdout) {
  let own = null;
  const send = (m) => output.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  async function page(what, given) {
    const said = await ask(root, what, given);
    if (said) return said;
    if (own) (await own).close();
    own = dev(root, 0, () => {}, {});
    await own;
    const again = await ask(root, what, given);
    if (!again) throw new Stop("The app could not be started.");
    return again;
  }
  const calls = {
    check: async () => ({ text: await check(root) || "ok" }),
    test: async ({ only }) => { const r = await test(root, only); if (!r.ok) throw new Stop(r.out); return { text: r.out }; },
    review: async ({ base }) => ({ text: asText(await review(root, base, { size: false })) }),
  };
  async function call({ name, arguments: given = {} }) {
    const it = TOOLS.find((t) => t.name === name);
    if (!it) throw new Stop(`There is no tool called ${name}.`);
    for (const [k, v] of Object.entries(given)) if (!it.inputSchema.properties[k] || typeof v !== it.inputSchema.properties[k].type) throw new Stop(`${name} does not take ${k} like that.`);
    for (const k of it.inputSchema.required) if (given[k] === undefined) throw new Stop(`${name} needs ${k}.`);
    if (given.only?.startsWith("-") || given.base?.startsWith("-")) throw new Stop("A name cannot start with -.");
    return calls[name] ? calls[name](given) : page(name, given);
  }
  async function take(m) {
    if (m.id === undefined || m.method === undefined) return;
    const { id, method, params = {} } = m;
    if (method === "initialize") return send({ id, result: { protocolVersion: KNOWN.includes(params.protocolVersion) ? params.protocolVersion : KNOWN[1], capabilities: { tools: {} }, serverInfo: { name: "platelix", version: version() }, instructions: "Tools for a Platelix app. Read PLATELIX.md in the project before you write code. After an edit: check, test, then see, and press and type to try it." } });
    if (method === "ping") return send({ id, result: {} });
    if (method === "tools/list") return send({ id, result: { tools: TOOLS } });
    if (method !== "tools/call") return send({ id, error: { code: -32601, message: `There is no method ${method}.` } });
    try {
      const got = await call(params);
      send({ id, result: { content: [{ type: "text", text: got.text }, ...(got.picture ? [{ type: "image", data: got.picture, mimeType: "image/jpeg" }] : [])] } });
    } catch (e) { send({ id, result: { content: [{ type: "text", text: e.message }], isError: true } }); }
  }
  let line = Promise.resolve();
  for await (const l of createInterface({ input })) {
    if (!l.trim()) continue;
    let m;
    try { m = JSON.parse(l); } catch { send({ id: null, error: { code: -32700, message: "Not JSON." } }); continue; }
    if (!m || typeof m !== "object" || Array.isArray(m)) { send({ id: null, error: { code: -32600, message: "Send one message on a line." } }); continue; }
    // Quick questions do not wait for a build.
    if (m.method === "tools/call") line = line.then(() => take(m)); else await take(m);
  }
  await line;
  if (own) (await own).close();
}
