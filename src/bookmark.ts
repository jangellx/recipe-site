// The Save Recipe bookmark. It runs on the recipe site's own page, in your browser, so it works on
// sites that turn servers away. What it reads goes, compressed, after the # in the address of our Add
// page, which browsers never send over the network, and that page asks before anything is saved.
//
// On a recipe page it reads that recipe, and where there's nothing to read it offers to open
// the site. Elsewhere on Blue Apron it opens the orders page, where it's then used again.
//
// On Blue Apron's orders page it adds a button to each upcoming delivery, and one for all of them. That page doesn't link to its recipes, but it holds each item's
// name and subtitle, and a recipe's address is those two joined together. Blue Apron answers for any
// category, so "standard-meal-kit" finds them all. (Past orders hold only names, which isn't enough.)
//
// Blue Apron's recipe pages also hold every way the recipe can be ordered, as data for its own scripts,
// where long texts are kept apart and pointed to ("$1a"). An item's id in an order is its variant's.
//
// Kept as text because the bundler would add helpers that don't exist on other sites.
const SOURCE = String.raw`(() => {
const leave = LEAVE;
if (location.origin === 'ORIGIN') return leave('ORIGIN/');
const offer = OFFER;
const go = async data => {
  const zip = new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  let text = '';
  for (const byte of new Uint8Array(await new Response(zip).arrayBuffer())) text += String.fromCharCode(byte);
  leave('ORIGIN/add#z' + btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''));
};
const factsOf = v => {
  const facts = { calories: v.calories_per_serving, protein: v.grams_of_protein_per_serving, dietary_fiber: v.grams_of_fiber_per_serving };
  for (const n of (v.nutrition_panel && v.nutrition_panel.nutrients) || []) facts[n.key] = (n.prepared || n.packaged || {}).amount_text || facts[n.key];
  return facts;
};
const variantsIn = doc => {
  try {
    let all = '';
    for (const s of doc.querySelectorAll('script:not([src])')) {
      const m = s.textContent.match(/^\s*self\.__next_f\.push\((\[[^]*\])\)\s*;?\s*$/);
      const part = m && JSON.parse(m[1])[1];
      if (typeof part === 'string') all += part;
    }
    const at = all.indexOf('"customization_display_name"');
    if (at < 0) return {};
    const start = all.lastIndexOf('"items":[', at) + 8;
    let end = start, depth = 0, quoted = false;
    for (; end < all.length; end++) {
      const c = all[end];
      if (quoted) { if (c === '\\') end++; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === '[' || c === '{') depth++;
      else if ((c === ']' || c === '}') && !--depth) break;
    }
    const full = text => {
      const id = /^\$([0-9a-f]+)$/.exec(text);
      const row = id && new RegExp('(?:^|[^0-9a-f])' + id[1] + ':T([0-9a-f]+),').exec(all);
      if (!row) return text;
      const size = parseInt(row[1], 16), from = row.index + row[0].length;
      return new TextDecoder().decode(new TextEncoder().encode(all.slice(from, from + size)).slice(0, size));
    };
    const items = JSON.parse(all.slice(start, end + 1));
    const core = items.find(v => v.is_core) || items[0];
    return { nutrition: core && factsOf(core), variants: items.filter(v => v.customization_display_name).map(v => ({
      id: v.id, core: v.is_core, name: v.customization_display_name, nutrition: factsOf(v),
      ingredients: v.ingredients.map(i => i.quantity_unicode_str + ' ' + i.name),
      steps: v.preparation_steps.map(s => ({ name: s.title, text: full(s.instruction), image: (s.image && s.image.image_url) || undefined })),
    })) };
  } catch { return {}; }
};
const read = (doc, url) => {
  const blocks = [...doc.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent).filter(t => /Recipe"/.test(t));
  const m = doc.body.textContent.match(/measurements are for (\d+)/i);
  return blocks.length ? { url, blocks, servings: m ? m[1] : '', variants: [], ...variantsIn(doc) } : null;
};
const get = async url => {
  try {
    const res = await fetch(url);
    return res.ok ? read(new DOMParser().parseFromString(await res.text(), 'text/html'), url) : null;
  } catch { return null; }
};
const blueApron = /(^|\.)blueapron\.com$/.test(location.hostname);
if (!blueApron || !/^\/orders\/?$/.test(location.pathname)) {
  const add = page => { page ? go({ pages: [page] }) : offer('There’s no recipe to add on this page.'); };
  // Moving around Blue Apron can leave another recipe's data in the page, so it's read afresh.
  if (blueApron && /^\/recipes\//.test(location.pathname)) return void get(location.href).then(page => add(page || read(document, location.href)));
  const page = read(document, location.href);
  // Anywhere else on Blue Apron, such as its main page, it was meant for the orders page.
  if (blueApron && (location.pathname === '/' || !page)) return leave(location.origin + '/orders');
  return add(page);
}
const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const itemsIn = (value, found = new Map(), depth = 0) => {
  if (value && typeof value === 'object' && depth < 9) {
    if (value.product_name) {
      const url = location.origin + '/recipes/standard-meal-kit/' + slug(value.product_name + ' ' + (value.product_subtitle || ''));
      found.set(url, { url, name: value.product_name, cycle: value.cycle_id, id: value.id });
    } else Object.values(value).forEach(v => itemsIn(v, found, depth + 1));
  }
  return found;
};
const deliveryOf = card => {
  const el = card.querySelector('img, p, button:not([data-save-recipes])');
  let node = el && el[Object.keys(el).find(k => k.startsWith('__reactFiber'))];
  for (let i = 0; node && i < 40; i++, node = node.return) {
    const order = node.memoizedProps && node.memoizedProps.upcomingOrder;
    if (!order) continue;
    const it = order.auto_ship_cart || order.order;
    if (!it) return;
    const items = [...itemsIn(it).values()];
    const day = it.delivery_date || new Date(it.delivery_time || it.original_delivery_time).toLocaleDateString('en-CA');
    return { cycle: it.cycle_id || (items[0] && items[0].cycle) || day, date: day, items, off: /skip|cancel/i.test(it.status) || !items.length };
  }
};
const send = async (list, all, button) => {
  const label = button.textContent, pages = [], missing = [], deliveries = new Map();
  button.disabled = true;
  for (const d of list.filter(d => !d.off)) {
    const same = deliveries.get(d.cycle);
    if (same) same.items.push(...d.items.map(i => i.url));
    else deliveries.set(d.cycle, { cycle: d.cycle, date: d.date, items: d.items.map(i => i.url) });
  }
  // Latest first, so that a recipe coming twice is the way it's ordered the first time.
  const items = [...new Map(list.filter(d => !d.off).sort((a, b) => (a.date < b.date ? 1 : -1)).flatMap(d => d.items).map(i => [i.url, i])).values()];
  let done = 0;
  const next = async () => {
    for (let item; (item = items.shift());) {
      let page = null;
      for (let tries = 0; !page && tries < 3; tries++) {
        if (tries) await new Promise(r => setTimeout(r, 1000 * tries));
        page = await get(item.url);
      }
      if (page) pages.push({ ...page, variant: item.id }); else missing.push(item.name);
      button.textContent = 'Read ' + ++done + ' of ' + total + '…';
    }
  };
  const total = items.length;
  await Promise.all([next(), next(), next()]);
  button.disabled = false;
  button.textContent = label;
  if (!pages.length) return alert('Could not read the recipes. Try again in a minute.');
  go({ pages, missing, deliveries: [...deliveries.values()], all, until: list.map(d => d.date).sort().pop() });
};
const addButton = (text, where, list, all) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.saveRecipes = '';
  button.textContent = text;
  button.style.cssText = 'display:block;margin:12px 16px 12px auto;padding:10px 20px;border:0;border-radius:24px;background:#1f4e5f;color:#fff;font:600 16px system-ui;cursor:pointer';
  button.onclick = () => send(list, all, button);
  where(button);
};
document.querySelectorAll('[data-save-recipes]').forEach(b => b.remove());
const cards = [...document.querySelectorAll('main ul > li')].filter(c => !c.closest('.swiper')).map(card => ({ card, d: deliveryOf(card) })).filter(x => x.d);
if (!cards.length) return offer('No upcoming orders found. If the page is still loading, try again in a moment. If this keeps happening, Blue Apron may have changed the page.');
for (const { card, d } of cards) if (!d.off) addButton('Add recipes from this order', b => card.prepend(b), [d], false);
addButton('Add or update all upcoming orders', b => cards[0].card.parentElement.before(b), cards.map(x => x.d), true);
STAY
})()`;

const fill = (origin: string, parts: { LEAVE: string; OFFER: string; STAY: string }) =>
  SOURCE.replace("LEAVE", () => parts.LEAVE).replace("OFFER", () => parts.OFFER).replace("STAY", () => parts.STAY)
    .replaceAll("ORIGIN", origin).replace(/\n\s*/g, "\n");

export const bookmark = (origin: string) => "javascript:" + encodeURIComponent(fill(origin, {
  LEAVE: "url => { location.href = url; }",
  OFFER: String.raw`why => { if (confirm(why + '\n\nGo to your recipes?')) leave('ORIGIN/'); }`,
  STAY: "",
}));

/**
 * The same thing for the iPhone's Share menu, run by a shortcut (scripts/shortcut.ts). Shortcuts waits
 * to be handed the address to open. It shares a page's elements but not what the page's own scripts
 * keep on them, where the orders are, so on the orders page this runs as one of the page's scripts.
 */
export const shortcutScript = (origin: string) => {
  const inPage = fill(origin, { LEAVE: "url => { location.href = url; }", OFFER: "() => {}", STAY: "document.documentElement.dataset.recipeButtons = 'yes';" });
  return `if (/(^|\\.)blueapron\\.com$/.test(location.hostname) && /^\\/orders\\/?$/.test(location.pathname)) {
const root = document.documentElement, script = document.createElement('script');
delete root.dataset.recipeButtons;
script.textContent = ${JSON.stringify(inPage)};
root.append(script);
script.remove();
completion(root.dataset.recipeButtons ? '' : '${origin}/add?from=orders');
} else {
${fill(origin, { LEAVE: "completion", OFFER: `() => completion('${origin}/add?from=nothing')`, STAY: "" })}
}`;
};
