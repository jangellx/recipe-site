import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { findGone, findVariantChanges, loadSaved, readOrder, saveOrder } from "../src/deliveries.ts";

const TODAY = "2026-12-22";
const NOW = 1_797_900_000;

/** The real SQL, against the real migrations, in memory. */
function setup() {
  const sql = new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys = ON");
  for (const f of readdirSync("migrations").sort()) sql.exec(readFileSync(`migrations/${f}`, "utf8"));
  const prepare = (text: string) => {
    let args: any[] = [];
    const run = () => {
      const st = sql.prepare(text);
      return /^\s*SELECT/i.test(text) ? { results: st.all(...args), meta: { changes: 0 } } : { results: [], meta: { changes: Number(st.run(...args).changes) } };
    };
    const self = { bind: (...a: any[]) => ((args = a), self), all: async () => run(), run };
    return self;
  };
  const db = { prepare, batch: async (list: any[]) => list.map((s) => s.run()) } as any;
  const recipe = (name: string) => ({ title: name, description: "", image: "", source_url: `https://x/${name}`, type: "Main", servings: "2", prep_minutes: null, cook_minutes: null, total_minutes: 30, ingredients: ["a", "b"], steps: [], variants: [], variant: "" }) as any;
  /** Syncs as if everything was left ticked. `weeks` is {cycle: [date, ...names]}. */
  const sync = async (weeks: Record<string, string[]>, o: { all?: boolean; until?: string; unread?: string[]; now?: number; today?: string } = {}) => {
    const order = { all: o.all ?? true, until: o.until ?? "2027-01-26", deliveries: Object.entries(weeks).map(([cycle, [date, ...names]]) => ({ cycle, date, items: names.map((n) => `https://x/${n}`) })) };
    const saved = await loadSaved(db);
    const gone = findGone(order, saved, o.today ?? TODAY);
    const picked = Object.entries(weeks).flatMap(([cycle, [, ...names]]) => names.filter((n) => !o.unread?.includes(n)).map((n) => ({ cycle, recipe: recipe(n) })));
    return { gone, ...(await saveOrder(db, order, picked, gone.filter((g) => g.ticked), saved, o.now ?? NOW)) };
  };
  const have = () => Object.fromEntries((sql.prepare("SELECT title, add_count, (SELECT group_concat(cycle || ' ' || date) FROM (SELECT * FROM deliveries WHERE recipe_id = id ORDER BY date)) AS d FROM recipes ORDER BY title").all() as any[]).map((r) => [r.title, `${r.add_count}: ${r.d ?? "-"}`]));
  return { sql, sync, have, db, recipe };
}

test("syncing the same orders again changes nothing", async () => {
  const { sync, have } = setup();
  const orders = { w1: ["2026-12-23", "A", "B"], w2: ["2026-12-29", "C"] };
  assert.equal((await sync(orders)).added, 3);
  const before = have();
  const { added, moved, removed, gone } = await sync(orders, { now: NOW + 9e6 });
  assert.deepEqual({ added, moved, removed, gone }, { added: 0, moved: 0, removed: 0, gone: [] });
  assert.deepEqual(have(), before);
});

test("a changed order swaps its recipes and follows a new date", async () => {
  const { sync, have } = setup();
  await sync({ w1: ["2026-12-23", "A"], w2: ["2026-12-29", "B", "C"] });
  const r = await sync({ w1: ["2026-12-23", "A"], w2: ["2026-12-30", "C", "D"] });
  assert.deepEqual([r.added, r.removed], [1, 1]);
  assert.deepEqual(have(), { A: "1: w1 2026-12-23", C: "1: w2 2026-12-30", D: "1: w2 2026-12-30" });
});

test("a skipped week goes, but arrived and out-of-range ones stay", async () => {
  const { sync, have } = setup();
  await sync({ past: ["2026-12-16", "A"], today: ["2026-12-22", "B"], tomorrow: ["2026-12-23", "C"], skip: ["2026-12-29", "D"], far: ["2027-02-09", "E"] }, { today: "2026-12-14" });
  const r = await sync({ later: ["2027-01-05", "F"] });
  assert.deepEqual(r.gone.map((g) => [g.row.title, g.ticked]), [["C", false], ["D", true]]);
  assert.deepEqual(Object.keys(have()), ["A", "B", "C", "E", "F"]);
});

test("one order's button leaves other deliveries alone", async () => {
  const { sync, have } = setup();
  await sync({ w1: ["2026-12-23", "A"], w2: ["2026-12-29", "B"] });
  await sync({ w1: ["2026-12-23", "C"] }, { all: false });
  assert.deepEqual(Object.keys(have()), ["B", "C"]);
});

test("a recipe that couldn't be read isn't taken as dropped", async () => {
  const { sync, have } = setup();
  await sync({ w1: ["2026-12-23", "A", "B"] });
  const r = await sync({ w1: ["2026-12-23", "A", "B"] }, { unread: ["B"] });
  assert.equal(r.gone.length, 0);
  assert.deepEqual(Object.keys(have()), ["A", "B"]);
});

test("favorites and recipes you made yours outlive their order", async () => {
  const { sql, sync, have } = setup();
  await sync({ w1: ["2026-12-29", "A", "B", "C"] });
  sql.exec("UPDATE recipes SET favorite = 1 WHERE title = 'A'; UPDATE recipes SET from_order = 0 WHERE title = 'B'");
  const r = await sync({ w1: ["2026-12-29", "D"] });
  assert.deepEqual(r.gone.map((g) => g.deletes), [false, false, true]);
  assert.deepEqual(have(), { A: "1: -", B: "1: -", D: "1: w1 2026-12-29" });
});

test("a repeat counts once per delivery, and dropping one takes it back", async () => {
  const { sync, have } = setup();
  await sync({ w1: ["2026-12-23", "A"], w2: ["2026-12-29", "A"] });
  assert.deepEqual(have(), { A: "2: w1 2026-12-23,w2 2026-12-29" });
  const r = await sync({ w1: ["2026-12-23", "A"], w2: ["2026-12-29", "B"] });
  assert.equal(r.gone[0].deletes, false);
  assert.deepEqual(have(), { A: "1: w1 2026-12-23", B: "1: w2 2026-12-29" });
});

test("moving a recipe to another week keeps it", async () => {
  const { sync, have } = setup();
  await sync({ w1: ["2026-12-23", "A"], w2: ["2026-12-29", "B"] });
  await sync({ w1: ["2026-12-23", "B"], w2: ["2026-12-29", "A"] });
  assert.deepEqual(have(), { A: "1: w2 2026-12-29", B: "1: w1 2026-12-23" });
});

test("saved by hand, then synced, is one time; months later is two", async () => {
  for (const [age, count] of [[3600, 1], [90 * 86400, 2]]) {
    const { sql, sync, have } = setup();
    sql.prepare("INSERT INTO recipes (id, title, type, source_url, created_at, ingredients, steps) VALUES ('h', 'A', 'Main', 'https://x/A', ?, '[]', '[]')").run(NOW - age);
    await sync({ w1: ["2026-12-23", "A"] });
    assert.deepEqual(have(), { A: `${count}: w1 2026-12-23` });
    await sync({ w1: ["2026-12-23", "B"] });
    assert.ok("A" in have(), "a recipe saved by hand stays");
  }
});

test("damaged order data is refused rather than half used", () => {
  const good = { cycle: "c", date: "2026-12-23", items: ["u"] };
  const read = (deliveries: unknown, more = {}) => readOrder({ deliveries, ...more }, (u) => u);
  assert.equal(read([good], { all: true, until: "junk" })?.until, "");
  for (const bad of [undefined, [], [good, { ...good, date: "soon" }], [{ ...good, items: [] }], [{ ...good, cycle: "" }]]) assert.equal(read(bad), null);
});

test("variants reach recipes already saved, and the one on order becomes the recipe", async () => {
  const { sql, sync, db, recipe } = setup();
  await sync({ w1: ["2026-12-23", "A", "B"] });
  sql.exec(`UPDATE recipes SET ingredients = '["mine"]' WHERE title = 'B'`);
  const plain = { id: "p", name: "Plain", ingredients: ["a", "b"], steps: [] };
  const beef = { id: "q", name: "With beef", ingredients: ["a", "beef"], steps: [{ title: "", text: "Brown it." }] };
  const offer = (title: string, v: typeof plain) => ({ ...recipe(title), ingredients: v.ingredients, steps: v.steps, variants: [plain, beef], variant: v.id });
  const order = { all: true, until: "", deliveries: [{ cycle: "w1", date: "2026-12-23", items: ["https://x/A", "https://x/B"] }] };
  const update = async (...offers: any[]) => {
    const saved = await loadSaved(db);
    const changes = findVariantChanges(offers, saved);
    await saveOrder(db, order, [], [], saved, NOW, changes);
    return changes.map((c) => [c.recipe.title, c.switches, c.edited]);
  };
  const now = () => (sql.prepare("SELECT title, variant, ingredients FROM recipes ORDER BY title").all() as any[]).map((r) => Object.values(r).join(" "));
  assert.deepEqual(await update(offer("A", plain), offer("B", beef)), [["A", false, false], ["B", true, true]]);
  assert.deepEqual(now(), ['A p ["a","b"]', 'B q ["a","beef"]']);
  assert.deepEqual(sql.prepare("SELECT data->>'ingredients' AS i FROM versions").all().map((r: any) => r.i), ['["mine"]'], "your edits are kept");
  assert.deepEqual(await update(offer("A", plain), offer("B", beef)), []);
  assert.deepEqual(await update(offer("A", beef)), [["A", true, false]]);
});
