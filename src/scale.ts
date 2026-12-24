// Half and double sizes. Ingredient amounts and the servings change here, and src/amounts.ts puts
// those amounts in the steps. Pan sizes and times don't change, because they can't be adjusted reliably.
import type { Recipe } from "./recipe.ts";

export const SIZES: Record<string, { by: number; label: string }> = {
  half: { by: 0.5, label: "½×" },
  "": { by: 1, label: "1×" },
  double: { by: 2, label: "2×" },
};

const GLYPHS: Record<string, number> = { "⅛": 1 / 8, "¼": 1 / 4, "⅓": 1 / 3, "⅜": 3 / 8, "½": 1 / 2, "⅝": 5 / 8, "⅔": 2 / 3, "¾": 3 / 4, "⅞": 7 / 8, "⅙": 1 / 6, "⅚": 5 / 6, "⅕": 1 / 5, "⅖": 2 / 5, "⅗": 3 / 5, "⅘": 4 / 5 };
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

const FRACTION = `(?:\\d+\\s*[/⁄]\\s*\\d+|[${Object.keys(GLYPHS).join("")}])`;
// 1 1/2, 1 and 1/2, 1½, 1/2, ½, 1.5, 1,000, 1
export const NUMBER = `(?:\\d+(?:\\s+and\\s+|\\s+)\\d+\\s*[/⁄]\\s*\\d+|\\d+(?:\\s+and\\s+|\\s*)[${Object.keys(GLYPHS).join("")}]|${FRACTION}|\\d{1,3}(?:,\\d{3})+|\\d*\\.\\d+|\\d+)`;
const METRIC = "kilograms?|grams?|kg|g|millilit(?:er|re)s?|lit(?:er|re)s?|ml|l";
const UNIT = `${METRIC}|fluid ounces?|fl\\.? oz|ounces?|oz|pounds?|lbs?|tablespoons?|tbsps?|teaspoons?|tsps?|cups?|pints?|quarts?|gallons?|sticks?|cloves?|sprigs?|sheets?|packets?|cans?|jars?|small|medium|large`;
const CONTAINER = "cans?|jars?|packages?|pkgs?\\.?|packets?|bottles?|bags?|boxes|box|tins?|cartons?|containers?|tubs?|envelopes?|blocks?|loaf|loaves";

const AMOUNT = new RegExp(`(${NUMBER})(?:(\\s*(?:-|–|—|to|or)\\s*)(${NUMBER}))?(\\s*)(?:(${UNIT})\\b)?`, "giu");

export function parse(text: string): number {
  let total = 0;
  const rest = text.replace(/,/g, "").replace(/(\d+)\s*[/⁄]\s*(\d+)/, (_, a, b) => ((total += a / b), " "))
    .replace(/[^\d.\s\w]/g, (c) => ((total += GLYPHS[c] ?? 0), " ")).replace(/and/i, " ");
  return total + (parseFloat(rest) || 0);
}

export function show(n: number, metric = false): string {
  if (metric) return String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10 || Math.round(n * 100) / 100);
  const whole = Math.floor(n + 0.01);
  const part = n - whole;
  if (Math.abs(part) < 0.011) return String(whole);
  const [glyph] = Object.entries(GLYPHS).find(([g, v]) => !"⅕⅖⅗⅘".includes(g) && Math.abs(v - part) < 0.008) ?? [];
  if (glyph) return whole ? `${whole} ${glyph}` : glyph;
  if (Math.abs(n - 1 / 16) < 0.001) return "1/16";
  return String(Math.round(n * 100) / 100);
}

/**
 * Turns decimals into the fractions on cups and spoons: Allrecipes writes ⅔ as 0.66666668653488.
 * Metric amounts and ounces are normally decimal, so those are only shortened.
 */
export const tidyDecimals = (line: string) =>
  line.replace(new RegExp(`(?<![\\d.,$])\\d*\\.\\d+(?![\\d.]|\\s*[%°])(?=([\\s-]*(?:${METRIC}|fl|ounces?|oz)\\b)?)`, "giu"), (n, decimal) =>
    decimal ? String(Math.round(Number(n) * 100) / 100) : show(Number(n)));

const near = (a: number, b: number) => Math.abs(a - b) < 0.006;
const CUPS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1];

/** Swaps an amount no measuring cup or spoon holds for ones that do: ⅛ cup is 2 tbsp. */
export function measurable(n: number, unit: string): string | undefined {
  const long = /spoon|cups?$/i.test(unit) && !/tbsp|tsp/i.test(unit);
  const name = (n: number, short: string, word: string) => `${show(n)} ${long && /spoon/i.test(unit) ? word + (n > 1 ? "s" : "") : short}`;
  if (/^cups?$/i.test(unit)) {
    const whole = Math.floor(n + 0.006);
    let part = n - whole;
    if (CUPS.some((c) => near(c, part))) return;
    const half = part > 0.5 ? (part > 0.75 ? 0.75 : 0.5) : 0;
    part -= half;
    const teaspoons = Math.round(part * 48);
    if (!near(teaspoons / 48, part)) return;
    const spoons = [teaspoons >= 3 && `${Math.floor(teaspoons / 3)} tbsp`, teaspoons % 3 > 0 && `${teaspoons % 3} tsp`];
    return [whole + half > 0 && `${show(whole + half)} cup${whole + half > 1 ? "s" : ""}`, ...spoons].filter(Boolean).join(" + ");
  }
  if (/^(tbsps?|tablespoons?)$/i.test(unit) && n < 0.99) return name(n * 3, "tsp", "teaspoon");
}

const plural = (unit: string, n: number) =>
  /^(kilogram|gram|millilit|lit|ounce|pound|tablespoon|teaspoon|cup|pint|quart|gallon|stick|clove|sprig|sheet|packet|can|jar)/i.test(unit)
    ? unit.replace(/s$/i, "") + (n > 1.001 ? "s" : "") : unit;

// A large egg is about 3 tbsp beaten: 2 of white and 1 of yolk.
const HALVES: Record<string, string> = { egg: "1½ tbsp", "egg white": "1 tbsp", "egg yolk": "1½ tsp" };

/** Half an egg can be measured, so this says how. */
function halfEgg(n: string, noun: string): string {
  const half = HALVES[noun.toLowerCase()];
  if (!half || !n.endsWith("½")) return "";
  return ` (${n === "½" ? "" : "for the half, "}beat 1, use about ${half})`;
}

/** Scales the amounts in one ingredient, leaving sizes ("28-ounce can"), percentages and notes alone. */
export function scaleIngredient(line: string, by: number): string {
  if (by === 1) return line;
  const start = line.replace(/^(\s*)(one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b/i, (_, s, w) => s + WORDS[w.toLowerCase()])
    .replace(/^half (?:of )?an? /i, "½ ").replace(/^an? (?=(?:cup|tablespoon|teaspoon|pound|quart|pint|stick|clove|can|jar)\b)/i, "1 ");

  // Parts that give the size of each thing rather than how much to use.
  const sizes: [number, number][] = [];
  const mark = (re: RegExp) => { for (const m of start.matchAll(re)) sizes.push([m.index + m[0].length - m[1].length, m.index + m[0].length]); };
  mark(/(\([^()]*\b(?:each|per|apiece)\b[^()]*\))/giu);
  mark(new RegExp(`(\\b${NUMBER}\\s*(?:${UNIT})\\.?\\s+(?:each|apiece)\\b)`, "giu"));
  // "1 (28-ounce) can", "2 large (6 oz) fillets", "1 can (14 oz)", but not "2 (about 1 lb) breasts"
  mark(new RegExp(`^\\s*${NUMBER}\\s*(?:x\\s*)?(?:(?:small|medium|large|each|${CONTAINER})\\s*)*(\\((?!\\s*(?:about|approx|total|~|around|roughly))[^()]*\\))`, "giu"));
  // "1 15oz. can", "1 each 8-oz can"
  mark(new RegExp(`^\\s*${NUMBER}\\s+(?:x\\s+|each\\s+)?(${NUMBER}[\\s-]*(?:${UNIT})\\b)`, "giu"));

  let first = true;
  return start.replace(AMOUNT, (all, a, joiner, b, gap, unit, at: number) => {
    const before = start.slice(0, at);
    const after = start.slice(at + all.length);
    const leading = first && /^\W*(?:(?:about|approx\.?|approximately|roughly|heaping|scant|generous|juice of|zest of|juice and zest of|zest and juice of)\s+)?$/i.test(before);
    if (/[\d.$#]$|\d\s*[/⁄]$/.test(before) || /^\s*[%°"”]/.test(after)) return all; // $1.20, 20%, 400°F
    if (sizes.some(([from, to]) => at >= from && at < to)) return all;
    // "6-ounce", "1-inch" and "7-grain" describe the thing. "9x13" is a pan.
    if (leading && /^-\p{L}/u.test(after)) { // "8-ounce package", with no count
      first = false;
      return `${show(by)} × ${all}`;
    }
    if (!unit && /^-\p{L}|^\s*x\s*\d|^\s*(?:inch|in\.|cm|mm|minutes?|mins?|hours?|days?)\b/iu.test(after)) return all;
    if (!unit && /^0\d/.test(a)) return all; // 00 flour
    const added = /(?:\+|\bplus)\s*$/i.test(before);
    if (!leading && !added && !unit) return all;
    if (leading) first = false;

    const metric = Boolean(unit) && new RegExp(`^(?:${METRIC})$`, "i").test(unit);
    const low = parse(a) * by;
    if (!b && unit) {
      const better = measurable(low, unit);
      if (better) return better;
    }
    const high = b ? parse(b) * by : low;
    return show(low, metric) + (b ? joiner + show(high, metric) : "") + gap + (unit ? plural(unit, high) : "");
  }).replace(/(^|\+ )(\d+|[^\w\s]|\d+ [^\w\s])( (?:extra[- ])?(?:large |medium |small )?)(egg yolk|egg white|egg|garlic clove|carrot|onion|lemon|lime)s?\b(?! (?:yolk|white|juice|zest|powder|wash|noodle|roll|substitute))/gi,
    (_, lead, n, size, noun) => lead + n + size + noun + (parse(n) > 1 ? "s" : "") + halfEgg(n, noun));
}

/** "Makes 16" is 8 at half size. What's in brackets, such as "(1 cup each)", stays. */
export const scaleServings = (text: string, by: number) => by === 1 ? text
  : text.replace(new RegExp(`\\([^()]*\\)|${NUMBER}(?!\\s*(?:[-\\s]?inch|x\\s*\\d|"|cm|%))(?<!x\\s*\\d+)`, "giu"), (m) => (m[0] === "(" ? m : show(parse(m) * by))).replace(/^1 servings\b/, "1 serving");

export function scaleRecipe<T extends Recipe>(r: T, size: string): T {
  const by = Object.hasOwn(SIZES, size) ? SIZES[size].by : 1;
  return { ...r, servings: scaleServings(r.servings, by), ingredients: r.ingredients.map((i) => tidyDecimals(scaleIngredient(i, by))) };
}
