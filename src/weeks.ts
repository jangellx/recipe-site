const DAY = 86_400_000;

/** A moment's date in a time zone, as YYYY-MM-DD (which is how en-CA writes dates). */
export const localDate = (seconds: number, zone: string) =>
  new Date(seconds * 1000).toLocaleDateString("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });

/** The Monday of a date's week, as midnight UTC. */
function monday(date: string): number {
  const day = Date.parse(date);
  return day - ((new Date(day).getUTCDay() + 6) % 7) * DAY;
}

/**
 * Splits a list into weeks that start on Monday: by delivery date if there is one, else by when it
 * was added. This week comes first, then the weeks ahead, then the past from the latest back.
 */
export function byWeek<T extends { created_at: number; delivery?: string | null }>(list: T[], zone: string, now: number): { label: string; when: "now" | "upcoming" | "older"; items: T[] }[] {
  const current = monday(localDate(now, zone));
  const weeks = new Map<number, T[]>();
  for (const item of list) {
    const start = monday(item.delivery ?? localDate(item.created_at, zone));
    weeks.set(start, [...(weeks.get(start) ?? []), item]);
  }
  const rank = (start: number) => (start >= current ? start - current : 1e15 - start);
  return [...weeks].sort(([a], [b]) => rank(a) - rank(b)).map(([start, items]) => {
    const date = new Date(start);
    const year = date.getUTCFullYear() === new Date(current).getUTCFullYear() ? undefined : "numeric";
    const near = ({ [-1]: "Last week", 0: "This week", 1: "Next week" } as Record<number, string>)[(start - current) / DAY / 7];
    return { items, when: start === current ? "now" : start > current ? "upcoming" : "older", label: near ?? `Week of ${date.toLocaleDateString("en-US", { month: "short", day: "numeric", year, timeZone: "UTC" })}` };
  });
}
