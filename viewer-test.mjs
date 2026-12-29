import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { zipSync, strToU8 } from "fflate";
const dir = process.cwd() + "/chatgpt-batch",
  tmp = fs.mkdtempSync(os.tmpdir() + "/shiyu-view-");
const ctx = await chromium.launchPersistentContext("", {
  headless: true,
  channel: "chromium",
  timezoneId: "Asia/Taipei",
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
});
try {
  const worker =
    ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const base = "chrome-extension://" + new URL(worker.url()).host + "/";
  const img = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const unexpected = [];
  await ctx.route(/^https?:/, (r) => {
    const url = new URL(r.request().url());
    if (url.host !== "chatgpt.com") {
      unexpected.push(url.href);
      return r.abort();
    }
    const path = url.pathname;
    if (path.startsWith("/c/"))
      return r.fulfill({ contentType: "text/html", body: "<p>mock</p>" });
    if (path === "/api/auth/session")
      return r.fulfill({ json: { accessToken: "fixture" } });
    if (path === "/backend-api/files/file-img/download")
      return r.fulfill({
        json: { download_url: "https://chatgpt.com/files/img" },
      });
    if (path === "/files/img")
      return r.fulfill({ contentType: "image/png", body: img });
    const id = path.split("/").pop();
    return r.fulfill({
      json: {
        title: "對話" + id,
        create_time: "2026-01-01T16:00:00.000Z",
        update_time: "2026-01-03T15:59:59.999Z",
        current_node: "b",
        mapping: {
          a: {
            message: {
              author: { role: "user" },
              create_time: "2026-01-01T15:59:59.999Z",
              content: {
                parts: [
                  "中文測試\n\n## ChatGPT\n\n仍在同一則",
                  { asset_pointer: "file-service://file-img" },
                ],
              },
            },
          },
          b: {
            parent: "a",
            message: {
              author: { role: "assistant" },
              create_time: "2026-01-01T16:00:00.000Z",
              content: {
                parts: [
                  "中文測試\n\n```js\nconst HelloWorld = 1;\n```\n\n```mermaid\ngraph TD\nA-->B\n```\n\n$x^2$\n\n|一|二|\n|---|---|\n|a|b|\n\n- item\n\n> 引言",
                ],
              },
            },
          },
        },
      },
    });
  });
  const p = ctx.pages()[0];
  async function download(id) {
    await p.goto("https://chatgpt.com/c/" + id);
    const pending = p.waitForEvent("download");
    await p.getByRole("button", { name: "下載目前對話" }).click();
    return fs.readFileSync(await (await pending).path());
  }
  const md = await download("one");
  assert.match(md.toString(), /data:image\/png;base64/);
  const v = await ctx.newPage();
  v.on("pageerror", (e) => console.error("ERROR", e));
  v.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 300));
  });
  v.setDefaultTimeout(10000);
  await v.goto(base + "viewer.html");
  const upload = async (files) => {
    await v.setInputFiles("#files", files);
    await v.waitForFunction(() => !document.getElementById("open").disabled);
  };
  const file = (name, buffer) => ({
    name,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(buffer),
  });
  const old =
    "# 舊版\n\n## 我\n\n中文測試\n\n## ChatGPT\n\n[媒體附件]\n\n```js\n## 我\nconst sharedWORD=1\n```\n\n![bad](https://blocked.invalid/image)\n<script>alert(1)</script>\n<img src=x onerror=alert(1)>\n[link](javascript:alert(1))\n\n```mermaid\ninvalid flow\n```";
  const zip = (name, raw) => file("old.zip", zipSync({ [name]: strToU8(raw) }));
  await upload([
    file("one.md", md),
    zip("old.md", old),
    file("double.md", old),
  ]);
  console.log(await v.innerText("#notice"), await v.innerText("#stats"));
  assert.equal(await v.locator(".msg").count(), 2);
  for (const sel of [
    ".msg img",
    ".hljs-keyword",
    ".katex",
    "table",
    "blockquote",
    "ul",
    'img[alt="Mermaid 流程圖"]',
  ])
    await v.waitForSelector(sel, { state: "attached" });
  assert.equal(
    await v
      .locator(".msg img")
      .first()
      .evaluate((i) => i.naturalWidth),
    1,
  );
  await v.waitForFunction(
    () => document.querySelector('img[alt="Mermaid 流程圖"]')?.naturalWidth > 0,
  );
  await v.locator(".bar button").first().click();
  await v.getByText("已複製", { exact: true }).waitFor();
  await v.click("#raw");
  assert.equal(await v.locator(".source").textContent(), md.toString());
  await v.click("#raw");
  await v.locator("#list button").nth(1).click();
  await v.getByText("流程圖無法安全顯示", { exact: false }).waitFor();
  assert.equal(await v.locator(".msg").count(), 2);
  assert.equal(
    await v
      .locator(
        "#thread script,#thread iframe,#thread a,#thread textarea,[contenteditable=true],#thread img",
      )
      .count(),
    0,
  );
  assert.match(await v.innerText("#thread"), /圖片無法離線/);
  const search = async (q) => {
    await v.fill("#search", q);
    await v.waitForTimeout(250);
  };
  const stats = () => v.innerText("#stats");
  await search("中文測試");
  assert.match(await stats(), /3 處命中/);
  await v.fill("#from", "2026-01-03");
  await v.fill("#to", "2026-01-03");
  await v.waitForTimeout(250);
  assert.match(await stats(), /2 處命中.*1 篇日期不明/);
  await v.selectOption("#field", "create");
  await v.fill("#from", "2026-01-02");
  await v.fill("#to", "2026-01-02");
  await v.waitForTimeout(250);
  assert.match(await stats(), /2 處命中/);
  await v.selectOption("#field", "time");
  await v.waitForTimeout(250);
  assert.match(await stats(), /1 處命中.*2 則日期不明/);
  await v.locator("#list button").first().click();
  assert.match(await v.innerText(".target"), /HelloWorld/);
  await search("");
  assert.match(await stats(), /1 則訊息/);
  await v.fill("#from", "2026-01-04");
  await v.waitForTimeout(250);
  assert.match(await stats(), /起日不可/);
  await v.fill("#from", "");
  await v.waitForTimeout(250);
  assert.match(await stats(), /2 則訊息/);
  await v.click("#reset");
  await search("helloworld");
  assert.equal(await v.innerText("mark"), "HelloWorld");
  await search("NothingHere");
  assert.match(await stats(), /沒有結果/);
  await v.click("#reset");
  await upload([zip("../bad.md", "bad")]);
  assert.match(await v.innerText("#notice"), /未完整匯入/);
  const bad = zip("fake.md", "tamper");
  bad.buffer.writeUInt32LE(
    1,
    bad.buffer.lastIndexOf(Buffer.from([80, 75, 1, 2])) + 24,
  );
  await upload([bad]);
  assert.match(await v.innerText("#notice"), /未完整匯入/);
  await v.reload();
  await v.waitForTimeout(350);
  assert.match(await stats(), /^0 篇/);
  console.log(
    "PASS offline rich blocks, read-only, malicious files, date filtering, no persistence by default",
  );
  fs.mkdirSync(tmp + "/sub");
  fs.writeFileSync(tmp + "/sub/one.md", md);
  fs.writeFileSync(tmp + "/old.zip", zip("old.md", old).buffer);
  fs.writeFileSync(
    tmp + "/sub/more.zip",
    zip(
      "big.md",
      "# Big\n\n" +
        Array.from(
          { length: 1800 },
          (_, i) => "## 我\n\nsharedWORD " + i + "\n\n",
        ).join(""),
    ).buffer,
  );
  await v.setInputFiles("#directory", tmp);
  await v.waitForFunction(() =>
    document.querySelector("#stats").textContent.startsWith("3 篇"),
  );
  await search("sharedword");
  assert.match(await stats(), /1801 處/);
  await search("sharedword 1799");
  await v.locator("#list button").first().click();
  assert.match(await v.innerText(".target"), /1799/);
  await v.click("#reset");
  await v.click("summary");
  await v.check("#persist");
  await v.waitForFunction(() => !document.querySelector("#persist").disabled);
  await v.reload();
  await v.waitForFunction(() =>
    document.querySelector("#stats").textContent.startsWith("3 篇"),
  );
  await download("next");
  await v.waitForFunction(() =>
    document.querySelector("#stats").textContent.startsWith("4 篇"),
  );
  await search("對話next");
  assert.match(await stats(), /1 處/);
  await v.click("summary");
  v.once("dialog", (d) => d.accept());
  await v.click("#clear");
  await v.waitForFunction(() => !document.querySelector("#clear").disabled);
  await v.reload();
  await v.waitForTimeout(300);
  assert.match(await stats(), /^0 篇/);
  assert.deepEqual(unexpected, []);
  console.log(
    "PASS recursive folders, cross-ZIP, 1800 messages, opt-in indexing, new downloads, restore, clear, no external requests",
  );
} finally {
  await ctx.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
