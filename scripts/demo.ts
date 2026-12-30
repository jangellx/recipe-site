// Builds the demo: the whole site as plain files, for GitHub Pages. `npm run demo` also shows it here.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { build } from "esbuild";

// In a GitHub Action this is "owner/name", and Pages serves the demo from /name/.
const repository = process.env.GITHUB_REPOSITORY ?? "";
const base = `/${repository.split("/")[1] ?? "demo"}/`;
const to = "demo/dist";

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });

const files = [
  // The iPhone shortcut has its owner's address in it.
  ...readdirSync("public").filter((f) => !f.endsWith(".shortcut") && !f.startsWith(".")).map((f) => join("public", f)),
  "demo/demo.css", "demo/start.js", "node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm",
];
const names = files.map((f) => f.split("/").at(-1)!);
files.forEach((f, i) => copyFileSync(f, join(to, names[i])));

// GitHub Pages shows 404.html for any address without a file, so a link to a recipe also sets up the demo.
const start = readFileSync("demo/index.html", "utf8").replace("BASE", base);
for (const name of ["index.html", "404.html"]) writeFileSync(join(to, name), start);

await build({
  entryPoints: ["demo/worker.ts"], outfile: join(to, "sw.js"), bundle: true, minify: true, format: "iife", target: "es2022", logLevel: "warning",
  jsx: "automatic", jsxImportSource: "hono/jsx", conditions: ["browser"],
  define: {
    "import.meta.url": "self.location.href",
    MIGRATIONS: JSON.stringify(readdirSync("migrations").sort().map((f) => readFileSync(join("migrations", f), "utf8"))),
    FILES: JSON.stringify([...names, "sw.js"]),
    CODE: JSON.stringify(repository && `https://github.com/${repository}`),
  },
  plugins: [{ name: "demo", setup: (b) => void b.onResolve({ filter: /^\.\/fetch-page(\.ts)?$/ }, () => ({ path: join(process.cwd(), "demo/fetch-page.ts") })) }],
});

if (process.argv.includes("--serve")) {
  const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".txt": "text/plain", ".wav": "audio/wav" };
  const port = Number(process.env.PORT ?? 8790);
  createServer((req, res) => {
    const path = new URL(req.url!, "http://localhost").pathname;
    if (path === "/") return void res.writeHead(302, { Location: base }).end();
    const name = path === base ? "index.html" : path.startsWith(base) && [...names, "sw.js"].includes(path.slice(base.length)) ? path.slice(base.length) : "";
    res.writeHead(name ? 200 : 404, { "Content-Type": types[extname(name || "404.html")], "Cache-Control": "no-store" });
    res.end(readFileSync(join(to, name || "404.html")));
  }).listen(port, "localhost", () => console.log(`The demo is at http://localhost:${port}${base}`));
} else console.log(`The demo is in ${to}, to be served from ${base}`);
