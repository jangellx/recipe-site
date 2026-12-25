// A drawing for each kind of meal, where a recipe has no photo. It's never in the JSON-LD, so HomeView doesn't show it.
const DRAWINGS: Record<string, string> = {
  Main: "M7.5 12a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M10 12a2 2 0 0 1 2-2M2.5 5v3.5a1.5 1.5 0 0 0 3 0V5M4 5v14M20.5 19V5c-1.7 1.2-2.2 4-2.2 7.5h2.2",
  Side: "M3 12.5h18a9 7.5 0 0 1-18 0ZM6.2 10a1.8 1.8 0 1 1 3.6 0M10.2 8.5a1.8 1.8 0 1 1 3.6 0M14.2 10a1.8 1.8 0 1 1 3.6 0",
  "Soup & Salad": "M3 12h18a9 8 0 0 1-18 0ZM8 9c-1.2-1.5 1.2-2.5 0-4M12 9c-1.2-1.5 1.2-2.5 0-4M16 9c-1.2-1.5 1.2-2.5 0-4",
  Breakfast: "M12 4c3.5-.5 5 2 7 4.2s1.8 6-.8 7.8-3.7 4-7.7 3.5S4.2 16.5 4 12.5 7.5 4.6 12 4ZM8.8 12a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0",
  Appetizer: "M4 20l3-3M10.3 13.7l.8-.8M14.4 9.6l1-1M18 6l2-2M6.3 15.7a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0-4.8 0M10.3 11.3a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0M14.7 7.3a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0",
  Bread: "M5.5 11.5A3.6 3.6 0 0 1 7 5h10a3.6 3.6 0 0 1 1.5 6.5V19h-13ZM10 9v3M14 9v3",
  Dessert: "M6 12.5h12L16.5 20h-9ZM6.3 12.5a2.8 2.8 0 0 1 .7-5.5 5.2 4.2 0 0 1 10 0 2.8 2.8 0 0 1 .7 5.5M10.3 15l.4 2.5M13.7 15l-.4 2.5",
  Drink: "M6 7h12l-1.5 13h-9ZM6.5 11h11M13 7l1.5-4H17",
  Sauce: "M10 3h4v3.5l2.5 3V20h-9V9.5l2.5-3ZM7.5 12.5h9M7.5 16.5h9",
  Other: "M5 10.5h14V17a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3ZM3 12.5h2M19 12.5h2M6 10.5a6 4 0 0 1 12 0M12 6.5V5",
};

export const MealPicture = ({ type }: { type: string }) => (
  <svg class="meal" viewBox="-18 -9 60 45" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={DRAWINGS[type] ?? DRAWINGS.Other} /></svg>
);
