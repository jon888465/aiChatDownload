import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
const dir = process.cwd() + "/chatgpt-batch";
const ctx = await chromium.launchPersistentContext("", {
  headless: false,
  timezoneId: "Asia/Taipei",
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
});
try {
  const p = ctx.pages()[0];
  let attempts = 0,
    lastZip;
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const offsets = [];
  await ctx.route("https://chatgpt.com/**", (r) => {
    const url = new URL(r.request().url());
    if (url.pathname.startsWith("/c/"))
      return r.fulfill({ contentType: "text/html", body: "<p>mock</p>" });
    if (url.pathname === "/api/auth/session")
      return r.fulfill({ json: { accessToken: "fixture-only" } });
    assert.equal(r.request().headers().authorization, "Bearer fixture-only");
    if (url.pathname === "/backend-api/conversations") {
      const offset = Number(url.searchParams.get("offset"));
      offsets.push(offset);
      return r.fulfill({
        json: {
          total: 5,
          items: [1, 2, 3, 4, 5].slice(offset, offset + 2).map((i) => ({
            id: String(i),
            title: "同名/測試",
            update_time: [
              "2026-01-01T15:59:59.999Z",
              "2026-01-01T16:00:00Z",
              "2026-01-04T16:00:00Z",
              "2026-01-03T15:59:59.999Z",
              "2026-01-03T16:00:00Z",
            ][i - 1],
            create_time:
              i === 5 ? "2026-01-02T00:00:00Z" : "2025-12-01T00:00:00Z",
          })),
        },
      });
    }
    const id = url.pathname.split("/").pop();
    if (id === "3" && !attempts++) return r.fulfill({ status: 500 });
    let parent = null,
      mapping = {};
    for (let i = 0; i < (id === "1" ? 1600 : 4); i++) {
      const key = "m" + i;
      mapping[key] = {
        parent,
        message: {
          author: { role: i % 2 ? "assistant" : "user" },
          content: {
            parts: [
              "第" + i + "則 " + "長內容".repeat(50),
              ...(i === 0 ? [{ image_url: png }] : []),
            ],
          },
        },
      };
      parent = key;
    }
    return r.fulfill({ json: { mapping, current_node: parent } });
  });
  await p.goto("https://chatgpt.com/c/demo");
  await p.bringToFront();
  await p.waitForTimeout(900);
  const pending = ctx.waitForEvent("page", { timeout: 10000 });
  execFileSync("python3", [
    "-c",
    `
import ctypes as c
x=c.CDLL('libX11.so.6')
t=c.CDLL('libXtst.so.6')
x.XOpenDisplay.restype=c.c_void_p
d=c.c_void_p(x.XOpenDisplay(None))
for k in (64,50,29,-29,-50,-64):t.XTestFakeKeyEvent(d,abs(k),int(k>0),0)
x.XFlush(d)
`,
  ]);
  const ui = await pending;
  ui.on("pageerror", console.error);
  await ui.waitForSelector("#rows input");
  assert.deepEqual(offsets, [0, 2, 4]);
  await ui.click("#all");
  assert.equal(await ui.locator("input:checked").count(), 5);

  await ui.fill("#start", "2026-01-02");
  await ui.fill("#end", "2026-01-03");
  assert.equal(await ui.locator("#rows input").count(), 2);
  await ui.click("#none");
  await ui.click("#all");
  assert.deepEqual(Object.keys(await zip("#batch")), [
    "00002-同名_測試.md",
    "00004-同名_測試.md",
  ]);
  await ui.selectOption("#field", "create_time");
  assert.equal(await ui.locator("#rows input").count(), 1);
  assert.deepEqual(Object.keys(await zip("#batch")), ["00005-同名_測試.md"]);
  await ui.fill("#start", "");
  await ui.fill("#end", "");
  await ui.click("#none");

  for (const i of [0, 1, 2]) await ui.locator("#rows input").nth(i).check();
  async function zip(selector) {
    const pending = ui.waitForEvent("download");
    await ui.click(selector);
    lastZip = fs.readFileSync(await (await pending).path());
    const files = unzipSync(lastZip);
    console.log(await ui.innerText("#status"), Object.keys(files));
    return files;
  }
  const files = await zip("#batch");
  assert.equal(Object.keys(files).length, 2);
  const md = Buffer.from(files["00001-同名_測試.md"]).toString();
  assert.equal(md.match(/^## /gm).length, 1600);
  assert.ok(md.includes("第1599則") && !md.includes("fixture-only"));
  assert.match(await ui.innerText("#errors"), /500/);
  assert.ok(md.includes(png));
  const pendingViewer = ctx.waitForEvent("page");
  await ui.locator('a[href="viewer.html"]').click();
  const view = await pendingViewer;
  await view.setInputFiles("#files", {
    name: "download.zip",
    mimeType: "application/zip",
    buffer: lastZip,
  });
  await view.waitForSelector("#thread img");
  assert.match(await view.innerText("#stats"), /2 篇對話/);
  await view.fill("#search", "第1599則");
  await view.locator("nav mark").click();
  assert.match(await view.innerText(".target"), /第1599則/);
  await view.click("summary");
  await view.check("#persist");
  await view.waitForFunction(
    () => !document.getElementById("persist").disabled,
  );
  await ui.bringToFront();
  assert.deepEqual(Object.keys(await zip("#retry")), ["00003-同名_測試.md"]);
  assert.equal(await ui.innerText("#errors"), "");
  await view.waitForFunction(() =>
    document.getElementById("stats").textContent.startsWith("3 篇"),
  );
  await view.close();
  console.log(
    "PASS actual batch ZIP with image, long-message location and automatic indexing",
  );

  async function single(page, id) {
    await page.bringToFront();
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "下載目前對話" }).click();
    const content = fs.readFileSync(await (await pending).path(), "utf8");
    assert.ok(content.includes("https://chatgpt.com/c/" + id + "\n"));
  }
  await single(p, "demo");
  await p.evaluate(() => history.pushState({}, "", "/c/new-id"));
  await single(p, "new-id");
  const second = await ctx.newPage();
  await second.goto("https://chatgpt.com/c/second");
  await single(second, "second");
  await single(p, "new-id");
  await p.evaluate(() => history.pushState({}, "", "/"));
  let unwanted = false;
  p.on("download", () => (unwanted = true));
  await p.getByRole("button", { name: "下載目前對話" }).click();
  await p.getByText("請先開啟已儲存的對話").waitFor();
  assert.equal(unwanted, false);
  console.log("PASS dates, current, SPA navigation, tabs, blank");
  console.log(
    "PASS activeTab, pagination, selection, 1600 messages, same titles, recovery",
  );
} finally {
  await ctx.close();
}
import assert from "node:assert/strict";
import fs from "node:fs";
import { unzipSync } from "fflate";
