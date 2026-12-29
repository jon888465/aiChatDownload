const roles = { user: "我", assistant: "ChatGPT", tool: "工具" };
export function dateOf(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Math.abs(value) < 1e11) value *= 1000;
  const d = new Date(value);
  return Number.isFinite(+d) ? d : null;
}
export function dayOf(value) {
  const d = dateOf(value);
  return d
    ? [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0"),
      ].join("-")
    : "";
}
export function parse(doc) {
  const raw = doc.raw;
  const title = raw.match(/^# (.+)/)?.[1] || doc.name;
  const result = { ...doc, title, messages: [] };
  function add(role, text, time) {
    const plain = text.replace(
      /data:image\/[^;,\s]+;base64,[a-z0-9+/=]+/gi,
      "[內嵌圖片]",
    );
    result.messages.push({ role, text, time, plain });
  }
  const match = /^<!-- shiyu-v2 (.+) -->\n\n/m.exec(raw);
  if (match) {
    try {
      const info = JSON.parse(match[1]);
      let offset = match.index + match[0].length;
      for (const [key, length, time] of info.parts) {
        const role = roles[key],
          prefix = "## " + role + "\n\n";
        if (
          typeof role !== "string" ||
          !Number.isSafeInteger(length) ||
          length < 0 ||
          !raw.startsWith(prefix, offset)
        )
          throw Error();
        offset += prefix.length;
        add(role, raw.slice(offset, offset + length), time);
        offset += length + 2;
      }
      if (offset !== raw.length + 1 || !result.messages.length) throw Error();
      result.create = info.create;
      result.update = info.update;
      return result;
    } catch {
      result.messages = [];
    }
  }
  // Legacy headings outside fenced code blocks.
  let fence = "",
    role = "",
    start = 0;
  for (const m of raw.matchAll(/^.*$/gm)) {
    const line = m[0],
      tick = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (
        tick &&
        tick[1][0] === fence[0] &&
        tick[1].length >= fence.length &&
        !line.slice(tick[0].length).trim()
      )
        fence = "";
      continue;
    }
    if (tick) {
      fence = tick[1];
      continue;
    }
    const header = /^## (我|ChatGPT|工具|user|assistant|agent|AI)\s*$/i.exec(
      line,
    );
    if (header) {
      if (role)
        add(role, raw.slice(start, m.index).replace(/(?:\r?\n){1,2}$/, ""));
      role = header[1];
      start = m.index + line.length;
    }
  }
  add(role || "原文", raw.slice(start).replace(/^(?:\r?\n){1,2}/, ""));
  return result;
}
