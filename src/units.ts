// Shows one measurement where a recipe gives several: "¾ cup (170g/12 Tbsp) butter".
import { NUMBER } from "./scale.ts";
import type { Recipe } from "./recipe.ts";

export const UNITS: Record<string, string> = { "": "Volume", weight: "Weight" };

const CUPS = "cups?|tablespoons?|tbsps?|teaspoons?|tsps?|fluid ounces?|fl\\.? oz|pints?|quarts?|gallons?|sticks?";
const POUNDS = "ounces?|oz|pounds?|lbs?";
const GRAMS = "kilograms?|grams?|kg|g";
const LITRES = "millilit(?:er|re)s?|lit(?:er|re)s?|ml|l";
// Best first. Litres come with the weights because a scale is what they're used beside: "1 cup (235ml)".
const ORDER: Record<string, string[]> = { "": [CUPS, POUNDS, LITRES, GRAMS], weight: [GRAMS, LITRES, POUNDS, CUPS] };

const amount = (units: string) => `(?:(?:about|approx\\.?|approximately|roughly)\\s+)?${NUMBER}(?:\\s*(?:-|–|—|to|or)\\s*${NUMBER})?[\\s-]*(?:${units})\\b\\.?`;
const ONE = amount(`${CUPS}|${POUNDS}|${GRAMS}|${LITRES}`);
// "170g/12 Tbsp", "8 ounces; 225g". Packets only count here: "2 packets (7g)" may be 7g each.
const LISTED = amount(`${CUPS}|${POUNDS}|${GRAMS}|${LITRES}|packets?`);
const LIST_OF = (least: string) => `${LISTED}(?:\\s*[/;,]\\s*(?:or\\s+)?${LISTED})${least}`;
const LIST = new RegExp(`(?<![\\d/.])${LIST_OF("+")}`, "giu");
// "1½ cups plus 1 Tbsp. (200 g)", "1 cup flour (120g)"
const SUM = `${ONE}(?:\\s*(?:\\+|plus)\\s*${ONE})*`;
const BRACKETED = new RegExp(`(?<![\\d/.(])(${SUM})((?:(?!${ONE})[^()])*)\\(\\s*(${SUM}|${LIST_OF("*")})\\s*\\)(?=(\\w)?)`, "giu");

function rank(text: string, units: string): number {
  const i = ORDER[units].findIndex((u) => new RegExp(`(?:[\\d\\s-]|[^\\w\\s])(?:${u})\\b\\.?$`, "iu").test(text.trim()));
  return i < 0 ? 9 : i;
}

/** Picks from "8 ounces; 225g". A slash after a letter separates; one between digits is a fraction. */
function pick(list: string, units: string): { best: string; many: boolean } {
  const all = list.split(/\s*[;,]\s*(?:or\s+)?|(?<=[a-z.])\s*\/\s*/i);
  const best = all.reduce((a, b) => (rank(b, units) < rank(a, units) ? b : a));
  const about = /^(?:about|approx\.?|approximately|roughly)\s+/i.exec(list)?.[0] ?? "";
  return { best: best.startsWith(about) ? best : about + best, many: all.length > 1 };
}

export function chooseUnits(line: string, units: string): string {
  return line
    .replace(BRACKETED, (all, first, between, second, next) => {
      const { best, many } = pick(second, units);
      const [a, b] = [rank(first, units), rank(best, units)];
      if (a === b && !many) return all; // "8 tablespoons (1 stick)" is the same kind twice
      return (b < a ? best : first) + between.trimEnd() + (next ? " " : "");
    })
    .replace(LIST, (all) => pick(all, units).best);
}

export const unitsMatter = (r: Recipe) => r.ingredients.some((i) => chooseUnits(i, "") !== chooseUnits(i, "weight"));
