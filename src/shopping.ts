// Combines recipes' ingredients into one list, adding up the ones that are clearly the same thing.
import { NUMBER, measurable, parse, show } from "./scale.ts";
import { chooseUnits } from "./units.ts";

/** `text` is as a recipe would say it, "1 lb apples"; `label` is the way you look for it, "Apples, 1 lb". */
export type Item = { text: string; label: string; from: string[]; instead: string[]; lines: ListLine[] };
/** An ingredient that can be changed from a page. `own` means the recipe itself can be too, and `changed` that there's something to undo. */
export type ListLine = { id: string; title?: string; variant: string; line: number; was: string; now: string; own: boolean; changed: boolean; sized: boolean };
/** `lines` go with the ingredients, as far as there are any. `instead` is what each one replaces, or nothing. */
type Listed = { title: string; ingredients: string[]; lines?: ListLine[]; instead?: string[] };

const SPOONS: Record<string, number> = { cup: 48, tablespoon: 3, tbsp: 3, teaspoon: 1, tsp: 1 }; // In teaspoons
const SAME: Record<string, string> = { bunche: "bunch", ounce: "oz", pound: "lb", gram: "g", kilogram: "kg", clove: "clove", can: "can", bunch: "bunch", sprig: "sprig" };
const UNIT = "cups?|tablespoons?|tbsps?|teaspoons?|tsps?|ounces?|oz|pounds?|lbs?|grams?|g|kilograms?|kg|ml|cloves?|sprigs?|bunch(?:es)?|cans?";
const LINE = new RegExp(`^\\s*(${NUMBER})\\s*(?:(${UNIT})\\b\\.?)?\\s+(?:of\\s+)?(\\p{L}.*)$`, "iu");

// In "boneless, skinless chicken breasts" the name comes after the comma, not before it.
const DESCRIBED = /^((?:boneless|skinless|bone-in|skin-on|peeled|deveined|fresh|frozen|raw|ripe|cooked|dried|low-sodium|unsalted|grass-fed|thinly sliced|center-cut)),\s*(?=\p{L})/iu;

const PLURALS: [RegExp, string][] = [
  [/\b(potato|tomato|mango|peach)$/i, "$1es"],
  [/\b(egg|onion|lemon|lime|orange|apple|banana|pear|avocado|carrot|shallot|scallion|cucumber|pepper|thigh|breast|tortilla|pita)$/i, "$1s"],
];
/** "clove" for one, "cloves" for more. */
const unitText = (unit: string, n: number) => (n <= 1 || !/^(?:clove|sprig|can|bunch)$/.test(unit) ? unit : unit === "bunch" ? "bunches" : `${unit}s`);

/** Pounds with ounces, or kilograms with grams, become one amount. */
function joinWeights(amounts: Map<string, number>) {
  for (const [small, large, size] of [["oz", "lb", 16], ["g", "kg", 1000]] as const) {
    if (!amounts.has(small) || !amounts.has(large)) continue;
    const total = amounts.get(small)! + amounts.get(large)! * size;
    const neat = Number.isInteger((total / size) * 4); // Quarters, such as 1¼ lb
    amounts.delete(neat ? small : large);
    amounts.set(neat ? large : small, neat ? total / size : total);
  }
}

const singular = (word: string) => word.replace(/(?<=o)es$|(?<![su])s$/, "");

/** Splits "2 cups butter, softened" up, or gives nothing when the amount isn't one simple number. */
function read(line: string) {
  const m = LINE.exec(line);
  if (!m || /^(?:to|or|x)\s/i.test(m[3]) || /\+/.test(m[3])) return null;
  const name = m[3].replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, " ").replace(/\s+/g, " ").trim().replace(DESCRIBED, "$1 ").replace(DESCRIBED, "$1 ").replace(/,.*$/, "").replace(/[*†]+/g, "").trim();
  if (!name) return null;
  const unit = singular((m[2] ?? "").toLowerCase());
  return { n: parse(m[1]), unit: SAME[unit] ?? unit, name, key: name.toLowerCase().split(" ").map(singular).join(" ").replace(/^large egg$/, "egg") }; // Recipes mean large ones
}

const spoonsToText = (teaspoons: number) => {
  if (teaspoons > 3 && teaspoons < 12 && Number.isInteger(teaspoons) && teaspoons % 3) return `${Math.floor(teaspoons / 3)} tbsp + ${teaspoons % 3} tsp`;
  const [n, unit] = teaspoons >= 12 ? [teaspoons / 48, teaspoons > 48 ? "cups" : "cup"] : teaspoons >= 3 ? [teaspoons / 3, "tbsp"] : [teaspoons, "tsp"];
  return measurable(n, unit) ?? `${show(n)} ${unit}`;
};

const SIZE = `(?:${NUMBER})\\s*-?\\s*(?:oz|ounces?|g|grams?|lbs?|pounds?|ml)\\.?`;
const START = new RegExp(`^\\s*((?:${NUMBER})(?:\\s*(?:-|–|to)\\s*(?:${NUMBER}))?(?:\\s*\\+\\s*(?:${NUMBER})\\s*(?:${UNIT})\\b)?)\\s*(?:each\\s+)?((?:${SIZE}\\s+)?(?:cans?|jars?|bags?|packages?|packs?|boxes|box|bottles?)\\b|(?:(?:small|medium|large)\\s+)?(?:cloves?|ribs?|stalks?|heads?|sprigs?|slices?|sticks?)(?=\\s+(?:of\\s+)?\\p{L})|(?:${UNIT})\\b\\.?(?:\\s*\\+\\s*(?:${NUMBER})\\s*(?:${UNIT})\\b)?)?\\s+(?:of\\s+)?(\\p{L}.*)$`, "iu");

// How it's cut is for the kitchen, not the shop.
const bare = (name: string) => name.replace(DESCRIBED, "$1 ").replace(DESCRIBED, "$1 ").replace(/,(?![^()]*\)).*$/, "").replace(/[*†]+/g, "").trim();
const start = (line: string) => {
  const m = START.exec(line);
  return m && !/^(?:to|or|x|x\d+)\s/i.test(m[3]) ? m : null;
};
/** Only what it is: "yellow onion" for "1 large yellow onion (about 8 oz), chopped". */
export const nameOf = (line: string) => bare((start(line)?.[3] ?? line).replace(/\([^()]*\)/g, " ")).replace(/\s+/g, " ").replace(/^(?:(?:extra-)?large|medium|small)\s+/i, "");

/** "1 lb apples, sliced" becomes "Apples, 1 lb". A line that doesn't start with a clear amount is left as it is. */
export function nameFirst(line: string): string {
  const m = start(line);
  const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
  if (!m) return line && capital(line);
  const name = bare(m[3]);
  const size = m[2] && new RegExp(`^${SIZE}`, "iu").test(m[2]);
  return `${capital(name)}, ${m[1].trim()}${m[2] ? `${size ? " × " : " "}${m[2]}` : ""}`;
}

export function shoppingList(recipes: Listed[]): Item[] {
  const groups = new Map<string, { sort: string; lines: string[]; from: Set<string>; instead: string[]; sources: ListLine[]; parts: NonNullable<ReturnType<typeof read>>[] }>();
  for (const { title, ingredients, lines, instead } of recipes) {
    for (const [n, raw] of ingredients.entries()) {
      if (/^no\s+(?:\p{L}+\s+)*salt$/iu.test(raw)) continue; // The butter has it, says src/butter.ts
      const line = chooseUnits(raw.replace(/^about\s+(?=.*\bsalt$)/i, ""), "").replace(/\s*\((?:for the half, )?beat 1, use about [^()]*\)/g, ""); // You buy the whole egg
      const part = read(line);
      const key = part?.key ?? line.toLowerCase();
      const group = groups.get(key) ?? { sort: `${key.split(" ").at(-1)} ${key}`, lines: [], from: new Set(), parts: [], instead: [], sources: [] };
      group.lines.push(line);
      group.from.add(title);
      if (instead?.[n]) group.instead.push(nameFirst(chooseUnits(instead[n], "")));
      if (lines?.[n]) group.sources.push({ ...lines[n], title });
      if (part) group.parts.push(part);
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((a, b) => a.sort.localeCompare(b.sort)).map(({ lines, from, parts, instead, sources }) => {
    const rest = { from: [...from], instead, lines: sources };
    if (lines.length === 1 || !parts.length) return { text: lines[0], label: nameFirst(lines[0]), ...rest };
    let teaspoons = 0;
    const others = new Map<string, number>();
    for (const p of parts) {
      if (p.unit in SPOONS) teaspoons += p.n * SPOONS[p.unit];
      else others.set(p.unit, (others.get(p.unit) ?? 0) + p.n);
    }
    joinWeights(others);
    const amounts = [...others].map(([unit, n]) => `${show(n)}${unit && ` ${unitText(unit, n)}`}`);
    if (teaspoons) amounts.push(spoonsToText(teaspoons));
    // The longest name is the plural, if the lines differ.
    let name = parts.map((p) => p.name).reduce((a, b) => (b.length > a.length ? b : a));
    if ((others.get("") ?? 0) > 1) for (const [one, many] of PLURALS) name = name.replace(one, many);
    const text = `${amounts.join(" + ")} ${name}`;
    return { text, label: amounts.length === 1 ? nameFirst(text) : `${name[0].toUpperCase()}${name.slice(1)}, ${amounts.join(" + ")}`, ...rest };
  });
}
