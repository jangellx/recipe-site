import { test } from "node:test";
import assert from "node:assert/strict";
import { caloriesIn, nutritionList, readNutrition, toSchema } from "../src/nutrition.ts";
import { loseItLink } from "../src/loseit.ts";
import { importRecipe, toJsonLd } from "../src/recipe.ts";
import { recipeFromText } from "../src/paste.ts";
import { findMissing } from "../src/photos.ts";
import { chooseVariant, withVariants } from "../src/variants.ts";

test("reads schema.org's and Blue Apron's figures", () => {
  assert.deepEqual(readNutrition({ calories: "97 kcal", fatContent: "4 g", sodiumContent: "0.5 g", fiberContent: "0 g" }), { calories: 97, fat: 4, sodium: 500, fiber: 0 });
  assert.deepEqual(readNutrition({ calories: 1050, total_fat: "4.5g", sodium: "2,640mg", protein: null }), { calories: 1050, fat: 4.5, sodium: 2640 });
  assert.deepEqual(readNutrition([{ calories: "1,050 calories" }]), { calories: 1050 });
  assert.deepEqual(readNutrition({ calories: "2000 kJ" }), { calories: 478 });
  for (const none of [null, "x", {}, { calories: "" }, { calories: "0" }, { calories: "unknown" }]) assert.deepEqual(readNutrition(none), {});
});

test("an imported recipe keeps them, and passes them on", () => {
  const r = importRecipe([JSON.stringify({ "@type": "Recipe", name: "Dish", recipeIngredient: ["1 egg"], recipeInstructions: "Cook.", nutrition: { calories: "710 calories", proteinContent: "62 g" } })], "https://x.example/a")!;
  assert.deepEqual(r.nutrition, { calories: 710, protein: 62 });
  assert.deepEqual(toSchema(r.nutrition), { "@type": "NutritionInformation", calories: "710 calories", proteinContent: "62 g" });
  assert.match(toJsonLd(r), /"calories":"710 calories"/);
  assert.equal(toSchema({}), undefined);
  assert.deepEqual(nutritionList({ calories: 1050, fat: 4.5 }), [["Calories", "1,050"], ["Fat", "4.5 g"]]);
});

test("pasted text can mention calories", () => {
  assert.deepEqual(caloriesIn("Calories: 320"), { calories: 320 });
  assert.deepEqual(caloriesIn("**Calories per serving:** ~1,050"), { calories: 1050 });
  assert.deepEqual(caloriesIn("About 320 kcal per serving."), { calories: 320 });
  assert.deepEqual(caloriesIn("Simmer 20 minutes. Low in calories."), {});
  assert.deepEqual(recipeFromText("# Dish\n## Ingredients\n- 1 egg\n## Steps\n1. Cook.\n## Nutrition\nCalories: 210").nutrition, { calories: 210 });
});

test("each variant has its own", () => {
  const way = (id: string, calories?: number) => ({ id, core: id === "a", name: id, ingredients: ["1 " + id], steps: [{ text: "Cook " + id }], ...(calories && { nutrition: { calories } }) });
  const base = { title: "Dish", source_url: "https://x.example/a", ingredients: ["1 a"], steps: [{ title: "", text: "Cook a" }], nutrition: { calories: 700 } } as any;
  const pork = withVariants(base, [way("a", 700), way("b", 900)], "b");
  assert.deepEqual(pork.nutrition, { calories: 900 });
  assert.deepEqual(chooseVariant(pork, "a").nutrition, { calories: 700 });
  // A bookmark from before nutrition was read knows only the page's own.
  assert.deepEqual(withVariants(base, [way("a"), way("b")], "b").nutrition, {});
  // A saved recipe gains what it lacks, but what you typed stays.
  const row = (nutrition: object) => ({ id: "r", source_url: base.source_url, variant: "b", steps: JSON.stringify(pork.steps), variants: JSON.stringify(pork.variants), nutrition: JSON.stringify(nutrition) });
  assert.deepEqual(JSON.parse(findMissing([pork], [row({})])[0].nutrition), { calories: 900 });
  assert.deepEqual(findMissing([pork], [row({ calories: 850 })]), []);
  assert.deepEqual(findMissing([{ ...base, variants: [], variant: "" }], [row({})]), [], "the page's own isn't the one saved");
});

test("a Lose It! link is a web or app address", () => {
  assert.equal(loseItLink("Try this! https://links.example/abc?x=1"), "https://links.example/abc?x=1");
  assert.equal(loseItLink("loseit://food/1"), "loseit://food/1");
  assert.equal(loseItLink("  "), "");
  for (const bad of ["javascript:alert(1)", "pancakes", "http://x.example"]) assert.equal(loseItLink(bad), null);
});
