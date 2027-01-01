// Small helpers; every page works without them except the bookmark import.
document.addEventListener("submit", (e) => {
  const question = e.target.dataset.confirm;
  if (question && !confirm(question)) e.preventDefault();
});

// A double click would count a recipe as added twice.
document.addEventListener("submit", (e) => {
  if (e.defaultPrevented || e.target.matches(".favorite, .view")) return;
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

// Switching the butter or the oven changes the ingredients and steps where they are. public/cook.js does the same on its page.
async function sendSwitch(form) {
  const res = await fetch(form.action, { method: "POST", body: new URLSearchParams(new FormData(form)) });
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  if (!res.ok || !doc.querySelector(".method, .slides")) throw new Error(res.status);
  return doc;
}
const switchFailed = () => alert("Couldn’t switch it. Check your connection, or sign in again.");
document.addEventListener("submit", async (e) => {
  if (!e.target.matches("[data-switch]") || document.body.matches(".cooking")) return;
  e.preventDefault();
  const nth = [...document.querySelectorAll(".switch")].indexOf(e.submitter);
  try {
    document.querySelector(".method").replaceWith((await sendSwitch(e.target)).querySelector(".method"));
    readyRecipe(false);
    (document.querySelectorAll(".switch")[nth] ?? document.querySelector("#oven button")).focus({ preventScroll: true });
  } catch {
    delete e.target.dataset.sent;
    switchFailed();
  }
});

// Starting to cook begins at the first page with nothing checked. Reloading the Cook page, or coming back to it, keeps
// your place, which public/cook.js saves under the page's address.
document.addEventListener("click", (e) => {
  const start = e.target.closest("[data-start]");
  if (!start) return;
  try {
    localStorage.removeItem(`cook:${start.pathname}${start.search}`);
    for (const at of [start.pathname + start.search, location.pathname]) localStorage.removeItem(`done:${at}`);
  } catch {}
});

// Phone photos are several megabytes. This makes them small enough to keep, and drops where they were taken.
async function shrink(file, longest) {
  return draw(await createImageBitmap(file), longest);
}
// public/pictures.js uses this too.
async function draw(photo, longest, from = { x: 0, y: 0, width: photo.width, height: photo.height }, largest = 450_000) {
  const by = Math.min(1, longest / Math.max(from.width, from.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(from.width * by);
  canvas.height = Math.round(from.height * by);
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#fff"; // JPEG has no transparency, and would show it as black
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(photo, from.x, from.y, from.width, from.height, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.6, 0.4]) {
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (!blob) throw new Error("No photo");
    if (blob.size <= largest) return { blob, shown: canvas.toDataURL("image/jpeg", 0.5) };
  }
  return draw(photo, Math.max(canvas.width, canvas.height) * 0.8, from, largest);
}

document.addEventListener("submit", (e) => {
  const button = e.target.querySelector("[data-busy]");
  if (!button || e.defaultPrevented) return;
  button.dataset.idle = button.textContent;
  button.textContent = button.dataset.busy;
});
addEventListener("pageshow", () => {
  for (const b of document.querySelectorAll("[data-idle]")) b.textContent = b.dataset.idle;
});

for (const input of document.querySelectorAll("[data-send]")) input.form.querySelector("button").hidden = true;
let shrinking = 0;
document.addEventListener("change", async (e) => {
  const input = e.target;
  if (!("photo" in input.dataset) || !input.files[0]) return;
  const buttons = input.form.querySelectorAll("button");
  let sending = false;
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
    sending = "send" in input.dataset;
  } catch {
    input.value = "";
    alert("This browser can’t read that photo. Try a JPEG or PNG.");
  } finally {
    if (!--shrinking) for (const b of buttons) b.disabled = false;
    if (sending) input.form.requestSubmit();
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

// Changes between cards and a list in place, so recipes you've checked stay checked.
document.addEventListener("submit", async (e) => {
  if (!e.target.matches(".view") || !e.submitter) return;
  e.preventDefault();
  const list = e.submitter.value;
  document.querySelector("[data-view]").dataset.view = list === "1" ? "list" : "grid";
  for (const b of e.target.querySelectorAll("button")) b.setAttribute("aria-pressed", b === e.submitter);
  // If it isn't remembered, it's still shown this time.
  await fetch(e.target.action, { method: "POST", body: new URLSearchParams({ page: e.target.elements.page.value, list }), redirect: "manual" }).catch(() => {});
});

// HomeView's Safari says it's an iPhone, but its screen is smaller than any phone's or tablet's:
// 1088 x 1088 pixels, so 544 points at 2x, where the shortest iPhone is 568. Opening a recipe there counts it as cooked. A page that
// Safari brings back by itself doesn't count, nor one it loads before you go to it.
const onHomeView = Math.max(screen.width, screen.height) <= 560;
document.documentElement.classList.toggle("homeview", onHomeView);
// Gets a recipe on the page ready. public/cook.js does it again for each one it opens in a tab. `opened` is whether that
// was just asked for, and not a page brought back.
function readyRecipe(opened) {
  for (const m of document.querySelectorAll("[data-other]")) {
    m.setAttribute("role", "button");
    m.tabIndex = 0;
    m.title = "Weight or volume";
  }
  if (onHomeView && document.querySelector("[data-finish]")) {
    document.querySelector("[data-finish]").remove();
    document.querySelector("[data-done]").hidden = false;
  }
  const recipe = document.querySelector("[data-cook]");
  if (recipe && onHomeView && opened) {
    const count = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", count);
      fetch(recipe.dataset.cook, { method: "POST", body: new URLSearchParams({ seen: "1" }), keepalive: true }).catch(() => {});
    };
    document.addEventListener("visibilitychange", count);
    count();
  }

  // A step's photo that its site has taken down leaves no gap.
  for (const img of document.querySelectorAll(".step img, .slide img")) {
    const hide = () => { img.hidden = true; };
    if (img.complete && img.currentSrc && !img.naturalWidth) hide();
    img.addEventListener("error", hide);
  }
  // The bullets in the steps mark your place in the recipe: tapping one fills it and all those before it, in earlier steps
  // too, and tapping the last filled one empties it. It's kept for one round of cooking, on this device.
  // Tapping text that lists ingredients gives each a line and a circle of its own, checked in any order, and tapping the
  // rest of the text puts it back.
  const bullets = [...document.querySelectorAll(".jobs > li")];
  const lists = [...document.querySelectorAll(".splits")];
  if (bullets.length || lists.length) {
    const key = `done:${location.pathname}${location.pathname.endsWith("/cook") ? location.search : ""}`;
    let place = 0; // How many are filled.
    let have = []; // The ingredients checked, and the lists that are open, by their places on the page.
    let open = [];
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith("done:") && !(JSON.parse(localStorage.getItem(k)).at > Date.now() - 12 * 3600_000)) localStorage.removeItem(k);
      ({ place = 0, have = [], open = [] } = JSON.parse(localStorage.getItem(key)) ?? {});
    } catch {}
    const button = (kind, label) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = kind;
      b.setAttribute("aria-label", label);
      return b;
    };
    // The rest of the line works too, apart from its timers and amounts, or when text is being selected.
    const taken = (e, line) => {
      const on = e.target.closest("a, button, [role]");
      return (on && line.contains(on)) || String(getSelection());
    };
    const save = () => {
      show();
      try { localStorage.setItem(key, JSON.stringify({ place, have, open, at: Date.now() })); } catch {}
    };
    const dots = bullets.map((bullet, i) => {
      const dot = button("dot", "Done to here");
      bullet.parentElement.classList.add("marked");
      bullet.prepend(dot);
      bullet.addEventListener("click", (e) => {
        if (e.target !== dot && (bullet.matches(".splits") || taken(e, bullet))) return;
        place = place === i + 1 ? i : i + 1;
        save();
      });
      return dot;
    });
    const parts = [];
    const spreads = lists.map((list, n) => {
      // How many bullets come before it. It's done once more than those are filled.
      const before = bullets.filter((b) => b !== list && b.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).length;
      const mine = [...list.querySelectorAll(".part")].map((el) => {
        const dot = button("dot", el.textContent);
        el.prepend(dot);
        return parts.push({ el, dot, before }) - 1;
      });
      const spread = button("spread", "List the ingredients");
      list.append(" ", spread);
      list.addEventListener("click", (e) => {
        const part = open.includes(n) ? mine.find((p) => parts[p].el.contains(e.target)) : undefined;
        if (e.target !== spread && e.target !== parts[part]?.dot && (e.target.matches(".dot") || taken(e, list))) return;
        if (part === undefined) open = open.includes(n) ? open.filter((o) => o !== n) : [...open, n];
        else if (place > before) {
          // The whole line was done, and now all but this is.
          place = before;
          have = [...new Set([...have, ...mine])].filter((p) => p !== part);
        } else have = have.includes(part) ? have.filter((p) => p !== part) : [...have, part];
        save();
      });
      return spread;
    });
    const show = () => {
      dots.forEach((dot, i) => dot.setAttribute("aria-pressed", i < place));
      parts.forEach(({ dot, before }, p) => dot.setAttribute("aria-pressed", place > before || have.includes(p)));
      spreads.forEach((spread, n) => {
        const [list, on] = [lists[n], open.includes(n)];
        spread.setAttribute("aria-expanded", on);
        if (list.classList.contains("split") === on) return;
        list.classList.toggle("split", on);
        // At the end of the sentence, or of the words before the list, so it never has a line to itself.
        const focused = document.activeElement === spread;
        if (on) list.querySelector(".joiner, .part").before(spread);
        else list.append(spread);
        if (focused) spread.focus();
      });
    };
    show();
  }
}
readyRecipe(performance.getEntriesByType("navigation")[0]?.type === "navigate");

// Three soft notes going up, each dying away like a bell's. The higher tone in each fades first, as in a struck bar.
function chime(to) {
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

// Safari only plays files from servers that send them in parts, and this one doesn't. So it's fetched first.
let chimeAt;
const chimeFile = async () => {
  if (chimeAt) return chimeAt;
  const res = await fetch(document.querySelector("[data-chime]").href);
  if (!res.ok) throw new Error(res.status);
  return (chimeAt = URL.createObjectURL(await res.blob()));
};
/** A tenth of a second of nothing. */
const SILENCE = (() => {
  const wav = new DataView(new ArrayBuffer(44 + 1600));
  const words = (at, text) => [...text].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
  words(0, "RIFF"); words(8, "WAVEfmt "); words(36, "data");
  for (const [at, n] of [[4, 1636], [16, 16], [24, 8000], [28, 16000], [40, 1600]]) wav.setUint32(at, n, true);
  for (const [at, n] of [[20, 1], [22, 1], [32, 2], [34, 16]]) wav.setUint16(at, n, true);
  return URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
})();
if (document.querySelector("[data-chime]")) chimeFile().catch(() => {});
// Plays the chime in several ways and says what the browser makes of each, for finding out why a device is silent.
async function playFile(player) {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const started = await Promise.race([player.play().then(() => "started"), wait(2000).then(() => "never started")]);
  await wait(1000);
  return `${started}, at ${player.currentTime.toFixed(1)} s, ${player.paused ? "stopped" : "playing"}`;
}
for (const button of document.querySelectorAll("[data-try]")) button.addEventListener("click", async () => {
  const how = button.dataset.try;
  const said = document.querySelector("[data-heard]");
  const say = (text) => { said.textContent = `${button.textContent}: ${text}`; };
  const session = navigator.audioSession;
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  let to;
  const player = new Audio(how === "later" ? SILENCE : chimeAt);
  say("trying…");
  try {
    if (session) session.type = how === "playback" ? "playback" : "auto";
    if (how === "file") {
      return say(await playFile(player));
    }
    if (how === "later") {
      // As a timer does, and then the way timers used to, to tell the two apart.
      if (session) session.type = "playback";
      to = new AudioContext();
      await Promise.all([to.resume(), player.play()]);
      for (let s = 60; s > 0; s--) { say(`in ${s} seconds…`); await wait(1000); }
      player.src = chimeAt;
      const file = await playFile(player).catch((e) => `failed, ${e.name}`);
      say(`file ${file}. Next, the old way…`);
      await wait(4000);
      const from = to.currentTime;
      chime(to);
      await wait(1000);
      return say(`file ${file}; old way ${to.state}, clock moved ${(to.currentTime - from).toFixed(1)} s`);
    }
    to = new AudioContext();
    await Promise.race([to.resume(), wait(2000)]);
    const from = to.currentTime;
    chime(to);
    await wait(1000);
    say(`${to.state}, clock moved ${(to.currentTime - from).toFixed(1)} s, ${session ? `session ${session.type}` : "no sound session"}`);
  } catch (e) {
    say(`failed, ${e.name}: ${e.message}`);
  } finally {
    if (to) setTimeout(() => to.close().catch(() => {}), 2000);
  }
});

// Whether a sound that's already playing goes on once the screen locks, when the page itself may be stopped.
/** The chime with `seconds` of silence before it, as one file, so nothing has to run for it to play. */
async function lateChime(seconds) {
  const wav = new Uint8Array(await (await fetch(document.querySelector("[data-chime]").href)).arrayBuffer());
  const head = new DataView(wav.slice(0, 44).buffer); // public/chime.wav has the plainest kind of header
  const quiet = head.getUint32(28, true) * seconds;
  head.setUint32(4, head.getUint32(4, true) + quiet, true);
  head.setUint32(40, head.getUint32(40, true) + quiet, true);
  return URL.createObjectURL(new Blob([head, new Uint8Array(quiet), wav.slice(44)], { type: "audio/wav" }));
}
const lockTest = document.querySelector("[data-lock-test]");
let stopLockTest;
lockTest?.addEventListener("click", async () => {
  if (stopLockTest) return stopLockTest("Stopped.");
  const said = document.querySelector("[data-locked]");
  const player = new Audio(SILENCE);
  const label = lockTest.textContent;
  let [began, last, longest, back, hidden] = [0, 0, 0, "", false];
  const look = () => {
    if (!began) return;
    const now = Date.now();
    if (document.visibilityState === "hidden") hidden = true;
    if (now - last > longest) {
      longest = now - last;
      back = `${player.currentTime.toFixed(0)} s into the sound, ${((now - began) / 1000).toFixed(0)} s after starting`;
    }
    last = now;
    if (!player.ended) said.textContent = `Lock the screen now. The chime is ${Math.max(0, Math.ceil(60 - player.currentTime))} seconds away${player.paused ? ", but the sound has stopped" : ""}.`;
  };
  const ticks = setInterval(look, 500);
  document.addEventListener("visibilitychange", look);
  stopLockTest = (text) => {
    clearInterval(ticks);
    document.removeEventListener("visibilitychange", look);
    player.pause();
    if (player.src !== SILENCE) URL.revokeObjectURL(player.src);
    lockTest.textContent = label;
    stopLockTest = undefined;
    said.textContent = text;
  };
  lockTest.textContent = "Stop";
  said.textContent = "Starting…";
  player.addEventListener("ended", () => {
    if (!began) return; // That was the silence the tap allowed
    look();
    const ran = longest < 3000 ? "The page kept running the whole time" : `The page stopped for ${(longest / 1000).toFixed(0)} s, and came back ${back}`;
    stopLockTest?.(`Done. ${ran}. It ${hidden ? "was" : "was never"} told it was hidden.`);
  });
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    await player.play(); // At once, while the tap still counts
    const late = await lateChime(60);
    if (!stopLockTest) return URL.revokeObjectURL(late);
    player.src = late;
    await player.play();
    began = last = Date.now();
  } catch (e) {
    stopLockTest?.(`Failed, ${e.name}: ${e.message}`);
  }
});

const screenNote = document.querySelector("[data-screen]");
if (screenNote) {
  screenNote.hidden = false;
  screenNote.textContent = `This device’s screen is ${screen.width} × ${screen.height}, so opening a recipe here ${onHomeView ? "counts it as cooked, as on HomeView" : "doesn’t count it as cooked"}.`;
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
    if (!boxes.includes(e.target)) return;
    localStorage.setItem("have", JSON.stringify(boxes.filter((b) => b.checked).map((b) => b.dataset.item)));
    leaveOut();
  });
  // What you have isn't copied or sent.
  const leaveOut = () => {
    const list = boxes.filter((b) => !b.checked).map((b) => b.dataset.label).join("\n");
    for (const el of document.querySelectorAll("[data-list]")) {
      if (el.href) el.href = el.href.replace(/&text=.*$/, `&text=${encodeURIComponent(list)}`);
      else el.dataset.copy = list + el.dataset.after;
    }
  };
  leaveOut();
}

// Picking a recipe, or its size, updates the list right away. Only that recipe is sent, so a page left
// open can't undo what another device did. They go one at a time, in order.
const choose = document.getElementById("choose");
if (choose) {
  let saving = Promise.resolve();
  let waiting = 0;
  const save = async (row, box, size, sized) => {
    const body = new URLSearchParams({ id: box.value, size: size.value, variant: row.dataset.variant });
    if (sized) body.set("remember", "1");
    const res = await fetch(choose.action.replace(/choose$/, box.checked ? "add" : "remove"), { method: "POST", body, keepalive: true });
    if (!res.ok) throw new Error(res.status);
    // It answers with the shopping page, which has the new counts.
    const page = new DOMParser().parseFromString(await res.text(), "text/html");
    for (const name of ["[data-items]", "[data-picked]"]) document.querySelector(name).textContent = page.querySelector(name).textContent;
    document.querySelector("[data-clear]").hidden = !choose.querySelector("[name=pick]:checked");
  };
  choose.addEventListener("change", (e) => {
    const row = e.target.closest("li");
    const [box, size] = [row.querySelector("[name=pick]"), row.querySelector("select")];
    // The next recipe you check starts with the size you picked last.
    const sized = e.target === size;
    if (sized) for (const li of choose.querySelectorAll("li:not(:has(input:checked))")) li.querySelector("select").value = size.value;
    waiting++;
    saving = saving.then(() => save(row, box, size, sized)).catch(() => {
      if (e.target === box) box.checked = !box.checked;
      alert("Couldn’t update the shopping list. Check your connection, or sign in again.");
    }).finally(() => waiting--);
  });
  document.querySelector("[data-to-list]").addEventListener("click", async (e) => {
    if (!waiting || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const { href } = e.currentTarget;
    await saving;
    location.href = href;
  });
  // Going back to this page can show it as it was before.
  addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
}

// On a narrow screen these scroll sideways, so bring the one that's on into view.
for (const line of document.querySelectorAll(".scroller")) {
  const on = [...line.querySelectorAll("[aria-current]")].pop();
  if (on) line.scrollLeft = on.getBoundingClientRect().right - line.getBoundingClientRect().right + 48;
}

// The search over the shopping list's recipes. Checked ones always show, so you can see what you've chosen.
const find = document.querySelector("[data-find]");
if (find) {
  const plain = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const rows = [...document.querySelectorAll(".choices li")];
  const on = {}; // The filters that are on, such as { type: "Main" }
  const filter = () => {
    const words = plain(find.value).split(/\s+/).filter(Boolean);
    let matches = 0;
    for (const row of rows) {
      const match = words.every((w) => plain(row.querySelector("strong").textContent).includes(w)) && Object.entries(on).every(([kind, value]) => row.dataset[kind] === value);
      if (match) matches++;
      row.hidden = !match && !row.querySelector("input").checked;
    }
    for (const g of document.querySelectorAll("[data-group]")) g.hidden = !g.querySelector("li:not([hidden])");
    document.querySelector("[data-none]").hidden = matches > 0;
  };
  const filters = document.querySelector("[data-filters]");
  filters.hidden = false;
  filters.addEventListener("click", (e) => {
    const { kind } = e.target.dataset;
    if (!kind) return;
    const was = on[kind] === e.target.value;
    // As in the library, Blue Apron and the meal types take each other's place.
    for (const k of { all: Object.keys(on), type: ["source"], source: ["type"] }[kind] ?? []) delete on[k];
    if (was) delete on[kind]; else if (kind !== "all") on[kind] = e.target.value;
    for (const b of filters.querySelectorAll("button")) b.setAttribute("aria-pressed", b.dataset.kind === "all" ? !Object.keys(on).length : on[b.dataset.kind] === b.value);
    filter();
  });
  find.parentElement.hidden = false;
  find.addEventListener("input", filter);
  addEventListener("pageshow", filter); // Going back can bring the search's words back.
}
