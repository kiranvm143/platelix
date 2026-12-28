/** `text` is a shop's number, and the day that was pressed. */
export function draw(element, make, text) {
  const [shop, ...day] = text.split(" "), points = Array.from({ length: 12 }, (_, i) => `${i * 5},${12 + 9 * Math.sin(i * shop)}`);
  element.replaceChildren(make("svg", { viewBox: "0 0 55 24", role: "img", "aria-label": `Shop ${shop} ${day.join(" ")}`.trim() }, make("polyline", { points: points.join(" ") })));
}
