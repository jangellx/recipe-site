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

test("different things stay apart, and each says where it's from", () => {
  assert.deepEqual(list(["1 cup white sugar"], ["1 cup brown sugar"]), ["1 cup brown sugar", "1 cup white sugar"]);
  assert.deepEqual(shoppingList([{ title: "A", ingredients: ["1 egg"] }, { title: "B", ingredients: ["1 egg"] }]), [{ text: "2 eggs", from: ["A", "B"] }]);
});
