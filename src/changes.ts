// Your own changes to single ingredients, such as flour tortillas instead of corn, or more of something.
// They're made before anything is worked out, so sizes, weights and the amounts in the steps all follow the new line.
import type { Recipe } from "./recipe.ts";
import { nameOf } from "./shopping.ts";
import { like, named, sameText } from "./swaps.ts";

export type LineChange = { line: number; original: string; replacement: string };
export type SavedChange = LineChange & { recipe_id: string; variant: string; list: number };
/** A line that can be changed: where it is, what's saved, and what it says now. */
export type Line = { line: number; was: string; now: string };

/** Where a change belongs now. An edit may have moved the line, and if it's gone the change no longer applies. */
const place = (ingredients: string[], c: LineChange) => (ingredients[c.line] === c.original ? c.line : ingredients.indexOf(c.original));

/** The shopping list's own changes come before the recipe's, which it shares. */
export function changesFor(changes: SavedChange[], variant: string, list = false): SavedChange[] {
  const mine = changes.filter((c) => c.variant === variant && (list || !c.list));
  return mine.filter((c) => c.list || !mine.some((o) => o.list && o.line === c.line));
}

/** Uses the new name in the steps. Shorter names count too, as "onion" for "yellow onion", if only one thing could be meant. */
function rename(steps: Recipe["steps"], was: string, now: string, others: string[]): Recipe["steps"] {
  const [old, name] = [nameOf(was), nameOf(now)];
  if (!old || !name || sameText(old) === sameText(name)) return steps;
  const has = (text: string, part: string) => ` ${singular(text)} `.includes(` ${singular(part)} `);
  const words = old.split(" ");
  // The shortest names come last. A step may say only "feta" for feta cheese. An odd name, such as "Puff Pastry 1 sheet", is only itself.
  const shorter = words.map((_, i) => words.slice(i).join(" "));
  const names = /\d/.test(old) ? [old] : [...shorter, ...shorter.map((n) => n.replace(/\s+cheese$/i, "")).filter((n) => !shorter.includes(n))];
  let out = steps;
  for (const [i, short] of names.entries()) {
    if (short.length < 3 || has(name, short) || (i > 0 && others.some((o) => has(o, short)))) continue;
    // "Cream the butter" is something you do, and "sour cream" and "olive oil" are something else.
    const longer = others.filter((o) => has(o, short)).sort((a, b) => b.length - a.length);
    const verb = "(?!\\s+(?:the|a|an|your|both|each|oil|powder|vinegar)\\b)";
    const find = new RegExp([...longer.map((o) => named(o).source), named(short).source + verb].join("|"), "giu");
    // A recipe that capitalizes its ingredients doesn't do so in its steps.
    const plain = /^\p{Lu}/u.test(name) && /^\p{Lu}/u.test(old) ? name.toLowerCase() : name;
    out = out.map((s) => ({ ...s, text: s.text.replace(find, (found) => (longer.some((o) => has(found, o)) ? found : like(found, plain))) }));
  }
  return out;
}
const singular = (text: string) => sameText(text).split(" ").map((w) => w.replace(/(?<=o)es$|(?<![su])s$/, "")).join(" ");

/** The recipe with the changes made. `lines` has one for each ingredient, for showing what it said and changing it again. */
export function withChanges<T extends Recipe>(r: T, changes: LineChange[]): { recipe: T; lines: Line[] } {
  const ingredients = [...r.ingredients];
  let { steps } = r;
  for (const c of changes) {
    const at = place(r.ingredients, c);
    if (at < 0 || !c.replacement) continue;
    ingredients[at] = c.replacement;
    steps = rename(steps, c.original, c.replacement, r.ingredients.filter((_, i) => i !== at).map(nameOf).filter(Boolean));
  }
  return { recipe: { ...r, ingredients, steps }, lines: r.ingredients.map((was, line) => ({ line, was, now: ingredients[line] })) };
}
