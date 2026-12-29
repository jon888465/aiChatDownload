import { chromium } from "playwright";
import assert from "node:assert/strict";
import { build } from "esbuild";
const dir = process.cwd() + "/chatgpt-batch";
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  viewport: { width: 1380, height: 1100 },
});
const minimal =
  '{@body const [value,setValue]=DIL.useState("Hello")}\n<card><text>{value}</text></card>';
const script =
  "function total(basket) {\n    const units = basket.packs * basket.quantity;\n    return { units, ready: units >= basket.threshold };\n}";
const input = '{\n  "packs": 7,\n  "quantity": 4,\n  "threshold": 22\n}';
const result = '{\n  "units": 28,\n  "ready": true\n}';
const widget = `{@body const basketScript=${JSON.stringify(script)}}
{@body const [basketInput,assignBasket]=DIL.useState('${input.replaceAll("\n", "\\n")}')}
{@body const [result,setResult]=DIL.useState('${result.replaceAll("\n", "\\n")}')}
<card gap={3}>
<row align="center">
<icon name="code" size="lg"/>
**Basket Preview**
<spacer/>
<caption>v1.0.0</caption>
</row>
<label>計算範例</label>
<box background="surface-secondary" radius="md" padding={3}>
<text size="xs" preserveWhitespace>{basketScript}</text>
</box>
<label>待包裝資料</label>
<textarea rows={6} value={basketInput} onChange={assignBasket}/> <button block onClick={()=>{try{const v=JSON.parse(basketInput);if(![v.packs,v.quantity].every(x=>x>=0&&Number.isInteger(x)))throw Error("Invalid input");setResult(total(v))}catch(e){setResult(e.message)}}}>執行</button>
<label>Output</label>
<text preserveWhitespace>{result}</text>
</card>`;
const text = process.argv.includes("--minimal")
  ? minimal
  : "Output：\n\n```json\n" +
    result +
    "\n```\n\n訂單包裝與預計出貨數量。\n\n" +
    widget +
    "\n\n以下是說明。";
const legacy = "# 水果分裝示例\n\n## ChatGPT\n\n" + text;
try {
  const w =
    ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const v = ctx.pages()[0];
  const requests = [];
  await ctx.route(/^https?:/, (r) => {
    requests.push(r.request().url());
    return r.abort();
  });
  v.on("pageerror", (e) => console.error(e));
  await v.goto("chrome-extension://" + new URL(w.url()).host + "/viewer.html");
  async function upload(raw) {
    await v.setInputFiles("#files", {
      name: "test.md",
      mimeType: "text/markdown",
      buffer: Buffer.from(raw),
    });
    await v.waitForFunction(
      () =>
        !document.querySelector("#open").disabled &&
        document.querySelector(".msg"),
    );
  }
  await upload(legacy);
  const count = await v.locator(".dil-card").count();
  console.log(
    "cards",
    count,
    "unparsed declaration",
    (await v.innerText(".msg")).includes("{@body"),
  );
  if (!process.argv.includes("--minimal"))
    await v.screenshot({
      path: "/tmp/shiyu-playground-" + (count ? "after" : "before") + ".png",
      fullPage: true,
    });
  assert.equal(count, 1, "expected a static preview card");
  if (process.argv.includes("--minimal"))
    assert.equal(await v.innerText(".dil-card"), "Hello");
  else {
    assert.equal(
      await v.locator(".dil-card .dil-text").first().textContent(),
      script,
    );
    assert.equal(await v.locator(".dil-textarea").textContent(), input);
    assert.equal(
      await v.locator(".dil-card .dil-text").last().textContent(),
      result,
    );
    assert.equal(
      await v.locator(".msg pre code").first().textContent(),
      result,
    );
    assert.equal(
      await v.locator(".dil-card strong").innerText(),
      "Basket Preview",
    );
    assert.match(await v.innerText(".msg"), /以下是說明/);
    assert.equal(
      await v
        .locator(
          ".dil-card :is(input,textarea,button,script,a,[contenteditable],[onclick])",
        )
        .count(),
      0,
    );
    await v.click("#raw");
    assert.equal(await v.locator(".source").textContent(), legacy);
    await v.click("#raw");
    await v.fill("#search", "threshold");
    await v.locator("nav mark").click();
    await v.waitForSelector(".target .dil-card");
    const bundled = await build({
      entryPoints: ["chat.js"],
      bundle: true,
      write: false,
      format: "esm",
    });
    const { file } = await import(
      "data:text/javascript;base64," +
        Buffer.from(bundled.outputFiles[0].contents).toString("base64")
    );
    const [, bytes] = file(
      { index: 1, id: "fixture", title: "New" },
      { messages: [{ role: "assistant", text }] },
    );
    await upload(new TextDecoder().decode(bytes));
    assert.equal(await v.locator(".dil-textarea").textContent(), input);
    await upload(
      "## ChatGPT\n\n```jsx\n" + widget + "\n```\n\n<card>ordinary</card>",
    );
    assert.equal(await v.locator(".dil-card").count(), 0);
    assert.match(await v.innerText(".msg"), /DIL.useState/);
    await upload(
      '## ChatGPT\n\n{@body const n=fetch("https://bad.invalid")}\n<card><text>{n}</text><img src="https://bad.invalid"/><script>alert(1)</script><button onClick={()=>fetch("https://bad.invalid")}>Run</button></card>',
    );
    assert.equal(
      await v
        .locator(".msg :is(script,img,button,textarea,input,a,[onclick])")
        .count(),
      0,
    );
    await v.waitForSelector(".msg .warning");
    await v.locator(".msg summary").click();
    assert.match(await v.innerText(".msg details"), /bad.invalid/);
    await upload(
      "## ChatGPT\n\n" + widget.slice(0, widget.indexOf("throw Error")),
    );
    assert.equal(await v.locator(".dil-textarea").textContent(), input);
    await v.waitForSelector(".dil-preview .warning");
    await upload(
      "## ChatGPT\n\n{@body const [status,setStatus]=DIL.useState(getStatus())}\n<card><row><label>處理狀態</label><text>{status}</text></row></card>",
    );
    assert.match(await v.innerText(".dil-card"), /無法取得初始值/);
    await upload(
      '## ChatGPT\n\n{@body const title="你好"}\n<card><text>{title}',
    );
    assert.match(await v.innerText(".dil-preview"), /不完整/);
    await upload("## ChatGPT\n\n" + minimal);
    assert.equal(await v.innerText(".dil-card"), "Hello");
    const panels = [
      "<box border gap={2}>",
      '<grid columns={2}>{#each [{name:"梨",n:2},{name:"桃",n:4}] as fruit,i}\n  <grid-item><box gap=0>**{fruit.name}**<text>{fruit.n*3}</text></box></grid-item>\n{/each}</grid>',
      '<svg viewBox="0 0 200 90">{#each [{x:5,t:"春"},{x:105,t:"秋"}] as item,i}',
      '<rect x={item.x} y="10" width="80" height="30" fill={i===0?"#fff":"#ddd"}/>',
      '<text x={item.x+40} y="25" textAnchor="middle">{item.t}</text>',
      '{#if i<1}<path d={`M${item.x+80} 20 h20`} stroke="currentColor"/>{/if}{/each}</svg>',
      '<list marker="number"><list-item>分裝</list-item><list-item>寄送</list-item></list>',
      "</box>",
      "",
      '<CodeBlock language="typescript" editable>',
      "const ok = 1 < 2;",
      "</CodeBlock>",
      "",
      "| A | B |",
      "|---|---|",
      "|紅<br>綠|藍|",
      "",
      "{@body const [amount,setAmount]=DIL.useState(6)}",
      '<card gap={2}><radio-group value="pear"><radio value="pear">梨</radio><radio value="peach">桃</radio></radio-group>',
      "<slider min={0} max={10} value={amount} onChange={setAmount}/>",
      "<title>{Math.floor(amount*500/2).toLocaleString()}</title></card>",
    ].join("\n");
    await upload("## ChatGPT\n\n" + panels);
    assert.ok(
      await v
        .locator(".dil-grid-item")
        .evaluateAll((nodes) => nodes[0].offsetTop === nodes[1].offsetTop),
      "repeated grid items must share a row",
    );
    assert.equal(await v.locator(".dil-grid-item").count(), 2);
    assert.equal(
      await v.locator(".dil-grid-item strong").first().innerText(),
      "梨",
    );
    assert.equal(await v.locator(".dil-list-item").count(), 2);
    assert.equal(await v.locator(".dil-preview svg rect").count(), 2);
    assert.equal(
      await v.locator(".dil-preview svg path").getAttribute("d"),
      "M85 20 h20",
    );
    assert.equal(
      await v.locator(".dil-preview svg text").last().textContent(),
      "秋",
    );
    assert.equal(await v.locator("td br").count(), 1);
    assert.equal(await v.locator("pre code").innerText(), "const ok = 1 < 2;");
    assert.match(await v.innerText(".dil-title"), /1,500/);
    assert.equal(await v.locator(".dil-radio.selected").count(), 1);
    assert.equal(await v.locator(".dil-slider").count(), 1);
    assert.equal(await v.locator(".msg .warning").count(), 0);
    await upload(
      '## ChatGPT\n\n<box gap={2}><svg viewBox="0 0 80 80"><script>alert(1)</script><foreignObject/><path d="M0 0" style="display:none" onclick="bad()" fill="url(https://bad.invalid)"/><image href="https://bad.invalid"/></svg><text>{globalThis.location.href}</text></box>',
    );
    assert.equal(
      await v
        .locator(
          ".msg script,.msg foreignObject,.msg image,.msg [onclick],.msg [fill^=url],.msg path[style]",
        )
        .count(),
      0,
    );
    assert.match(await v.innerText(".msg"), /無法/);
    assert.deepEqual(requests, []);
    console.log(
      "PASS Basket Preview, legacy and exported, search, raw, fenced JSX and unsafe input",
    );
  }
} finally {
  await ctx.close();
}
