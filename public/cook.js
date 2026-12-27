// The Cook page: remembers your place and what you've checked, and runs its timers. It's a module, so its names can't clash with app.js.
const slides = document.querySelector(".slides");
const all = [...slides.children];
const page = location.pathname + location.search;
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
const place = { slide: 0, have: [], ...read(`cook:${page}`, {}) };
const remember = () => write(`cook:${page}`, { ...place, at: Date.now() });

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
  goTo(place.slide + Number(by.dataset.go));
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  e.preventDefault();
  goTo(place.slide + (e.key === "ArrowRight" ? 1 : -1));
});

const boxes = [...document.querySelectorAll("[data-check]")];
const showChecks = () => { for (const b of boxes) b.checked = place.have.includes(b.dataset.check); };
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
for (const img of slides.querySelectorAll(".step-photo img")) img.addEventListener("load", () => peek(img.closest(".slide")));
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

let sound;
let asked = 0; // When a tap last asked for sound
let heard = -1; // How far the sound's own clock had got by then
const soundButton = document.querySelector("[data-sound]");
const canSound = () => sound?.state === "running";
// Browsers allow sound only after a tap, so every tap makes sure of it.
async function allowSound() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback"; // Heard even when the ringer is off
    // After a call or a locked screen, Safari can say sound is running when its clock has stopped. Only a new one helps.
    if (canSound() && Date.now() - asked > 1000 && sound.currentTime === heard) {
      sound.close().catch(() => {});
      sound = undefined;
    }
    sound ??= new AudioContext();
    [asked, heard] = [Date.now(), sound.currentTime];
    if (!canSound()) await sound.resume();
  } catch {}
}
// Three soft notes going up, each dying away like a bell's. The higher tone in each fades first, as in a struck bar.
function chime(to = sound) {
  for (const [i, pitch] of [784, 1047, 1319].entries()) {
    const at = to.currentTime + 0.05 + i * 0.22;
    for (const [times, loud, lasts] of [[1, 0.4, 1.6], [2, 0.1, 0.8], [4, 0.04, 0.25]]) {
      const tone = to.createOscillator();
      const volume = to.createGain();
      tone.frequency.value = pitch * times;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(loud, at + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + lasts);
      tone.connect(volume).connect(to.destination);
      tone.start(at);
      tone.stop(at + lasts);
    }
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
  if (!calling || !canSound() || now - chimed < (now - began < 60_000 ? 5000 : 20_000) - 100) return;
  chimed = now;
  chime();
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
  if (!same) timers.push({ id: String(Date.now()) + Math.random(), end: Date.now() + seconds * 1000, seconds: Number(seconds), page, slide, nth, said, name, title: document.title });
  chosen = same?.id ?? "";
  saveTimers();
}

function tick() {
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
    chip.firstChild.textContent = t.name;
    chip.lastChild.textContent = left(t) > 0 ? toGo(t) : `+${since(t)}`;
  });
  const running = new Set(timers.filter((t) => t.page === page).map((t) => all[t.slide]?.querySelectorAll("[data-seconds]")[t.nth]));
  for (const b of slides.querySelectorAll("[data-seconds]")) b.classList.toggle("running", running.has(b));
  const shown = ringing.find((t) => t.id === chosen) ?? ringing.at(-1) ?? timers.find((t) => t.id === chosen);
  panel.hidden = !shown;
  if (shown) {
    const over = left(shown) <= 0;
    panel.dataset.id = shown.id;
    panel.classList.toggle("ringing", over);
    const [text, detail] = [
      over ? `Done ${since(shown)} ago` : `${toGo(shown)} left`,
      [shown.name, shown.said, shown.page !== page && shown.title].filter(Boolean).join(", "),
    ];
    if (panel.querySelector("strong").textContent !== text) panel.querySelector("strong").textContent = text;
    if (panel.querySelector("small").textContent !== detail) panel.querySelector("small").textContent = detail;
    panel.querySelector("[data-again]").hidden = !over || !shown.seconds;
    panel.querySelector("[data-stop]").textContent = over ? "Stop" : "Cancel";
  }
  soundButton.hidden = !timers.length || canSound() || !window.AudioContext || Date.now() - asked < 1500;
  call(ringing);
  // Pulses that began at different times are lined up, to move as one.
  for (const a of document.querySelector(".foot").getAnimations({ subtree: true })) if (a.startTime) a.startTime = 0;
}

// A swipe isn't a click, but the end of a touch may count.
for (const type of ["touchend", "keydown"]) document.addEventListener(type, allowSound, { passive: true });
// A chime at once, so you know it works and how loud it is.
soundButton.addEventListener("click", () => allowSound().then(() => {
  if (canSound()) { chimed = Date.now(); chime(); }
  tick();
}));
document.addEventListener("click", (e) => {
  allowSound();
  const time = e.target.closest("[data-seconds]");
  if (time) return start(time);
  const chip = e.target.closest("[data-timer-id]");
  if (chip) {
    chosen = chosen === chip.dataset.timerId ? "" : chip.dataset.timerId;
    return tick();
  }
  const t = timers.find((t) => t.id === panel.dataset.id);
  if (!t) return;
  if (e.target.closest("[data-stop]")) {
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
    if (t.page === page) goTo(t.slide);
    else location.href = t.page;
  }
});
// Another recipe's Cook page may be open too.
addEventListener("storage", (e) => {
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
  if (sound && sound.state !== "running") sound.resume().catch(() => {});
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
