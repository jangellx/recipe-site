# Recipes

A private recipe library whose pages open in HomeView's cooking view. It's a Cloudflare Worker with a D1 database. It's made for one person: only the owner's email address can sign in.

HomeView's Safari builds its step-by-step view from the schema.org Recipe JSON-LD in a page ([WebKit's post](https://webkit.org/blog/18608/safari-on-apple-homeview/)). `src/recipe.ts` cleans up what a recipe site publishes, splits long steps between sentences, spells out times so HomeView offers timers, and writes that JSON-LD.

## Try it

**[Open the demo](https://jangellx.github.io/recipe-site/)**: the whole site with sample recipes, running in your browser. What you change stays there.

To work on the real one, you need [Node.js](https://nodejs.org) 24 or later:

1. `npm install`
2. Make a file called `.dev.vars` containing `DEV_LOGIN=1`
3. `npm run dev`, then open http://localhost:8787

## Work on it

- `npm run dev`: the site at http://localhost:8787, with its own local database. Needs a `.dev.vars` file containing `DEV_LOGIN=1`, which signs you in without Cloudflare Access.
- `npm run dev:photos`: the same, with reading recipes from photos. That runs on Cloudflare, so sign in first with `npx wrangler login`. It uses your account's free daily allowance.
- `npm test` and `npm run typecheck`
- `node test/smoke.mjs`: end-to-end check, while the dev server runs

## Signing in

Cloudflare Access protects `/login` only, and emails a code. The Worker checks Access's signed token, then sets its own cookie, which lasts 400 days from the last visit. (An Access session can't exceed a month.) Every other page needs that cookie. The Devices page signs devices out.

To add another way to sign in, add a login method to the Access application. The Worker needs no change as long as it reports the same email address.

## Your own copy

[SETUP.md](SETUP.md) puts one on Cloudflare's free plans, step by step, for a person or a coding agent to follow. A domain of your own is optional.

After that, `npm run deploy` publishes changes. For any other Wrangler command that needs your site's values, use `npm run wrangler --`, such as `npm run wrangler -- d1 execute recipes --remote --command "…"`.

## Pasted text

`src/paste.ts` reads recipes pasted as text, such as an LLM's answer in Markdown. It's a best guess, so it opens in the edit form and saves nothing until you do.

A description can have Markdown of its own: bullets, numbers, headings, bold, italics and links (`src/markdown.ts`). HomeView gets it without the marks.

## Recipes from photos

Up to six photos of a cookbook's pages or a recipe card are read by a model on Cloudflare's Workers AI, which [doesn't keep what it's sent or train on it](https://developers.cloudflare.com/workers-ai/platform/data-usage/). It opens in the edit form beside the photos, with a warning to check it, and nothing is saved until you do. The browser also sends enlarged parts of the page, because small fractions are misread without them. The free allowance is enough for about two hundred pages a day.

Before that, `public/straighten.js` flattens pages that were photographed at an angle, or that curve into the book's spine. It goes by how the lines of text slope, all in the browser, and leaves a photo alone when it can't tell. Each page has a button to set its corners and curve yourself, or to go back to the photo as taken.

The model also looks for pictures printed on the pages, and guesses which is the finished dish and which goes with a step. A photo of only the dish counts as a page too. `public/edges.js` finds each one's exact edges near the place the model gave, or leaves a little room when they aren't clear. `public/pictures.js` cuts them out in the browser, and the edit form has a menu for each, a way to adjust the crop, and a button to cut out one that was missed. Only the pictures you use are saved, with your other photos.

## Blue Apron

Blue Apron turns servers away, so importing by address can't work there. The Save Recipe bookmark (`src/bookmark.ts`) reads recipes in your own browser instead, and works on any site with recipe data.

On Blue Apron's orders page it adds a button to each upcoming delivery, which reads every recipe in it. That relies on how Blue Apron's page keeps its data, so it's the part most likely to break if they redesign it. The bookmark on a single recipe's page doesn't depend on that.

Changing `src/bookmark.ts` means replacing the bookmark in your browser.

The deliveries are kept in the `deliveries` table, and `src/deliveries.ts` works out what changed. A recipe that leaves an order is removed only if that order is what brought it in, and it isn't a favorite, edited, or in another delivery.

Adding a recipe you already have counts it (`add_count`) and moves its date to now, instead of saving it twice.

### Variants

A recipe can often be ordered several ways, such as with chorizo or without meat. The bookmark reads them all from the data in the recipe's page, and the ordered item's ID says which one you're getting. That one becomes the recipe (`recipes.variant`), and the others get buttons (`src/variants.ts`). If a change of order switches the variant, a recipe you had edited is kept as an earlier version.

### Changed ingredients

Blue Apron emails you when it replaces an ingredient. `src/swaps.ts` reads those emails and crosses out the original beside the new one. A change counts for the delivery it was sent about, so ordering the recipe again later brings the original back.

An email can be pasted on the Add page, under Manually, or forwarded: the Worker's `email` handler takes mail sent to the address in the `mail_address` setting and rejects the rest. That needs a Cloudflare Email Routing rule for a subdomain. The main page says what each one did until you dismiss it, and the latest 20 can be read on the Devices page.

## Your own changes

The pencil beside an ingredient changes what it is or how much, without opening the edit form. `src/changes.ts` works these out as a page is shown, and the steps get the new name.

- On a recipe, the checkmark shows the new ingredient beside the old one. On the shopping list, it's only for that list, and goes when the recipe leaves it.
- **Update Recipe** replaces the ingredient, and keeps the recipe as it was as an earlier version. It isn't offered for a variant that's not the recipe's own.
- The nutrition figures stay the original's, and the page says so.

## Sizes

A recipe page has ¼×, ½×, 1× and 2× (`?size=quarter`, `?size=half`, `?size=double`), worked out by `src/scale.ts` each time and never saved. Ingredient amounts, the amounts in the steps and servings change, on the page and in what HomeView reads.

Where a line gives both volume and weight, only one shows (`?units=weight`, `src/units.ts`).

Tap a dotted amount, in the ingredients or the steps, to switch it between volume and weight; tap again to switch back. If the recipe gives only one, the other is an estimate, "about 120 g", from what a cup of that ingredient weighs (`src/convert.ts`). Ingredients whose weight isn't known, or varies too much, can't be tapped.

## Salted or unsalted butter

Tap the butter in a recipe, in the ingredients or the steps, to switch between salted and unsalted; tap again to switch back. The recipe's salt changes to match, on the page, in the steps, on HomeView and on the shopping list. `src/butter.ts` works it out each time, taking a stick of salted butter to have about ¼ teaspoon of salt. Brands vary, so it's only a guide. Your choice is remembered for each recipe, which itself isn't changed. A recipe that only says "butter" is taken to mean unsalted.

## Amounts in the steps

"Add the cream" is shown as "Add the cream (¼ cup)", on the page and on HomeView. `src/amounts.ts` works it out from the ingredients each time and never saves it, so every recipe has it, in the size and units being shown. The page also has each ingredient in bold, and salt and pepper even when they aren't listed; HomeView gets plain text, as its recipe data has no way to say bold. Where it can't tell which ingredient a step means, or how much of it, it adds nothing.

## Your own photos

A recipe with no photo shows a drawing for its kind of meal (`src/meal-picture.tsx`). Tap it to add one.

The edit form takes a photo for a recipe, and for each step once it's saved. The browser makes them small first, which also drops where they were taken. The Crop button beside each trims it. A cropped photo is kept along with some of what was around it, so you can widen the crop later. They're kept in the `uploads` table and shown only to you, at `/photo/<id>`. `src/uploads.ts` deletes one when no recipe or earlier version shows it, and updating a recipe from its website leaves yours in place. HomeView gets their addresses, but may not show them, since they need a session.

## Step photos

A step's photo comes from the recipe data's `HowToStep.image`, or from Blue Apron's own data for its variants, and loads from the site it's on. It goes into the JSON-LD too, though Apple doesn't say whether HomeView shows it. `src/photos.ts` matches photos to steps by their words, which keeps them through edits and adds them to recipes saved without any. Photos alone never count as a change to a recipe.

## The Cook page

HomeView's own cooking view leaves out step photos and bold, so `/r/<id>/cook` is one of ours, for any device. It opens on the recipe's photo, with buttons for the ingredients and to start. Then there's a step per slide, swiped sideways. A step that holds several jobs has a bullet for each, and there's a checklist of ingredients always a tap away. Swiping is plain scrolling (`public/cook.css`). `public/cook.js` keeps your place and what's checked for 12 hours, on that device. The recipe's Start Cooking button begins again from the first page, with nothing checked.

A step's photo fills the screen when it's tapped. The button on it puts photos above the steps, at their full width, and the text scrolls over them. That's remembered on each device.

On a large screen everything grows, to be read from a few feet away, and a computer gets arrows in place of swipes. On a small one, swiping up makes Safari put its address bar away. Done Cooking, on the last step, counts the recipe as cooked and closes it. On HomeView, opening the recipe already counted it, so there it only closes.

Text that lists ingredients, even two ("whisk the flour and sugar"), ends in three small lines. Tap it to give each ingredient a line to check off, and tap it again to put it back. This works on the recipe's own page too (`src/split.ts`).

To make several recipes at once, tap Another Recipe on the first page or below the ingredients. Each recipe then has a tab down the left side, in its own color, with a + below them for more. The list to pick from (`/cook`) starts with what's on your shopping list, at the size you chose there. While you pick, the tabs move to the right, with an X above them to go back without picking, and the timers stay below. Starting another recipe from its own page adds a tab too. Closing a recipe, or tapping Done Cooking, closes its tab and leaves its timers running. Timers are shared, and colored to match their recipe's tab. When one finishes, its tab pulses as well, unless it's the one you're on. The tabs are kept on that device. Each closes by itself after twice its recipe's time, counted from when you last used it or its last timer ended: at least 2 hours, at most 12, and 4 if the recipe doesn't say how long it takes.

Times in the steps (`src/times.ts`) are buttons that start a timer. Apple's cooking view starts the system's timers from inside Safari, and no link is known to do that for a web page, so these are the page's own. Each is saved with the time it ends, so it's still right after you leave and come back, but it can only ring while the page is open. A finished one chimes softly and its bar pulses, often for the first minute, then now and then, for five minutes. It counts up from when it ended, and Restart runs the same time again, for the other side. Browsers keep a page silent until it's tapped, so when that's the case there's a Turn On Sound button. If a device stays silent anyway, Timers on the Devices page plays the chime in several ways and shows what the browser says about each. It can also play the chime at the end of a minute of silence, to find out whether a sound that's already playing goes on once the screen locks.

## Nutrition

`src/nutrition.ts` reads what's in one serving from the recipe data, or from Blue Apron's own data for each variant. Lists show the calories, and a recipe's page has the rest. It's for one serving, so half or double the recipe doesn't change it. The edit form can change the calories. Recipes saved without any get them when the bookmark next reads their page, and that never replaces what's there.

Lose It! publishes no address that searches for a food, so the recipe's button copies its name and opens the app, to paste into its search. A recipe can have a link of its own to open instead (`src/loseit.ts`).

## Cooked

Each time a recipe is cooked is a row in `cooked` (`src/cooked.ts`), and uses up a Blue Apron delivery if there's one to use. In a week, cooked Blue Apron recipes are put away under "Cooked".

Opening a recipe on HomeView counts, once in twelve hours. HomeView can't be told apart by its user agent, so `public/app.js` goes by screen size. The Devices page says what size a device reports and whether that counts. There are buttons to count or take back a time by hand.

## Notes, versions, convection and shopping

- Notes belong to a recipe, not a version, and go to HomeView in its description.
- "Paste a new version" files the old one in `versions`. "Use this version" swaps the two.
- Convection (`src/convection.ts`) is one setting for every device. Tap an oven temperature in a step, or the Convection button, to switch. It lowers oven temperatures as pages are shown and never changes what's saved.
- `src/aisles.ts` groups the shopping list by where things are in the shop. What it doesn't know goes under Other.
- `src/shopping.ts` adds up ingredients only when their names match. Ounces join pounds, and an egg counts as a large one.

## Recipes you already have

A recipe is matched by its source address, so adding it again only moves its date and count. If the website's version is different, you can update yours, from there or from the recipe's own page; the old one is kept as an earlier version. Sites that turn servers away, Blue Apron included, update through the bookmark. Pasted text has no address, so it's matched by name, and can be saved as a new version.

## iPhone shortcuts

`npm run shortcut` builds and signs two shortcuts in `public/`, on a Mac. Git ignores them, as Save Recipe has your address in it. Deploy afterwards.

- **Save Recipe**, for the Share menu, does what the bookmark does. Run the command after changing `src/bookmark.ts`, then add the shortcut to the iPhone again.
- **Send to Reminders** gets the shopping list from the page as text and adds each line to a list in Reminders. The page has the steps for setting it up. What's checked on the page is left out.

## Grid and list

The library and Choose Recipes can each show cards or a list. Every device remembers its own choice, in its row in `sessions`.

## Settings

Settings turns parts of the site on or off for every device: the Lose It! button, the tip about HomeView, and the convection oven. They're listed in `src/settings.ts`, and the page is made from that list.

## The demo

`npm run demo` builds the site as plain files in `demo/dist` and shows it. There's no server: a service worker (`demo/worker.ts`) runs the same code as the Worker, over SQLite in WebAssembly, and keeps the database in that browser. `demo/samples.ts` has the recipes and drawings, made up for it. Browsers don't let one site read another, so importing by address doesn't work there; pasting does. Things that need the real site are in `real-site` sections, which the demo shows grayed out and turned off.

`.github/workflows/demo.yml` puts it on GitHub Pages when you run it from the Actions tab, once Pages is turned on in the repository's settings.

## Backup

Settings, then the link to devices and backup, then Backup. The file has every recipe, delivery and version, in the same shape as the database tables. Photos you added yourself aren't in it.

## License

MIT, in `LICENSE`. This isn't affiliated with Apple or Blue Apron.
