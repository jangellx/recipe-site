import assert from "node:assert/strict";
import { test } from "node:test";
import { amountPieces, namePieces, plainAmounts, withAmounts } from "../src/amounts.ts";
import { applySwaps } from "../src/swaps.ts";
import type { Recipe } from "../src/recipe.ts";

const say = (ingredients: string[], steps: string[], size = "", units = "") =>
  withAmounts({ ingredients, steps: steps.map((text) => ({ title: "", text })) } as unknown as Recipe, size, units).map((s) => plainAmounts(s.text));
const one = (ingredients: string[], step: string, size = "") => say(ingredients, [step], size)[0];

test("says how much of each ingredient", () => {
  assert.equal(one(["2 cups white sugar", "1.5 cups butter, softened", "4 eggs"], "Beat sugar and softened butter, then the eggs."),
    "Beat sugar (2 cups) and softened butter (1 ½ cups), then the eggs (4).");
  assert.equal(one(["Butter 1 tablespoon", "Apples 2, peeled"], "Melt butter and add the apples."), "Melt butter (1 tablespoon) and add the apples (2).");
  assert.equal(one(["1 ½ oz Feta Cheese"], "Add the feta (crumbling it first)."), "Add the feta (1 ½ oz, crumbling it first).");
  const marked = withAmounts({ ingredients: ["1 cup rice"], steps: [{ title: "", text: "Add rice." }] } as unknown as Recipe)[0].text;
  assert.deepEqual(namePieces(marked).flatMap((p) => (typeof p === "string" ? amountPieces(p) : p)), ["Add ", { name: "rice" }, " (", { amount: "1 cup", other: "", added: true }, ")."]);
});

test("says it once, where it's used", () => {
  assert.deepEqual(say(["4 oz tomatoes", "10 oz pasta"], ["Halve the tomatoes.", "Add the halved tomatoes.", "Stir the tomatoes. Add the pasta.", "Serve the pasta."]),
    ["Halve the tomatoes (4 oz).", "Add the halved tomatoes (4 oz).", "Stir the tomatoes. Add the pasta (10 oz).", "Serve the pasta."]);
});

test("shares out what's divided", () => {
  assert.deepEqual(say(["¼ cup parmesan", "¼ cup sour cream"], ["Add half the parmesan and 1 tablespoon of the sour cream.", "Top with the remaining parmesan and the remaining sour cream."]),
    ["Add half the parmesan (2 tbsp) and 1 tablespoon of the sour cream.", "Top with the remaining parmesan (2 tbsp) and the remaining sour cream (3 tbsp)."]);
  assert.equal(one(["¼ tsp pepper flakes"], "Add as much of the pepper flakes as you like."), "Add as much of the pepper flakes (up to ¼ tsp) as you like.");
});

test("says nothing when it isn't clear", () => {
  for (const [ingredients, step] of [
    [["1 cup white sugar", "1 cup brown sugar"], "Add the sugar."],
    [["1 cup sugar, divided"], "Add some sugar."],
    [["½ cup tzatziki"], "Spread 1 tablespoon of tzatziki (or 2 for more) onto each wrap. Serve the remaining tzatziki."],
    [["2 tortillas"], "Fill the bottom half of each tortilla."],
    [["1 cup butter"], "Stir into the butter mixture."],
    [["2 pork chops"], "Roughly chop 1 clove."],
    [["1 lemon"], "Add the lemon juice."],
    [["2 potatoes"], "Mash with a potato masher."],
    [["1 cup cream"], "Cream together until smooth."],
    [["salt"], "Add salt."],
    [["1 cup flour"], "Dust the counter with flour."],
  ] as [string[], string][]) assert.equal(one(ingredients, step), step);
});

test("follows the size and units", () => {
  assert.equal(one(["2 cups flour", "1 cup sugar, divided"], "Mix flour and 1/2 cup sugar.", "double"), "Mix flour (4 cups) and 1/2 cup sugar (doubled: 1 cup).");
  assert.equal(one(["1 cup flour"], "Add flour (1 cup).", "half"), "Add flour (1 cup, halved: ½ cup).");
  assert.equal(one(["4 eggs", "1 cup flour"], "Beat the eggs, then add flour (1 cup).", "quarter"), "Beat the eggs (1), then add flour (1 cup, quartered: ¼ cup).");
  assert.equal(one(["1 each 15-oz can beans"], "Add the beans.", "double"), "Add the beans (2 × 15-oz cans).");
  assert.equal(one(["1 each 15-oz can beans"], "Add the beans.", "quarter"), "Add the beans (¼ of a 15-oz can).");
  assert.equal(one(["2 tbsp cream"], "Add 1 tablespoon of the cream (or 2 tablespoons for 4 servings).", "double"), "Add 1 tablespoon of the cream (or 2 tablespoons for 4 servings).");
});

test("marks every ingredient, and swaps still find theirs", () => {
  const names = (ingredients: string[], text: string, original = "") => {
    const r = { ingredients, steps: [{ title: "", text }] } as unknown as Recipe;
    const steps = withAmounts(r);
    const swapped = original ? applySwaps({ ...r, steps }, [{ original, replacement: "yogurt", note: "" }]).steps : steps;
    return namePieces(swapped[0].text).flatMap((p) => (typeof p === "string" ? [] : p.name));
  };
  assert.deepEqual(names(["1 cup white sugar", "1 cup brown sugar", "2 chicken thighs"], "Add sugar to the butter mixture. Turn the cooked chicken thighs until the chicken is done."), ["sugar", "chicken thighs", "chicken"]);
  assert.deepEqual(names(["1 cup sour cream"], "Add the sour cream.", "sour cream"), ["\u0001sour cream\u0002yogurt\u0003"]);
  // A swap that names more than the step's ingredient does.
  assert.deepEqual(names(["1 cup sour cream"], "Add the thick sour cream.", "thick sour cream"), []);
});

test("salt and pepper are in bold even when they aren't listed", () => {
  const bold = (step: string, ingredients = ["1 onion"]) =>
    namePieces(withAmounts({ ingredients, steps: [{ title: "", text: step }] } as unknown as Recipe)[0].text).flatMap((p) => (typeof p === "string" ? [] : p.name));
  assert.deepEqual(bold("Add the onion; season with salt and pepper."), ["onion", "salt and pepper"]);
  assert.deepEqual(bold("Season with kosher salt & freshly ground black pepper to taste."), ["kosher salt & freshly ground black pepper"]);
  assert.deepEqual(bold("Season on both sides with salt, pepper, and the onion."), ["salt", "pepper", "onion"]);
  assert.deepEqual(bold("Immediately season with salt."), ["salt"]);
  assert.deepEqual(bold("Season with salt and pepper.", ["1 tsp salt"]), ["salt", "pepper"]);
  assert.deepEqual(bold("Season with salt and pepper.", ["1 tsp salt", "½ tsp black pepper"]).length, 2);
  for (const step of ["Salt the water.", "Use unsalted butter.", "Stir in the red pepper flakes.", "Slice the pepper(s)."]) assert.deepEqual(bold(step), []);
  assert.deepEqual(say(["1 tsp salt"], ["Season with salt and pepper."]), ["Season with salt (1 tsp) and pepper."]);
});
