import { test } from "node:test";
import assert from "node:assert/strict";
import { timePieces } from "../src/times.ts";

const found = (s: string) => timePieces(s).flatMap((p) => (typeof p === "string" ? [] : [[p.text, p.seconds]]));

test("finds how long a step takes", () => {
  assert.deepEqual(found("Bake for 10 minutes, then rest 30 seconds."), [["10 minutes", 600], ["30 seconds", 30]]);
  assert.deepEqual(found("Simmer 8 to 10 minutes."), [["8 to 10 minutes", 480]]);
  assert.deepEqual(found("Sear 3–4 minutes per side."), [["3–4 minutes", 180]]);
  assert.deepEqual(found("Roast 1 hour and 20 minutes."), [["1 hour and 20 minutes", 4800]]);
  assert.deepEqual(found("Chill 1½ hours, then 1 1/2 hours."), [["1½ hours", 5400], ["1 1/2 hours", 5400]]);
  assert.deepEqual(found("Rest for five minutes, half an hour, or an hour."), [["five minutes", 300], ["half an hour", 1800], ["an hour", 3600]]);
  assert.deepEqual(found("Cook 30 seconds to 1 minute."), [["30 seconds to 1 minute", 30]]);
  assert.deepEqual(found("Set a 15-minute timer."), [["15-minute", 900]]);
  assert.deepEqual(found("Cook 12 min."), [["12 min", 720]]);
});

test("leaves other numbers alone", () => {
  for (const s of ["Stir every 5 minutes.", "Heat to 400°F.", "Add 2 eggs.", "Chill for 3 days.", "Cut into a minuscule dice.", "Use a 9-inch pan."]) assert.deepEqual(found(s), [], s);
});

test("nothing is lost", () => {
  for (const s of ["10 minutes", "Bake 10 minutes.", "", "Rest 2 minutes, turn, 2 minutes."]) assert.equal(timePieces(s).map((p) => (typeof p === "string" ? p : p.text)).join(""), s);
});
