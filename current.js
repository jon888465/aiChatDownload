import { file, request } from "./chat";
const host = document.createElement("div");
host.style.cssText = "position:fixed;right:18px;bottom:85px;z-index:2147483000";
const root = host.attachShadow({ mode: "open" });
const button = document.createElement("button");
const label = "下載目前對話";
button.textContent = label;
button.style.cssText =
  "background:#12665b;color:white;cursor:pointer;padding:10px 15px;border-radius:22px;border:none;box-shadow:0 3px 15px #0002;font:14px system-ui";
root.append(button);
document.body.append(host);
function current() {
  return location.pathname.match(/^\/(?:g\/[^/]+\/)?c\/([\w-]+)\/?$/)?.[1];
}
let timer;
button.onclick = async (event) => {
  if (!event.isTrusted || button.disabled) return;
  clearTimeout(timer);
  button.disabled = true;
  try {
    const id = current();
    if (!id) throw Error("請先開啟已儲存的對話");
    button.textContent = "下載中…";
    const data = await request("detail", id);
    if (current() !== id) throw Error("已切換對話，請重新下載");
    if (data.error) throw Error(data.error);
    const [name, bytes] = file({ id, title: "ChatGPT", index: 1 }, data);
    const link = document.createElement("a");
    link.download = name.slice(6);
    link.href = URL.createObjectURL(
      new Blob([bytes], { type: "text/markdown;charset=utf-8" }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    const ok = await chrome.runtime
      .sendMessage({
        type: "download",
        name: link.download,
        raw: new TextDecoder().decode(bytes),
      })
      .catch(() => false);
    if (!ok) throw Error("已下載，本機索引未更新");
    button.textContent = label;
  } catch (e) {
    button.textContent = e.message;
    timer = setTimeout(() => (button.textContent = label), 3500);
  } finally {
    button.disabled = false;
  }
};
