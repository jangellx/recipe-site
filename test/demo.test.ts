import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";

// The demo's own part, without a browser: the whole site, over SQLite in this process.
const folder = mkdtempSync(join("node_modules", ".demo-test-"));
await build({
  entryPoints: ["demo/site.ts"], outfile: join(folder, "site.mjs"), bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], conditions: ["browser"],
  jsx: "automatic", jsxImportSource: "hono/jsx", logLevel: "error",
});
const { openSite, answer } = await import(resolve(folder, "site.mjs"));
rmSync(folder, { recursive: true });

const migrations = readdirSync("migrations").sort().map((f) => readFileSync(join("migrations", f), "utf8"));
const sqlite3 = await (sqlite3InitModule as any)();
const here = "https://someone.example.com/recipes-demo/";
let db = await openSite(sqlite3, migrations);
const go = async (path: string, form?: Record<string, string>, origin = new URL(here).origin) => answer(db, {
  method: form ? "POST" : "GET", url: here + path, origin, referrer: "", type: form ? "application/x-www-form-urlencoded" : "",
  body: form && new TextEncoder().encode(new URLSearchParams(form).toString()).buffer,
}, "/recipes-demo/", "https://example.com/code");
const page = async (path: string) => (await go(path)).text();

test("every page's own addresses stay in the demo's folder", async () => {
  for (const path of ["", "add", "add?by=photo", "add?by=bookmark", "add?by=manual", "new", "settings", "devices", "devices?by=mail", "devices?by=backup", "devices?by=timers", "shopping", "shopping?by=choose", "shopping?by=list", "?q=lemon", "r/sample1", "r/sample1/cook", "cook", "r/sample1/edit"]) {
    const res = await go(path);
    assert.equal(res.status, 200, path);
    const html = await res.text();
    assert.doesNotMatch(html, / (href|src|action|data-cook)="\/(?!recipes-demo\/)/, path);
    assert.equal(html.includes("This is a demo"), !path.endsWith("/cook"), path);
  }
});

test("the samples show amounts in their steps, timers and pictures", async () => {
  assert.match(await page("r/sample1"), /heavy cream<\/b> \(<b class="amount"><span data-other="about 115 g">½ cup/);
  for (const n of [1, 2, 3, 4, 5]) assert.match(await page(`r/sample${n}/cook`), /class="time"/);
  assert.match(await page("r/sample3/cook"), /data-enlarge[^]*data-move/);
  const picture = (await page("r/sample1")).match(/src="\/recipes-demo\/(photo\/[0-9a-f]{32})"/)![1];
  const res = await go(picture);
  assert.equal(res.headers.get("content-type"), "image/svg+xml");
  assert.match(await res.text(), /^<svg /);
});

test("changes are made, and last when the database is saved and opened again", async () => {
  let res = await go("r/sample1/notes", { notes: "More garlic", back: "/r/sample1?size=half" });
  assert.equal(res.headers.get("location"), `${here}r/sample1?size=half&from=noted`);
  res = await go("new", { title: "Toast", type: "Breakfast", ingredients: "1 slice bread", steps: "Toast for 2 minutes." });
  const added = res.headers.get("location")!.slice(here.length);
  assert.equal((await go("r/sample3/delete", { a: "1" })).status, 303);

  const saved = db.bytes();
  db.close();
  db = await openSite(sqlite3, migrations, saved);
  assert.match(await page("r/sample1"), /More garlic/);
  assert.match(await page(added), /Toast/);
  assert.equal((await go("r/sample3")).status, 404, "deleted samples stay deleted");
});

test("a page on another site can't change anything", async () => {
  assert.equal((await go("r/sample1/delete", { a: "1" }, "https://evil.example")).status, 403);
  assert.equal((await go("r/sample1")).status, 200);
});

test("a saved demo that can't be read is replaced", async () => {
  const other = await openSite(sqlite3, migrations, new Uint8Array(5000).fill(7));
  assert.equal(await other.d1.prepare("SELECT COUNT(*) AS n FROM recipes").first("n"), 5);
  other.close();
});

test("a demo saved by an older version gets the newer tables", async () => {
  const sql = migrations.slice(0, 12);
  const { DB } = sqlite3.oo1;
  const old = new DB(":memory:");
  for (const m of sql) old.exec(m);
  old.exec("INSERT INTO recipes (id, title, type, ingredients, steps, created_at) VALUES ('old', 'Old one', 'Main', '[]', '[]', 1); PRAGMA user_version = 12");
  const bytes = sqlite3.capi.sqlite3_js_db_export(old);
  old.close();
  const opened = await openSite(sqlite3, migrations, bytes);
  assert.deepEqual({ ...(await opened.d1.prepare("SELECT title, nutrition FROM recipes").first()) }, { title: "Old one", nutrition: "{}" });
  opened.close();
});

test("an ingredient can be changed, on the list alone and in the recipe", async () => {
  const html = await page("r/sample2");
  const was = html.match(/name="was" value="([^"]*)"/)![1];
  const change = { line: "0", was, variant: "", now: "3 zebras" };
  await go("shopping/add", { id: "sample2" });
  assert.equal((await go("r/sample2/change", { ...change, list: "1", how: "mark" })).status, 303);
  assert.match(await page("shopping"), /Zebras, 3/);
  assert.doesNotMatch(await page("r/sample2"), /zebras/);
  await go("shopping/remove", { id: "sample2" });
  await go("r/sample2/change", { ...change, how: "mark" });
  assert.match(await page("r/sample2"), /<del>/);
  await go("r/sample2/change", { ...change, how: "undo" });
  assert.doesNotMatch(await page("r/sample2"), /zebras/);
});

test("a page remembers whether it shows a list", async () => {
  assert.match(await page(""), /data-view="grid"/);
  await go("view", { page: "library", list: "1" });
  assert.match(await page(""), /data-view="list"/);
  assert.match(await page("shopping?by=choose"), /data-view="grid"/);
  await go("view", { page: "library", list: "0" });
});

test("what only a real site can do is shown, but turned off", async () => {
  const add = await page("add");
  assert.match(add, /not in this demo:<\/p><section class="real-site" inert><h2>From a web address<\/h2><form[^>]* class="search"/);
  assert.match(await page("add?by=photo"), /<section class="real-site" inert><h2>Read a recipe from a photo/);
  assert.match(await page("add?by=bookmark"), /<section class="real-site" inert><h2>Adding from Blue Apron[\s\S]*Save Recipe<\/a>/);
  assert.match(await page("devices?by=mail"), /<section class="real-site" inert><h2>Emails[\s\S]*recipes@example\.com/);
  for (const path of ["add", "add?by=photo", "add?by=bookmark", "add?by=manual", "devices", "devices?by=mail"]) assert.doesNotMatch(await page(path), /class="real-site">/);
});
