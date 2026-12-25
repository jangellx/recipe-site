import { test } from "node:test";
import assert from "node:assert/strict";
import { shoppingList } from "../src/shopping.ts";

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
  assert.deepEqual(shoppingList([{ title: "A", ingredients: ["1 egg"] }, { title: "B", ingredients: ["1 egg"] }]), [{ text: "2 eggs", from: ["A", "B"] }]);
});
