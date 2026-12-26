// Adding photos of a recipe's pages, straightening them, cutting out the pictures printed on them, and cropping any photo
// of yours. It's a module, so its names can't clash with app.js, whose draw() it uses.
import { around, findEdges, INSIDE } from "./edges.js";
import { findShape, flatten, OUTSIDE, WHOLE } from "./straighten.js";

// The pages are made small to be sent. Larger copies stay in this browser until the recipe is saved, to cut the pictures from.
const KEPT = "pages";
const keptAt = (size) => `/kept-page/${size}`;
const forget = () => { try { caches.delete(KEPT).catch(() => {}); } catch {} };
const keep = async (size, blob) => { try { await (await caches.open(KEPT)).put(keptAt(size), new Response(blob)); } catch {} };
const kept = async (size) => { try { return await (await (await caches.open(KEPT)).match(keptAt(size)))?.blob(); } catch {} };

const within = (n, from, to) => Math.min(to, Math.max(from, n));
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** A photo's pixels, or those of one part, no more than `longest` across */
function pixels(photo, longest, from = { x: 0, y: 0, width: photo.width, height: photo.height }) {
  const by = Math.min(1, longest / Math.max(from.width, from.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(from.width * by), height: Math.round(from.height * by) });
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(photo, from.x, from.y, from.width, from.height, 0, 0, canvas.width, canvas.height);
  return pen.getImageData(0, 0, canvas.width, canvas.height);
}

function put(input, blob) {
  const files = new DataTransfer();
  if (blob) files.items.add(new File([blob], "picture.jpg", { type: blob.type }));
  input.files = files.files;
}

/** Dragging with a finger or the mouse. `start` gives what's being moved, and `move` how far it's gone, in thousandths. */
function draggable(element, frame, start, move) {
  let drag;
  element.addEventListener("pointerdown", (e) => {
    const what = !drag && start(e);
    if (!what) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, what };
    element.setPointerCapture(e.pointerId);
  });
  element.addEventListener("pointermove", (e) => {
    if (drag?.id !== e.pointerId) return;
    const { width, height } = frame.getBoundingClientRect();
    move(drag.what, ((e.clientX - drag.x) / width) * 1000, ((e.clientY - drag.y) / height) * 1000);
  });
  for (const over of ["pointerup", "pointercancel"]) element.addEventListener(over, () => { drag = undefined; });
}

// ---------- Choosing the pages ----------

const input = document.querySelector("[data-pages][type=file]");
if (input) {
  forget();
  const list = document.querySelector(".page-list");
  const button = input.form.querySelector("[data-busy]");
  const most = Number(input.dataset.pages);
  const pages = [];
  // The input's own words would count the enlarged parts as files, so a button stands in for it.
  const pick = Object.assign(document.createElement("button"), { type: "button", className: "plain", onclick: () => input.click() });
  input.hidden = true;
  list.after(pick);

  /** Flattens the page, by the shape you gave it or else the one its text shows. */
  async function straighten(file, shape) {
    const photo = await createImageBitmap(file);
    // Failing to tell only leaves the photo as it was taken.
    if (shape === undefined) try { shape = findShape(pixels(photo, 1400)); } catch { shape = null; }
    if (!shape) return { photo, shape };
    const { data, width, height } = flatten(pixels(photo, 3000), shape);
    photo.close();
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    canvas.getContext("2d").putImageData(new ImageData(data, width, height), 0, 0);
    return { photo: canvas, shape };
  }

  // The page is sent whole and as four enlarged, overlapping parts. Without those, small fractions are misread. The sizes
  // let six pages fit in what the site accepts, and were checked against a dense, dim page.
  async function prepare(file, wanted) {
    const { photo, shape } = await straighten(file, wanted);
    const { blob, shown } = await draw(photo, 1400, undefined, 330_000);
    const files = [new File([blob], "page.jpg", { type: "image/jpeg" })];
    if (Math.max(photo.width, photo.height) > 1400) {
      const [width, height] = [photo.width * 0.55, photo.height * 0.55];
      for (const y of [0, photo.height - height]) for (const x of [0, photo.width - width]) {
        files.push(new File([(await draw(photo, 1000, { x, y, width, height }, 95_000)).blob], "part.jpg", { type: "image/jpeg" }));
      }
      await keep(blob.size, (await draw(photo, 3000, undefined, 3_000_000)).blob);
    }
    photo.close?.();
    return { file, shape, files, shown };
  }

  function show() {
    const files = new DataTransfer();
    for (const p of pages) for (const f of p.files) files.items.add(f);
    input.files = files.files;
    list.hidden = button.hidden = !pages.length;
    pick.hidden = pages.length >= most;
    pick.textContent = pages.length ? "Add Another Page" : "Choose Photos";
    list.replaceChildren(...pages.map((page, i) => {
      const item = document.createElement("li");
      const img = Object.assign(new Image(), { src: page.shown, alt: "" });
      const name = Object.assign(document.createElement("span"), { textContent: `Page ${i + 1}` });
      name.append(Object.assign(document.createElement("small"), { textContent: page.shape ? "Straightened" : "As taken" }));
      const bend = Object.assign(document.createElement("button"), { type: "button", className: "plain bend", textContent: page.shape ? "Adjust" : "Straighten", onclick: () => adjustBend(page) });
      bend.setAttribute("aria-label", page.shape ? `Page ${i + 1} was straightened. Change it.` : `Straighten page ${i + 1}`);
      const buttons = document.createElement("div");
      const add = (text, label, act) => {
        const b = Object.assign(document.createElement("button"), { type: "button", className: "plain", textContent: text, onclick: () => { act(); show(); } });
        b.setAttribute("aria-label", label);
        buttons.append(b);
      };
      if (i) add("‹", `Move page ${i + 1} earlier`, () => pages.splice(i - 1, 2, page, pages[i - 1]));
      add("✕", `Remove page ${i + 1}`, () => pages.splice(i, 1));
      item.append(img, name, buttons, bend);
      return item;
    }));
  }

  // Putting a page's outline where it is in the photo
  const dialog = document.querySelector("[data-straightener]");
  const view = dialog.querySelector("img");
  const points = [...dialog.querySelectorAll("[data-point]")];
  let bending; // { page, shape }
  /** The page's edges, and some lines across it to compare with its text */
  function outline() {
    const [a, b, c, d, top, bottom] = bending.shape;
    const mix = (p, q, by) => p.map((n, k) => n + (q[k] - n) * by);
    const lines = [0, 0.25, 0.5, 0.75, 1].map((by) => {
      const [from, middle, to] = [mix(a, d, by), mix(top, bottom, by), mix(b, c, by)];
      return `M${from} Q${middle.map((n, k) => 2 * n - (from[k] + to[k]) / 2)} ${to}`;
    });
    for (const path of dialog.querySelectorAll("path")) path.setAttribute("d", `${lines.join(" ")} M${a} L${d} M${b} L${c}`);
    points.forEach((p, n) => Object.assign(p.style, { left: `${bending.shape[n][0] / 10}%`, top: `${bending.shape[n][1] / 10}%` }));
  }
  function movePoint(n, start, x, y) {
    const shape = start.map((p) => [...p]);
    const shift = (k, by) => { shape[k] = [x, y].map((d, i) => within(start[k][i] + d * by, -OUTSIDE, 1000 + OUTSIDE)); };
    shift(n, 1);
    // An edge keeps its bend when one of its corners moves.
    if (n < 4) shift(n < 2 ? 4 : 5, 0.5);
    bending.shape = shape;
    outline();
  }
  for (const [n, point] of points.entries()) {
    draggable(point, view, () => bending.shape, (start, x, y) => movePoint(n, start, x, y));
    point.addEventListener("keydown", (e) => {
      if (!ARROWS[e.key]) return;
      e.preventDefault();
      movePoint(n, bending.shape, ...ARROWS[e.key].map((d) => d * 5));
    });
  }
  async function adjustBend(page) {
    const photo = await createImageBitmap(page.file);
    view.src = (await draw(photo, 1400)).shown;
    photo.close();
    bending = { page, shape: page.shape ?? WHOLE };
    outline();
    dialog.showModal();
  }
  async function bendTo(shape) {
    dialog.close();
    button.disabled = pick.disabled = true;
    pick.textContent = "Straightening…";
    try { Object.assign(bending.page, await prepare(bending.page.file, shape)); } catch { alert("That page couldn’t be straightened."); }
    button.disabled = pick.disabled = false;
    show();
  }
  dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
  dialog.querySelector("[data-reset]").addEventListener("click", () => bendTo(null));
  dialog.querySelector("[data-use]").addEventListener("click", () => bendTo(String(bending.shape) === String(WHOLE) ? null : bending.shape));

  // A camera gives one photo at a time, so each choice adds to the pages there already.
  input.addEventListener("change", async () => {
    const chosen = [...input.files];
    button.disabled = pick.disabled = true;
    pick.textContent = "Adding…";
    let wrong = "";
    for (const file of chosen) {
      if (pages.length >= most) { wrong = `Only ${most} photos can be read at once. The rest were left out.`; break; }
      try { pages.push(await prepare(file)); } catch { wrong = "This browser can’t read one of those photos. Try a JPEG or PNG."; }
    }
    button.disabled = pick.disabled = false;
    show();
    if (wrong) alert(wrong);
  });
  show();
}

// ---------- Choosing part of a photo ----------

const cutter = document.querySelector("[data-cutter]");
let openCutter;
if (cutter) {
  const box = cutter.querySelector(".cut-box");
  const image = cutter.querySelector(".cut-page img");
  let now; // { photos, page, box, done }
  const place = () => {
    const [top, left, bottom, right] = now.box;
    Object.assign(box.style, { top: `${top / 10}%`, left: `${left / 10}%`, width: `${(right - left) / 10}%`, height: `${(bottom - top) / 10}%` });
  };
  const turn = (page) => {
    now.page = page;
    image.src = now.photos[page];
    cutter.querySelector("[data-pages]").hidden = now.photos.length < 2;
    cutter.querySelector("[role=status]").textContent = `Page ${page + 1} of ${now.photos.length}`;
    for (const b of cutter.querySelectorAll("[data-turn]")) b.disabled = !now.photos[page + Number(b.dataset.turn)];
  };
  /** Shows one of some photos with a box on it. `done` gets which one it's on, and where. */
  openCutter = (photos, page, at, done) => {
    now = { photos, page, box: [...at], done };
    turn(page);
    place();
    cutter.showModal();
  };

  const SMALLEST = 40;
  /** Moves a corner, or without one the whole box, by thousandths of the photo. */
  function move(corner, start, x, y) {
    let [top, left, bottom, right] = start;
    if (!corner) {
      x = within(x, -left, 1000 - right);
      y = within(y, -top, 1000 - bottom);
      now.box = [top + y, left + x, bottom + y, right + x];
    } else {
      if (corner.startsWith("top")) top = within(top + y, 0, bottom - SMALLEST); else bottom = within(bottom + y, top + SMALLEST, 1000);
      if (corner.endsWith("left")) left = within(left + x, 0, right - SMALLEST); else right = within(right + x, left + SMALLEST, 1000);
      now.box = [top, left, bottom, right];
    }
    place();
  }
  draggable(box, image, (e) => ({ corner: e.target.dataset.corner, box: now.box }), (from, x, y) => move(from.corner, from.box, x, y));
  box.addEventListener("keydown", (e) => {
    if (!ARROWS[e.key]) return;
    e.preventDefault();
    move(e.target.dataset.corner, now.box, ...ARROWS[e.key].map((d) => d * 10));
  });
  for (const b of cutter.querySelectorAll("[data-turn]")) b.addEventListener("click", () => turn(now.page + Number(b.dataset.turn)));
  cutter.querySelector("[data-cancel]").addEventListener("click", () => cutter.close());
  cutter.querySelector("[data-use]").addEventListener("click", () => { cutter.close(); now.done(now.page, now.box); });
}

const EVERYTHING = [0, 0, 1000, 1000];
const isAll = (box) => box.every((n, k) => Math.abs(n - EVERYTHING[k]) < 1);
/** A box, in thousandths of a photo, as draw() wants it */
const partOf = (photo, [top, left, bottom, right]) => ({
  x: (left / 1000) * photo.width, y: (top / 1000) * photo.height, width: ((right - left) / 1000) * photo.width, height: ((bottom - top) / 1000) * photo.height,
});
const cut = (photo, box, longest = 1600) => draw(photo, longest, partOf(photo, box), 380_000);

// Nothing can be saved while a picture is still being cut.
const edit = cutter && document.querySelector("form.edit");
let working = 0;
async function busy(work) {
  const buttons = edit.querySelectorAll("button:not([type=button])");
  working++;
  for (const b of buttons) b.disabled = true;
  try { return await work(); } finally { if (!--working) for (const b of buttons) b.disabled = false; }
}

// What a photo was cropped from is sent too, so the crop can be widened later. It's what's left out when it all gets too large.
const MOST = 4_600_000;
edit?.addEventListener("submit", () => {
  const files = [...edit.querySelectorAll("[type=file]")].filter((i) => i.name && i.files.length);
  let size = files.reduce((sum, i) => sum + i.files[0].size, 0);
  for (const i of files.reverse()) if (size > MOST && "whole" in i.dataset) { size -= i.files[0].size; put(i); }
});

// ---------- Cropping a photo of your own ----------

for (const button of edit?.querySelectorAll("[data-crop]") ?? []) {
  const holder = button.closest(".photo");
  const input = holder.querySelector("[data-photo]");
  const extra = (type, name) => Object.assign(document.createElement("input"), { type, name: `${input.name}_${name}`, hidden: true });
  const whole = extra("file", "whole");
  const edges = extra("hidden", "crop");
  whole.dataset.whole = "";
  holder.append(whole, edges);
  let chosen; // { photo, blob, box }: what it's cropped from, if there's a saved copy of that, and where
  const address = button.dataset.crop && `${holder.querySelector("img").src}/whole`;
  button.hidden = !address;

  // This runs before app.js makes the file smaller.
  input.addEventListener("change", () => {
    put(whole);
    edges.value = "";
    const file = input.files[0];
    chosen = file && { file, box: EVERYTHING };
    button.hidden = !file;
  });
  async function load() {
    if (chosen?.photo) return chosen;
    if (chosen) return Object.assign(chosen, { photo: await createImageBitmap(chosen.file) });
    const saved = await fetch(address);
    if (!saved.ok) throw new Error("No photo");
    const photo = Object.assign(new Image(), { src: address });
    await photo.decode();
    const blob = await saved.blob();
    return chosen = { photo, blob: blob.type === "image/jpeg" ? blob : undefined, box: JSON.parse(saved.headers.get("X-Crop") || "null") ?? EVERYTHING };
  }
  button.addEventListener("click", async () => {
    try {
      const from = await load();
      openCutter([(await draw(from.photo, 1400)).shown], 0, from.box, (_, box) => busy(async () => {
        const { blob, shown } = await cut(from.photo, box, input.name === "photo" ? 1600 : 1200);
        from.box = box.map(Math.round);
        put(input, blob);
        if (!isAll(box)) from.blob ??= (await draw(from.photo, 2000)).blob;
        put(whole, isAll(box) ? undefined : from.blob);
        edges.value = isAll(box) ? "" : JSON.stringify(from.box);
        Object.assign(holder.querySelector("img"), { src: shown, hidden: false });
        const remove = holder.querySelector("[type=checkbox]");
        if (remove) remove.checked = false;
      }));
    } catch {
      alert("This photo can’t be cropped here.");
    }
  });
}

// ---------- Cutting out pictures ----------

const section = document.querySelector("[data-cuts]");
const shownPages = [...document.querySelectorAll(".check-photo img")];

if (section) {
  const cuts = [];
  const sources = [];

  // The larger copy is found by the size of the small one, so another recipe's page can't be mistaken for it.
  const source = (page) => sources[page] ??= (async () => {
    const img = shownPages[page];
    const data = img.src.slice(img.src.indexOf(",") + 1);
    const large = await kept((data.length / 4) * 3 - (data.match(/=*$/)[0].length));
    if (large) return createImageBitmap(large);
    await img.decode();
    return createImageBitmap(img);
  })();

  /** The model's places are only near enough, so this looks for the picture's real edges there. */
  function trim(photo, box) {
    const area = around(box);
    const part = pixels(photo, 700, partOf(photo, area));
    const [y, x] = [(area[2] - area[0]) / part.height, (area[3] - area[1]) / part.width];
    const inside = [(box[0] - area[0]) / y, (box[1] - area[1]) / x, (box[2] - area[0]) / y, (box[3] - area[1]) / x];
    const [top, left, bottom, right] = findEdges(part, inside, [INSIDE / y, INSIDE / x]);
    return [area[0] + top * y, area[1] + left * x, area[0] + bottom * y, area[1] + right * x];
  }

  /** Cuts it out and puts it in the form, as if you'd chosen the file. */
  const cutOut = (one) => busy(async () => {
    try {
      const photo = await source(one.page);
      if (one.rough) one.box = trim(photo, one.box);
      one.rough = false;
      const { blob, shown } = await cut(photo, one.box);
      put(one.file, blob);
      one.element.querySelector("img").src = shown;
      // Some of the page around it, for changing the crop later. The page itself isn't kept.
      const [top, left, bottom, right] = one.box;
      const [y, x] = [(bottom - top) * 0.15, (right - left) * 0.15].map((n) => Math.max(40, n));
      const area = [top - y, left - x, bottom + y, right + x].map((n) => within(n, 0, 1000));
      const [tall, wide] = [area[2] - area[0], area[3] - area[1]];
      const crop = [(top - area[0]) / tall, (left - area[1]) / wide, (bottom - area[0]) / tall, (right - area[1]) / wide].map((n) => Math.round(n * 1000));
      put(one.whole, isAll(crop) ? undefined : (await draw(photo, 2000, partOf(photo, area), 450_000)).blob);
      one.edges.value = JSON.stringify(crop);
    } catch {
      one.use.value = "";
      name(one);
    }
  });

  // One that isn't used isn't sent. The rest have to stay in step with each other, so each sends all four.
  function name(one) {
    for (const [part, as] of [["use", "page_use"], ["file", "page_photo"], ["whole", "page_whole"], ["edges", "page_crop"]]) one[part].name = one.use.value ? as : "";
    one.element.classList.toggle("unused", !one.use.value);
  }

  function add(page, box, use, rough) {
    const element = section.querySelector("template").content.firstElementChild.cloneNode(true);
    const [select, file, whole, edges] = ["select", "[data-cut]", "[data-whole]", "[data-edges]"].map((s) => element.querySelector(s));
    const one = { page, box, rough, element, use: select, file, whole, edges };
    one.use.value = cuts.some((c) => c.use.value === use) ? "" : use;
    one.use.addEventListener("change", () => {
      // Each place holds one picture, so taking it frees the other.
      for (const c of cuts) if (c !== one && one.use.value && c.use.value === one.use.value) { c.use.value = ""; name(c); }
      name(one);
    });
    for (const b of element.querySelectorAll("[data-adjust]")) b.addEventListener("click", () => adjust(one));
    cuts.push(one);
    name(one);
    section.querySelector(".cut-list").append(element);
    cutOut(one);
    return one;
  }

  const photos = shownPages.map((img) => img.src);
  const adjust = (one) => openCutter(photos, one.page, one.box, (page, box) => { Object.assign(one, { page, box }); cutOut(one); });
  section.querySelector("[data-cut-more]").addEventListener("click", () => openCutter(photos, 0, [250, 200, 600, 800], (page, box) => add(page, box, "").use.focus()));

  // Making it a new version of a recipe opens this page again, so the pages and what was found go along.
  for (const other of document.querySelectorAll("[data-carry]")) other.addEventListener("submit", () => {
    if (other.elements.found) return;
    const send = (name, value) => other.append(Object.assign(document.createElement("input"), { type: "hidden", name, value }));
    for (const img of shownPages) send("page", img.src);
    send("found", section.dataset.cuts);
  });
  edit.addEventListener("submit", forget);

  section.hidden = false;
  for (const { page, box, step } of JSON.parse(section.dataset.cuts)) {
    if (shownPages[page]) add(page, box, step === null ? "" : step ? String(step - 1) : "keep" in section.dataset ? "" : "main", true);
  }
}
