// Combines recipes' ingredients into one list, adding up the ones that are clearly the same thing.
import { NUMBER, measurable, parse, show } from "./scale.ts";
import { chooseUnits } from "./units.ts";

export type Item = { text: string; from: string[] };

const SPOONS: Record<string, number> = { cup: 48, tablespoon: 3, tbsp: 3, teaspoon: 1, tsp: 1 }; // In teaspoons
const SAME: Record<string, string> = { ounce: "oz", pound: "lb", gram: "g", kilogram: "kg", clove: "clove", can: "can", bunch: "bunch", sprig: "sprig" };
const UNIT = "cups?|tablespoons?|tbsps?|teaspoons?|tsps?|ounces?|oz|pounds?|lbs?|grams?|g|kilograms?|kg|ml|cloves?|sprigs?|bunch";
const LINE = new RegExp(`^\\s*(${NUMBER})\\s*(?:(${UNIT})\\b\\.?)?\\s+(?:of\\s+)?(\\p{L}.*)$`, "iu");

const singular = (word: string) => word.replace(/(?<=o)es$|(?<![su])s$/, "");

/** Splits "2 cups butter, softened" up, or gives nothing when the amount isn't one simple number. */
function read(line: string) {
  const m = LINE.exec(line);
  if (!m || /^(?:to|or|x)\s/i.test(m[3]) || /\+/.test(m[3])) return null;
  const name = m[3].replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, " ").replace(/,.*$/, "").replace(/[*†]+/g, "").replace(/\s+/g, " ").trim();
  if (!name) return null;
  const unit = singular((m[2] ?? "").toLowerCase());
  return { n: parse(m[1]), unit: SAME[unit] ?? unit, name, key: name.toLowerCase().split(" ").map(singular).join(" ") };
}

const spoonsToText = (teaspoons: number) => {
  if (teaspoons > 3 && teaspoons < 12 && Number.isInteger(teaspoons) && teaspoons % 3) return `${Math.floor(teaspoons / 3)} tbsp + ${teaspoons % 3} tsp`;
  const [n, unit] = teaspoons >= 12 ? [teaspoons / 48, teaspoons > 48 ? "cups" : "cup"] : teaspoons >= 3 ? [teaspoons / 3, "tbsp"] : [teaspoons, "tsp"];
  return measurable(n, unit) ?? `${show(n)} ${unit}`;
};

export function shoppingList(recipes: { title: string; ingredients: string[] }[]): Item[] {
  const groups = new Map<string, { sort: string; lines: string[]; from: Set<string>; parts: NonNullable<ReturnType<typeof read>>[] }>();
  for (const { title, ingredients } of recipes) {
    for (const raw of ingredients) {
      const line = chooseUnits(raw, "").replace(/\s*\((?:for the half, )?beat 1, use about [^()]*\)/g, ""); // You buy the whole egg
      const part = read(line);
      const key = part?.key ?? line.toLowerCase();
      const group = groups.get(key) ?? { sort: `${key.split(" ").at(-1)} ${key}`, lines: [], from: new Set(), parts: [] };
      group.lines.push(line);
      group.from.add(title);
      if (part) group.parts.push(part);
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((a, b) => a.sort.localeCompare(b.sort)).map(({ lines, from, parts }) => {
    if (lines.length === 1 || !parts.length) return { text: lines[0], from: [...from] };
    let teaspoons = 0;
    const others = new Map<string, number>();
    for (const p of parts) {
      if (p.unit in SPOONS) teaspoons += p.n * SPOONS[p.unit];
      else others.set(p.unit, (others.get(p.unit) ?? 0) + p.n);
    }
    const amounts = [...others].map(([unit, n]) => `${show(n)}${unit ? ` ${unit === "clove" || unit === "sprig" ? unit + (n > 1 ? "s" : "") : unit}` : ""}`);
    if (teaspoons) amounts.push(spoonsToText(teaspoons));
    // The longest name is the plural, if the lines differ.
    let name = parts.map((p) => p.name).reduce((a, b) => (b.length > a.length ? b : a));
    if ((others.get("") ?? 0) > 1) name = name.replace(/\b(egg|onion|lemon|lime|carrot|shallot|pepper)$/i, "$1s");
    return { text: `${amounts.join(" + ")} ${name}`, from: [...from] };
  });
}
