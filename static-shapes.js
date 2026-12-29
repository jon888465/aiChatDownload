// Construct a new geometry-only SVG. Never adopt imported DOM, CSS or URLs.
const shapes = new Set([
  "svg",
  "rect",
  "path",
  "text",
  "line",
  "circle",
  "ellipse",
  "g",
  "polygon",
  "polyline",
]);
const attrs = new Set([
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "rx",
  "ry",
  "cx",
  "cy",
  "r",
  "width",
  "height",
  "opacity",
  "fillOpacity",
  "strokeOpacity",
  "strokeWidth",
  "fontSize",
  "fontWeight",
]);
export function shape(name, props, read) {
  if (!shapes.has(name)) throw Error();
  const el = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const key of props.keys()) {
    if (
      !key ||
      (!attrs.has(key) &&
        !["d", "viewBox", "fill", "stroke", "textAnchor", "points"].includes(
          key,
        ))
    )
      continue;
    const value = read(key);
    if (key === "viewBox") {
      const nums = value.trim().split(/[ ,]+/).map(Number);
      if (
        nums.length !== 4 ||
        !nums.every((n) => Number.isFinite(n) && Math.abs(n) <= 10000) ||
        nums[2] <= 0 ||
        nums[3] <= 0
      )
        throw Error();
      el.setAttribute("viewBox", nums.join(" "));
      if (nums[2] / nums[3] > 5) el.classList.add("dil-connector");
      continue;
    }
    if (key === "fill" || key === "stroke") {
      if (
        !/^(?:none|transparent|currentColor|#[a-f\d]{3,8}|black|white)$/i.test(
          value,
        )
      )
        continue;
    } else if (key === "d" || key === "points") {
      if (!/^[\dMmLlHhVvCcSsQqTtAaZzeE+.,\s-]{1,8192}$/.test(value)) continue;
    } else if (key === "textAnchor") {
      if (!["start", "middle", "end"].includes(value)) continue;
    } else if (
      !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ||
      Math.abs(Number(value)) > 10000
    )
      continue;
    if (name !== "svg")
      el.setAttribute(
        key.replace(/[A-Z]/g, (s) => "-" + s.toLowerCase()),
        value,
      );
  }
  return el;
}
