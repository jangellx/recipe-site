// Straightens a photo of a page that was taken at an angle, or that curves into a book's spine. Only arithmetic, on
// pixels as a canvas gives them, so that test/straighten.test.ts can run it too.
//
// A shape is six points, as [x, y] in thousandths of the photo: the corners from the top left, clockwise, then where the
// middle of the top edge and of the bottom edge are. They can lie a little outside the photo.

/** @typedef {{ data: Uint8ClampedArray, width: number, height: number }} Pixels */
/** @typedef {[number, number]} Point */

/** How far outside the photo a point may be, in thousandths. */
export const OUTSIDE = 60;
/** @type {Point[]} */
export const WHOLE = [[0, 0], [1000, 0], [1000, 1000], [0, 1000], [500, 0], [500, 1000]];

const within = (n, from, to) => Math.min(to, Math.max(from, n));

// ---------- Flattening ----------

/** Points along an edge that bends through its middle, evenly spaced by distance. */
function edge(from, middle, to) {
  const pull = [0, 1].map((k) => 2 * middle[k] - (from[k] + to[k]) / 2);
  const at = (t) => [0, 1].map((k) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * pull[k] + t ** 2 * to[k]);
  const points = Array.from({ length: 65 }, (_, i) => at(i / 64));
  const far = [0];
  for (let i = 1; i < 65; i++) far.push(far[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  let i = 1;
  const along = (part) => {
    const goal = part * far[64];
    while (i < 64 && far[i] < goal) i++;
    while (i > 1 && far[i - 1] > goal) i--;
    const by = (goal - far[i - 1]) / (far[i] - far[i - 1] || 1);
    return [0, 1].map((k) => points[i - 1][k] + (points[i][k] - points[i - 1][k]) * by);
  };
  return { length: far[64], along };
}

/** The perspective that takes a square to four corners, or none if they don't make a page. */
function perspective([a, b, c, d]) {
  const [sx, sy] = [a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]];
  const [x1, y1, x2, y2] = [b[0] - c[0], b[1] - c[1], d[0] - c[0], d[1] - c[1]];
  const by = x1 * y2 - x2 * y1;
  const [g, h] = [(sx * y2 - x2 * sy) / by, (x1 * sy - sx * y1) / by];
  return Number.isFinite(g + h) && 1 + g > 0.1 && 1 + h > 0.1 && 1 + g + h > 0.1 ? { g, h } : { g: 0, h: 0 };
}

/** Flattens a shape in a photo into a page. `longest` limits its size. Whatever was outside the photo is white. */
export function flatten(photo, shape, longest = 3000) {
  const points = shape.map(([x, y]) => [(x / 1000) * photo.width, (y / 1000) * photo.height]);
  const [a, b, c, d] = points;
  const top = edge(a, points[4], b);
  const bottom = edge(d, points[5], c);
  const size = [Math.max(top.length, bottom.length), Math.max(Math.hypot(d[0] - a[0], d[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]))];
  const by = Math.min(1, longest / Math.max(...size));
  const [width, height] = size.map((n) => Math.max(1, Math.round(n * by)));
  const { g, h } = perspective(points);
  const { data: from, width: W, height: H } = photo;
  // Each column of the page is a straight line in the photo, even when the page curves.
  const columns = new Float64Array(width * 6);
  for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width;
    const [p, q] = [top.along((u * (1 + g)) / (1 + g * u)), bottom.along((u * (1 + g + h)) / (1 + h + g * u))];
    columns.set([...p, 1 + g * u, ...q, 1 + g * u + h], x * 6);
  }
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0, to = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++, to += 4) {
      const i = x * 6;
      const near = (1 - v) * columns[i + 2];
      const far = v * columns[i + 5];
      const px = (columns[i] * near + columns[i + 3] * far) / (near + far) - 0.5;
      const py = (columns[i + 1] * near + columns[i + 4] * far) / (near + far) - 0.5;
      if (px < -0.5 || py < -0.5 || px > W - 0.5 || py > H - 0.5) continue;
      const left = within(Math.floor(px), 0, W - 2);
      const up = within(Math.floor(py), 0, H - 2);
      const fx = within(px - left, 0, 1);
      const fy = within(py - up, 0, 1);
      const at = (up * W + left) * 4;
      const under = at + W * 4;
      for (let k = 0; k < 3; k++) {
        data[to + k] = (from[at + k] * (1 - fx) + from[at + 4 + k] * fx) * (1 - fy) + (from[under + k] * (1 - fx) + from[under + 4 + k] * fx) * fy;
      }
    }
  }
  return { data, width, height };
}

// ---------- Finding the shape, from the lines of text ----------

/** What's darker than its surroundings, which finds print in any light. */
function findInk({ data, width, height }) {
  const grey = new Float32Array(width * height);
  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0, i = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++, i++) {
      row += grey[i] = (data[i * 4] * 3 + data[i * 4 + 1] * 6 + data[i * 4 + 2]) / 10;
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
    }
  }
  const ink = new Uint8Array(width * height);
  const reach = Math.max(8, Math.round(Math.max(width, height) / 90));
  for (let y = 0, i = 0; y < height; y++) {
    const [y0, y1] = [Math.max(0, y - reach) * (width + 1), Math.min(height, y + reach + 1) * (width + 1)];
    for (let x = 0; x < width; x++, i++) {
      const [x0, x1] = [Math.max(0, x - reach), Math.min(width, x + reach + 1)];
      const mean = (sums[y1 + x1] - sums[y1 + x0] - sums[y0 + x1] + sums[y0 + x0]) / (((y1 - y0) / (width + 1)) * (x1 - x0));
      if (grey[i] < mean * 0.82 - 3) ink[i] = 1;
    }
  }
  return ink;
}

/** How the lines slope in one part of the photo. Text shows it plainly: at the right slope, its rows and gaps are sharpest. */
function slopeAt(xs, ys, count, tall, wide) {
  const middle = wide / 2;
  const bins = new Float32Array(tall + wide + 4);
  const sharpness = (slope) => {
    bins.fill(0);
    for (let i = 0; i < count; i++) {
      const at = ys[i] - (xs[i] - middle) * slope + middle;
      const low = Math.floor(at);
      if (low < 0 || low + 1 >= bins.length) continue;
      bins[low] += low + 1 - at;
      bins[low + 1] += at - low;
    }
    let sum = 0;
    for (let i = 2; i < bins.length; i++) sum += (bins[i] - bins[i - 2]) ** 2;
    return sum;
  };
  const tries = [];
  for (let s = -0.44; s <= 0.441; s += 0.02) tries.push([sharpness(s), s]);
  const usual = tries.map(([n]) => n).sort((a, b) => a - b)[tries.length >> 1];
  let [best, slope] = tries.reduce((a, b) => (b[0] > a[0] ? b : a));
  for (const step of [0.01, 0.005, 0.0025]) for (const s of [slope - step, slope + step]) {
    const n = sharpness(s);
    if (n > best) [best, slope] = [n, s];
  }
  return { slope, clear: best / (usual || 1) };
}

/** Least squares, held slightly towards zero so that a few points can't bend it wildly. */
function solve(rows, answers, weights, hold) {
  const n = rows[0].length;
  const m = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === j ? hold[i] : 0)));
  rows.forEach((row, r) => row.forEach((a, i) => { row.forEach((b, j) => { m[i][j] += weights[r] * a * b; }); m[i][n] += weights[r] * a * answers[r]; }));
  for (let i = 0; i < n; i++) {
    const pivot = m.slice(i).reduce((best, row, j) => (Math.abs(row[i]) > Math.abs(m[best][i]) ? i + j : best), i);
    [m[i], m[pivot]] = [m[pivot], m[i]];
    for (let j = 0; j < n; j++) if (j !== i) { const by = m[j][i] / m[i][i]; for (let k = i; k <= n; k++) m[j][k] -= by * m[i][k]; }
  }
  return m.map((row, i) => row[n] / row[i]);
}

const middleOf = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/** The shape of the page in a photo, or null when there's too little text to be sure, or it's straight already. */
export function findShape(photo) {
  const { width: W, height: H } = photo;
  const ink = findInk(photo);

  // How the lines slope in overlapping parts
  const wide = Math.round(W / 6);
  const tall = Math.round(H / 7);
  const parts = [];
  const xs = new Float32Array(wide * tall);
  const ys = new Float32Array(wide * tall);
  for (let top = 0; top + tall <= H; top += tall >> 1) for (let left = 0; left + wide <= W; left += wide >> 1) {
    let count = 0;
    for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) if (ink[(top + y) * W + left + x]) { xs[count] = x; ys[count++] = y; }
    if (count < wide * tall * 0.01) continue;
    const { slope, clear } = slopeAt(xs, ys, count, tall, wide);
    if (clear > 2.2 && Math.abs(slope) < 0.43) parts.push({ x: (left + wide / 2) / W - 0.5, y: (top + tall / 2) / H - 0.5, slope, weight: Math.min(clear, 6) });
  }
  if (parts.length < 8) return null;

  // One smooth bend that fits them, leaving out those that disagree, such as parts of pictures
  const terms = (x, y) => [1, x, y, x * x, x * y, x * x * y, x * x * x];
  const hold = [0, 0.3, 0.3, 1, 1, 8, 8];
  const rows = parts.map((p) => terms(p.x, p.y));
  const usual = middleOf(parts.map((p) => p.slope));
  let bend = [usual, 0, 0, 0, 0, 0, 0];
  let spread = 0.12;
  let weights = [];
  const slope = (x, y) => terms(within(x / W, 0, 1) - 0.5, within(y / H, 0, 1) - 0.5).reduce((sum, t, i) => sum + t * bend[i], 0);
  for (let i = 0; i < 12; i++) {
    const off = rows.map((row, r) => Math.abs(row.reduce((sum, t, k) => sum + t * bend[k], 0) - parts[r].slope));
    weights = off.map((o, r) => (o < spread ? parts[r].weight * (1 - (o / spread) ** 2) ** 2 : 0));
    if (weights.filter((w) => w > 0).length < 8) return null;
    bend = solve(rows, parts.map((p) => p.slope), weights, hold);
    spread = Math.max(0.025, spread * 0.8);
  }
  const agreeing = parts.filter((_, r) => weights[r] > 0);
  const reach = (k) => Math.max(...agreeing.map((p) => p[k])) - Math.min(...agreeing.map((p) => p[k]));
  if (agreeing.length < parts.length * 0.6 || reach("x") < 0.3 || reach("y") < 0.25) return null;

  /** Follows the lines' slope across the photo, from a height in the middle. */
  const STEP = Math.max(2, Math.round(W / 200));
  const follow = (y, from = 0, to = W) => {
    const line = [];
    let at = y;
    for (let x = W / 2; x > from - STEP; x -= STEP) { line.push([x, at]); at -= STEP * slope(x - STEP / 2, at); }
    line.reverse();
    at = y + STEP * slope(W / 2 + STEP / 2, y);
    for (let x = W / 2 + STEP; x < to + STEP; x += STEP) { line.push([x, at]); at += STEP * slope(x + STEP / 2, at); }
    return line;
  };

  // The sides, from where the lines of text begin and end. Many of those are above each other.
  const ends = { left: [], right: [] };
  const gap = Math.ceil(W / 28 / STEP);
  for (let y = -H * 0.2; y < H * 1.2; y += 3) {
    let blank = 0;
    let last;
    for (const [x, at] of follow(y)) {
      const [px, py] = [Math.round(x), Math.round(at)];
      let dark = false;
      if (px >= 0 && py >= 1 && py < H - 1) for (let k = 0; k < STEP && px + k < W && !dark; k++) dark = Boolean(ink[py * W + px + k] || ink[(py - 1) * W + px + k] || ink[(py + 1) * W + px + k]);
      if (dark) {
        if (blank >= gap) { ends.left.push([x, at]); if (last) ends.right.push(last); }
        blank = 0;
        last = [x, at];
      } else blank++;
    }
    if (last && blank >= gap) ends.right.push(last);
  }
  const sides = [];
  // Lines often end raggedly, so it takes more of them to show where the right side is.
  for (const [points, enough] of [[ends.left, 0.08], [ends.right, 0.2]]) for (let turns = 0; turns < 2; turns++) {
    const free = points.filter(([x, y]) => !sides.some((s) => Math.abs(s.x + (y - H / 2) * s.lean - x) < W / 25));
    let best = { count: 0 };
    for (let lean = -0.4; lean <= 0.4; lean += 0.004) {
      const near = new Map();
      for (const [x, y] of free) { const k = Math.round((x - (y - H / 2) * lean) / STEP); near.set(k, (near.get(k) ?? 0) + 1); }
      for (const [k, n] of near) { const count = n + ((near.get(k - 1) ?? 0) + (near.get(k + 1) ?? 0)) / 2; if (count > best.count) best = { count, x: k * STEP, lean }; }
    }
    if (!best.count) break;
    const on = free.filter(([x, y]) => Math.abs(best.x + (y - H / 2) * best.lean - x) < STEP * 1.6).map(([, y]) => y);
    // Enough of them, over enough of the page, and not far from square to the text
    const square = -slope(best.x, H / 2);
    if (on.length * 3 > H * enough && Math.max(...on) - Math.min(...on) > H * 0.25 && Math.abs(best.lean - square) < 0.2) sides.push({ ...best, count: on.length });
  }
  const square = -slope(W / 2, H / 2);
  const lean = sides.length
    ? solve(sides.map((s) => [1, s.x / W - 0.5]), sides.map((s) => s.lean), sides.map((s) => s.count), [0, 15])
    : [square, 0];
  const leanAt = (x) => lean[0] + lean[1] * (x / W - 0.5);

  // The largest page that still covers the photo, or as near as the points may go
  const out = OUTSIDE / 1000;
  const sideAt = (x) => ({ x, lean: leanAt(x) });
  const xOn = (s, y) => s.x + (y - H / 2) * s.lean;
  let left = W * 0.15;
  while (Math.max(xOn(sideAt(left), 0), xOn(sideAt(left), H)) > 0 && Math.min(xOn(sideAt(left), 0), xOn(sideAt(left), H)) > -W * out) left -= W / 400;
  let right = W * 0.85;
  while (Math.min(xOn(sideAt(right), 0), xOn(sideAt(right), H)) < W && Math.max(xOn(sideAt(right), 0), xOn(sideAt(right), H)) < W * (1 + out)) right += W / 400;
  const [l, r] = [sideAt(left), sideAt(right)];
  const across = (y) => {
    const line = follow(y, -W * out, W * (1 + out)).filter(([x, at]) => x >= xOn(l, at) - STEP && x <= xOn(r, at) + STEP);
    return { line, high: Math.min(...line.map((p) => p[1])), low: Math.max(...line.map((p) => p[1])) };
  };
  let top = across(H * 0.2);
  for (let y = H * 0.2; top.low > 0 && top.high > -H * out; y -= H / 400) top = across(y);
  let bottom = across(H * 0.8);
  for (let y = H * 0.8; bottom.high < H && bottom.low < H * (1 + out); y += H / 400) bottom = across(y);

  /** The bend, of those a shape can have, that's nearest to a line. */
  const middle = (line) => {
    const [a, b] = [line[0], line.at(-1)];
    let best = { off: Infinity };
    for (let part = 0.1; part < 0.91; part += 0.05) {
      const pull = a[0] + (b[0] - a[0]) * part;
      const samples = Array.from({ length: 21 }, (_, i) => {
        const t = i / 20;
        const x = (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * pull + t * t * b[0];
        const k = within(Math.round((x - a[0]) / STEP), 0, line.length - 1);
        return [2 * t * (1 - t), line[k][1] - (1 - t) ** 2 * a[1] - t * t * b[1]];
      });
      const y = samples.reduce((sum, [n, v]) => sum + n * v, 0) / samples.reduce((sum, [n]) => sum + n * n, 0);
      const off = samples.reduce((sum, [n, v]) => sum + (n * y - v) ** 2, 0);
      if (off < best.off) best = { off, at: [(a[0] + b[0]) / 4 + pull / 2, (a[1] + b[1]) / 4 + y / 2] };
    }
    return best.at;
  };
  const shape = [top.line[0], top.line.at(-1), bottom.line.at(-1), bottom.line[0], middle(top.line), middle(bottom.line)]
    .map(([x, y]) => [(x / W) * 1000, (y / H) * 1000].map((n) => within(Math.round(n), -OUTSIDE, 1000 + OUTSIDE)));
  // Hardly any change isn't worth softening the photo for.
  const [a, b, c, d, e, f] = shape;
  const bent = Math.max(Math.abs(e[1] - (a[1] + b[1]) / 2), Math.abs(f[1] - (c[1] + d[1]) / 2));
  const turned = Math.max(Math.abs(a[1] - b[1]), Math.abs(c[1] - d[1]), Math.abs(a[0] - d[0]), Math.abs(b[0] - c[0]));
  return bent < 5 && turned < 12 ? null : shape;
}
