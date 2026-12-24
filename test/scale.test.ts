import { test } from "node:test";
import assert from "node:assert/strict";
import { scaleIngredient, scaleServings, tidyDecimals } from "../src/scale.ts";

const check = (rows: [string, string, string][], f = scaleIngredient) => {
  for (const [line, half, double] of rows) assert.deepEqual([f(line, 0.5), f(line, 2), f(line, 1)], [half, double, line]);
};

test("scales amounts, with every measurement on the line", () => check([
  ["1 cup (200 g) sugar", "½ cup (100 g) sugar", "2 cups (400 g) sugar"],
  ["2 and 1/4 cups (281g) flour", "1 cup + 2 tbsp (141g) flour", "4 ½ cups (562g) flour"],
  ["3/4 cup (170g/12 Tbsp) butter", "6 tbsp (85g/6 Tbsp) butter", "1 ½ cups (340g/24 Tbsp) butter"],
  ["600 g/1.2lb chicken", "300 g/0.6lb chicken", "1200 g/2.4lb chicken"],
  ["1½ cups plus 1 Tbsp. flour", "¾ cup plus 1 ½ tsp. flour", "3 cups plus 2 Tbsp. flour"],
  ["2-3 lb potatoes", "1-1 ½ lb potatoes", "4-6 lb potatoes"],
  ["1 large egg + 1 egg yolk", "½ large egg (beat 1, use about 1½ tbsp) + ½ egg yolk (beat 1, use about 1½ tsp)", "2 large eggs + 2 egg yolks"],
  ["2 eggs", "1 egg", "4 eggs"],
  ["3 eggs, beaten", "1 ½ eggs (for the half, beat 1, use about 1½ tbsp), beaten", "6 eggs, beaten"],
  ["1 egg white", "½ egg white (beat 1, use about 1 tbsp)", "2 egg whites"],
  ["1 eggplant", "½ eggplant", "2 eggplant"],
  ["Juice of 1 lemon", "Juice of ½ lemon", "Juice of 2 lemon"],
  ["One onion", "½ onion", "2 onions"],
  ["1,000 g flour", "500 g flour", "2000 g flour"],
]));

test("uses cups and spoons that exist", () => check([
  ["¼ cup cream", "2 tbsp cream", "½ cup cream"],
  ["1/3 cup flour", "2 tbsp + 2 tsp flour", "⅔ cup flour"],
  ["1 1/4 cups chips", "½ cup + 2 tbsp chips", "2 ½ cups chips"],
  ["1 tablespoon salt", "1 ½ teaspoons salt", "2 tablespoons salt"],
]));

test("leaves sizes, percentages, notes and prices alone", () => check([
  ["1 (28-ounce; 800g) can tomatoes", "½ (28-ounce; 800g) can tomatoes", "2 (28-ounce; 800g) can tomatoes"],
  ["2 15oz. cans beans", "1 15oz. cans beans", "4 15oz. cans beans"],
  ["1 can (14 oz) beans", "½ can (14 oz) beans", "2 cans (14 oz) beans"],
  ["1 each 8-oz can Tomato Sauce", "½ each 8-oz can Tomato Sauce", "2 each 8-oz can Tomato Sauce"],
  ["8-ounce package cream cheese", "½ × 8-ounce package cream cheese", "2 × 8-ounce package cream cheese"],
  ["4 thighs (6 oz each)", "2 thighs (6 oz each)", "8 thighs (6 oz each)"],
  ["2 (about 1 lb) breasts", "1 (about ½ lb) breasts", "4 (about 2 lb) breasts"],
  ["1 pound beef (about 20% fat), in 1-inch cubes", "½ pound beef (about 20% fat), in 1-inch cubes", "2 pounds beef (about 20% fat), in 1-inch cubes"],
  ["1 tsp cumin ($0.30) (Note 1)", "½ tsp cumin ($0.30) (Note 1)", "2 tsp cumin ($0.30) (Note 1)"],
  ["1 cup water (110°F), rested 5 minutes", "½ cup water (110°F), rested 5 minutes", "2 cups water (110°F), rested 5 minutes"],
  ["Kosher salt", "Kosher salt", "Kosher salt"],
]));

test("servings", () => check([
  ["Makes 16", "Makes 8", "Makes 32"],
  ["4–6", "2–3", "8–12"],
  ["2 servings", "1 serving", "4 servings"],
  ["6 servings (1.5 cups each)", "3 servings (1.5 cups each)", "12 servings (1.5 cups each)"],
  ["1 9-inch pie", "½ 9-inch pie", "2 9-inch pie"],
  ["", "", ""],
], scaleServings));

test("long decimals become fractions", () => {
  for (const [line, tidy] of [
    ["0.66666668653488 cup white sugar", "⅔ cup white sugar"], ["1.25 teaspoons almond extract, divided", "1 ¼ teaspoons almond extract, divided"],
    ["0.5 cup jam", "½ cup jam"], ["0.33 cup oil", "⅓ cup oil"], ["1.3333333730698 cups milk", "1 ⅓ cups milk"], ["2.0 eggs", "2 eggs"],
    ["1.1 oz olives", "1.1 oz olives"], ["1 15.5-oz can beans", "1 15.5-oz can beans"], ["1.5 L stock", "1.5 L stock"], ["28.349523125 g rice", "28.35 g rice"],
    ["1 cup milk (3.5% fat, $0.50)", "1 cup milk (3.5% fat, $0.50)"], ["0.4 cup rice", "0.4 cup rice"],
  ]) assert.equal(tidyDecimals(line), tidy);
  assert.equal(scaleIngredient("0.66666668653488 cup sugar", 2), "1 ⅓ cups sugar");
  assert.equal(scaleIngredient("0.66666668653488 cup sugar", 0.5), "⅓ cup sugar");
});

test("a quarter comes out in things you can measure", () => {
  for (const [line, quarter] of [
    ["4 eggs", "1 egg"], ["1 egg", "¼ egg (beat 1, use about 2¼ tsp)"], ["2 eggs", "½ egg (beat 1, use about 1½ tbsp)"], ["3 egg yolks", "¾ egg yolk (beat 1, use about 2¼ tsp)"], ["5 eggs", "1 ¼ eggs (for the quarter, beat 1, use about 2¼ tsp)"],
    ["1/4 cup milk", "1 tbsp milk"], ["1/3 cup milk", "1 tbsp + 1 tsp milk"], ["3/4 cup milk", "3 tbsp milk"], ["1 tablespoon oil", "¾ teaspoon oil"], ["1/2 tsp salt", "⅛ tsp salt"], ["3/4 tsp salt", "3/16 tsp salt"], ["1/4 tsp salt", "1/16 tsp salt"], ["1/8 tsp salt", "a pinch of salt"],
    ["Apples 2, peeled", "Apples ½, peeled"], ["Puff Pastry 1 thawed sheet", "Puff Pastry ¼ thawed sheet"], ["Steak cut into 2 pieces", "Steak cut into 2 pieces"], ["Flour type 00", "Flour type 00"],
  ]) assert.equal(scaleIngredient(line, 0.25), quarter);
  assert.equal(scaleServings("60 cookies", 0.25), "15 cookies");
  assert.equal(scaleServings("3 dozen cookies", 0.25), "9 cookies");
  assert.equal(scaleServings("4 dozen", 0.25), "1 dozen");
});
