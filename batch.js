import { archiveDownload } from "./library";
import { request, file } from "./chat";
import { zipSync } from "fflate";
const $ = (id) => document.getElementById(id),
  status = (s) => ($("status").textContent = s);
const tabId = Number(new URLSearchParams(location.search).get("tab"));
const items = new Map(),
  selected = new Set(),
  failed = new Map();
let stopped = false,
  busy = false;
async function api(kind, value) {
  let result;
  try {
    [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: request,
      args: [kind, value],
    });
  } catch {
    throw Error("無法讀取原始分頁，請在 chatgpt.com 重新點擊擴充功能");
  }
  if (!result || result.error) throw Error(result?.error || "未收到回應");
  return result;
}

function localDay(value) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(+date)) return "";
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
function visible() {
  const start = $("start").value,
    end = $("end").value,
    q = $("query").value.trim().toLowerCase();
  return [...items.values()].filter((d) => {
    const day = localDay(d[$("field").value]);
    return (
      (!start || day >= start) &&
      (!end || (day && day <= end)) &&
      d.title.toLowerCase().includes(q)
    );
  });
}
function chosen(set) {
  return visible()
    .map((d) => d.id)
    .filter((id) => set.has(id));
}
function count() {
  const n = chosen(selected).length;
  $("count").textContent =
    $("end").value && $("start").value > $("end").value
      ? "起日不可晚於迄日"
      : "符合 " + visible().length + " 篇 ・ 已選 " + n + " 篇";
  $("batch").disabled = busy || !n;
  $("retry").disabled = busy || !chosen(failed).length;
}
function render() {
  const frag = document.createDocumentFragment();
  for (const d of visible()) {
    const l = document.createElement("label"),
      i = document.createElement("input"),
      date = document.createElement("small");
    i.type = "checkbox";
    i.checked = selected.has(d.id);
    i.disabled = busy;
    i.onchange = () => {
      i.checked ? selected.add(d.id) : selected.delete(d.id);
      count();
    };
    date.textContent = d[$("field").value]
      ? new Date(d[$("field").value]).toLocaleString("zh-TW")
      : "";
    l.append(i, " " + d.title, date);
    frag.append(l);
  }
  $("rows").replaceChildren(frag);
  count();
}
for (const key of ["query", "field", "start", "end"]) $(key).oninput = render;
for (const id of ["all", "none"])
  $(id).onclick = () => {
    for (const d of visible())
      id === "all" ? selected.add(d.id) : selected.delete(d.id);
    render();
  };
$("stop").onclick = () => {
  stopped = true;
  status("等待目前請求完成…");
};
function run(fn) {
  return async () => {
    if (busy) return;
    busy = true;
    stopped = false;
    for (const id of [
      "load",
      "all",
      "none",
      "retry",
      "query",
      "field",
      "start",
      "end",
    ])
      $(id).disabled = true;
    $("stop").disabled = false;
    render();
    try {
      await fn();
    } catch (e) {
      status(e.message);
    } finally {
      busy = false;
      $("stop").disabled = true;
      for (const id of [
        "load",
        "all",
        "none",
        "retry",
        "query",
        "field",
        "start",
        "end",
      ])
        $(id).disabled = false;
      $("retry").hidden = !failed.size;
      $("errors").textContent = Array.from(
        failed,
        ([id, error]) => items.get(id).title + " ・ " + error,
      ).join("\n");
      render();
    }
  };
}
const pause = () => new Promise((r) => setTimeout(r, 350));
$("load").onclick = run(async () => {
  items.clear();
  selected.clear();
  failed.clear();
  $("query").value = "";
  $("errors").textContent = "";
  render();
  let offset = 0;
  $("progress").removeAttribute("value");
  while (!stopped) {
    status("載入中，已取得 " + items.size + " 篇");
    const { rows, total } = await api("list", offset);
    const before = items.size;
    for (const d of rows)
      if (d.id && !items.has(d.id))
        items.set(d.id, { ...d, index: items.size + 1 });
    if (!rows.length && !(offset < total)) break;
    if (items.size === before)
      throw Error("分頁沒有新增資料，清單可能不完整，請重新載入");
    offset += rows.length;
    if (Number.isFinite(total) && offset >= total) break;
    await pause();
  }
  $("progress").value = 0;
  status(
    (stopped ? "已停止，僅載入部分清單。" : "載入完成。") +
      "共 " +
      items.size +
      " 篇",
  );
});
async function download(ids, retrying = false) {
  if (retrying) for (const id of ids) failed.delete(id);
  else failed.clear();
  const files = {};
  let indexError = false;
  $("errors").textContent = "";
  $("progress").max = ids.length;
  $("progress").value = 0;
  for (const [i, id] of ids.entries()) {
    if (stopped) {
      for (const left of ids.slice(i)) failed.set(left, "尚未下載");
      break;
    }
    const d = items.get(id);
    status(
      "下載 " +
        (i + 1) +
        " / " +
        ids.length +
        " ・ 失敗 " +
        failed.size +
        "\n" +
        d.title,
    );
    try {
      const [name, bytes] = file(d, await api("detail", id));
      files[name] = bytes;
      try {
        await archiveDownload(name, new TextDecoder().decode(bytes));
      } catch {
        indexError = true;
      }
    } catch (e) {
      failed.set(id, e.message);
      if (/HTTP (429|401|403)/.test(e.message)) stopped = true;
    }
    $("progress").value = i + 1;
    if (i + 1 < ids.length && !stopped) await pause();
  }
  const n = Object.keys(files).length;
  if (n) {
    status("正在壓縮 " + n + " 篇…");
    const link = document.createElement("a");
    link.download = "ChatGPT-" + Date.now() + ".zip";
    link.href = URL.createObjectURL(
      new Blob([zipSync(files)], { type: "application/zip" }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  status(
    (indexError ? "部分對話未能加入本機索引。" : "") +
      "已打包 " +
      n +
      " 篇，未完成 " +
      failed.size +
      " 篇。" +
      (failed.size ? "重試會另存一份 ZIP。" : ""),
  );
}
$("batch").onclick = run(() => download(chosen(selected)));
$("retry").onclick = run(() => download(chosen(failed), true));
$("load").click();
