import { shape } from "./static-shapes";
import { Parser, parse } from "acorn";
import jsx from "acorn-jsx";

// Parse syntax only. No imported code, attributes or tag names are installed in the DOM.
const JSX = Parser.extend(jsx());
const options = { ecmaVersion: 2024 };
const limit = 128 * 1024;
const root =
  /^ {0,3}(?:\{@body\s+|<(?:box|card|row|stack|grid|column|list)(?=[ >])|<CodeBlock\s)/;
export const playground = {
  name: "playground",
  level: "block",
  start(src) {
    return src.search(
      /^ {0,3}(?:\{@body\s+|<(?:box|card|row|stack|grid|column|list)(?=[ >])|<CodeBlock\s)/m,
    );
  },
  tokenizer(src) {
    if (!root.test(src)) return;
    const prefix = src.slice(0, limit);
    const code =
      /^ {0,3}<CodeBlock\s+([^>\n]*)>\r?\n([\s\S]*?)\r?\n *<\/CodeBlock>/.exec(
        prefix,
      );
    if (code)
      return {
        type: "playground",
        raw: code[0],
        code: code[2],
        lang: code[1].match(/\blanguage=["']([\w+-]+)["']/)?.[1] || "",
      };
    const declared = prefix.trimStart().startsWith("{@body");
    const opening = (
      declared
        ? /\}\s*(?=<(card|box|column|stack|row|grid|list)\b)/
        : /^ *(?=<(card|box|column|stack|row|grid|list)\b)/
    ).exec(prefix);
    if (!opening) return;
    const start = opening.index + opening[0].length,
      name = opening[1];
    const boundary = new RegExp("<(/?)" + name + "(?=[\\s>])", "g");
    boundary.lastIndex = start;
    let depth = 0,
      m,
      end;
    while ((m = boundary.exec(prefix))) {
      if (m[1]) {
        if (!--depth) {
          end = prefix.indexOf(">", boundary.lastIndex) + 1;
          break;
        }
      } else if (
        !/^\s[^<>\n]*\/\s*>/.test(
          prefix.slice(boundary.lastIndex, boundary.lastIndex + 500),
        )
      )
        depth++;
    }
    const raw = prefix.slice(0, end || prefix.length);
    if (
      !declared &&
      (!end ||
        !/(?:\b(?:gap|columns|radius|border|marker|padding)\b|\{#each\s|<(?:grid-item|caption|divider|radio-group|slider|list-item)\b)/.test(
          raw,
        ))
    )
      return;
    return { type: "playground", raw, start, name };
  },
};
// Convert only declarative control markers to inert JSX nodes for parsing.
function normalize(src) {
  return src
    .replace(
      /\{#each\s+([^\n]+?)\s+as\s+(\w+)(?:\s*,\s*(\w+))?\s*\}/g,
      (_, items, key, index = "") =>
        "<dil-repeat items={" +
        items +
        '} item="' +
        key +
        '" index="' +
        index +
        '">',
    )
    .replaceAll("{/each}", "</dil-repeat>")
    .replace(/\{#if\s+([^{}\n]+)\}/g, "<dil-when test={$1}>")
    .replaceAll("{/if}", "</dil-when>")
    .replace(/(\s(?:gap|padding|columns)=)(\d+)(?=[\s/>])/g, "$1{$2}")
    .replace(
      /(^|>|\n)([ \t]*)\*\*([^*<>\n]+)\*\*(?=\s*(?:<|$))/gm,
      "$1$2<strong>$3</strong>",
    );
}
const tags = new Set([
  "dil-repeat",
  "dil-when",
  "grid",
  "grid-item",
  "list",
  "list-item",
  "radio",
  "radio-group",
  "slider",
  "svg",
  "path",
  "rect",
  "circle",
  "ellipse",
  "polygon",
  "polyline",
  "g",
  "line",
  "card",
  "row",
  "column",
  "stack",
  "box",
  "text",
  "label",
  "caption",
  "title",
  "heading",
  "badge",
  "button",
  "textarea",
  "input",
  "code",
  "pre",
  "icon",
  "spacer",
  "divider",
  "separator",
  "br",
  "strong",
  "b",
  "p",
  "markdown",
  "checkbox",
  "switch",
  "select",
  "option",
  "link",
  "image",
  "img",
]);
function element(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function snapshot(token) {
  let values = new Map();
  let partial = false,
    remaining = 1200;
  function literal(node, depth = 0, composite = false) {
    const read = (n) => literal(n, depth + 1, composite);
    if (!node || depth > 12) throw Error();
    if (
      node.type === "Literal" &&
      (node.value === null ||
        ["string", "number", "boolean"].includes(typeof node.value))
    )
      return node.value;
    if (!composite && node.type === "Identifier" && values.has(node.name))
      return values.get(node.name);
    if (node.type === "MemberExpression" && !node.computed) {
      const target = read(node.object),
        field = node.property.name;
      if (target && typeof target === "object" && Object.hasOwn(target, field))
        return target[field];
      throw Error();
    }
    if (node.type === "ConditionalExpression")
      return read(read(node.test) ? node.consequent : node.alternate);
    if (node.type === "LogicalExpression" && node.operator === "&&")
      return read(node.left) && read(node.right);
    if (node.type === "BinaryExpression") {
      const a = read(node.left),
        b = read(node.right);
      if (node.operator === "===") return a === b;
      if (node.operator === "!==") return a !== b;
      if (!Number.isFinite(a) || !Number.isFinite(b)) throw Error();
      switch (node.operator) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "/":
          if (b !== 0) return a / b;
          break;
        case "<":
          return a < b;
        case ">":
          return a > b;
        case "<=":
          return a <= b;
        case ">=":
          return a >= b;
      }
      throw Error();
    }
    // Only reproduce these two numeric formatting patterns with trusted built-ins.
    // No function, method or object from the file is ever invoked.
    if (
      node.type === "CallExpression" &&
      node.callee.type === "MemberExpression" &&
      !node.callee.computed
    ) {
      const { object, property } = node.callee;
      if (
        object.name === "Math" &&
        property.name === "floor" &&
        node.arguments.length === 1
      ) {
        const n = read(node.arguments[0]);
        if (Number.isFinite(n)) return Math.floor(n);
      }
      if (property.name === "toLocaleString" && !node.arguments.length) {
        const n = read(object);
        if (Number.isFinite(n)) return new Intl.NumberFormat("zh-TW").format(n);
      }
      throw Error();
    }
    if (node.type === "TemplateLiteral") {
      let text = node.quasis[0].value.cooked;
      for (const [i, n] of node.expressions.entries()) {
        const v = read(n);
        if (
          !["number", "string"].includes(typeof v) ||
          text.length + String(v).length > 8192
        )
          throw Error();
        text += v + node.quasis[i + 1].value.cooked;
      }
      return text;
    }
    if (
      node.type === "UnaryExpression" &&
      node.operator === "-" &&
      typeof node.argument.value === "number"
    )
      return -node.argument.value;
    if (node.type === "ArrayExpression")
      return node.elements.map((v) => literal(v, depth + 1, true));
    if (node.type === "ObjectExpression") {
      const o = Object.create(null);
      for (const p of node.properties) {
        if (
          p.type !== "Property" ||
          p.kind !== "init" ||
          p.computed ||
          p.method
        )
          throw Error();
        o[p.key.name ?? p.key.value] = literal(p.value, depth + 1, true);
      }
      return o;
    }
    throw Error();
  }
  function bind(decl) {
    if (decl.type !== "VariableDeclaration") {
      partial = true;
      return;
    }
    for (const { id, init } of decl.declarations) {
      try {
        if (id.type === "Identifier") values.set(id.name, literal(init));
        else if (
          id.type === "ArrayPattern" &&
          id.elements[0]?.type === "Identifier" &&
          init?.type === "CallExpression" &&
          !init.optional &&
          init.callee.type === "MemberExpression" &&
          !init.callee.computed &&
          init.callee.object.name === "DIL" &&
          init.callee.property.name === "useState" &&
          init.arguments.length === 1
        )
          values.set(id.elements[0].name, literal(init.arguments[0]));
        else partial = true;
      } catch {
        partial = true;
      }
    }
  }
  // Token boundaries keep quotes, template literals and nested braces intact.
  const header = token.raw.slice(0, token.start).trim();
  let pos = 0;
  while (pos < header.length) {
    const marker = /\{@body\s+/y;
    marker.lastIndex = pos;
    if (!marker.test(header)) throw Error();
    const begin = marker.lastIndex;
    let level = 0,
      close;
    const lexer = Parser.tokenizer(header, options);
    lexer.pos = begin;
    for (const t of lexer) {
      const label = t.type.label;
      if (label === "{" || label === "${") level++;
      if (label === "}" && level-- === 0) {
        close = t.start;
        break;
      }
    }
    if (close == null) throw Error();
    try {
      for (const decl of parse(header.slice(begin, close), options).body)
        bind(decl);
    } catch {
      partial = true;
    }
    pos = close + 1;
    while (/\s/.test(header[pos] || "")) pos++;
  }
  function parseRoot(src) {
    src = normalize(src.slice(token.start));
    const tree = JSX.parseExpressionAt(src, 0, options);
    if (tree.end !== src.length || tree.type !== "JSXElement") throw Error();
    return tree;
  }
  let tree;
  try {
    tree = parseRoot(token.raw);
  } catch {
    // A truncated handler should not hide preceding, fully closed sibling elements.
    partial = true;
    const ends = Array.from(
      token.raw.slice(token.start).matchAll(/(?:<\/[a-zA-Z]+\s*|\/)>/g),
      (m) => token.start + m.index + m[0].length,
    );
    for (const end of ends.slice(-12).reverse()) {
      try {
        tree = parseRoot(token.raw.slice(0, end) + "</" + token.name + ">");
        break;
      } catch {}
    }
    if (!tree) throw Error();
  }
  let chars = 0;
  function display(node) {
    try {
      const value = literal(node);
      const s =
        typeof value === "object"
          ? JSON.stringify(value, null, 2)
          : String(value);
      chars += s.length;
      if (chars > 512000) throw Error();
      return s;
    } catch {
      partial = true;
      return "〔無法取得初始值〕";
    }
  }
  function draw(node, depth = 0, svg = false, selection = null) {
    if (--remaining < 0 || depth > 32) throw Error();
    if (node.type === "JSXText") {
      // Indentation inside a loop must not become a CSS grid cell.
      if (!node.value.trim()) return document.createTextNode(node.value);
      if (svg) return document.createTextNode(node.value);
      const span = element("span");
      for (const [i, s] of node.value.split(/\*\*([^*\n]+)\*\*/g).entries())
        span.append(i % 2 ? element("strong", "", s) : s);
      return span;
    }
    if (node.type === "JSXExpressionContainer")
      return document.createTextNode(display(node.expression));
    const open = node.openingElement,
      name = open?.name?.name;
    if (!tags.has(name)) {
      if (svg) {
        partial = true;
        return document.createDocumentFragment();
      }
      partial = true;
      return element("span", "warning", "〔不支援的元件〕");
    }
    const attrs = new Map(open.attributes.map((a) => [a.name?.name, a.value]));
    const prop = (key) => {
      const v = attrs.get(key);
      return v ? display(v.expression ?? v) : "";
    };
    if (name === "dil-repeat" || name === "dil-when") {
      const fragment = document.createDocumentFragment();
      const append = () => {
        for (const child of node.children)
          fragment.append(draw(child, depth + 1, svg, selection));
      };
      if (name === "dil-when") {
        if (literal(attrs.get("test").expression)) append();
      } else {
        const list = literal(attrs.get("items").expression);
        if (!Array.isArray(list) || list.length > 120) throw Error();
        const key = prop("item"),
          idx = prop("index");
        const parent = values;
        try {
          for (const [i, value] of list.entries()) {
            if (--remaining < 0) throw Error();
            values = new Map(parent);
            values.set(key, value);
            if (idx) values.set(idx, i);
            append();
          }
        } finally {
          values = parent;
        }
      }
      return fragment;
    }
    if (svg || name === "svg") {
      if (
        svg &&
        ![
          "rect",
          "path",
          "text",
          "g",
          "circle",
          "ellipse",
          "polygon",
          "polyline",
          "line",
        ].includes(name)
      ) {
        partial = true;
        return document.createDocumentFragment();
      }
      const graphic = shape(name, attrs, prop);
      for (const child of node.children)
        graphic.append(draw(child, depth + 1, true));
      return graphic;
    }
    const e = element(
      name === "list"
        ? "ol"
        : name === "list-item"
          ? "li"
          : name === "br"
            ? "br"
            : name === "divider" || name === "separator"
              ? "hr"
              : ["strong", "b", "heading", "title"].includes(name)
                ? "strong"
                : "div",
      "dil-" + name,
    );
    if (name === "grid")
      e.style.setProperty(
        "--columns",
        String(Math.min(6, Math.max(1, Number(prop("columns")) || 2))),
      );
    if (name === "radio-group") selection = prop("value");
    if (name === "radio" && selection === prop("value"))
      e.classList.add("selected");
    if (attrs.has("border")) e.classList.add("bordered");
    if (prop("background") === "surface-secondary") e.classList.add("soft");
    if (attrs.has("preserveWhitespace")) e.classList.add("preserve");
    if (
      prop("align") === "center" ||
      prop("justify") === "center" ||
      prop("textAlign") === "center"
    )
      e.classList.add("center");
    if (attrs.has("flex")) e.classList.add("grow");
    if (prop("color") === "success") e.classList.add("success");
    if (
      name === "box" &&
      attrs.has("height") &&
      /^\d{1,3}%$/.test(prop("width"))
    ) {
      e.classList.add("progress");
      e.style.width = Math.min(100, parseInt(prop("width"))) + "%";
    }
    if (name === "slider") {
      const min = Number(prop("min")),
        max = Number(prop("max")),
        value = Number(prop("value"));
      if (Number.isFinite(value) && max > min)
        e.style.setProperty(
          "--value",
          Math.min(100, Math.max(0, (100 * (value - min)) / (max - min))) + "%",
        );
      e.textContent = prop("value");
    } else if (name === "icon") {
      const icons = new Map([
        ["code", "〈/〉"],
        ["arrow-down", "↓"],
        ["arrow-right", "→"],
        ["check-circle", "✓"],
        ["play", "▶"],
        ["copy", "⧉"],
        ["file-code", "▤"],
        ["smartphone", "▯"],
        ["terminal", ">_"],
        ["monitor", "▣"],
        ["laptop", "▱"],
      ]);
      e.textContent = icons.get(prop("name")) || "◆";
    } else if (name === "img" || name === "image") {
      partial = true;
      e.textContent = prop("alt") || "〔圖片未載入〕";
    } else if (
      ["input", "textarea", "select"].includes(name) &&
      (attrs.has("value") || attrs.has("defaultValue"))
    )
      e.textContent = prop(attrs.has("value") ? "value" : "defaultValue");
    else if (["switch", "checkbox"].includes(name))
      e.textContent =
        (attrs.has("checked") &&
        (!attrs.get("checked") || prop("checked") === "true")
          ? "☑ "
          : "☐ ") + prop("label");
    else {
      if (name === "button") e.setAttribute("aria-disabled", "true");
      for (const child of node.children) {
        if (
          child.type === "JSXText" &&
          !child.value.trim() &&
          child.value.includes("\n")
        )
          continue;
        e.append(draw(child, depth + 1, false, selection));
      }
      if (!e.childNodes.length)
        e.textContent = prop("label") || prop("value") || prop("text");
    }
    return e;
  }
  const panel = draw(tree);
  return { panel, partial };
}
export function renderPlayground(token) {
  const wrapper = element("div", "dil-preview");
  const details = element("details", "dil-source");
  details.append(
    element("summary", "", "查看元件原文"),
    element("pre", "", token.raw),
  );
  try {
    const { panel, partial } = snapshot(token);
    wrapper.append(
      element("small", "", "唯讀預覽 ・ 僅顯示初始值，操作已停用"),
      panel,
    );
    if (partial)
      wrapper.append(
        element("small", "warning", "部分元件或運算無法靜態顯示，請參閱原文。"),
      );
  } catch {
    wrapper.append(
      element("small", "warning", "元件內容不完整或格式不支援，請展開原文。"),
    );
  }
  wrapper.append(details);
  return wrapper;
}
