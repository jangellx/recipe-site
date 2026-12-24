// Photos of steps, and nutrition, for recipes saved before they were read. Photos aren't shown when you
// edit a recipe's text, so they find their steps by what the steps say.
import type { Nutrition } from "./nutrition.ts";
import type { Step } from "./recipe.ts";
import { sameText } from "./swaps.ts";
import { chooseVariant, type Offered, type Variant } from "./variants.ts";

/** As JSON without photos or nutrition, for telling whether a recipe changed. */
export const withoutExtras = (value: unknown) => JSON.stringify(value, (key, v) => (key === "image" || key === "nutrition" ? undefined : v));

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

type Row = { id: string; source_url: string; steps: string; variants: string; variant: string; nutrition: string };
type Missing = { id: string; steps: string; variants: string; nutrition: string };

/** Only new facts change the text, so an order of keys never counts as one. */
const added = (saved: Nutrition, found: Nutrition = {}) => JSON.stringify(Object.keys(found).every((k) => k in saved) ? saved : { ...found, ...saved });

/** The saved recipes that gain photos or nutrition from ones just read. Nothing else about them changes. */
export function findMissing(recipes: Offered[], saved: Row[]): Missing[] {
  const rows = new Map(saved.map((r) => [r.source_url, r]));
  return recipes.flatMap((recipe) => {
    const row = recipe.source_url && rows.get(recipe.source_url);
    if (!row) return [];
    const same = chooseVariant(recipe, row.variant);
    const steps = JSON.stringify(withPhotos(JSON.parse(row.steps), same.steps));
    // Without the variants, the page's nutrition may be for another way of making it. What's saved wins, as you may have set it.
    const nutrition = same.variant === row.variant ? added(JSON.parse(row.nutrition), same.nutrition) : row.nutrition;
    const variants = JSON.stringify((JSON.parse(row.variants) as Variant[]).map((v) => {
      const other = recipe.variants.find((o) => o.id === v.id);
      return { ...v, steps: withPhotos(v.steps, other?.steps ?? []), ...(other?.nutrition && { nutrition: { ...other.nutrition, ...v.nutrition } }) };
    }));
    return steps === row.steps && variants === row.variants && nutrition === row.nutrition ? [] : [{ id: row.id, steps, variants, nutrition }];
  });
}

/** Saves them, a few recipes to a statement: the free plan limits both how many there are and how long. */
export async function saveMissing(db: D1Database, found: ReturnType<typeof findMissing>) {
  const batch = [];
  for (let i = 0; i < found.length; i += 10) {
    batch.push(db.prepare("UPDATE recipes SET steps = p.value->>'steps', variants = p.value->>'variants', nutrition = p.value->>'nutrition' FROM json_each(?1) AS p WHERE recipes.id = p.value->>'id'").bind(JSON.stringify(found.slice(i, i + 10))));
  }
  if (batch.length) await db.batch(batch);
}
