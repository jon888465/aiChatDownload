import { strToU8 } from "fflate";
// Executes in the extension's isolated world on the original tab. Never return the session.
export async function request(kind, value) {
  if (location.origin !== "https://chatgpt.com")
    return { error: "請在已登入的 https://chatgpt.com 分頁點擊擴充功能" };
  const get = async (path, headers = {}) => {
    const r = await fetch(path, {
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers,
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) {
      if (r.status === 401) delete globalThis.shiyuAuth;
      throw Error(
        "HTTP " +
          r.status +
          ([401, 403].includes(r.status)
            ? "，請重新登入並確認可開啟對話"
            : r.status === 429
              ? "，請稍後重試"
              : ""),
      );
    }
    return r.json();
  };
  try {
    if (!globalThis.shiyuAuth || globalThis.shiyuAuth.until < Date.now()) {
      const { accessToken } = await get("/api/auth/session");
      if (!accessToken) throw Error("請先登入 ChatGPT");
      const auth = { accessToken, until: Date.now() + 300000 };
      globalThis.shiyuAuth = auth;
      setTimeout(() => {
        if (globalThis.shiyuAuth === auth) delete globalThis.shiyuAuth;
      }, 300000);
    }
    const path =
      kind === "list"
        ? "/backend-api/conversations?offset=" +
          value +
          "&limit=28&order=updated"
        : "/backend-api/conversation/" + encodeURIComponent(value);
    const data = await get(path, {
      Authorization: "Bearer " + globalThis.shiyuAuth.accessToken,
    });
    if (kind === "list") {
      if (!Array.isArray(data.items)) throw Error("無法辨識歷史清單");
      return {
        total: data.total,
        rows: data.items.map(({ id, title, create_time, update_time }) => ({
          id,
          title: title || "未命名",
          create_time,
          update_time,
        })),
      };
    }
    // Fetch only ChatGPT assets, never arbitrary URLs found in message text.
    let budget = 12 * 1024 * 1024,
      imageCount = 0;
    const images = new Map();
    async function image(part) {
      const ptr = String(part.asset_pointer || part.id || "");
      const id = ptr.replace(/^(file-service|sediment):\/\//, "");
      if (images.has(id)) {
        const prev = images.get(id);
        const size = Math.ceil(prev.length * 0.75);
        if (size > budget) return "[媒體附件]";
        budget -= size;
        return prev;
      }
      if (!budget || imageCount++ >= 24) return "[媒體附件]";
      try {
        let src =
          part.image_url?.url ||
          part.image_url ||
          part.download_url ||
          part.url;
        if (!src && /^file[-_][\w-]+$/.test(id)) {
          const meta = await get(
            "/backend-api/files/" + encodeURIComponent(id) + "/download",
            { Authorization: "Bearer " + globalThis.shiyuAuth.accessToken },
          ).catch(() => ({}));
          src = meta.download_url;
        }
        if (!src && id)
          src = Array.from(document.images).find(
            (el) =>
              new URL(el.src, location.href).searchParams.get("id") === id,
          )?.src;
        if (!src) return "[媒體附件]";
        const url = new URL(src, location.origin);
        if (!(
          /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(src) ||
          (url.protocol === "https:" &&
            ((url.origin === location.origin &&
              /^\/(?:backend-api\/files\/|backend-api\/estuary\/content|files\/)/.test(
                url.pathname,
              )) ||
              url.hostname.endsWith(".oaiusercontent.com")))
        ))
          return "[媒體附件]";
        const r = await fetch(url, {
          redirect: "error",
          credentials: "same-origin",
          signal: AbortSignal.timeout(12000),
        });
        const type = r.headers.get("content-type")?.split(";")[0];
        if (!r.ok || !/^image\/(png|jpeg|webp|gif)$/.test(type)) throw Error();
        const chunks = [];
        for await (const chunk of r.body) {
          if (chunk.length > budget) throw Error();
          budget -= chunk.length;
          chunks.push(chunk);
        }
        const uri = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(new Blob(chunks, { type }));
        });
        const result = "![圖片](" + uri + ")";
        if (id) images.set(id, result);
        return result;
      } catch {
        return "[媒體附件]";
      }
    }
    const messages = [],
      seen = new Set();
    let id = data.current_node;
    while (id) {
      const node = data.mapping?.[id];
      if (!node || seen.has(id)) throw Error("對話分支不完整");
      seen.add(id);
      const m = node.message,
        role = m?.author?.role;
      if (
        m &&
        ["user", "assistant", "tool"].includes(role) &&
        !m.metadata?.is_visually_hidden_from_conversation
      ) {
        const content = m.content || {};
        const parts = Array.isArray(content.parts)
          ? content.parts
          : [content.text || content.result || content.summary];
        const text = [];
        for (const p of parts) {
          if (typeof p === "string") {
            if (content.content_type === "code") {
              let width = 3;
              for (const m of p.matchAll(/`+/g))
                width = Math.max(width, m[0].length + 1);
              const fence = String.fromCharCode(96).repeat(width);
              text.push(
                fence + (content.language || "") + "\n" + p + "\n" + fence,
              );
            } else text.push(p);
          } else if (
            p?.asset_pointer ||
            p?.image_url ||
            p?.content_type === "image_asset_pointer"
          )
            text.push(await image(p));
          else if (p?.text) text.push(p.text);
        }
        for (const a of m.metadata?.attachments || []) {
          text.push("[附件] " + a.name);
          if (a.mime_type?.startsWith("image/") && !images.has(a.id))
            text.push(await image(a));
        }
        for (const r of m.metadata?.content_references || [])
          if (r.url) text.push(r.url);
        if (text.length)
          messages.push({ role, time: m.create_time, text: text.join("\n\n") });
      }
      id = node.parent;
    }
    if (!messages.length) throw Error("沒有可匯出的內容");
    return {
      title: data.title,
      create: data.create_time,
      update: data.update_time,
      messages: messages.reverse(),
    };
  } catch (e) {
    return { error: e.message };
  }
}
export function file(d, data) {
  const title = data.title || d.title;
  const name = Array.from(title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_"))
    .slice(0, 55)
    .join("");
  const roles = { user: "我", assistant: "ChatGPT", tool: "工具" };
  const md =
    "# " +
    title +
    "\n\nhttps://chatgpt.com/c/" +
    d.id +
    "\n\n" +
    "<!-- shiyu-v2 " +
    JSON.stringify({
      create: data.create ?? d.create_time,
      update: data.update ?? d.update_time,
      parts: data.messages.map((m) => [m.role, m.text.length, m.time ?? null]),
    }) +
    " -->\n\n" +
    data.messages
      .map((m) => "## " + roles[m.role] + "\n\n" + m.text)
      .join("\n\n") +
    "\n";
  return [String(d.index).padStart(5, "0") + "-" + name + ".md", strToU8(md)];
}
