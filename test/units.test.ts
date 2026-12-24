import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseUnits } from "../src/units.ts";
import { scaleIngredient } from "../src/scale.ts";

const check = (rows: [string, string, string][]) => {
  for (const [line, volume, weight] of rows) assert.deepEqual([chooseUnits(line, ""), chooseUnits(line, "weight")], [volume, weight]);
};

test("shows one of each pair", () => check([
  ["¾ cup (170g/12 Tbsp) unsalted butter, melted", "¾ cup unsalted butter, melted", "170g unsalted butter, melted"],
  ["1 cup (200 g) (packed) dark brown sugar", "1 cup (packed) dark brown sugar", "200 g (packed) dark brown sugar"],
  ["200g (1 cup) sugar", "1 cup sugar", "200g sugar"],
  ["1 cup flour (120g)", "1 cup flour", "120g flour"],
  ["50g / 3 tbsp butter", "3 tbsp butter", "50g butter"],
  ["100g/1/2 cup sugar", "1/2 cup sugar", "100g sugar"],
  ["600 g/1.2lb chicken", "1.2lb chicken", "600 g chicken"],
  ["1½ cups plus 1 Tbsp. (200 g) flour", "1½ cups plus 1 Tbsp. flour", "200 g flour"],
  ["¾ cup (1½ sticks; 169 g) butter, divided", "¾ cup butter, divided", "169 g butter, divided"],
  ["1/2 cup (about 50g) parsley", "1/2 cup parsley", "about 50g parsley"],
  ["1 cup (235ml) cream", "1 cup cream", "235ml cream"],
  ["1 pound (450g) beef (about 20% fat)", "1 pound beef (about 20% fat)", "450g beef (about 20% fat)"],
  ["1¼ tsp. (4 g) Diamond Crystal or ¾ tsp. (4 g) Morton salt", "1¼ tsp. Diamond Crystal or ¾ tsp. Morton salt", "4 g Diamond Crystal or 4 g Morton salt"],
  ["1 large onion, minced (about 8 ounces; 225g)", "1 large onion, minced (about 8 ounces)", "1 large onion, minced (about 225g)"],
  ["1 (28-ounce; 800g) can tomatoes", "1 (28-ounce) can tomatoes", "1 (800g) can tomatoes"],
]));

test("leaves everything else alone", () => {
  for (const line of ["1 cup white sugar", "10 oz Ground Beef", "2 eggs", "2 packets (7g) yeast", "8 tablespoons (1 stick) butter", "4 thighs (6 oz each)", "1 can (14 oz) beans", "2 cups milk (any fat % (Note 1))", "1/2 cup oil", "Salt"]) check([[line, line, line]]);
});

test("works on scaled amounts", () => check([
  [scaleIngredient("1 1/4 cups (225g) chips", 0.5), "½ cup + 2 tbsp chips", "113g chips"],
  [scaleIngredient("1/3 cup (40g) flour", 0.5), "2 tbsp + 2 tsp flour", "20g flour"],
]));
