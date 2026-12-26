// Finds the edges of a picture printed on a page, starting from roughly where the model said it is. Only arithmetic,
// so that test/straighten.test.ts can run it too.

const BLOCKS = 24;
const CLOSE = 8; // How far apart two colors are, of 255, when they look the same

/** How far inside the model's box an edge may be, in thousandths of the page. Further in, it's something in the picture. */
export const INSIDE = 20;
/** How far around the model's box to look, in the same units */
export const around = ([top, left, bottom, right]) => {
  const [y, x] = [(bottom - top) * 0.08 + 35, (right - left) * 0.08 + 35];
  return [Math.max(0, top - y), Math.max(0, left - x), Math.min(1000, bottom + y), Math.min(1000, right + x)];
};

/** Average colors along each line across a part of the photo, and whether each is plain: rows, or columns if `down` is false. */
function colors({ data, width }, down, from, to, start, end) {
  return Array.from({ length: to - from }, (_, n) => {
    const line = new Float32Array(BLOCKS * 3);
    let plain = 0;
    for (let b = 0; b < BLOCKS; b++) {
      const [first, last] = [b, b + 1].map((k) => Math.round(start + ((end - start) * k) / BLOCKS));
      let [low, high] = [255, 0];
      for (let i = first; i < last; i++) {
        const at = (down ? (from + n) * width + i : i * width + from + n) * 4;
        for (let k = 0; k < 3; k++) line[b * 3 + k] += data[at + k] / (last - first);
        low = Math.min(low, data[at + 1]);
        high = Math.max(high, data[at + 1]);
      }
      if (high - low < 30) plain++;
    }
    return { line, plain: plain / BLOCKS };
  });
}
/** How much of two lines looks the same */
function alike({ line: a }, { line: b }) {
  let same = 0;
  for (let i = 0; i < BLOCKS * 3; i += 3) if (Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]) < CLOSE) same++;
  return same / BLOCKS;
}

/** The places, going inwards, where something plain ends and doesn't come back, with its color. Text ends again, so it's passed over. */
function places(lines, last) {
  const STEP = 3; // The page may still lean slightly, so the change isn't within one line
  const found = [];
  for (let i = 1; i < last; i++) {
    const paper = lines[i];
    if (paper.plain < 0.85 || alike(paper, lines[i + STEP]) > 0.15 || alike(paper, lines[i - 1]) < 0.7) continue;
    let back = false;
    for (let j = i + STEP; j < lines.length && !back; j++) back = alike(paper, lines[j]) > 0.6;
    if (back) continue;
    const color = [0, 1, 2].map((k) => middleOf(Array.from({ length: BLOCKS }, (_, b) => paper.line[b * 3 + k])));
    found.push({ at: i + STEP, color, light: color[0] + color[1] + color[2] });
  }
  return found;
}
const middleOf = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/** Whether a color is the page's paper. In shadow it's darker, but its tint is the same. */
const isPaper = (c, paper) => c.light > paper.light * 0.6 &&
  c.color.every((n, k) => Math.abs(n / c.light - paper.color[k] / paper.light) < (c.light > paper.light * 0.94 ? 0.012 : 0.008));

/**
 * The picture's edges, in the same pixels as `box`, which is [top, left, bottom, right], and `inside`, which is INSIDE
 * down and across. A side that can't be told is left a little outside the box: too much is easier to put right than too little.
 */
export function findEdges(photo, box, inside) {
  const [top, left, bottom, right] = box.map(Math.round);
  const { width, height } = photo;
  const tall = bottom - top;
  const wide = right - left;
  if (tall < 40 || wide < 40) return box;
  // Halfway in is surely picture, and so is most of what's along the middle of each side.
  const [y0, y1, x0, x1] = [top + tall * 0.12, bottom - tall * 0.12, left + wide * 0.12, right - wide * 0.12];
  const side = (down, to, edge, start, end, otherWay) => {
    const lines = otherWay ? colors(photo, down, to, down ? height : width, start, end).reverse() : colors(photo, down, 0, to, start, end);
    return places(lines, Math.min(lines.length - 4, edge + inside[down ? 0 : 1]));
  };
  const [middle, across] = [Math.round((top + bottom) / 2), Math.round((left + right) / 2)];
  const sides = [
    side(true, middle, top, x0, x1, false), side(false, across, left, y0, y1, false),
    side(true, middle, height - bottom, x0, x1, true), side(false, across, width - right, y0, y1, true),
  ];
  // The lightest is the paper. Anything else plain is part of a picture, or a tinted box.
  // Pure white may be only what straightening added at the page's corners.
  const all = sides.flat();
  const real = all.filter((c) => c.light < 760);
  const paper = (real.length ? real : all).reduce((a, b) => (b.light > a.light ? b : a), { light: 0, color: [0, 0, 0] });
  const found = sides.map((side) => side.find((c) => isPaper(c, paper))?.at ?? -1);
  const spare = [tall * 0.03 + 3, wide * 0.03 + 3];
  return [
    found[0] < 0 ? Math.max(0, top - spare[0]) : found[0], found[1] < 0 ? Math.max(0, left - spare[1]) : found[1],
    found[2] < 0 ? Math.min(height, bottom + spare[0]) : height - found[2], found[3] < 0 ? Math.min(width, right + spare[1]) : width - found[3],
  ];
}
