// Two small stand-ins for a chart library. Neither uses inline styles or HTML from text, so a strict
// content policy holds.
const make = (tag, attrs, inside = "") => {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(inside);
  return n;
};

/** `text` is JSON: `[{ name, sold }]`. Pressing a bar sends its name. */
export function bars(element, api) {
  const box = document.createElement("div");
  element.append(box);
  return {
    update(text) {
      const days = JSON.parse(text), most = Math.max(1, ...days.map((d) => d.sold));
      box.replaceChildren(...days.map((d) => {
        const button = document.createElement("button"), svg = make("svg", { viewBox: "0 0 10 40", "aria-hidden": "true" });
        svg.append(make("rect", { y: 40 - (40 * d.sold) / most, width: 10, height: (40 * d.sold) / most }));
        button.append(svg, `${d.name}: ${d.sold}`);
        button.addEventListener("click", () => api.send(d.name));
        return button;
      }));
    },
    destroy() { box.remove(); },
  };
}

/** One whose library is loaded only when it is first needed. */
export async function spark(element) {
  const { draw } = await import("./spark.js");
  return { update(text) { draw(element, make, text); } };
}
