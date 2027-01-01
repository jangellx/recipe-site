// The Cook page: remembers your place and what you've checked, and runs its timers. It's a module, so its names can't clash with app.js.
const slides = document.querySelector(".slides");
let all = [...slides.children];
let page = location.pathname + location.search;
const read = (key, otherwise) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? otherwise; } catch { return otherwise; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
};

// ---------- Your place, and the checklist ----------

// Kept for one round of cooking. After that the recipe starts fresh.
const KEEP = 12 * 3600_000;
for (const key of Object.keys(localStorage)) if (key.startsWith("cook:") && !(read(key, {}).at > Date.now() - KEEP)) localStorage.removeItem(key);
const placeIn = (page) => ({ slide: 0, have: [], ...read(`cook:${page}`, {}) });
let place = placeIn(page);
const remember = () => {
  write(`cook:${page}`, { ...place, at: Date.now() });
  touch();
};

const goTo = (n, smooth = true) => {
  const to = Math.max(0, Math.min(all.length - 1, n));
  slides.scrollTo({ left: to * slides.clientWidth, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
};
// The first page is all photo; the bar comes with the steps.
const showBar = () => document.body.classList.toggle("stepping", place.slide > 0);
goTo(place.slide, false);
showBar();
// Turning the device changes how wide a slide is.
let width = slides.clientWidth;
addEventListener("resize", () => {
  if (slides.clientWidth === width) return;
  width = slides.clientWidth;
  goTo(place.slide, false);
  all.forEach(peek);
});
slides.addEventListener("scroll", () => {
  if (slides.clientWidth !== width) return;
  const now = Math.round(slides.scrollLeft / width);
  if (now === place.slide) return;
  place.slide = now;
  showBar();
  remember();
}, { passive: true });
document.addEventListener("click", (e) => {
  const by = e.target.closest("[data-go]");
  if (!by) return;
  e.preventDefault(); // Start Cooking is a link, for when there's no script
  if (ingredients.contains(by)) ingredients.hidePopover();
  goTo(place.slide + Number(by.dataset.go));
});
document.addEventListener("keydown", (e) => {
  if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || picking() || e.target.matches("[type=search]")) return;
  e.preventDefault();
  goTo(place.slide + (e.key === "ArrowRight" ? 1 : -1));
});

const showChecks = () => { for (const b of document.querySelectorAll("[data-check]")) b.checked = place.have.includes(b.dataset.check); };
showChecks();
document.addEventListener("change", (e) => {
  const name = e.target.dataset.check;
  if (name === undefined) return;
  place.have = place.have.filter((h) => h !== name);
  if (e.target.checked) place.have.push(name);
  showChecks();
  remember();
});

// ---------- Step photos ----------

// Tapped, a photo fills the screen. Its button moves them all above their steps, or back beside them, on this device.
const viewer = document.querySelector("#viewer");
const PEEK = 5.5; // How much of a step shows under a tall photo, in rems. Pulling down shows the rest of the photo.
function peek(slide) {
  const text = slide.querySelector(".with-photo :is(p, .jobs)");
  if (!text || !document.body.classList.contains("photo-top")) return;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  slide.scrollTop = 0;
  slide.scrollTop = text.getBoundingClientRect().top - slide.getBoundingClientRect().bottom + PEEK * rem;
}
function placePhotos(top) {
  document.body.classList.toggle("photo-top", top);
  for (const b of document.querySelectorAll("[data-move]")) b.setAttribute("aria-pressed", String(top));
  for (const slide of all) top ? peek(slide) : (slide.scrollTop = 0);
}
placePhotos(read("photos-on-top", false));
// Loading doesn't bubble, so this listens on the way down.
slides.addEventListener("load", (e) => { if (e.target.matches(".step-photo img")) peek(e.target.closest(".slide")); }, true);
document.addEventListener("click", (e) => {
  const photo = e.target.closest("[data-enlarge]");
  if (photo) {
    e.preventDefault();
    viewer.querySelector("img").src = photo.href;
    viewer.showPopover();
  } else if (e.target.closest("[data-move]")) {
    const top = !document.body.classList.contains("photo-top");
    write("photos-on-top", top);
    placePhotos(top);
  } else if (viewer.contains(e.target)) viewer.hidePopover();
});

// ---------- Several recipes at once ----------

// Each has a tab down the side, in its own color, once there's more than one. They're changed without leaving the page,
// since a new page would be silent until it's tapped, and would close full screen.
const tabBar = document.querySelector("[data-tabs]");
const picker = document.querySelector("#another");
const ingredients = document.querySelector("#ingredients");
const TINTS = 6; // How many colors there are in public/cook.css
const path = (page) => page.split("?")[0]; // A recipe has one tab, whatever its size
// A tab closes by itself after twice its recipe's time, counted from when you last used it or its last timer ended. Short
// recipes get longer, since dinner can wait, and one that doesn't say gets 4 hours. The recipe on the page always stays.
const HOUR = 3600_000;
const lasts = ({ minutes }) => (minutes ? Math.min(KEEP, Math.max(2 * HOUR, minutes * 2 * 60_000)) : 4 * HOUR);
const current = (t) => path(t.page) === path(page)
  || Math.max(t.used, ...timers.filter((o) => path(o.page) === path(t.page)).map((o) => o.end)) > Date.now() - lasts(t);
const openTabs = () => {
  const { at = 0, tabs = [] } = read("cooking", {});
  return tabs.map((t) => ({ used: at, ...t })).filter(current);
};
let tabs = [];
const tabOf = (page) => tabs.find((t) => path(t.page) === path(page));
const saveTabs = () => write("cooking", { tabs, at: Date.now() });
/** Notes that the recipe on the page is in use. */
function touch() {
  const mine = tabOf(page);
  if (!mine) return;
  mine.used = Date.now();
  saveTabs();
}
function closeOld() {
  if (tabs.every(current)) return;
  for (const t of tabs) if (!current(t)) parked.delete(t.page);
  tabs = tabs.filter(current);
  saveTabs();
  showTabs();
}

/** Adds the recipe on the page to the tabs, unless it's there. */
function join() {
  tabs = openTabs();
  const mine = tabOf(page);
  const now = { page, minutes: Number(slides.dataset.minutes) || 0, used: Date.now() };
  if (mine) Object.assign(mine, now);
  else {
    // A closed tab's color isn't used again while a timer has it.
    const used = [...tabs, ...timers].map((t) => t.tint);
    const free = [...Array(TINTS).keys()].find((n) => !used.includes(n));
    tabs.push({ ...now, title: document.title, tint: free ?? tabs.length % TINTS });
  }
  saveTabs();
}
const tinted = (el, tint) => {
  const was = [...el.classList].find((c) => c.startsWith("tint-"));
  const now = tint === undefined ? undefined : `tint-${tint}`;
  if (was === now) return;
  if (was) el.classList.remove(was);
  if (now) el.classList.add(now);
};
function showTabs() {
  document.body.classList.toggle("several", tabs.length > 1);
  for (const b of tabBar.querySelectorAll("[data-tab]")) b.remove();
  tabBar.querySelector("[data-dismiss]").after(...tabs.map((t) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.dataset.tab = t.page;
    tab.title = t.title;
    if (t.page === page) tab.setAttribute("aria-current", "true");
    tab.append(document.createElement("span"));
    tab.firstChild.textContent = t.title;
    tinted(tab, t.tint);
    return tab;
  }));
  tabBar.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  tinted(slides, tabOf(page)?.tint);
  // They take some of the width.
  if (slides.clientWidth === width) return;
  width = slides.clientWidth;
  goTo(place.slide, false);
}

// The recipes behind the other tabs, as they were left.
const parked = new Map();
async function load(to) {
  const res = await fetch(to);
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  if (!res.ok) throw new Error(res.status);
  return readPage(doc);
}
function readPage(doc) {
  const from = doc.querySelector(".slides");
  if (!from) throw new Error("Not a recipe");
  return { fresh: true, title: doc.title, cook: from.dataset.cook, minutes: from.dataset.minutes ?? "", slides: [...from.children], list: [...doc.querySelector("#ingredients").children] };
}
let turn = 0; // Only the last tab tapped opens, however long each takes
async function change(to) {
  const mine = ++turn;
  if (to === page) return true;
  let next;
  try {
    next = parked.get(to) ?? await load(to);
  } catch {
    if (mine === turn) alert("Couldn’t open that recipe. Check your connection, or sign in again.");
    return false;
  }
  if (mine !== turn) return false;
  touch();
  parked.set(page, { title: document.title, cook: slides.dataset.cook, minutes: slides.dataset.minutes ?? "", slides: all, list: [...ingredients.children] });
  page = to;
  history.replaceState(null, "", to);
  document.title = next.title;
  slides.dataset.cook = next.cook;
  slides.dataset.minutes = next.minutes;
  slides.replaceChildren(...next.slides);
  ingredients.replaceChildren(...next.list);
  all = next.slides;
  place = placeIn(page);
  const added = !tabOf(page);
  join();
  showTabs();
  if (next.fresh) readyRecipe(added); // In public/app.js
  placePhotos(document.body.classList.contains("photo-top"));
  goTo(place.slide, false);
  showBar();
  showChecks();
  chosen = "";
  tick();
  return true;
}
// Switching the butter or the oven changes the recipe where it is, with your place, checks and timers as they were.
document.addEventListener("submit", async (e) => {
  if (!e.target.matches("[data-switch]")) return;
  e.preventDefault();
  const form = e.target;
  const was = page;
  try {
    const next = readPage(await sendSwitch(form)); // In public/app.js
    if (form.id === "oven") parked.clear(); // It's the same oven for every recipe, so the others are loaded again
    // Another tab may have been opened meanwhile. Then this one is loaded again when you're back.
    if (page !== was) return void parked.delete(was);
    const names = (list) => list.flatMap((el) => [...el.querySelectorAll("[data-check]")]).map((b) => b.dataset.check);
    const [old, now] = [names([ingredients]), names(next.list)];
    place.have = place.have.map((h) => now[old.indexOf(h)] ?? h);
    const [down, along] = [ingredients.scrollTop, all[place.slide]?.scrollTop ?? 0];
    ingredients.replaceChildren(...next.list);
    slides.replaceChildren(...next.slides);
    all = next.slides;
    readyRecipe(false);
    placePhotos(document.body.classList.contains("photo-top"));
    goTo(place.slide, false);
    ingredients.scrollTop = down;
    if (along && all[place.slide]) all[place.slide].scrollTop = along;
    showChecks();
    remember();
    tick();
  } catch {
    delete form.dataset.sent;
    switchFailed();
  }
});
/** Closes the recipe on the page, for the next one. Its timers go on. */
async function closeTab() {
  const was = page;
  const others = tabs.filter((t) => path(t.page) !== path(was));
  const n = tabs.findIndex((t) => path(t.page) === path(was));
  if (!await change(others[Math.min(n, others.length - 1)].page)) return;
  parked.delete(was);
  tabs = tabs.filter((t) => path(t.page) !== path(was));
  saveTabs();
  showTabs();
  tick();
}
/** Once it's done, it begins again the next time. */
const startOver = () => { for (const kind of ["cook", "done"]) localStorage.removeItem(`${kind}:${page}`); };
/** Leaving the only recipe, so the next one starts by itself. */
const leave = () => {
  tabs = tabs.filter((t) => path(t.page) !== path(page));
  saveTabs();
};

const search = picker.querySelector("[type=search]");
function narrow() {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  let any = false;
  for (const a of picker.querySelectorAll(".pick a")) {
    const show = !tabOf(a.pathname) && words.every((w) => a.textContent.toLowerCase().includes(w));
    a.parentElement.hidden = !show;
    any ||= show;
  }
  picker.querySelector("[data-none]").hidden = any;
}
search.addEventListener("input", narrow);
// The list takes the page's place, with the tabs moved to its other side and the timers still below.
const picking = () => document.body.classList.contains("picking");
function browse(on) {
  if (on === picking()) return;
  document.body.classList.toggle("picking", on);
  slides.inert = on;
  if (on) picker.focus({ preventScroll: true });
  else if (picker.contains(document.activeElement)) document.activeElement.blur(); // Puts the keyboard away
  tick();
}
/** Opens a recipe, and closes the list once it's there. */
async function open(to) {
  const there = await change(to);
  if (there) browse(false);
  return there;
}
function dismiss() {
  turn++; // Drops a recipe that's still on its way
  browse(false);
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && picking()) dismiss(); });
async function pickAnother(href) {
  try {
    const res = await fetch(href);
    const list = new DOMParser().parseFromString(await res.text(), "text/html").querySelector(".pick");
    if (!list) throw new Error(res.status);
    picker.querySelector(".pick").replaceWith(list);
  } catch {
    return alert("Couldn’t get your recipes. Check your connection, or sign in again.");
  }
  search.value = "";
  narrow();
  picker.scrollTop = 0;
  browse(true);
}
document.addEventListener("click", (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  const tab = e.target.closest("[data-tab]");
  if (tab) return open(tab.dataset.tab);
  if (e.target.closest("[data-dismiss]")) return dismiss();
  const link = e.target.closest("a");
  if (!link) return;
  if (link.matches("[data-another]")) {
    e.preventDefault();
    ingredients.hidePopover();
    pickAnother(link.href);
  } else if (link.closest(".pick")) {
    e.preventDefault();
    open(link.pathname + link.search);
  } else if (link.matches("[data-leave]")) {
    if (link.matches("[data-done]")) startOver();
    if (tabs.length < 2) return leave();
    e.preventDefault();
    closeTab();
  }
});
document.addEventListener("submit", async (e) => {
  if (!e.target.matches("[data-finish]")) return;
  if (tabs.length < 2) {
    startOver();
    return leave();
  }
  e.preventDefault();
  const form = e.target;
  try {
    const res = await fetch(form.action, { method: "POST", body: new URLSearchParams(new FormData(form)), redirect: "manual" });
    if (res.type !== "opaqueredirect") throw new Error(res.status);
    startOver();
    closeTab();
  } catch {
    delete form.dataset.sent;
    alert("Couldn’t count it as cooked. Check your connection, or sign in again.");
  }
});

// ---------- Timers ----------

// Each is saved with the time it ends, so leaving the page, or reloading it, doesn't throw it off.
// It can only ring while this page is open. They're shared by every recipe's Cook page.
let timers = read("timers", []);
let chosen = ""; // The one whose buttons are showing
const chips = document.querySelector("[data-timers]");
const panel = document.querySelector("[data-timer]");
// Ends on a whole second of the clock, so that all the timers change together. That's less than a second early.
const left = (t) => Math.floor(t.end / 1000) * 1000 - Date.now();
const saveTimers = () => { write("timers", timers); tick(); };

function clock(s) {
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}
const toGo = (t) => clock(Math.ceil(left(t) / 1000));
const since = (t) => clock(Math.floor(-left(t) / 1000));

// The chime is a file, played afresh each time. Web Audio played on HomeView just after a tap but not minutes later, while
// still saying it was running. A file wakes the sound up, and says when it can't.
const bell = new Audio();
let ready = false; // Whether it may play without a tap
let asked = 0; // When a tap last asked for sound
const soundButton = document.querySelector("[data-sound]");
// Browsers let a player play by itself once a tap has played something with it, so a tap plays it silence.
async function allowSound() {
  if (ready || !timers.length) return;
  asked = Date.now();
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback"; // Heard even when the ringer is off
    if (bell.src !== SILENCE) bell.src = SILENCE;
    await bell.play();
    ready = true;
    bell.src = await chimeFile();
  } catch {}
}
async function ring() {
  try {
    if (!bell.src || bell.src === SILENCE) bell.src = await chimeFile();
    bell.currentTime = 0;
    // It may also just never start.
    setTimeout(() => { if (!bell.paused && !bell.currentTime) ready = false; }, 2000);
    await bell.play();
  } catch (e) {
    if (e.name !== "AbortError") ready = false; // Which Stop causes
  }
}

// Every 5 seconds for a minute, then every 20, and after 5 minutes it only shows.
const CALLS = 5 * 60_000;
let done = 0; // How many had finished, to start over when another does
let began = 0;
let chimed = 0;
function call(ringing) {
  const now = Date.now();
  if (ringing.length > done) {
    [began, chimed] = [now, 0];
    // For VoiceOver, once: the bar itself changes every second.
    document.querySelector("[data-said]").textContent = `${ringing.at(-1).name}: timer done`;
  }
  done = ringing.length;
  const calling = done > 0 && now - began < CALLS;
  document.body.classList.toggle("calling", calling);
  if (!calling || !ready || now - chimed < (now - began < 60_000 ? 5000 : 20_000) - 100) return;
  chimed = now;
  ring();
}

function start(button) {
  const { seconds } = button.dataset;
  const step = button.closest(".slide");
  const slide = all.indexOf(step);
  // A step can say the same time twice, so each goes by its place.
  const nth = [...step.querySelectorAll("[data-seconds]")].indexOf(button);
  const name = JSON.parse(step.dataset.foods ?? "[]")[nth] ?? step.dataset.name;
  const said = button.textContent;
  const same = timers.find((t) => t.page === page && t.slide === slide && t.nth === nth);
  if (!same) timers.push({ id: String(Date.now()) + Math.random(), end: Date.now() + seconds * 1000, seconds: Number(seconds), page, slide, nth, said, name, title: document.title, tint: tabOf(page)?.tint });
  chosen = same?.id ?? "";
  saveTimers();
}

const tintOf = (t) => tabOf(t.page)?.tint ?? t.tint;
function tick() {
  closeOld();
  timers.sort((a, b) => a.end - b.end);
  const ringing = timers.filter((t) => left(t) <= 0);
  document.body.classList.toggle("timing", timers.length > 0);
  // Buttons are changed, not replaced, so a tap can't fall between two of them.
  while (chips.children.length > timers.length) chips.lastChild.remove();
  while (chips.children.length < timers.length) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.append(document.createElement("span"), document.createElement("b"));
    chips.append(chip);
  }
  timers.forEach((t, i) => {
    const chip = chips.children[i];
    chip.dataset.timerId = t.id;
    chip.classList.toggle("ringing", left(t) <= 0);
    tinted(chip, tintOf(t));
    chip.firstChild.textContent = t.name;
    chip.lastChild.textContent = left(t) > 0 ? toGo(t) : `+${since(t)}`;
  });
  // A tab calls for its finished timer too, unless its recipe is the one showing.
  for (const tab of tabBar.querySelectorAll("[data-tab]")) {
    tab.classList.toggle("ringing", (picking() || !tab.hasAttribute("aria-current")) && ringing.some((t) => path(t.page) === path(tab.dataset.tab)));
  }
  const running = new Set(timers.filter((t) => t.page === page).map((t) => all[t.slide]?.querySelectorAll("[data-seconds]")[t.nth]));
  for (const b of slides.querySelectorAll("[data-seconds]")) b.classList.toggle("running", running.has(b));
  const shown = ringing.find((t) => t.id === chosen) ?? ringing.at(-1) ?? timers.find((t) => t.id === chosen);
  panel.hidden = !shown;
  if (shown) {
    const over = left(shown) <= 0;
    panel.dataset.id = shown.id;
    panel.classList.toggle("ringing", over);
    tinted(panel, tintOf(shown));
    const [text, detail] = [
      over ? `Done ${since(shown)} ago` : `${toGo(shown)} left`,
      [shown.name, shown.said, shown.page !== page && shown.title].filter(Boolean).join(", "),
    ];
    if (panel.querySelector("strong").textContent !== text) panel.querySelector("strong").textContent = text;
    if (panel.querySelector("small").textContent !== detail) panel.querySelector("small").textContent = detail;
    panel.querySelector("[data-again]").hidden = !over || !shown.seconds;
    panel.querySelector("[data-stop]").textContent = over ? "Stop" : "Cancel";
  }
  soundButton.hidden = !timers.length || ready || Date.now() - asked < 1500;
  call(ringing);
  // Pulses that began at different times are lined up, to move as one.
  for (const part of [document.querySelector(".foot"), tabBar]) {
    for (const a of part.getAnimations({ subtree: true })) if (a.startTime) a.startTime = 0;
  }
}

// A swipe isn't a click, but the end of a touch may count.
for (const type of ["touchend", "keydown"]) document.addEventListener(type, allowSound, { passive: true });
// A chime at once, so you know it works and how loud it is.
soundButton.addEventListener("click", () => allowSound().then(() => {
  if (ready) { chimed = Date.now(); ring(); }
  tick();
}));
document.addEventListener("click", (e) => {
  const time = e.target.closest("[data-seconds]");
  if (time) start(time);
  allowSound(); // Now that there's a timer to ring
  if (time) return;
  const chip = e.target.closest("[data-timer-id]");
  if (chip) {
    chosen = chosen === chip.dataset.timerId ? "" : chip.dataset.timerId;
    return tick();
  }
  const t = timers.find((t) => t.id === panel.dataset.id);
  if (!t) return;
  if (e.target.closest("[data-stop]")) {
    bell.pause();
    timers = timers.filter((o) => o !== t);
    chosen = "";
    saveTimers();
  } else if (e.target.closest("[data-again]")) {
    // The whole time again, for the other side.
    t.end = Date.now() + t.seconds * 1000;
    chosen = "";
    saveTimers();
  } else if (e.target.closest("[data-more]")) {
    t.end = Math.max(t.end, Date.now()) + 60_000;
    chosen = "";
    saveTimers();
  } else if (e.target.closest("[data-step]")) {
    if (t.page === page && !picking()) goTo(t.slide);
    else open(t.page).then((there) => { if (there) goTo(t.slide, false); });
  }
});
// Another recipe's Cook page may be open too.
addEventListener("storage", (e) => {
  if (e.key === "cooking") {
    tabs = openTabs();
    showTabs();
    tick();
  }
  if (e.key !== "timers") return;
  timers = read("timers", []);
  tick();
});

// ---------- Full screen ----------

// iPads and computers can. iPhones can't, so there's no button, but one shows on any small screen that can.
const full = document.querySelectorAll("[data-full]");
document.documentElement.classList.toggle("can-fill", Boolean(document.fullscreenEnabled));
for (const button of full) button.addEventListener("click", () => {
  (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
});
document.addEventListener("fullscreenchange", () => {
  for (const button of full) button.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
});

// ---------- Keeping the screen on ----------

let awake;
async function stayOn() {
  if (document.visibilityState !== "visible" || (awake && !awake.released)) return;
  try { awake = await navigator.wakeLock?.request("screen"); } catch {}
}
function comeBack() {
  if (document.visibilityState !== "visible") return;
  timers = read("timers", []);
  join();
  showTabs();
  tick();
  stayOn();
}
document.addEventListener("visibilitychange", comeBack);
addEventListener("pageshow", comeBack);
document.addEventListener("click", stayOn);
// Just after each quarter of a second by the clock, so the seconds change on time and evenly.
(function again() {
  setTimeout(() => { again(); tick(); }, 255 - (Date.now() % 250));
})();
comeBack();
