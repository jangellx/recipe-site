// Switches a recipe between salted and unsalted butter, and changes its salt to match. It's worked out as the recipe
// is shown, before the size, so amounts in the steps and the shopping list follow.
import { withChanges, type LineChange } from "./changes.ts";
import type { Recipe } from "./recipe.ts";
import { NUMBER, SIZES, parse, show } from "./scale.ts";
import { nameOf } from "./shopping.ts";
import { like } from "./swaps.ts";
import { chooseUnits } from "./units.ts";

export type Butter = "salted" | "unsalted";

// Butter from cream only. A flavored one has its own salt, and peanut butter isn't butter.
const BUTTER = /(?<!\b(?:peanut|almond|cashew|hazelnut|pistachio|sunflower|seed|nut|apple|cocoa|cookie|pumpkin|body|vegan|plant|based|flavou?red|herb|garlic|truffle|honey)[\s-]+)(?<![\p{L}-])(?:(?:lightly\s+)?((?:un)?salted)\s+)?butter\b(?![\s-]*(?:flavou?red|beans?|lettuce|crackers?|cookies?|chips?|extract|powder|spray|sauce|chicken))/iu;

// The usual rule is ¼ teaspoon in a stick, which is 8 tablespoons. Some brands have up to twice that, so it's always "about".
const SALT_IN_TBSP = 1 / 32;
const GRAMS = 6; // In a teaspoon of table salt
const BUTTER_GRAMS = 14.2; // In a tablespoon
const TBSP: Record<string, number> = { cup: 16, tablespoon: 1, tbsp: 1, teaspoon: 1 / 3, tsp: 1 / 3, stick: 8, ounce: 2, oz: 2, pound: 32, lb: 32, gram: 1 / BUTTER_GRAMS, g: 1 / BUTTER_GRAMS };
const MEASURED = `(${NUMBER})(?:\\s*(?:-|–|to)\\s*${NUMBER})?\\s*(cups?|tablespoons?|tbsps?|teaspoons?|tsps?|sticks?|ounces?|oz|pounds?|lbs?|grams?|g)\\b\\.?`;
const AMOUNT = new RegExp(`(?<![\\d/.])${MEASURED}(?:\\s*(?:\\+|plus)\\s*${MEASURED})?`, "iu");

/** What a line measures, in tablespoons, and where it says so. */
function measure(line: string) {
  const m = AMOUNT.exec(line.replace(/\([^()]*\)/g, (s) => " ".repeat(s.length))) ?? AMOUNT.exec(line);
  if (!m) return null;
  const tbsp = (n = "", unit = "") => (n ? parse(n) * TBSP[unit.toLowerCase().replace(/(?<=..)s$/, "")] : 0);
  return { tbsp: tbsp(m[1], m[2]) + tbsp(m[3], m[4]), text: m[0], at: m.index, grams: /^g/i.test(m[2]) };
}

/** Flakes and crystals hold less salt than table salt does. Brands differ, so this is between them. */
const lightness = (name: string) => (/diamond/i.test(name) ? 2 : /kosher|coarse|flak[ey]/i.test(name) ? 1.5 : 1);
const SALT = /^(?:(?:diamond|crystal|morton|kosher|sea|table|flaky|flake|fine|finely|coarse|ground|iodized|himalayan|pink)\s+)*salt$/i;

// "1 tsp (6 g) salt" says it twice, and the second would be wrong once the first changes.
const OTHER_AMOUNT = /^\s*\([^()]*\d[^()]*\)/;

/** Which butter a recipe calls for. One that only says "butter" is taken to mean unsalted, which `sure` tells. */
export function butterIn(ingredients: string[]): { calls: Butter; sure: boolean } | null {
  const kinds = new Set(ingredients.map((i) => BUTTER.exec(i)).filter((m) => m !== null).map((m) => m[1]?.toLowerCase() ?? ""));
  if (!kinds.size || (kinds.has("salted") && kinds.size > 1)) return null; // Both, on purpose
  return { calls: kinds.has("salted") ? "salted" : "unsalted", sure: !kinds.has("") };
}

const eighths = (tsp: number) => Math.round(tsp * 8) / 8;
const spoons = (tsp: number) => `${show(tsp)} teaspoon${tsp > 1 ? "s" : ""}`;
const about = (tsp: number) => (tsp < 0.09 ? "a pinch" : `about ${spoons(eighths(tsp))}`);

/** `now` is the butter that's showing, if it can be switched, and `salt` the line whose amount changed. */
type Switched<T> = { recipe: T; now: Butter | null; salt: number; note: string };

/** The recipe with the butter you're using. The amount in `note` is for `size`. */
export function withButter<T extends Recipe>(r: T, using: string, size = ""): Switched<T> {
  const found = butterIn(r.ingredients);
  if (!found || (using !== "salted" && using !== "unsalted") || using === found.calls) return { recipe: r, now: found?.calls ?? null, salt: -1, note: "" };
  const changes: LineChange[] = [];
  const change = (line: number, replacement: string) => { changes.push({ line, original: r.ingredients[line], replacement }); };
  let tbsp = 0;
  r.ingredients.forEach((line, i) => {
    if (!BUTTER.test(line)) return;
    tbsp += measure(chooseUnits(line, ""))?.tbsp ?? 0;
    change(i, line.replace(BUTTER, (all) => like(all, `${using} butter`)));
  });
  const tsp = tbsp * SALT_IN_TBSP;

  // The salt that's measured. With two, such as one for a glaze, the larger.
  const salts = r.ingredients.map((line, i) => ({ i, line, name: nameOf(line.replace(/\([^()]*\)/g, " ").replace(/\s+/g, " ")), m: measure(line) })).filter((s) => s.m && SALT.test(s.name)).sort((a, b) => b.m!.tbsp - a.m!.tbsp);
  const salt = tsp ? salts[0] : undefined;
  // It's there, but not clearly enough to change: "1¼ tsp Diamond Crystal or ¾ tsp Morton kosher salt".
  const unread = !salt && r.ingredients.some((line) => new RegExp(NUMBER, "u").test(line) && /(?<!\b(?:garlic|onion|celery|seasoned|seasoning)\s)\bsalt$/i.test(nameOf(line)));
  let after = "so there’s that much less to add.";
  if (salt) {
    const { line, name, i } = salt;
    const { grams, at, text, tbsp: measured } = salt.m!;
    // Weight is the same whatever the kind.
    const has = grams ? (measured * BUTTER_GRAMS) / GRAMS : measured * 3;
    const left = has + tsp * (grams ? 1 : lightness(name)) * (using === "salted" ? -1 : 1);
    if (left < -0.06) after = "more than the recipe calls for, so it needs no other.";
    else if (left < 0.0625) after = "so it needs no other.";
    if (left < 0.0625) change(i, `no ${name.replace(/^\p{Lu}/u, (c) => c.toLowerCase())}`);
    else change(i, `${at === 0 ? "about " : line.slice(0, at)}${grams ? `${Math.round(left * GRAMS * 2) / 2} g` : spoons(eighths(left))}${line.slice(at + text.length).replace(OTHER_AMOUNT, "")}`);
  } else if (tsp && using === "unsalted") {
    const more = about(tsp);
    changes[0].replacement += `, plus ${more}${more === "a pinch" ? " of" : ""} salt`;
  }

  const much = about(tsp * (SIZES[size]?.by ?? 1));
  const note = [
    !tsp ? `Using ${using} butter. The recipe doesn’t measure it, so adjust the salt to taste.`
      : using === "unsalted" ? `Using unsalted butter, so there’s ${much}${much === "a pinch" ? " of" : " more"} salt to add.`
        : unread ? `Using salted butter, which has ${much} of salt, so use that much less than the recipe says.`
        : !salt ? `Using salted butter, which has ${much} of salt. The recipe doesn’t measure any salt, so go easy on any you add.`
          : `Using salted butter, which has ${much} of salt, ${after}`,
    found.sure ? "" : "The recipe only says butter, so this takes it to mean unsalted.",
  ].filter(Boolean).join(" ");
  return { recipe: withChanges(r, changes).recipe, now: using, salt: salt?.i ?? -1, note };
}

// The words that can be tapped, between characters no recipe has.
const [OPEN, CLOSE] = ["\u0010", "\u0011"];
/** In an ingredient, wherever it says butter. */
export const markButter = (text: string) => text.replace(new RegExp(BUTTER.source, "giu"), (all) => OPEN + all + CLOSE);
/** In a step, only where src/amounts.ts has found that it's an ingredient. `using` is said there once you've switched, so that a tap shows. */
export const markButterStep = (text: string, using = "") =>
  text.replace(/\u0006[^\u0006\u0007]*\u0007/g, (name) => markButter(using ? name.replace(BUTTER, (all) => like(all, `${using} butter`)) : name));
export const butterPieces = (text: string) => text.split(/(\u0010[^\u0011]*\u0011)/).filter(Boolean).map((s) => (s[0] === OPEN ? { butter: s.slice(1, -1) } : s));
