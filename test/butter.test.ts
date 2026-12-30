import { test } from "node:test";
import assert from "node:assert/strict";
import { plainAmounts, withAmounts } from "../src/amounts.ts";
import { butterIn, butterPieces, markButter, markButterStep, withButter } from "../src/butter.ts";
import { scaleRecipe } from "../src/scale.ts";
import { shoppingList } from "../src/shopping.ts";
import { timerNames } from "../src/timer-names.ts";
import { mark, spokenIngredient } from "../src/swaps.ts";

const recipe = (ingredients: string[], steps: string[] = []) => ({
  title: "", description: "", image: "", source_url: "", type: "", servings: "", prep_minutes: null, cook_minutes: null, total_minutes: null,
  ingredients, steps: steps.map((text) => ({ title: "", text })),
});
const lines = (ingredients: string[], using: string) => withButter(recipe(ingredients), using).recipe.ingredients;

test("salted butter takes its salt from the recipe's", () => {
  assert.deepEqual(lines(["1 cup unsalted butter, softened", "1 teaspoon salt"], "salted"), ["1 cup salted butter, softened", "about ½ teaspoon salt"]);
  assert.deepEqual(lines(["1 1/2 cups butter", "1 tsp. fine sea salt"], "salted"), ["1 1/2 cups salted butter", "about ¼ teaspoon fine sea salt"]);
  assert.deepEqual(lines(["2 sticks (1 cup) unsalted butter", "2 teaspoons kosher salt"], "salted"), ["2 sticks (1 cup) salted butter", "about 1 ¼ teaspoons kosher salt"]);
  assert.deepEqual(lines(["227 g unsalted butter", "6 g salt"], "salted"), ["227 g salted butter", "about 3 g salt"]);
  assert.deepEqual(lines(["½ cup plus 2 tbsp unsalted butter", "1 tsp salt"], "salted")[1], "about ¾ teaspoon salt");
  // The other measurement would be wrong now.
  assert.deepEqual(lines(["1 cup unsalted butter", "1 tsp (6 g) salt"], "salted")[1], "about ½ teaspoon salt");
  const either = withButter(recipe(["¾ cup (1½ sticks; 169 g) unsalted butter", "1¼ tsp. (4 g) Diamond Crystal or ¾ tsp. (4 g) Morton kosher salt"]), "salted");
  assert.equal(either.recipe.ingredients[1], "1¼ tsp. (4 g) Diamond Crystal or ¾ tsp. (4 g) Morton kosher salt");
  assert.match(either.note, /about ⅜ teaspoon of salt, so use that much less/);
  // Two butters count together, and the larger salt gives it up.
  assert.deepEqual(lines(["½ cup butter", "½ cup butter, for the glaze", "¼ tsp salt", "1 tsp salt"], "salted").slice(2), ["¼ tsp salt", "about ½ teaspoon salt"]);
});

test("salted butter can have all the salt it needs", () => {
  const { recipe: r, note } = withButter(recipe(["1/2 cup unsalted butter", "1/4 teaspoon salt", "1 cup flour"], ["Whisk the flour and salt."]), "salted");
  assert.deepEqual(r.ingredients, ["1/2 cup salted butter", "no salt", "1 cup flour"]);
  assert.match(note, /about ¼ teaspoon of salt, so it needs no other/);
  for (const size of ["", "half", "double"]) assert.match(plainAmounts(withAmounts(r, size)[0].text), /and salt \(none\)\./);
  assert.deepEqual(shoppingList([{ title: "x", ingredients: r.ingredients }]).map((i) => i.text), ["1/2 cup salted butter", "1 cup flour"]);
});

test("unsalted butter needs more salt", () => {
  assert.deepEqual(lines(["1 cup salted butter", "½ tsp salt"], "unsalted"), ["1 cup unsalted butter", "about 1 teaspoon salt"]);
  const r = withButter(recipe(["½ cup Salted Butter", "Salt and pepper"]), "unsalted").recipe;
  assert.deepEqual(r.ingredients, ["½ cup Unsalted Butter, plus about ¼ teaspoon salt", "Salt and pepper"]);
  assert.equal(scaleRecipe(r, "double").ingredients[0], "1 cup Unsalted Butter, plus about ½ teaspoon salt");
});

test("the steps follow, and the amount in the note follows the size", () => {
  const r = recipe(["1 cup unsalted butter", "1 tsp salt"], ["Cream the unsalted butter.", "Beat the butter mixture with the salt."]);
  const { recipe: now, note } = withButter(r, "salted", "half");
  assert.deepEqual(now.steps.map((s) => s.text), ["Cream the salted butter.", "Beat the butter mixture with the salt."]);
  assert.match(note, /about ¼ teaspoon/);
  assert.equal(scaleRecipe(now, "quarter").ingredients[1], "about ⅛ teaspoon salt");
  assert.equal(r.ingredients[0], "1 cup unsalted butter");
});

test("a step says about too, and an estimate says it once", () => {
  const { recipe: r } = withButter(recipe(["1 cup unsalted butter", "1 tsp salt"], ["Add the salt."]), "salted");
  assert.equal(plainAmounts(withAmounts(r)[0].text), "Add the salt (about ½ teaspoon).");
  assert.doesNotMatch(withAmounts(r)[0].text, /about about/);
});

test("HomeView hears only the new amount, and the shopping list adds it up", () => {
  assert.equal(spokenIngredient(mark("1 tsp salt", "about ½ teaspoon salt")), "about ½ teaspoon salt");
  assert.equal(spokenIngredient(mark("¼ tsp salt", "no salt")), "no salt");
  assert.deepEqual(shoppingList([{ title: "a", ingredients: ["about ½ teaspoon salt"] }, { title: "b", ingredients: ["1 tsp salt"] }]).map((i) => i.text), ["1 ½ tsp salt"]);
});

test("only what's really butter", () => {
  for (const line of ["1 cup peanut butter", "½ oz Garlic & Herb Flavored Butter", "1 cup buttermilk", "2 cups butternut squash", "1 head butter lettuce", "1 can butter beans", "¼ cup cocoa butter", "butter-flavored shortening", "1 cup butterscotch chips", "2 tbsp vegan butter"]) {
    assert.equal(butterIn([line]), null, line);
    assert.equal(markButter(line), line);
  }
  assert.deepEqual(butterIn(["1 cup butter"]), { calls: "unsalted", sure: false });
  assert.deepEqual(butterIn(["½ oz Salted Butter", "1 cup peanut butter"]), { calls: "salted", sure: true });
  assert.equal(butterIn(["1 cup unsalted butter", "salted butter, for serving"]), null);
  assert.deepEqual(lines(["1 cup unsalted butter", "½ tsp garlic salt", "1 tsp celery salt"], "salted").slice(1), ["½ tsp garlic salt", "1 tsp celery salt"]);
  // What the recipe calls for, or nothing chosen, changes nothing.
  for (const using of ["", "unsalted", "nonsense"]) assert.deepEqual(lines(["1 cup butter", "1 tsp salt"], using), ["1 cup butter", "1 tsp salt"]);
  assert.deepEqual(butterPieces(markButter("1 cup unsalted butter, soft")), ["1 cup ", { butter: "unsalted butter" }, ", soft"]);
});

test("a timer named after the butter has none of the marks", () => {
  const [step] = withAmounts(recipe(["1 cup unsalted butter"], ["Melt the butter for 5 minutes."]));
  const [marked, plain] = [timerNames({ ...step, text: markButterStep(step.text) }, "Toast"), timerNames(step, "Toast")];
  assert.deepEqual(marked, plain);
});
