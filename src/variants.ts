// The ways one Blue Apron recipe can be ordered, such as with chorizo or without meat.
import { readNutrition, type Nutrition } from "./nutrition.ts";
import { withPhotos } from "./photos.ts";
import { readSteps, tidyIngredient, toLines, type Recipe, type Step } from "./recipe.ts";

export type Variant = { id: string; name: string; ingredients: string[]; steps: Step[]; nutrition?: Nutrition };
/** A recipe as offered by the bookmark. Its own ingredients and steps are those of `variant`. */
export type Offered = Recipe & { variants: Variant[]; variant: string };

/** `sent` is what the bookmark read from the page; `ordered` is the ID in the order, if it came from one. */
export function withVariants(recipe: Recipe, sent: unknown, ordered: unknown): Offered {
  const list = (Array.isArray(sent) ? sent : []).slice(0, 12).map((v: any): Variant & { core: boolean } => ({
    id: String(v?.id ?? ""),
    core: v?.core === true,
    name: toLines(v?.name).join(" "),
    ingredients: [v?.ingredients ?? []].flat().flatMap(toLines).map(tidyIngredient).filter(Boolean),
    // Bookmarks from before photos were read send them only with the page's own recipe.
    steps: withPhotos(readSteps(v?.steps), recipe.steps, true),
    // Bookmarks from before nutrition was read send only what the page's own recipe has.
    ...(v?.nutrition && { nutrition: readNutrition(v.nutrition) }),
  }));
  // One that didn't read fully could leave a step out, so then the page's own recipe is all there is.
  const whole = list.every((v) => /^[\w-]{1,64}$/.test(v.id) && v.name && v.ingredients.length && v.steps.length && v.steps.every((s) => !/^\$\w+$/.test(s.text)));
  if (list.length < 2 || !whole) return { ...recipe, variants: [], variant: "" };
  const core = list.find((v) => v.core) ?? list[0];
  const mine = list.find((v) => v.id === ordered) ?? core;
  const variants = list.map(({ core, ...v }) => ({ ...v, name: v.name[0].toUpperCase() + v.name.slice(1) }));
  return { ...recipe, ...(mine !== core && { ingredients: mine.ingredients, steps: mine.steps, nutrition: mine.nutrition ?? {} }), variants, variant: mine.id };
}

/** The recipe made another way. An unknown ID gives the recipe as it is. */
export function chooseVariant<T extends Offered>(r: T, id: string): T {
  const other = id !== r.variant && r.variants.find((v) => v.id === id);
  return other ? { ...r, ingredients: other.ingredients, steps: other.steps, nutrition: other.nutrition ?? {}, variant: id } : r;
}
