// Keeps the recipes from Blue Apron deliveries in step with what's on order.
import { withoutExtras } from "./photos.ts";
import type { Offered } from "./variants.ts";

const WEEK = 7 * 86400;

/** SQL for a copy of a recipe's own fields, for the versions table. */
export const VERSION = `json_object(${["title", "description", "image", "source_url", "type", "servings", "prep_minutes", "cook_minutes", "total_minutes"].map((f) => `'${f}', ${f}`).join(", ")}, 'ingredients', json(ingredients), 'steps', json(steps), 'nutrition', json(nutrition))`;

/** A delivery as the bookmark read it. `items` has every recipe address in it, even ones that couldn't be read. */
export type Delivery = { cycle: string; date: string; items: string[] };
/** `all` means these are all the upcoming deliveries, up to the date `until`. */
export type Order = { deliveries: Delivery[]; all: boolean; until: string };

/** A recipe already saved, once for each delivery it's in, or once with no cycle. */
export type SavedRow = {
  id: string; title: string; image: string; source_url: string; created_at: number; add_count: number;
  favorite: number; from_order: number; cycle: string | null; date: string | null;
  ingredients: string; steps: string; variants: string; variant: string; nutrition: string;
};
/** A saved recipe whose variants, or which one is on order, aren't what's saved. */
export type VariantChange = { id: string; recipe: Offered; switches: boolean; edited: boolean };
export type Gone = { key: string; row: SavedRow; date: string; deletes: boolean; ticked: boolean };

const DATE = /^\d{4}-\d\d-\d\d$/;

export function readOrder(sent: any, clean: (url: string) => string): Order | null {
  if (!Array.isArray(sent?.deliveries) || !sent.deliveries.length) return null;
  const deliveries: Delivery[] = sent.deliveries.slice(0, 20).map((d: any) => ({
    cycle: String(d.cycle), date: String(d.date), items: [d.items ?? []].flat().map((u: unknown) => clean(String(u))).filter(Boolean),
  }));
  if (deliveries.some((d) => !DATE.test(d.date) || !/^[\w-]{1,64}$/.test(d.cycle) || !d.items.length)) return null;
  return { deliveries, all: sent.all === true, until: DATE.test(sent.until) ? sent.until : "" };
}

export const loadSaved = (db: D1Database) => db.prepare(
  `SELECT r.id, title, image, source_url, created_at, add_count, favorite, from_order, cycle, date, ingredients, steps, variants, variant, nutrition
   FROM recipes r LEFT JOIN deliveries d ON d.recipe_id = r.id WHERE source_url <> ''`,
).all<SavedRow>().then((r) => r.results);

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** What's saved for a delivery but isn't in it any more. `today` is YYYY-MM-DD. */
export function findGone(order: Order, saved: SavedRow[], today: string): Gone[] {
  const byCycle = new Map(order.deliveries.map((d) => [d.cycle, d]));
  const gone = saved.filter((r) => {
    if (!r.cycle || !r.date) return false;
    const now = byCycle.get(r.cycle);
    if (now) return !now.items.includes(r.source_url);
    // A delivery that has arrived leaves the page too, so only ones still to come count as skipped.
    return order.all && r.date > today && r.date <= order.until;
  });
  const ordered = new Set(order.deliveries.flatMap((d) => d.items));
  const left = (id: string) => saved.some((r) => r.id === id && r.cycle && !gone.includes(r));
  return gone.map((row) => ({
    key: `${row.cycle}|${row.id}`,
    row,
    date: row.date!,
    deletes: Boolean(row.from_order) && !row.favorite && !ordered.has(row.source_url) && !left(row.id),
    // Tomorrow's delivery may have come early rather than been skipped, so that one is left to you.
    ticked: byCycle.has(row.cycle!) || row.date! >= addDays(today, 2),
  }));
}

export function findVariantChanges(recipes: Offered[], saved: SavedRow[]): VariantChange[] {
  return recipes.flatMap((recipe) => {
    const row = recipe.variants.length && saved.find((r) => r.source_url === recipe.source_url);
    if (!row || (withoutExtras(JSON.parse(row.variants)) === withoutExtras(recipe.variants) && row.variant === recipe.variant)) return [];
    // Recipes saved before variants were read are the first one, which is what Blue Apron's page shows.
    const old = recipe.variants.find((v) => v.id === row.variant) ?? (row.variant ? undefined : recipe.variants[0]);
    const edited = !old || row.ingredients !== JSON.stringify(old.ingredients) || withoutExtras(JSON.parse(row.steps)) !== withoutExtras(old.steps);
    return [{ id: row.id, recipe, switches: old?.id !== recipe.variant, edited }];
  });
}

/**
 * Saves the picked recipes with their deliveries and lets go of the dropped ones.
 * Written as a few statements over JSON lists because the free plan allows 50 queries a request.
 */
export async function saveOrder(
  db: D1Database, order: Order, picked: { cycle: string; recipe: Offered }[], dropped: Gone[], saved: SavedRow[], now: number, changes: VariantChange[] = [],
) {
  const dates = new Map(order.deliveries.map((d) => [d.cycle, d.date]));
  const ids = new Map(saved.map((r) => [r.source_url, r.id]));
  const linked = new Set(saved.filter((r) => r.cycle).map((r) => `${r.cycle}|${r.id}`));
  const inserts: object[] = [];
  const links: object[] = [];
  const again: string[] = []; // Once for each extra time it was ordered
  let moved = 0;
  for (const { cycle, recipe } of picked) {
    let id = ids.get(recipe.source_url);
    const old = saved.filter((r) => r.id === id);
    if (!id) {
      id = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
      ids.set(recipe.source_url, id);
      inserts.push({ ...recipe, id, ingredients: JSON.stringify(recipe.ingredients), steps: JSON.stringify(recipe.steps), variants: JSON.stringify(recipe.variants), nutrition: JSON.stringify(recipe.nutrition ?? {}) });
    } else if (linked.has(`${cycle}|${id}`)) continue;
    else {
      moved++;
      // Saving a recipe by hand and then syncing its order is one time, not two.
      const sameTime = old.length > 0 && !old.some((r) => r.cycle) && !links.some((l: any) => l.id === id) && old[0].created_at > now - WEEK;
      if (!sameTime) again.push(id);
    }
    linked.add(`${cycle}|${id}`);
    links.push({ cycle, id, date: dates.get(cycle) });
  }
  const fields = ["title", "description", "image", "source_url", "type", "servings", "prep_minutes", "cook_minutes", "total_minutes", "ingredients", "steps", "variants", "variant", "nutrition"];
  const drops = JSON.stringify(dropped.map((g) => ({ cycle: g.row.cycle, id: g.row.id })));
  const switched = changes.map(({ id, recipe: r, switches, edited }) => ({
    id, switches: switches ? 1 : 0, keep: switches && edited ? 1 : 0, variant: r.variant, variants: JSON.stringify(r.variants), ingredients: JSON.stringify(r.ingredients), steps: JSON.stringify(r.steps), nutrition: JSON.stringify(r.nutrition ?? {}),
  }));
  const results = await db.batch([
    // Your own edits to a recipe that changes are kept as an earlier version.
    db.prepare(`INSERT INTO versions (recipe_id, replaced_at, data)
      SELECT id, ?2, ${VERSION} FROM recipes WHERE id IN (SELECT value->>'id' FROM json_each(?1) WHERE value->>'keep' = 1)`).bind(JSON.stringify(switched), now),
    db.prepare(`UPDATE recipes SET variants = c.value->>'variants', variant = c.value->>'variant',
        ingredients = CASE WHEN c.value->>'switches' = 1 THEN c.value->>'ingredients' ELSE ingredients END,
        steps = CASE WHEN c.value->>'switches' = 1 THEN c.value->>'steps' ELSE steps END,
        nutrition = CASE WHEN c.value->>'switches' = 1 THEN c.value->>'nutrition' ELSE nutrition END
      FROM json_each(?1) AS c WHERE recipes.id = c.value->>'id'`).bind(JSON.stringify(switched)),
    db.prepare(`INSERT INTO recipes (id, created_at, from_order, ${fields.join(", ")})
      SELECT value->>'id', ?2, 1, ${fields.map((f) => `value->>'${f}'`).join(", ")} FROM json_each(?1)`).bind(JSON.stringify(inserts), now),
    db.prepare(`UPDATE recipes SET created_at = ?2, add_count = add_count + (SELECT COUNT(*) FROM json_each(?1) WHERE value = recipes.id)
      WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(again), now),
    db.prepare("INSERT OR IGNORE INTO deliveries (cycle, recipe_id, date) SELECT value->>'cycle', value->>'id', value->>'date' FROM json_each(?1)").bind(JSON.stringify(links)),
    db.prepare("UPDATE deliveries SET date = (SELECT value->>'date' FROM json_each(?1) WHERE value->>'cycle' = cycle) WHERE cycle IN (SELECT value->>'cycle' FROM json_each(?1))")
      .bind(JSON.stringify(order.deliveries)),
    db.prepare(`UPDATE recipes SET add_count = MAX(1, add_count - (SELECT COUNT(*) FROM json_each(?1) WHERE value->>'id' = recipes.id))
      WHERE id IN (SELECT value->>'id' FROM json_each(?1))`).bind(drops),
    db.prepare("DELETE FROM deliveries WHERE EXISTS (SELECT 1 FROM json_each(?1) WHERE value->>'cycle' = cycle AND value->>'id' = recipe_id)").bind(drops),
    db.prepare(`DELETE FROM recipes WHERE id IN (SELECT value->>'id' FROM json_each(?1)) AND from_order = 1 AND favorite = 0
      AND NOT EXISTS (SELECT 1 FROM deliveries WHERE recipe_id = recipes.id)`).bind(drops),
  ]);
  return { added: inserts.length, moved, removed: results.at(-1)!.meta.changes };
}
