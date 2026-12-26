// Adding photos of a recipe's pages, and cutting out the pictures printed on them. It's a module, so its names can't
// clash with app.js, whose draw() it uses.

// The pages are made small to be sent. Larger copies stay in this browser until the recipe is saved, to cut the pictures from.
const KEPT = "pages";
const keptAt = (size) => `/kept-page/${size}`;
const forget = () => { try { caches.delete(KEPT).catch(() => {}); } catch {} };
const keep = async (size, blob) => { try { await (await caches.open(KEPT)).put(keptAt(size), new Response(blob)); } catch {} };
const kept = async (size) => { try { return await (await (await caches.open(KEPT)).match(keptAt(size)))?.blob(); } catch {} };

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

  // The page is sent whole and as four enlarged, overlapping parts. Without those, small fractions are misread. The sizes
  // let six pages fit in what the site accepts, and were checked against a dense, dim page.
  async function prepare(file) {
    const photo = await createImageBitmap(file);
    const { blob, shown } = await draw(photo, 1400, undefined, 330_000);
    const files = [new File([blob], "page.jpg", { type: "image/jpeg" })];
    if (Math.max(photo.width, photo.height) > 1400) {
      const [width, height] = [photo.width * 0.55, photo.height * 0.55];
      for (const y of [0, photo.height - height]) for (const x of [0, photo.width - width]) {
        files.push(new File([(await draw(photo, 1000, { x, y, width, height }, 95_000)).blob], "part.jpg", { type: "image/jpeg" }));
      }
      await keep(blob.size, (await draw(photo, 3000, undefined, 3_000_000)).blob);
    }
    photo.close();
    return { files, shown };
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
      const buttons = document.createElement("div");
      const add = (text, label, act) => {
        const b = Object.assign(document.createElement("button"), { type: "button", className: "plain", textContent: text, onclick: () => { act(); show(); } });
        b.setAttribute("aria-label", label);
        buttons.append(b);
      };
      if (i) add("‹", `Move page ${i + 1} earlier`, () => pages.splice(i - 1, 2, page, pages[i - 1]));
      add("✕", `Remove page ${i + 1}`, () => pages.splice(i, 1));
      item.append(img, name, buttons);
      return item;
    }));
  }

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

// ---------- Cutting out pictures ----------

const section = document.querySelector("[data-cuts]");
const shownPages = [...document.querySelectorAll(".check-photo img")];

if (section) {
  const form = section.closest("form");
  const dialog = document.querySelector(".cutter");
  const cuts = [];
  const sources = [];
  let working = 0;

  // The larger copy is found by the size of the small one, so another recipe's page can't be mistaken for it.
  const source = (page) => sources[page] ??= (async () => {
    const img = shownPages[page];
    const data = img.src.slice(img.src.indexOf(",") + 1);
    const large = await kept((data.length / 4) * 3 - (data.match(/=*$/)[0].length));
    if (large) return createImageBitmap(large);
    await img.decode();
    return createImageBitmap(img);
  })();

  /** Cuts it out and puts it in the form, as if you'd chosen the file. */
  async function cutOut(cut) {
    const buttons = form.querySelectorAll("button:not([type=button])");
    working++;
    for (const b of buttons) b.disabled = true;
    try {
      const photo = await source(cut.page);
      const [top, left, bottom, right] = cut.box.map((n) => n / 1000);
      const { blob, shown } = await draw(photo, 1600, { x: left * photo.width, y: top * photo.height, width: (right - left) * photo.width, height: (bottom - top) * photo.height }, 380_000);
      const files = new DataTransfer();
      files.items.add(new File([blob], "picture.jpg", { type: "image/jpeg" }));
      cut.file.files = files.files;
      cut.element.querySelector("img").src = shown;
    } catch {
      cut.use.value = "";
      name(cut);
    } finally {
      if (!--working) for (const b of buttons) b.disabled = false;
    }
  }

  // One that isn't used isn't sent.
  function name(cut) {
    cut.use.name = cut.use.value ? "page_use" : "";
    cut.file.name = cut.use.value ? "page_photo" : "";
    cut.element.classList.toggle("unused", !cut.use.value);
  }

  function add(page, box, use) {
    const element = section.querySelector("template").content.firstElementChild.cloneNode(true);
    const cut = { page, box, element, use: element.querySelector("select"), file: element.querySelector("input") };
    cut.use.value = cuts.some((c) => c.use.value === use) ? "" : use;
    cut.use.addEventListener("change", () => {
      // Each place holds one picture, so taking it frees the other.
      for (const c of cuts) if (c !== cut && cut.use.value && c.use.value === cut.use.value) { c.use.value = ""; name(c); }
      name(cut);
    });
    for (const b of element.querySelectorAll("[data-adjust]")) b.addEventListener("click", () => adjust(cut));
    cuts.push(cut);
    name(cut);
    section.querySelector(".cut-list").append(element);
    cutOut(cut);
    return cut;
  }

  const box = dialog.querySelector(".cut-box");
  const pageImage = dialog.querySelector(".cut-page img");
  let now; // What's being adjusted: { page, box, done }
  const place = () => {
    const [top, left, bottom, right] = now.box;
    Object.assign(box.style, { top: `${top / 10}%`, left: `${left / 10}%`, width: `${(right - left) / 10}%`, height: `${(bottom - top) / 10}%` });
  };
  const turn = (page) => {
    now.page = page;
    pageImage.src = shownPages[page].src;
    dialog.querySelector("[data-pages]").hidden = shownPages.length < 2;
    dialog.querySelector("[role=status]").textContent = `Page ${page + 1} of ${shownPages.length}`;
    for (const b of dialog.querySelectorAll("[data-turn]")) b.disabled = !shownPages[page + Number(b.dataset.turn)];
  };
  function open(page, at, done) {
    now = { page, box: [...at], done };
    turn(page);
    place();
    dialog.showModal();
  }
  const adjust = (cut) => open(cut.page, cut.box, (page, at) => { Object.assign(cut, { page, box: at }); cutOut(cut); });
  section.querySelector("[data-cut-more]").addEventListener("click", () => open(0, [250, 200, 600, 800], (page, at) => add(page, at, "").use.focus()));

  const SMALLEST = 40;
  const within = (n, from, to) => Math.min(to, Math.max(from, n));
  /** Moves a corner, or without one the whole box, by thousandths of the page. */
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
  let drag;
  box.addEventListener("pointerdown", (e) => {
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, corner: e.target.dataset.corner, box: now.box };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener("pointermove", (e) => {
    if (drag?.id !== e.pointerId) return;
    const page = pageImage.getBoundingClientRect();
    move(drag.corner, drag.box, ((e.clientX - drag.x) / page.width) * 1000, ((e.clientY - drag.y) / page.height) * 1000);
  });
  for (const over of ["pointerup", "pointercancel"]) box.addEventListener(over, () => { drag = undefined; });
  box.addEventListener("keydown", (e) => {
    const by = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (!by) return;
    e.preventDefault();
    move(e.target.dataset.corner, now.box, ...by);
  });
  for (const b of dialog.querySelectorAll("[data-turn]")) b.addEventListener("click", () => turn(now.page + Number(b.dataset.turn)));
  dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
  dialog.querySelector("[data-use]").addEventListener("click", () => { dialog.close(); now.done(now.page, now.box); });

  // Making it a new version of a recipe opens this page again, so the pages and what was found go along.
  for (const other of document.querySelectorAll("[data-carry]")) other.addEventListener("submit", () => {
    if (other.elements.found) return;
    const send = (name, value) => other.append(Object.assign(document.createElement("input"), { type: "hidden", name, value }));
    for (const img of shownPages) send("page", img.src);
    send("found", section.dataset.cuts);
  });
  form.addEventListener("submit", forget);

  section.hidden = false;
  for (const { page, box, step } of JSON.parse(section.dataset.cuts)) {
    if (shownPages[page]) add(page, box, step === null ? "" : step ? String(step - 1) : "keep" in section.dataset ? "" : "main");
  }
}
