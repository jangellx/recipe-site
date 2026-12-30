import { test } from "node:test";
import assert from "node:assert/strict";
import { forOven, ovenPieces, toConvection, usesOven } from "../src/convection.ts";

const convert = (text: string) => toConvection([{ title: "", text }])[0].text;

test("lowers oven temperatures", () => {
  for (const [from, to] of [
    ["Preheat the oven to 450°F. Wash the produce.", "Preheat the oven to 425°F convection. Wash the produce."],
    ["Preheat the oven to 375 degrees F (190 degrees C). Line a sheet.", "Preheat the oven to 350 degrees F convection (175 degrees C). Line a sheet."],
    ["Preheat oven to 325°F (163°C).", "Preheat oven to 300°F convection (150°C)."],
    ["Place racks in thirds of oven; preheat to 375°. Whisk.", "Place racks in thirds of oven; preheat to 350° convection. Whisk."],
    ["Heat oven to 350-375°F.", "Heat oven to 325-350°F convection."],
    ["Bake at 180C for 20 minutes.", "Bake at 165C convection for 20 minutes."],
    ["Reduce the heat to 350 F and bake 10 minutes more.", "Reduce the heat to 325 F convection and bake 10 minutes more."],
    ["Bake at 375°F for 30 minutes, until the center reads 200°F.", "Bake at 350°F convection for 30 minutes, until the center reads 200°F."],
    ["Roast at 425°F until the internal temperature is 165°F.", "Roast at 400°F convection until the internal temperature is 165°F."],
  ]) assert.equal(convert(from), to);
});

test("marks what can be tapped, whichever oven it's for", () => {
  const show = (text: string, on: boolean) => ovenPieces(forOven([{ title: "", text }], on)[0].text);
  const text = "Preheat the oven to 375 degrees F (190°C) for 10 minutes. Heat the oil to 350°F.";
  assert.deepEqual(show(text, false), ["Preheat the oven to ", { heat: "375 degrees F (190°C)" }, " for 10 minutes. Heat the oil to 350°F."]);
  assert.deepEqual(show(text, true), ["Preheat the oven to ", { heat: "350 degrees F convection (175°C)" }, " for 10 minutes. Heat the oil to 350°F."]);
  assert.deepEqual(show("Bake at 375 degrees until golden.", false), ["Bake at ", { heat: "375 degrees" }, " until golden."]);
  assert.deepEqual(show("Bake 20 minutes.", true), ["Bake 20 minutes."]);
});

test("leaves every other temperature and number alone", () => {
  for (const text of [
    "Air Fryer: Cook the broccoli at 390°F for 7 to 10 minutes.", "Heat the oil to 350°F.", "Cook to an internal temperature of 165°F.",
    "Lukewarm means about 105°F.", "Bake for 25 to 35 minutes.", "Preheat the oven to 400°F (375°F convection).", "Bake at 180C / 160C fan for 20 minutes.",
    "Boil the syrup to 240°F.", "Put 300 Calories in the oven.", "Bake 100 cookies.",
  ]) assert.equal(convert(text), text);
  assert.equal(usesOven([{ title: "", text: "Boil 9 minutes." }]), false);
});
