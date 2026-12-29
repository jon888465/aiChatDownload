import { build } from "esbuild";
import fs from "node:fs";
const root = "chatgpt-batch/";
const { metafile } = await build({
  entryPoints: ["viewer.js", "diagram.js", "worker.js"],
  bundle: true,
  minify: true,
  outdir: root,
  metafile: true,
  legalComments: "inline",
});
fs.copyFileSync(
  "node_modules/highlight.js/styles/github.min.css",
  root + "highlight.css",
);
fs.copyFileSync(
  "node_modules/katex/dist/katex.min.css",
  root + "katex.min.css",
);
fs.mkdirSync(root + "fonts", { recursive: true });
for (const n of fs.readdirSync("node_modules/katex/dist/fonts"))
  if (n.endsWith(".woff2"))
    fs.copyFileSync("node_modules/katex/dist/fonts/" + n, root + "fonts/" + n);
const packages = new Set(
  Object.keys(metafile.inputs)
    .map((x) => x.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1])
    .filter(Boolean),
);
const licenses = [];
for (const name of packages) {
  const folder = "node_modules/" + name + "/";
  const license = fs
    .readdirSync(folder)
    .find((n) => /^licen[cs]e(\.md|\.txt)?$/i.test(n));
  if (license)
    licenses.push(name + "\n" + fs.readFileSync(folder + license, "utf8"));
  else console.log("See package license", name);
}
fs.writeFileSync(root + "third-party.txt", licenses.join("\n\n"));
