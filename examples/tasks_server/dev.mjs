// What `env` is while developing: `platelix dev` reads this file, and nothing else does. This
// database is in memory, and its passwords are for trying it out.
export function store() {
  const people = { ann: "tea", bob: "milk" }, sessions = new Map();
  const rows = [{ id: 1, owner: "ann", title: "Buy milk", done: false }, { id: 2, owner: "bob", title: "Call the bank", done: false }];
  return {
    rows,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url), [, kind, id] = pathname.split("/");
      const given = request.method === "GET" ? null : await request.json();
      const none = () => new Response("", { status: 404 });
      if (kind === "sessions") {
        if (!given) return sessions.has(id) ? new Response(sessions.get(id)) : none();
        if (!Object.hasOwn(people, given.name) || people[given.name] !== given.password) return new Response("", { status: 403 });
        sessions.set(given.token, given.name);
        return new Response("");
      }
      if (request.method === "POST") {
        rows.push({ id: rows.length + 1, owner: given.owner, title: given.title, done: false });
        return Response.json(rows.at(-1));
      }
      if (!id) return Response.json(rows.filter((r) => r.owner === searchParams.get("owner")));
      const row = rows.find((r) => r.id === Number(id));
      if (row && given) row.done = given.done;
      return row ? Response.json(row) : none();
    },
  };
}

export default { STORE: store() };
