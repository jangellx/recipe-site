// Photos of steps. They aren't shown when you edit a recipe, and a recipe may have been saved before
// they were read, so they find their steps by what the steps say.
import type { Step } from "./recipe.ts";
import { sameText } from "./swaps.ts";
import { chooseVariant, type Offered, type Variant } from "./variants.ts";

/** Steps as JSON without their photos, for telling whether a recipe changed. */
export const withoutPhotos = (value: unknown) => JSON.stringify(value, (key, v) => (key === "image" ? undefined : v));

const words = (s: string) => new Set(sameText(s).split(" ").filter((w) => w.length > 2));

/** How much of the shorter text is in the other one, so a step you split in two keeps its photo in both. */
function overlap(a: Set<string>, b: Set<string>): number {
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  return small.size < 5 ? 0 : [...small].filter((w) => large.has(w)).length / small.size;
}

/**
 * Gives steps without a photo the one from the step in `from` that says the same: word for word, or
 * unless it must be `exact`, under the same heading or in much the same words.
 */
export function withPhotos(steps: Step[], from: Step[], exact = false): Step[] {
  const known = from.filter((s) => s.image).map((s) => ({ ...s, said: sameText(s.text), words: words(s.text) }));
  if (!known.length) return steps;
  return steps.map((s) => {
    if (s.image) return s;
    const said = sameText(s.text);
    let match = known.find((k) => k.said === said);
    if (!match && !exact) {
      const mine = words(s.text);
      const best = known.map((k) => ({ k, score: overlap(mine, k.words) })).sort((a, b) => b.score - a.score)[0];
      match = (s.title && known.find((k) => sameText(k.title) === sameText(s.title))) || (best.score >= 0.7 ? best.k : undefined);
    }
    return match ? { ...s, image: match.image } : s;
  });
}

type Row = { id: string; source_url: string; steps: string; variants: string; variant: string };

/** The saved recipes that gain photos from ones just read. Nothing else about them changes. */
export function findPhotos(recipes: Offered[], saved: Row[]): { id: string; steps: string; variants: string }[] {
  const rows = new Map(saved.map((r) => [r.source_url, r]));
  return recipes.flatMap((recipe) => {
    const row = recipe.source_url && rows.get(recipe.source_url);
    if (!row) return [];
    const steps = JSON.stringify(withPhotos(JSON.parse(row.steps), chooseVariant(recipe, row.variant).steps));
    const variants = JSON.stringify((JSON.parse(row.variants) as Variant[]).map((v) => ({ ...v, steps: withPhotos(v.steps, recipe.variants.find((o) => o.id === v.id)?.steps ?? []) })));
    return steps === row.steps && variants === row.variants ? [] : [{ id: row.id, steps, variants }];
  });
}

/** Saves them, a few recipes to a statement: the free plan limits both how many there are and how long. */
export async function savePhotos(db: D1Database, found: ReturnType<typeof findPhotos>) {
  const batch = [];
  for (let i = 0; i < found.length; i += 10) {
    batch.push(db.prepare("UPDATE recipes SET steps = p.value->>'steps', variants = p.value->>'variants' FROM json_each(?1) AS p WHERE recipes.id = p.value->>'id'").bind(JSON.stringify(found.slice(i, i + 10))));
  }
  if (batch.length) await db.batch(batch);
}
