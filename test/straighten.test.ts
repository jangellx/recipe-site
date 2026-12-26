import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: plain JavaScript for the browser
import { around, findEdges } from "../public/edges.js";
// @ts-ignore
import { findShape, flatten, WHOLE } from "../public/straighten.js";

type Pixels = { data: Uint8ClampedArray; width: number; height: number };
type Paint = (x: number, y: number) => number[];
const PAPER = [250, 246, 236];

function paint(width: number, height: number, color: Paint): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) data.set([...color(x, y), 255], i);
  return { data, width, height };
}
/** Rows of words, on a page 750 by 1000 */
const text: Paint = (x, y) => {
  const row = Math.floor((y - 60) / 18);
  const inside = x > 60 && x < 690 - ((row * 37) % 90) && y > 60 && y < 940;
  return inside && (y - 60) % 18 < 8 && (x + row * 13) % 41 > 6 && x % 5 < 3 ? [40, 40, 40] : PAPER;
};
/** How far its rows are from level, by how sharply they stand out */
const sharpness = ({ data, width, height }: Pixels) => {
  const rows = Array.from({ length: height }, (_, y) => { let n = 0; for (let x = 0; x < width; x++) n += data[(y * width + x) * 4]; return n / width; });
  return rows.slice(1).reduce((sum, n, i) => sum + Math.abs(n - rows[i]), 0) / height;
};

test("a page photographed straight, or without text, is left alone", () => {
  assert.equal(findShape(paint(750, 1000, text)), null);
  assert.equal(findShape(paint(750, 1000, () => PAPER)), null);
  assert.equal(findShape(paint(750, 1000, (x, y) => [128 + 100 * Math.sin(x / 50), 128 + 100 * Math.cos((x + y) / 70), 90])), null);
});

test("straightens tilted and curved pages", () => {
  const level = sharpness(paint(750, 1000, text));
  const bends: [string, Paint][] = [
    ["tilted", (x, y) => text(x * 0.9976 + y * 0.0698 - 30, y * 0.9976 - x * 0.0698 + 30)],
    ["curved", (x, y) => text(x, y - 60 * Math.exp(-x / 220))],
  ];
  for (const [name, bend] of bends) {
    const photo = paint(750, 1000, bend);
    const shape = findShape(photo);
    assert.ok(shape, name);
    const flat = flatten(photo, shape);
    assert.ok(sharpness(photo) < level * 0.6, `${name}: the photo isn't level`);
    assert.ok(sharpness(flat) > level * 0.75, `${name}: ${sharpness(flat)} of ${level}`);
  }
});

test("flattening the whole photo changes nothing, and what's outside it is white", () => {
  const photo = paint(80, 100, (x, y) => [x * 3, y * 2, 50]);
  const same = flatten(photo, WHOLE);
  assert.deepEqual([same.width, same.height], [80, 100]);
  assert.ok(same.data.every((n: number, i: number) => Math.abs(n - photo.data[i]) <= 4));
  assert.deepEqual([...flatten(photo, [[-50, 0], [1000, 0], [1000, 1000], [-50, 1000], [475, 0], [475, 1000]]).data.slice(0, 3)], [255, 255, 255]);
});

test("finds a picture's edges from roughly where it is", () => {
  // A picture from 200 to 500 across and 300 to 520 down, with rows of words above and below, and another picture beside it
  const page = paint(750, 1000, (x, y) => {
    if (y >= 300 && y < 520 && x >= 200 && x < 500) return [150 + (x % 40), 90 + (y % 30), 60];
    if (y >= 300 && y < 520 && x >= 530 && x < 700) return [40, 90, 110];
    return y > 280 && y < 540 ? PAPER : text(x, y);
  });
  for (const off of [[0, 0, 0, 0], [12, -12, -12, 12], [-12, 12, 12, -12], [15, 15, -15, -15]]) {
    const box = [300, 200, 520, 500].map((n, i) => n + off[i]);
    const edges = findEdges(page, box, [20, 20]);
    [300, 200, 520, 500].forEach((n, i) => assert.ok(Math.abs(edges[i] - n) <= 3, `${edges} from ${box}`));
  }
});

test("leaves room around a picture whose edges can't be told", () => {
  const box = [300, 200, 520, 500];
  const edges = findEdges(paint(750, 1000, (x, y) => [120 + 60 * Math.sin(x / 30 + y / 45), 120, 100]), box, [20, 20]);
  assert.ok(edges[0] < 300 && edges[1] < 200 && edges[2] > 520 && edges[3] > 500);
  assert.deepEqual(around([0, 0, 1000, 1000]), [0, 0, 1000, 1000]);
});
