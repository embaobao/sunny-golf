import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const outDir = join(root, "public");

const result = await Bun.build({
  entrypoints: [join(root, "src", "main.js")],
  target: "browser",
  format: "iife",
  minify: true
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

const js = await result.outputs[0].text();
const css = await readFile(join(root, "src", "styles.css"), "utf8");
const template = await readFile(join(root, "src", "index.html"), "utf8");

// 内联脚本里不能出现会提前结束 script 标签的字符串
const safeJs = js.replaceAll("</script", "<\\/script");
// 用函数做替换值，避免打包结果里的 $ 被当成替换模式
const html = template
  .replace("/*__INLINE_CSS__*/", () => css)
  .replace("/*__INLINE_JS__*/", () => safeJs);

if (/<script[^>]+src=|<link[^>]+href=/i.test(html)) {
  console.error("产物包含外部资源引用，违反单文件约束");
  process.exit(1);
}

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, "index.html"), html);
console.log("public/index.html  " + (Buffer.byteLength(html) / 1024).toFixed(1) + " KB");
