import fs from "node:fs";
import { zipSync } from "fflate";
const root = "chatgpt-batch/";
const files = {};
for (const name of fs.readdirSync(root, { recursive: true })) {
  if (
    !/^(?:[\w.-]+\.(?:html|css|js|json|txt|md)|fonts[\\/][\w-]+\.woff2)$/.test(
      name,
    )
  )
    continue;
  files[name.replaceAll("\\", "/")] = fs.readFileSync(root + name);
}
fs.writeFileSync("ChatGPT-Batch.zip", zipSync(files));
