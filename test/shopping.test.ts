import { test } from "node:test";
import assert from "node:assert/strict";
import { aisleOf, byAisle } from "../src/aisles.ts";
import { nameFirst, shoppingList } from "../src/shopping.ts";

const list = (...recipes: string[][]) => shoppingList(recipes.map((ingredients, i) => ({ title: `R${i + 1}`, ingredients }))).map((i) => i.text);

test("adds up the same ingredient and leaves the rest as written", () => {
  assert.deepEqual(list(["1 cup butter, softened"], ["½ cup butter, melted"]), ["1 ½ cups butter"]);
  assert.deepEqual(list(["2 eggs"], ["1 egg"]), ["3 eggs"]);
  assert.deepEqual(list(["2 tbsp olive oil"], ["1 tbsp + 1 tsp olive oil", "2 teaspoons olive oil"]), ["1 tbsp + 1 tsp olive oil", "2 tbsp + 2 tsp olive oil"]);
  assert.deepEqual(list(["10 oz Ground Beef"], ["6 ounces ground beef"]), ["16 oz Ground Beef"]);
  assert.deepEqual(list(["1 onion (about 8 ounces)"], ["2 onions, diced"]), ["3 onions"]);
  assert.deepEqual(list(["½ cup (50g) sugar"], ["2 oz sugar"]), ["2 oz + ½ cup sugar"]);
  assert.deepEqual(list(["1 15.5-oz can beans"]), ["1 15.5-oz can beans"]);
  assert.deepEqual(list(["Salt"], ["Salt"]), ["Salt"]);
  assert.deepEqual(list(["½ large egg (beat 1, use about 1½ tbsp), beaten"]), ["½ large egg, beaten"]);
});

test("weights, counts and names with commas add up properly", () => {
  assert.deepEqual(list(["0.5 pounds apples"], ["½ lb apples, sliced"]), ["1 lb apples"]);
  assert.deepEqual(list(["8 oz apples"], ["½ lb apples"]), ["1 lb apples"]);
  assert.deepEqual(list(["3 oz apples"], ["1 lb apples"]), ["19 oz apples"]);
  assert.deepEqual(list(["500 g flour"], ["1 kg flour"]), ["1 ½ kg flour"]);
  assert.deepEqual(list(["1 lb apples"], ["2 apples"]), ["1 lb + 2 apples"]);
  assert.deepEqual(list(["1 apple"], ["1 apple"]), ["2 apples"]);
  assert.deepEqual(list(["1 tomato"], ["1 tomato"]), ["2 tomatoes"]);
  assert.deepEqual(list(["1 can black beans"], ["1 can black beans"]), ["2 cans black beans"]);
  assert.deepEqual(list(["1 bunch dill"], ["2 bunches dill"]), ["3 bunches dill"]);
  assert.deepEqual(list(["2 potatoes peeled, diced"], ["1 potato peeled, sliced"]), ["3 potatoes peeled"]);
  assert.deepEqual(list(["2 large eggs"], ["1 egg"]), ["3 large eggs"]);
  assert.deepEqual(list(["2 Boneless, Skinless Chicken Breasts"], ["2 Boneless, Skinless Chicken Breasts"], ["4 Boneless, Skinless Chicken Thighs"], ["2 Boneless, Center-Cut Pork Chops"]),
    ["4 Boneless Skinless Chicken Breasts", "2 Boneless, Center-Cut Pork Chops", "4 Boneless, Skinless Chicken Thighs"]);
});

test("different things stay apart, and each says where it's from", () => {
  assert.deepEqual(list(["1 cup white sugar"], ["1 cup brown sugar"]), ["1 cup brown sugar", "1 cup white sugar"]);
  assert.deepEqual(shoppingList([{ title: "A", ingredients: ["1 egg"] }, { title: "B", ingredients: ["1 egg"] }]), [{ text: "2 eggs", label: "Eggs, 2", from: ["A", "B"], instead: [], lines: [] }]);
});

test("the item comes before its amount", () => {
  assert.deepEqual(shoppingList([{ title: "A", ingredients: ["½ lb apples"] }, { title: "B", ingredients: ["8 oz apples"] }])[0].label, "Apples, 1 lb");
  assert.equal(shoppingList([{ title: "A", ingredients: ["1 each 15.5-oz can Pinto Beans"] }, { title: "B", ingredients: ["3 each 15.5-oz can Pinto Beans"] }])[0].label, "Pinto Beans, 4 × 15.5-oz can");
  for (const [line, label] of [
    ["1 cup unsalted butter, softened", "Unsalted butter, 1 cup"],
    ["2 large eggs", "Large eggs, 2"],
    ["1-2 apples", "Apples, 1-2"],
    ["1 tbsp + 1 tsp olive oil", "Olive oil, 1 tbsp + 1 tsp"],
    ["1 each 15.5-oz can Pinto Beans", "Pinto Beans, 1 × 15.5-oz can"],
    ["2 cans black beans", "Black beans, 2 cans"],
    ["4 ribs celery, diced", "Celery, 4 ribs"],
    ["4 medium cloves garlic, minced", "Garlic, 4 medium cloves"],
    ["1 head of lettuce", "Lettuce, 1 head"],
    ["4 cloves", "Cloves, 4"],
    ["2 Boneless, Skinless Chicken Breasts", "Boneless Skinless Chicken Breasts, 2"],
    ["1 tbsp Spice Blend (Onion, Garlic & Salt)", "Spice Blend (Onion, Garlic & Salt), 1 tbsp"],
    ["Salt and pepper", "Salt and pepper"],
    ["pinch of salt", "Pinch of salt"],
  ]) assert.equal(nameFirst(line), label);
});

test("items are grouped by aisle", () => {
  for (const [line, aisle] of [
    ["2 lb apples", "Produce"], ["1 can tomato sauce", "Cans & Jars"], ["1 bell pepper", "Produce"], ["½ tsp black pepper", "Spices & Seasonings"], ["pepper", "Spices & Seasonings"], ["Salt and pepper", "Spices & Seasonings"],
    ["1 tsp dried thyme", "Spices & Seasonings"], ["2 sprigs thyme", "Produce"], ["1 cup peanut butter", "Cans & Jars"], ["1 oz Garlic & Herb Flavored Butter", "Dairy & Eggs"], ["4 cups chicken broth", "Cans & Jars"],
    ["2 Boneless, Skinless Chicken Breasts", "Meat & Seafood"], ["1 lb ground beef", "Meat & Seafood"], ["1 onion, chopped", "Produce"], ["1 can (14 oz) diced tomatoes", "Cans & Jars"], ["1 bag frozen peas", "Frozen"],
    ["1 tsp vanilla extract", "Baking"], ["3 potatoes", "Produce"], ["1 widget", "Other"], ["4 cloves garlic", "Produce"], ["2 cups all-purpose flour", "Baking"], ["1 cup jalapeño salsa", "Oils, Sauces & Condiments"],
  ]) assert.equal(aisleOf(line), aisle, line);
  assert.deepEqual(byAisle([{ text: "1 cup milk" }, { text: "2 lemons" }]).map((g) => g.aisle), ["Produce", "Dairy & Eggs"]);
});
