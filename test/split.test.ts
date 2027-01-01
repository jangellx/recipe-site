import { test } from "node:test";
import assert from "node:assert/strict";
import { withAmounts } from "../src/amounts.ts";
import { splitList } from "../src/split.ts";

const recipe = (ingredients: string[], text: string) => ({ title: "", type: "Main", description: "", servings: "", prep_minutes: null, cook_minutes: null, total_minutes: null, image: "", source_url: "", ingredients, steps: [{ title: "", text }] }) as any;
const plain = (s: string) => s.replace(/\u0008[^\u0005\u000f]*/g, "").replace(/[\u0001-\u0013]/g, "");
/** The step after its amounts are added: the words around the list, and each ingredient after a "-". */
function split(ingredients: string[], text: string) {
  const step = withAmounts(recipe(ingredients, text))[0].text;
  const pieces = splitList(step);
  assert.equal(pieces.map((p) => (typeof p === "string" ? p : "part" in p ? p.part : p.joiner)).join(""), step, "nothing is lost");
  return pieces.flatMap((p) => (typeof p === "string" ? [plain(p).trim()] : "part" in p ? [`- ${plain(p.part)}`] : []));
}
const PANTRY = ["2 cups flour", "1 cup sugar", "1 tsp salt", "1 tsp black pepper", "3 tbsp butter", "2 onions", "1 cup rice"];

test("a list of ingredients gets a line for each", () => {
  assert.deepEqual(split(PANTRY, "In a bowl, whisk together the flour, sugar and salt until smooth."), ["In a bowl, whisk together", "- flour (2 cups)", "- sugar (1 cup)", "- salt (1 tsp)", "until smooth."]);
  assert.deepEqual(split(PANTRY, "Add the flour, sugar, and salt; stir well."), ["Add", "- flour (2 cups)", "- sugar (1 cup)", "- salt (1 tsp)", "stir well."]);
});

test("two are enough, and the rest of the step stays as it is", () => {
  assert.deepEqual(split(PANTRY, "Add the flour and sugar; season with salt and pepper and stir to combine."), ["Add", "- flour (2 cups)", "- sugar (1 cup)", "season with salt (1 tsp) and pepper (1 tsp) and stir to combine."]);
});

test("what isn't in the ingredients is kept in the list", () => {
  assert.deepEqual(split(PANTRY, "Combine the cooked beans, flour, a drizzle of olive oil, sugar, and 2 tablespoons of water (or 4 for a crowd)."),
    ["Combine", "- cooked beans", "- flour (2 cups)", "- a drizzle of olive oil", "- sugar (1 cup)", "- 2 tablespoons of water (or 4 for a crowd)"]);
  assert.deepEqual(split(PANTRY, "Top with the flour, sugar, and as much of the salt as you'd like."), ["Top with", "- flour (2 cups)", "- sugar (1 cup)", "- as much of the salt (up to 1 tsp) as you'd like"]);
});

test("anything else is left alone", () => {
  for (const text of [
    "Season with the salt and pepper.",
    "Add the onions, stir in the butter, and serve the rice.",
    "Cook until the onions, butter and rice are browned.",
    "The onions, butter and rice are ready.",
    "Wash the pan, the bowl, and the spoon.",
  ]) assert.equal(split(PANTRY, text).length, 1, text);
});
