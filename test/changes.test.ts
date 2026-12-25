import { test } from "node:test";
import assert from "node:assert/strict";
import { changesFor, withChanges } from "../src/changes.ts";
import { nameOf } from "../src/shopping.ts";
import { mark, spokenIngredient } from "../src/swaps.ts";

const change = (ingredients: string[], step: string, line: number, replacement: string) => {
  const { recipe } = withChanges({ ingredients, steps: [{ title: "", text: step }] } as any, [{ line, original: ingredients[line], replacement }]);
  return recipe.steps[0].text;
};

test("finds what an ingredient is", () => {
  assert.equal(nameOf("1 large yellow onion (about 8 oz), chopped"), "yellow onion");
  assert.equal(nameOf("2 Boneless, Skinless Chicken Breasts"), "Boneless Skinless Chicken Breasts");
  assert.equal(nameOf("Salt and pepper"), "Salt and pepper");
});

test("a new ingredient takes the old one's name in the steps", () => {
  assert.equal(change(["8 corn tortillas", "1 cup salsa"], "Warm the corn tortillas. Fill the tortillas.", 0, "8 flour tortillas"), "Warm the flour tortillas. Fill the tortillas.");
  assert.equal(change(["1 large yellow onion, chopped"], "Cook the onion until soft.", 0, "3 shallots, chopped"), "Cook the shallots until soft.");
  assert.equal(change(["¼ cup Sour Cream"], "Stir in the sour cream. Sour cream burns.", 0, "¼ cup Greek Yogurt"), "Stir in the greek yogurt. Greek yogurt burns.");
});

test("other ingredients, and words that only look the same, are left alone", () => {
  assert.equal(change(["1 cup cream", "2 tbsp sour cream", "1 cup butter"], "Cream the butter. Add the cream, then the sour cream.", 0, "1 cup milk"), "Cream the butter. Add the milk, then the sour cream.");
  assert.equal(change(["1 cup brown sugar", "1 cup white sugar"], "Mix the sugar and brown sugar.", 0, "1 cup honey"), "Mix the sugar and honey.");
  assert.equal(change(["1 cup butter", "½ cup peanut butter"], "Melt the butter with the peanut butter.", 0, "1 cup margarine"), "Melt the margarine with the peanut butter.");
});

test("a cheese by its first name, and an oil that isn't the olives", () => {
  assert.equal(change(["6 oz Feta Cheese", "1 lemon"], "Crumble the feta over.", 0, "6 oz Goat Cheese"), "Crumble the goat cheese over.");
  assert.equal(change(["3 oz Kalamata Olives"], "Heat the olive oil. Add the olives.", 0, "1 oz Capers"), "Heat the olive oil. Add the capers.");
});

test("a new amount leaves the steps alone", () => {
  assert.equal(change(["2 cups flour"], "Add the flour.", 0, "3 cups flour"), "Add the flour.");
});

test("a change follows its line, and lapses when the line is edited", () => {
  const made = (ingredients: string[]) => withChanges({ ingredients, steps: [] } as any, [{ line: 1, original: "1 tsp salt", replacement: "2 tsp salt" }]).recipe.ingredients;
  assert.deepEqual(made(["1 tsp salt", "1 tsp salt"]), ["1 tsp salt", "2 tsp salt"]);
  assert.deepEqual(made(["1 egg", "1 cup milk", "1 tsp salt"]), ["1 egg", "1 cup milk", "2 tsp salt"]);
  assert.deepEqual(made(["1 egg", "½ tsp salt"]), ["1 egg", "½ tsp salt"]);
});

test("the shopping list's own change wins there, and stays out of the recipe", () => {
  const row = (list: number, replacement: string, variant = "") => ({ recipe_id: "a", variant, line: 0, original: "1 egg", replacement, list });
  const rows = [row(0, "2 eggs"), row(1, "3 eggs"), row(0, "9 eggs", "other")];
  assert.deepEqual(changesFor(rows, "").map((c) => c.replacement), ["2 eggs"]);
  assert.deepEqual(changesFor(rows, "", true).map((c) => c.replacement), ["3 eggs"]);
});

test("HomeView hears what was replaced, but not for a new amount", () => {
  assert.equal(spokenIngredient(mark("8 corn tortillas", "8 flour tortillas")), "8 flour tortillas (in place of corn tortillas)");
  assert.equal(spokenIngredient(mark("2 cups flour", "3 cups flour")), "3 cups flour");
});
