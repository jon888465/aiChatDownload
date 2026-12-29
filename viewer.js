import { unpack } from "./archive";
import { parse, dayOf, dateOf } from "./parse";
import { render } from "./render";
import {
  enable,
  enabled,
  stored,
  getDoc,
  store,
  record,
  forget,
} from "./library";
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const notice = (t) => ($("notice").textContent = t);
const docs = new Map();
let active,
  raw = false,
  focus = -1,
  refreshTimer;
const channel = new BroadcastChannel("shiyu-reader");
const simple = (d) => ({ id: d.id, raw: d.raw, name: d.name });
function clear() {
  docs.clear();
  active = null;
  $("title").textContent = "開啟你的對話";
  $("thread").replaceChildren();
  $("raw").hidden = true;
  search();
}
function show(doc, index = -1) {
  active = doc;
  focus = index;
  raw = false;
  $("title").textContent = doc.title;
  $("raw").hidden = false;
  $("raw").textContent = "檢視原文";
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.id === doc.id));
  const thread = $("thread");
  thread.replaceChildren();
  const list = doc.messages;
  let from = Math.max(0, index - 15),
    end = Math.min(list.length, from + 60);
  function item(i) {
    const m = list[i];
    const node = el(
      "article",
      null,
      "msg " +
        (/^(我|user)$/i.test(m.role)
          ? "user"
          : m.role === "工具"
            ? "tool"
            : "agent"),
    );
    const date = dateOf(m.time);
    node.append(
      el("strong", m.role),
      el("small", date?.toLocaleString("zh-TW")),
    );
    const body = el("div");
    node.append(body);
    render(body, m.text);
    if (i === index) node.classList.add("target");
    return node;
  }
  const older = el("button", "載入前段訊息"),
    more = el("button", "載入後段訊息");
  function controls() {
    older.hidden = !from;
    more.hidden = end >= list.length;
  }
  older.onclick = () => {
    const last = from;
    from = Math.max(0, from - 60);
    for (let i = last - 1; i >= from; i--) older.after(item(i));
    controls();
  };
  more.onclick = () => {
    const last = end;
    end = Math.min(list.length, end + 60);
    for (let i = last; i < end; i++) more.before(item(i));
    controls();
  };
  thread.append(older);
  for (let i = from; i < end; i++) thread.append(item(i));
  thread.append(more);
  controls();
  if (index >= 0)
    thread.querySelector(".target")?.scrollIntoView({ block: "start" });
  else window.scrollTo(0, 0);
}
$("raw").onclick = () => {
  if (raw) return show(active, focus);
  raw = true;
  $("raw").textContent = "返回對話";
  $("thread").replaceChildren(el("pre", active.raw, "source"));
  window.scrollTo(0, 0);
};
function search() {
  const q = $("search").value.trim(),
    start = $("from").value,
    end = $("to").value,
    by = $("field").value;
  const dated = !!(start || end),
    per = by === "time",
    list = $("list");
  list.replaceChildren();
  if (end && start > end) {
    $("stats").textContent = "起日不可晚於迄日";
    return;
  }
  const rows = [];
  let count = 0,
    unknown = 0;
  const valid = (t) => {
    const day = dayOf(t);
    if (!day) unknown++;
    return !dated || (day && (!start || start <= day) && (!end || day <= end));
  };
  const regex = q
    ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu")
    : null;
  function hit(doc, index, text) {
    let first = -1,
      n = 0;
    if (regex) {
      for (const m of text.matchAll(regex)) {
        if (!n) first = m.index;
        n++;
      }
      if (!n) return;
    }
    count += n || 1;
    rows.push({ doc, index, first, n, text });
  }
  for (const doc of docs.values()) {
    if (!per && !valid(doc[by])) continue;
    if (!dated || !per) hit(doc, -1, doc.title);
    if (q || (per && dated))
      doc.messages.forEach((m, i) => {
        if (!per || valid(m.time)) hit(doc, i, m.plain);
      });
    else if (per) for (const m of doc.messages) valid(m.time);
  }
  $("stats").textContent =
    docs.size +
    " 篇對話 ・ " +
    (count
      ? count + (q ? " 處命中" : per && dated ? " 則訊息" : " 篇符合")
      : "沒有結果") +
    (unknown
      ? " ・ " +
        unknown +
        (per ? " 則" : " 篇") +
        "日期不明" +
        (dated ? "（已略過）" : "")
      : "");
  let next = 0;
  function page() {
    const more = el("button", "顯示更多結果");
    for (const { doc, index, text, first, n } of rows.slice(next, next + 80)) {
      const b = el("button");
      b.dataset.id = doc.id;
      if (active === doc) b.className = "active";
      b.append(
        el("b", doc.title),
        el(
          "small",
          (index < 0
            ? q
              ? "標題"
              : doc.messages.length + " 則訊息"
            : doc.messages[index].role) +
            " ・ " +
            (dayOf(per ? doc.messages[index]?.time : doc[by]) || "日期不明") +
            (n ? " ・ " + n + " 處" : ""),
        ),
      );
      if (q) {
        b.append(
          text.slice(Math.max(0, first - 30), first),
          el("mark", text.slice(first, first + q.length)),
          text.slice(first + q.length, first + q.length + 48),
        );
      } else if (index >= 0) b.append(text.slice(0, 65));
      b.onclick = () => show(doc, index);
      list.append(b);
    }
    next += 80;
    if (next < rows.length) {
      more.onclick = () => {
        more.remove();
        page();
      };
      list.append(more);
    }
  }
  page();
}
let timer;
for (const key of ["search", "field", "from", "to"])
  $(key).oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(search, 100);
  };
$("reset").onclick = () => {
  for (const id of ["search", "from", "to"]) $(id).value = "";
  search();
};
async function busy(fn) {
  const controls = ["open", "folder", "clear", "persist"].map($);
  controls.forEach((b) => (b.disabled = true));
  try {
    await fn();
  } catch (e) {
    notice("無法完成 ・ " + e.message);
  } finally {
    controls.forEach((b) => (b.disabled = false));
  }
}
async function restore() {
  $("persist").checked = !!(await enabled());
  if ($("persist").checked)
    for (const doc of await stored())
      if (!docs.has(doc.id)) docs.set(doc.id, parse(doc));
  if (!active && docs.size) show(docs.values().next().value);
  search();
}
channel.onmessage = async (e) => {
  if (e.data?.id) {
    try {
      const d = await getDoc(e.data.id);
      if (!d || docs.has(d.id)) return;
      docs.set(d.id, parse(d));
      if (!active) show(docs.get(d.id));
      search();
    } catch {
      notice("本機索引更新失敗，請重新匯入檔案。");
    }
    return;
  }
  clearTimeout(refreshTimer);
  if (e.data === "clear") {
    clear();
    $("persist").checked = false;
    notice("本機保存已清除");
    return;
  }
  refreshTimer = setTimeout(() => busy(restore), 300);
};
$("persist").onchange = () =>
  busy(async () => {
    if ($("persist").checked) {
      await enable();
      for (const d of docs.values()) await store(simple(d));
      notice("已啟用本機保存和自動收錄");
      channel.postMessage("refresh");
    } else {
      await forget();
      channel.postMessage("clear");
      notice("已刪除本機保存，本頁內容只保留至關閉分頁");
    }
  });
$("clear").onclick = () =>
  busy(async () => {
    if (!confirm("清除所有本機保存與已載入的對話？下載的檔案不會被刪除。"))
      return;
    await forget();
    clear();
    $("persist").checked = false;
    channel.postMessage("clear");
    notice("已清除本機資料並停止自動收錄");
  });
for (const [button, key] of [
  ["open", "files"],
  ["folder", "directory"],
]) {
  $(button).onclick = () => $(key).click();
  $(key).onchange = () =>
    busy(async () => {
      const files = Array.from($(key).files).filter((f) =>
        /\.(md|markdown|zip)$/i.test(f.name),
      );
      $(key).value = "";
      const limits = { size: 0, count: 0 };
      let first,
        added = 0,
        duplicates = 0,
        errors = [];
      for (const f of files) {
        if (limits.size > 192 * 1024 * 1024 || limits.count > 5000) {
          errors.push("超出本次匯入上限");
          break;
        }
        notice("正在讀取 " + f.name);
        try {
          for await (const [name, raw] of unpack(f, limits)) {
            const d = await record(name, raw);
            if (docs.has(d.id)) {
              duplicates++;
              continue;
            }
            const parsed = parse(d);
            docs.set(d.id, parsed);
            added++;
            first ??= parsed;
            if ($("persist").checked) await store(d);
          }
        } catch (e) {
          errors.push(f.name + " ・ " + e.message);
        }
      }
      if (first) show(first);
      search();
      if ($("persist").checked) channel.postMessage("refresh");
      notice(
        "新增 " +
          added +
          " 篇，重複 " +
          duplicates +
          " 篇" +
          (errors.length
            ? "，未完整匯入 " +
              errors.length +
              " 項 ・ " +
              errors.slice(0, 3).join("、")
            : ""),
      );
    });
}
busy(restore);
