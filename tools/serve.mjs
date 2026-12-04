import { join, normalize } from "node:path";

const root = normalize(join(import.meta.dir, "..", "public"));
const port = Number(process.env.PORT || 5173);

Bun.serve({
  port,
  async fetch(req) {
    let path = decodeURIComponent(new URL(req.url).pathname);
    if (path === "/") path = "/index.html";
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) return new Response("Forbidden", { status: 403 });
    const blob = Bun.file(file);
    if (!(await blob.exists())) return new Response("Not Found", { status: 404 });
    return new Response(blob);
  }
});

console.log("http://localhost:" + port + "/");
