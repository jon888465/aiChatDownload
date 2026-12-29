let db;
async function access(mode, fn) {
  db ??= await new Promise((resolve, reject) => {
    const r = indexedDB.open("shiyu-reader", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("docs");
      r.result.createObjectStore("prefs");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["prefs", "docs"], mode);
    const r = fn(tx.objectStore("prefs"), tx.objectStore("docs"));
    tx.oncomplete = () => resolve(r?.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const enabled = () => access("readonly", (p) => p.get("save"));
export const getDoc = (id) => access("readonly", (_, d) => d.get(id));
export const stored = () => access("readonly", (_, d) => d.getAll());
export const forget = () =>
  access("readwrite", (p, d) => {
    p.clear();
    d.clear();
  });
export const enable = () => access("readwrite", (p) => p.put(true, "save"));
export async function record(name, raw) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(raw),
  );
  return {
    id: Array.from(new Uint8Array(hash), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join(""),
    name,
    raw,
  };
}
export function store(doc) {
  return access("readwrite", (p, d) => {
    const r = p.get("save");
    r.onsuccess = () => {
      if (r.result) d.put(doc, doc.id);
    };
    return r;
  });
}
export async function archiveDownload(name, raw) {
  if (!(await enabled())) return;
  const doc = await record(name, raw);
  if (await store(doc)) {
    const channel = new BroadcastChannel("shiyu-reader");
    channel.postMessage({ id: doc.id });
    channel.close();
  }
}
