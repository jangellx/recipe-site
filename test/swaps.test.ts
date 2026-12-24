import { test } from "node:test";
import assert from "node:assert/strict";
import { activeSwaps, applySwaps, currentDelivery, onlyNew, pieces, readChanges, recipeNamed, spokenIngredient } from "../src/swaps.ts";

// Made up, in the shape of the real ones: wrapped lines, starred ingredients, and closing words to ignore.
const EMAIL = `Hello,

Order: B0000000

There's a change to your Chipotle Veggie Tostadas. We'll be sending you *greek yogurt* in place of the *sour cream* for your
Chipotle Veggie Tostadas recipe.

Our Culinary team has high standards, and checked this. Simply follow the instructions on your card.

We look forward to it!`;
const short = (email: string) => readChanges(email).map((c) => `${c.original} > ${c.replacement}`);

test("reads Blue Apron's email, forwarded or not", () => {
  assert.deepEqual(readChanges(EMAIL), [{ original: "sour cream", replacement: "greek yogurt", note: "" }]);
  assert.deepEqual(short(`Begin forwarded message:\n${EMAIL.replace(/^/gm, "> ")}`), ["sour cream > greek yogurt"]);
});

test("other wordings, several changes, and new instructions", () => {
  assert.deepEqual(short("Blue Apron: you will receive kale instead of the baby spinach in your Pasta."), ["baby spinach > kale"]);
  assert.deepEqual(short("Blue Apron: we have replaced the baby spinach with kale."), ["baby spinach > kale"]);
  assert.deepEqual(short("Blue Apron: we'll be sending you kale in place of the spinach and red onion in place of the shallot for your Pasta."), ["spinach > kale", "shallot > red onion"]);
  assert.deepEqual(readChanges("Blue Apron: we'll be sending you kale in place of the spinach and red onion in place of the shallot for your Pasta. Slice the onion.").map((c) => c.note), ["", "Slice the onion."]);
  const note = readChanges(EMAIL.replace("Our Culinary team has", "Cook the yogurt off the heat. Stir for 2 minutes. Our Culinary team has"))[0].note;
  assert.equal(note, "Cook the yogurt off the heat. Stir for 2 minutes.");
});

test("recipes that mention a substitution aren't taken for an email", () => {
  assert.deepEqual(readChanges("Pasta\nIngredients\n- 1 cup yogurt\nYou can use yogurt instead of sour cream in this."), []);
  assert.deepEqual(readChanges("A Blue Apron copycat\nIngredients:\n- 1 cup yogurt\nSteps\n1. Use yogurt instead of sour cream for the sauce."), []);
});

test("finds the recipe by its longest title", () => {
  const list = ["Tostadas", "Chipotle Veggie Tostadas", "Corn & Refried Bean Tostadas"].map((title) => ({ title }));
  assert.equal(recipeNamed(EMAIL, list)?.title, "Chipotle Veggie Tostadas");
  assert.equal(recipeNamed("your Corn and Refried Bean Tostadas this week", list)?.title, "Corn & Refried Bean Tostadas");
  assert.equal(recipeNamed("your Soup", list), undefined);
});

test("a change is for the delivery it was sent about", () => {
  const dates = ["2026-12-23", "2027-03-01"];
  const swap = { id: 1, original: "a", replacement: "b", note: "", date: "2026-12-23" };
  assert.equal(currentDelivery(dates, "2026-12-22"), "2026-12-23");
  assert.equal(activeSwaps([swap], dates, "2026-12-29").length, 1, "still cooking it a few days on");
  assert.equal(activeSwaps([swap], dates, "2027-02-20").length, 0, "ordered again, the original is back");
  assert.equal(activeSwaps([swap], ["2026-12-23"], "2027-06-01").length, 1);
});

test("the original is crossed out next to the new one", () => {
  const recipe = { ingredients: ["¼ cup Sour Cream", "2 Scallions"], steps: [{ title: "", text: "Top with the sour cream. Serve." }] } as any;
  const r = applySwaps(recipe, [{ original: "sour cream", replacement: "greek yogurt", note: "" }]);
  assert.deepEqual(pieces(r.ingredients[0]), [{ original: "¼ cup Sour Cream", now: "¼ cup Greek Yogurt" }]);
  assert.deepEqual(pieces(r.steps[0].text), ["Top with the ", { original: "sour cream", now: "greek yogurt" }, ". Serve."]);
  assert.equal(spokenIngredient(r.ingredients[0]), "¼ cup Greek Yogurt (in place of Sour Cream)");
  assert.equal(onlyNew(r.steps[0].text), "Top with the greek yogurt. Serve.");
  assert.equal(r.ingredients[1], "2 Scallions");
});

test("an original that isn't in the list still shows, and plurals and part-words behave", () => {
  const swap = (ingredients: string[], original: string, replacement: string) => applySwaps({ ingredients, steps: [] } as any, [{ original, replacement, note: "" }]).ingredients.map(spokenIngredient);
  assert.deepEqual(swap(["1 egg"], "capers", "olives"), ["1 egg", "olives (in place of capers)"]);
  assert.deepEqual(swap(["2 Scallions"], "scallion", "chives"), ["2 Chives (in place of Scallions)"]);
  assert.deepEqual(swap(["1 eggplant"], "egg", "tofu"), ["1 eggplant", "tofu (in place of egg)"]);
});
