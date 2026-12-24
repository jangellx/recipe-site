// Lowers oven temperatures for a convection oven by the usual 25°F, or about 15°C. Times are left alone.
import type { Step } from "./recipe.ts";

const DEGREE = "°|º|˚|degrees?";
const TEMPERATURE = new RegExp(`(?<![\\d.])(\\d{2,3})(?:(\\s*(?:-|–|—|to)\\s*)(\\d{2,3}))?(\\s*)(?:((?:${DEGREE})\\s*)(Fahrenheit|Celsius|F|C)?|(Fahrenheit|Celsius|F|C))(?![\\p{L}])`, "gu");
const OVEN = /\b(?:oven|preheat|bake|baking|roast(?:ing)?|(?:reduce|lower|increase|raise|turn)\b[^.]*\b(?:heat|temperature|oven))\b/i;
// These have temperatures too, but not the oven's. "Convection" means the recipe already gives one.
const NOT_OVEN = /air[- ]?fr|\b(?:internal|inside|registers?|reads?|reaches|thermometer|oil|fry|frying|deep-fry|water|syrup|sugar|candy|grill|smoker|convection|fan)\b/i;

const round5 = (n: number) => Math.round(n / 5) * 5;

function convertSentence(sentence: string): string {
  if (!OVEN.test(sentence)) return sentence;
  let marked = false;
  return sentence.replace(TEMPERATURE, (all, a, joiner, b, space, degree, unit1, unit2, at: number) => {
    // Only the words since the last break say what this temperature is for: "Bake at 375°F, until the center reads 200°F".
    const clause = sentence.slice(0, at).split(/[,;]|\buntil\b/i).at(-1)! + sentence.slice(at + all.length).split(/[,;.]|\buntil\b/i)[0];
    if (NOT_OVEN.test(clause) || /air[- ]?fr|convection|\bfan\b/i.test(sentence)) return all;
    const unit = unit1 ?? unit2;
    const celsius = unit ? /^C/.test(unit) : Number(a) < 200;
    if (Number(a) < (celsius ? 100 : 212)) return all; // Lukewarm water and rising dough
    const lower = (n: string) => String(celsius ? round5(Number(n) - 15) : Number(n) - 25);
    const label = marked ? "" : " convection";
    marked = true;
    return lower(a) + (b ? joiner + lower(b) : "") + space + (degree ?? "") + (unit ?? "") + label;
  });
}

export const toConvection = (steps: Step[]): Step[] =>
  steps.map((s) => ({ ...s, text: s.text.split(/(?<=[.!?]\)?\s)/).map(convertSentence).join("") }));

export const usesOven = (steps: Step[]) => toConvection(steps).some((s, i) => s.text !== steps[i].text);
