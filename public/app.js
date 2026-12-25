// Small helpers; every page works without them except the bookmark import.
document.addEventListener("submit", (e) => {
  const question = e.target.dataset.confirm;
  if (question && !confirm(question)) e.preventDefault();
});

// A double click would count a recipe as added twice.
document.addEventListener("submit", (e) => {
  if (e.defaultPrevented || e.target.matches(".favorite")) return;
  if (e.target.dataset.sent) e.preventDefault();
  e.target.dataset.sent = "1";
});
addEventListener("pageshow", () => {
  for (const f of document.forms) delete f.dataset.sent;
});

document.addEventListener("change", (e) => {
  if ("submit" in e.target.dataset) e.target.form.requestSubmit();
});

document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-bookmark]")) {
    e.preventDefault();
    alert("Drag this to your bookmarks, then use it on a recipe’s page.");
  }
  const copy = e.target.closest("[data-copy]");
  if (copy) {
    try {
      await navigator.clipboard.writeText(copy.dataset.copy);
    } catch {
      return alert(`Couldn’t copy. Here it is to copy yourself:\n\n${copy.dataset.copy}`);
    }
    if (!copy.matches(".copy-name")) return void (copy.textContent = "Copied");
    copy.classList.add("copied");
    setTimeout(() => copy.classList.remove("copied"), 1500);
  }
});

// Tapping an amount measures it the other way, by weight or by volume, and tapping again changes it back.
for (const m of document.querySelectorAll("[data-other]")) {
  m.setAttribute("role", "button");
  m.tabIndex = 0;
  m.title = "Weight or volume";
}
const remeasure = (e) => {
  const m = e.target.closest("[data-other]");
  if (!m) return;
  e.preventDefault(); // In a checklist, it isn't checking the ingredient off
  [m.textContent, m.dataset.other] = [m.dataset.other, m.textContent];
};
document.addEventListener("click", remeasure);
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") remeasure(e);
});

// Starting to cook begins at the first page with nothing checked. Reloading the Cook page, or coming back to it, keeps
// your place, which public/cook.js saves under the page's address.
document.addEventListener("click", (e) => {
  const start = e.target.closest("[data-start]");
  if (!start) return;
  try { localStorage.removeItem(`cook:${start.pathname}${start.search}`); } catch {}
});

// Phone photos are several megabytes. This makes them small enough to keep, and drops where they were taken.
async function shrink(file, longest) {
  const photo = await createImageBitmap(file);
  const by = Math.min(1, longest / Math.max(photo.width, photo.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(photo.width * by);
  canvas.height = Math.round(photo.height * by);
  const draw = canvas.getContext("2d");
  draw.fillStyle = "#fff"; // JPEG has no transparency, and would show it as black
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.drawImage(photo, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.6, 0.4]) {
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (blob && (blob.size < 450_000 || quality === 0.4)) return { blob, shown: canvas.toDataURL("image/jpeg", 0.5) };
  }
  throw new Error("No photo");
}
let shrinking = 0;
document.addEventListener("change", async (e) => {
  const input = e.target;
  if (!("photo" in input.dataset) || !input.files[0]) return;
  const buttons = input.form.querySelectorAll("button");
  shrinking++;
  for (const b of buttons) b.disabled = true;
  try {
    const { blob, shown } = await shrink(input.files[0], input.name === "photo" ? 1600 : 1200);
    const files = new DataTransfer();
    files.items.add(new File([blob], "photo.jpg", { type: "image/jpeg" }));
    input.files = files.files;
    const img = input.closest(".photo").querySelector("img");
    img.src = shown;
    img.hidden = false;
    const remove = input.closest(".photo").querySelector("[type=checkbox]");
    if (remove) remove.checked = false;
  } catch {
    input.value = "";
    alert("This browser can’t read that photo. Try a JPEG or PNG.");
  } finally {
    if (!--shrinking) for (const b of buttons) b.disabled = false;
  }
});

// Lose It! can be opened but not told what to look for, so the name is copied first. It's only on phones.
document.addEventListener("click", async (e) => {
  const link = e.target.closest("[data-lose-it]");
  if (!link) return;
  e.preventDefault();
  try {
    await navigator.clipboard.writeText(link.dataset.loseIt);
  } catch {
    prompt("Copy this name, then search for it in Lose It!", link.dataset.loseIt);
  }
  location.href = /iPhone|iPad|Android/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 ? link.href : "https://www.loseit.com/";
});

// Hearts change in place. A recipe can be on the page more than once, so all of its hearts change.
document.addEventListener("submit", async (e) => {
  if (!e.target.matches(".favorite")) return;
  e.preventDefault();
  const on = e.target.elements.on.value;
  const show = (pressed) => {
    for (const f of document.querySelectorAll(".favorite")) {
      if (f.action !== e.target.action) continue;
      f.elements.on.value = pressed ? "0" : "1";
      f.querySelector("button").setAttribute("aria-pressed", pressed);
    }
  };
  show(on === "1");
  try {
    const res = await fetch(e.target.action, { method: "POST", body: new URLSearchParams({ on }), redirect: "manual" });
    if (res.type !== "opaqueredirect") throw new Error(res.status);
  } catch {
    show(on !== "1");
    alert("Couldn’t change that favorite. Check your connection, or sign in again.");
  }
});

// HomeView's Safari says it's an iPhone, but its screen is smaller than any phone's or tablet's:
// 1088 x 1088 pixels, so 544 points at 2x, where the shortest iPhone is 568. Opening a recipe there counts it as cooked. A page that
// Safari brings back by itself doesn't count, nor one it loads before you go to it.
const onHomeView = Math.max(screen.width, screen.height) <= 560;
if (onHomeView) document.querySelector("[data-finish]")?.remove();
const recipe = document.querySelector("[data-cook]");
if (recipe && onHomeView && performance.getEntriesByType("navigation")[0]?.type === "navigate") {
  const count = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", count);
    fetch(recipe.dataset.cook, { method: "POST", body: new URLSearchParams({ seen: "1" }), keepalive: true }).catch(() => {});
  };
  document.addEventListener("visibilitychange", count);
  count();
}
const screenNote = document.querySelector("[data-screen]");
if (screenNote) {
  screenNote.hidden = false;
  screenNote.textContent = `This device’s screen is ${screen.width} × ${screen.height}, so opening a recipe here ${onHomeView ? "counts it as cooked, as on HomeView" : "doesn’t count it as cooked"}.`;
}

// A step's photo that its site has taken down leaves no gap.
for (const img of document.querySelectorAll(".step img, .slide img")) {
  const hide = () => { img.hidden = true; };
  if (img.complete && img.currentSrc && !img.naturalWidth) hide();
  img.addEventListener("error", hide);
}

// The Save Recipe bookmark leaves the page's recipe data after the # in the address.
// Sending it to be previewed saves nothing: the next page asks first.
const form = document.getElementById("from-bookmark");
async function readBookmark() {
  if (!form || location.hash.length < 2) return;
  const sent = location.hash.slice(1);
  history.replaceState(null, "", location.pathname);
  try {
    if (sent[0] === "z") {
      const bytes = Uint8Array.from(atob(sent.slice(1).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      form.elements.page.value = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    } else form.elements.page.value = decodeURIComponent(sent); // Bookmarks from before it was compressed
  } catch {
    return alert("Couldn’t read what the bookmark sent. Try it again on the recipe’s page.");
  }
  form.submit();
}
readBookmark();
addEventListener("hashchange", readBookmark);

// Checked shopping items are remembered on this device.
const boxes = [...document.querySelectorAll("[data-item]")];
if (boxes.length) {
  const have = new Set(JSON.parse(localStorage.getItem("have") ?? "[]"));
  for (const b of boxes) b.checked = have.has(b.dataset.item);
  document.addEventListener("change", (e) => {
    if (boxes.includes(e.target)) localStorage.setItem("have", JSON.stringify(boxes.filter((b) => b.checked).map((b) => b.dataset.item)));
  });
}

// The search over the shopping list's recipes. Checked ones always show, so you can see what you've chosen.
const find = document.querySelector("[data-find]");
if (find) {
  const plain = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const rows = [...document.querySelectorAll(".found li")];
  const filter = () => {
    const words = plain(find.value).split(/\s+/).filter(Boolean);
    let matches = 0;
    for (const row of rows) {
      const match = words.every((w) => plain(row.textContent).includes(w));
      if (match) matches++;
      row.hidden = !match && !row.querySelector("input").checked;
    }
    document.querySelector("[data-none]").hidden = matches > 0;
  };
  find.parentElement.hidden = false;
  find.addEventListener("input", filter);
  addEventListener("pageshow", filter); // Going back can bring the search's words back.
}
