import { playground, renderPlayground } from "./playground";
import { Marked } from "marked";
import clean from "dompurify";
import highlight from "highlight.js/lib/common";
import katex from "katex";
const esc = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
let queue = Promise.resolve();
function diagram(pre, src) {
  queue = queue.then(
    () =>
      new Promise((resolve) => {
        if (!pre.isConnected) {
          resolve();
          return;
        }
        const worker = new Worker("diagram.js");
        const timeout = setTimeout(() => done(null), 6000);
        function done(svg) {
          clearTimeout(timeout);
          worker.terminate();
          if (svg) {
            const img = document.createElement("img");
            img.alt = "Mermaid 流程圖";
            img.onerror = () =>
              img.replaceWith("流程圖無法顯示，請參閱下方原文。");
            // SVG loaded as an image has no script, DOM access or external resources.
            img.src =
              "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
            pre.before(img);
          } else {
            const hint = document.createElement("p");
            hint.className = "warning";
            hint.textContent = "流程圖無法安全顯示，以下保留原文。";
            pre.before(hint);
          }
          resolve();
        }
        worker.onmessage = (e) => done(e.data);
        worker.onerror = () => done(null);
        worker.postMessage(src);
      }),
  );
}
export function render(body, text) {
  const blocks = [];
  function slot(type, value, lang = "") {
    const n = blocks.push({ type, value, lang }) - 1;
    return '<span data-slot="' + n + '"></span>';
  }
  const parser = new Marked({
    gfm: true,
    breaks: true,
    renderer: {
      html: (t) => (/^<br\s*\/?>$/i.test(t.text) ? "<br>" : esc(t.text)),
      link(t) {
        return (
          this.parser.parseInline(t.tokens) +
          (t.text === t.href ? "" : " 〈" + esc(t.href) + "〉")
        );
      },
      image(t) {
        return slot("image", t.href, t.text);
      },
      code(t) {
        return slot("code", t.text, t.lang?.split(/\s+/)[0]);
      },
    },
    extensions: [
      {
        ...playground,
        renderer(t) {
          return t.code !== undefined
            ? slot("code", t.code, t.lang)
            : slot("playground", t);
        },
      },
      {
        name: "equation",
        level: "inline",
        start(src) {
          return src.search(/\$|\\[([]/);
        },
        tokenizer(src) {
          const match =
            /^(?:\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\[([\s\S]+?)\\\]|\\\((.+?)\\\))/.exec(
              src,
            );
          if (match)
            return {
              type: "equation",
              raw: match[0],
              text: match.slice(1).find(Boolean),
            };
        },
        renderer(t) {
          return slot("math", t.text, t.raw);
        },
      },
    ],
  });
  try {
    const html = parser.parse(text);
    body.innerHTML = clean.sanitize(html, {
      ALLOWED_TAGS: [
        "span",
        "p",
        "br",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "b",
        "strong",
        "em",
        "i",
        "s",
        "del",
        "code",
        "pre",
        "blockquote",
        "ul",
        "ol",
        "li",
        "table",
        "thead",
        "tbody",
        "tr",
        "td",
        "th",
        "hr",
        "input",
      ],
      ALLOWED_ATTR: [
        "data-slot",
        "start",
        "type",
        "checked",
        "disabled",
        "align",
      ],
      ALLOW_DATA_ATTR: false,
    });
    for (const mark of body.querySelectorAll("[data-slot]")) {
      const { type, value, lang } = blocks[Number(mark.dataset.slot)];
      if (type === "playground") {
        mark.replaceWith(renderPlayground(value));
        continue;
      }
      if (type === "image") {
        const img = document.createElement("img");
        img.alt = lang || "圖片";
        img.loading = "lazy";
        const warning = () => {
          mark.className = "warning";
          mark.textContent =
            "圖片無法離線顯示 ・ " + (lang || "缺少圖片") + "（請見原文）";
        };
        if (
          /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(
            value,
          ) &&
          value.length < 18e6
        ) {
          img.onerror = warning;
          img.src = value;
          mark.append(img);
        } else warning();
      } else if (type === "math") {
        try {
          katex.render(value, mark, {
            trust: false,
            throwOnError: true,
            strict: "error",
            displayMode: lang.startsWith("$$") || lang.startsWith("\\["),
            maxExpand: 300,
            maxSize: 15,
          });
        } catch {
          mark.textContent = lang;
          mark.className = "warning";
        }
      } else {
        const pre = document.createElement("pre"),
          code = document.createElement("code"),
          bar = document.createElement("div"),
          btn = document.createElement("button");
        bar.className = "bar";
        btn.textContent = "複製程式碼";
        btn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(value);
            btn.textContent = "已複製";
          } catch {
            btn.textContent = "請手動選取複製";
          }
        };
        bar.append(lang || "純文字", btn);
        code.textContent = value;
        if (value.length <= 60000 && lang && highlight.getLanguage(lang))
          code.innerHTML = highlight.highlight(value, { language: lang }).value;
        pre.append(bar, code);
        mark.replaceWith(pre);
        if (lang.toLowerCase() === "mermaid") diagram(pre, value);
      }
    }
    if (text.includes("[媒體附件]")) {
      const p = document.createElement("p");
      p.className = "warning";
      p.textContent = "原檔未包含部分圖片或媒體，無法還原。";
      body.append(p);
    }
  } catch {
    body.textContent = text;
    body.prepend("無法排版，以下保留原文。\n");
  }
}
