// The demo's recipes and drawings, made up for it. Nothing here comes from another site.
import type { Recipe } from "../src/recipe";
import { toBase64 } from "../src/uploads.ts";

type Sample = Omit<Recipe, "image" | "source_url" | "steps"> & {
  steps: [title: string, text: string, picture?: string][];
  picture: string;
  favorite?: boolean;
  notes?: string;
  daysAgo: number;
};

const svg = (table: string, inside: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="${table}"/>${inside}</svg>`;
const circle = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const dots = (places: [number, number][], r: number, fill: string) => places.map(([x, y]) => circle(x, y, r, fill)).join("");
const leaf = (x: number, y: number, turn: number, fill = "#4f8a3c") => `<ellipse cx="${x}" cy="${y}" rx="46" ry="19" fill="${fill}" transform="rotate(${turn} ${x} ${y})"/>`;
const plate = circle(600, 465, 372, "#00000018") + circle(600, 450, 370, "#fbf8f1") + circle(600, 450, 290, "#f0eadd");
const pan = `<rect x="905" y="405" width="295" height="80" rx="40" fill="#2f3437"/>` + circle(600, 450, 380, "#2f3437") + circle(600, 450, 340, "#454c50");
const tray = `<rect x="130" y="110" width="940" height="680" rx="50" fill="#8d979c"/><rect x="165" y="145" width="870" height="610" rx="30" fill="#b9c2c6"/>`;
const wedge = (x: number, y: number, turn: number, outside: string, inside: string) =>
  `<g transform="translate(${x} ${y}) rotate(${turn})"><path d="M-75 0a75 75 0 0 0 150 0z" fill="${outside}"/><path d="M-58 0a58 58 0 0 0 116 0z" fill="${inside}"/></g>`;
const taco = (x: number, turn: number) => `<g transform="translate(${x} 450) rotate(${turn})">
  <path d="M-165 95a165 185 0 0 1 330 0z" fill="#c98a36"/>${dots([[-115, -25], [-60, -68], [0, -82], [60, -68], [115, -25]], 34, "#3a2430")}${dots([[-88, -52], [-28, -84], [34, -84], [90, -50]], 24, "#d8432f")}
  ${leaf(-60, -78, 30)}${leaf(62, -84, -30)}<path d="M-165 100a165 150 0 0 1 330 0z" fill="#e8b15a"/></g>`;
const cookie = (x: number, y: number, r = 118) => circle(x, y + 9, r, "#00000022") + circle(x, y, r, "#c98d4b") + circle(x, y, r * 0.82, "#d79f5e")
  + dots([[x - r * 0.4, y - r * 0.35], [x + r * 0.35, y - r * 0.45], [x + r * 0.05, y + r * 0.1], [x - r * 0.45, y + r * 0.4], [x + r * 0.5, y + r * 0.35]], r * 0.13, "#4a2b1b");
const thigh = (x: number, y: number, turn: number) => `<g transform="translate(${x} ${y}) rotate(${turn})"><ellipse rx="150" ry="100" fill="#a65e22"/><ellipse rx="125" ry="76" cy="-10" fill="#cd8434"/></g>`;
const potatoes: [number, number][] = [[260, 250], [370, 210], [250, 640], [380, 690], [560, 660], [690, 220], [930, 250], [940, 640], [820, 690], [560, 220], [230, 450], [970, 440]];

const PICTURES: Record<string, string> = {
  soup: svg("#d9c7a8", plate + circle(600, 450, 255, "#c8452a") + circle(600, 450, 228, "#dc5a35")
    + `<path d="M470 430c60-90 200-80 220 0s-110 130-160 80 20-90 80-70" fill="none" stroke="#fbeedd" stroke-width="20" stroke-linecap="round"/>` + leaf(640, 560, 25) + leaf(720, 530, -30)),
  chicken: svg("#e6ddcd", tray + dots(potatoes, 52, "#e3b75c") + dots(potatoes, 34, "#f0cc7c")
    + thigh(470, 380, -12) + thigh(760, 410, 14) + thigh(620, 560, -4) + wedge(420, 545, 20, "#e7b91e", "#f8e07a") + wedge(840, 290, 200, "#e7b91e", "#f8e07a") + leaf(610, 330, 40) + leaf(800, 560, -20)),
  potatoes: svg("#e6ddcd", tray + dots(potatoes, 62, "#e3b75c") + dots(potatoes, 42, "#f0cc7c") + leaf(600, 430, 20) + leaf(720, 500, -35)),
  tacos: svg("#2f7f86", `<rect x="60" y="560" width="1080" height="130" rx="65" fill="#f4efe4"/>` + taco(290, -5) + taco(600, 0) + taco(910, 5) + wedge(480, 740, 10, "#5c9a35", "#c6e08a") + wedge(730, 745, -8, "#5c9a35", "#c6e08a")),
  beans: svg("#d9c7a8", pan + dots([[470, 330], [600, 290], [730, 350], [420, 470], [550, 430], [680, 470], [800, 480], [480, 600], [620, 590], [740, 610]], 48, "#3a2430") + dots([[530, 370], [660, 380], [610, 510], [500, 530], [740, 540]], 30, "#d8432f") + leaf(400, 380, 60) + leaf(700, 270, 10)),
  cornbread: svg("#7d5a43", pan + circle(600, 450, 305, "#d99a2b") + circle(600, 450, 282, "#efbd4d")
    + `<path d="M600 145v610M336 298l528 304M336 602l528-304" stroke="#c98922" stroke-width="10"/><rect x="555" y="405" width="90" height="78" rx="12" fill="#fff1b8"/>`),
  cookies: svg("#cfdcd8", `<rect x="150" y="120" width="900" height="660" rx="36" fill="#f6f1e7"/>` + cookie(370, 300) + cookie(640, 270) + cookie(880, 340) + cookie(460, 580) + cookie(740, 590)),
};

const SAMPLES: Sample[] = [
  {
    title: "Roasted Tomato Soup", type: "Soup & Salad", servings: "4 servings", prep_minutes: 10, cook_minutes: 40, total_minutes: 50, daysAgo: 1, favorite: true, picture: "soup",
    description: "Roasting does most of the work, and a little cream rounds it off.",
    ingredients: ["2 lb plum tomatoes", "1 yellow onion", "4 cloves garlic", "2 tbsp olive oil", "1 tsp salt", "2 cups vegetable broth", "½ cup heavy cream", "¼ cup basil leaves"],
    steps: [
      ["Roast the vegetables", "Heat the oven to 425°F. Halve the tomatoes and cut the onion into wedges. Put them on a baking sheet with the garlic, then toss with the olive oil and salt."],
      ["Roast the vegetables", "Roast for 30 to 35 minutes, until the edges of the tomatoes are dark."],
      ["Simmer and blend", "Move everything to a pot and add the vegetable broth. Simmer for 5 minutes."],
      ["Simmer and blend", "Take the pot off the heat and blend until smooth. If you use a countertop blender, leave its lid open a crack for the steam."],
      ["Finish", "Stir in the heavy cream, taste for salt, and scatter the basil over the top.", "soup"],
    ],
    nutrition: { calories: 245, protein: 4, fat: 18, carbs: 18 },
  },
  {
    title: "Sheet Pan Lemon Chicken and Potatoes", type: "Main", servings: "4 servings", prep_minutes: 15, cook_minutes: 45, total_minutes: 60, daysAgo: 3, picture: "chicken",
    description: "One pan, crisp potatoes, and enough lemon to wake it all up.",
    ingredients: ["8 bone-in chicken thighs", "1½ lb small potatoes", "3 tbsp olive oil", "2 lemons", "2 tsp dried oregano", "1½ tsp salt", "½ tsp black pepper"],
    steps: [
      ["Start the potatoes", "Heat the oven to 425°F. Halve the potatoes and toss them on a large sheet pan with half of the olive oil. Roast for 15 minutes.", "potatoes"],
      ["Season the chicken", "Pat the chicken dry. Rub it with the oregano, salt, pepper and the rest of the olive oil. Cut the lemons into wedges."],
      ["Roast together", "Set the chicken among the potatoes, skin side up, with the lemons around it. Roast for 30 to 35 minutes, until the thickest part of the chicken reaches 165°F.", "chicken"],
      ["Rest and serve", "Rest for 5 minutes, then squeeze the roasted lemons over everything."],
    ],
    nutrition: { calories: 610, protein: 42, fat: 36, carbs: 30 },
  },
  {
    title: "Black Bean Tacos", type: "Main", servings: "2 servings", prep_minutes: 10, cook_minutes: 10, total_minutes: 20, daysAgo: 6, picture: "tacos", notes: "Good with a fried egg on top.",
    description: "Pantry tacos for a night when nobody went shopping.",
    ingredients: ["6 corn tortillas", "1 can (15 oz) black beans", "1 cup cherry tomatoes", "1 tbsp olive oil", "1 tsp ground cumin", "½ tsp chili powder", "¼ cup sour cream", "1 lime", "¼ cup cilantro"],
    steps: [
      ["Cook the beans", "Drain and rinse the black beans. Halve the tomatoes. Heat the olive oil in a pan over medium heat, then add the cumin and chili powder and stir for 30 seconds."],
      ["Cook the beans", "Add the black beans and tomatoes with a splash of water. Cook for 6 to 8 minutes, mashing a few beans as you go.", "beans"],
      ["Put them together", "Warm the tortillas in a dry pan for 30 seconds on each side. Fill them with the beans, then top with the sour cream, cilantro and a squeeze of lime.", "tacos"],
    ],
    nutrition: { calories: 430, protein: 16, fat: 15, carbs: 62 },
  },
  {
    title: "Skillet Cornbread", type: "Bread", servings: "8 slices", prep_minutes: 10, cook_minutes: 22, total_minutes: 32, daysAgo: 12, picture: "cornbread",
    description: "Crisp at the edges, because the pan is hot before the batter goes in.",
    ingredients: ["1¼ cups cornmeal", "¾ cup all-purpose flour", "2 tbsp sugar", "2 tsp baking powder", "½ tsp baking soda", "¾ tsp salt", "1¼ cups buttermilk", "2 eggs", "6 tbsp butter"],
    steps: [
      ["", "Put a 10-inch cast-iron skillet in the oven and heat it to 425°F."],
      ["", "Whisk the cornmeal, flour, sugar, baking powder, baking soda and salt in a large bowl. Whisk the buttermilk and eggs in another."],
      ["", "Carefully take out the hot skillet and melt the butter in it. Pour most of it into the buttermilk mixture, leaving enough to coat the pan."],
      ["", "Stir the wet mixture into the dry until just combined, then scrape the batter into the skillet."],
      ["", "Bake for 20 to 22 minutes, until a toothpick comes out clean. Cool for 10 minutes before slicing."],
    ],
    nutrition: { calories: 245, protein: 6, fat: 11, carbs: 31 },
  },
  {
    title: "Oatmeal Chocolate Chip Cookies", type: "Dessert", servings: "24 cookies", prep_minutes: 15, cook_minutes: 12, total_minutes: 27, daysAgo: 20, favorite: true, picture: "cookies",
    description: "Soft in the middle. Try them at half size when 24 is too many.",
    ingredients: ["½ cup butter, softened", "½ cup brown sugar", "¼ cup granulated sugar", "1 egg", "1 tsp vanilla extract", "¾ cup all-purpose flour", "½ tsp baking soda", "¼ tsp salt", "1½ cups rolled oats", "1 cup chocolate chips"],
    steps: [
      ["Make the dough", "Heat the oven to 350°F and line two baking sheets with parchment. Beat the butter, brown sugar and granulated sugar for 2 minutes, until fluffy."],
      ["Make the dough", "Beat in the egg and vanilla. Stir in the flour, baking soda and salt, then the oats and chocolate chips."],
      ["Bake", "Drop heaped tablespoons of dough onto the sheets, 2 inches apart. Bake for 10 to 12 minutes, until the edges are golden and the middles still look soft."],
      ["Bake", "Leave on the sheets for 5 minutes, then move to a rack to cool.", "cookies"],
    ],
    nutrition: { calories: 135, protein: 2, fat: 6, carbs: 18 },
  },
];

/** The same ID each time, in the form src/uploads.ts gives a photo, so editing a recipe keeps its picture. */
const pictureId = (name: string) => (Object.keys(PICTURES).indexOf(name) + 1).toString(16).padStart(32, "0");

export async function addSamples(db: D1Database, at: number): Promise<void> {
  const address = (name: string) => `/photo/${pictureId(name)}`;
  await db.batch([
    ...Object.entries(PICTURES).map(([name, picture]) => db.prepare("INSERT INTO uploads (id, type, data, created_at) VALUES (?, 'image/svg+xml', ?, ?)")
      .bind(pictureId(name), toBase64(new TextEncoder().encode(picture)), at)),
    ...SAMPLES.map((s, i) => db.prepare(
      `INSERT INTO recipes (id, title, description, image, type, servings, prep_minutes, cook_minutes, total_minutes, ingredients, steps, nutrition, favorite, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(`sample${i + 1}`, s.title, s.description, address(s.picture), s.type, s.servings, s.prep_minutes, s.cook_minutes, s.total_minutes, JSON.stringify(s.ingredients),
      JSON.stringify(s.steps.map(([title, text, picture]) => ({ title, text, ...(picture && { image: address(picture) }) }))), JSON.stringify(s.nutrition), s.favorite ? 1 : 0, s.notes ?? "", at - s.daysAgo * 86400)),
  ]);
}
