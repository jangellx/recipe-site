// Finds how long things take in a step's text, so the Cook page can offer a timer for each.
export type Time = { text: string; seconds: number };

const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15,
  twenty: 20, "twenty-five": 25, thirty: 30, forty: 40, "forty-five": 45, sixty: 60, half: 0.5, "half a": 0.5, "half an": 0.5,
};
const GLYPHS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };
const UNIT = "(hours?|hrs?|minutes?|mins?|seconds?|secs?)\\b";
const NUMBER = `(?:\\d+(?:\\.\\d+)?(?:\\s+\\d\\/\\d|\\s*[½¼¾⅓⅔])?|\\d\\/\\d|[½¼¾⅓⅔]|(?:${Object.keys(WORDS).sort((a, b) => b.length - a.length).join("|")})(?=[\\s-]))`;
const TIME = new RegExp(`(?<![\\w.,/-])(${NUMBER})(?:\\s*(?:-|–|—|to|or)\\s*${NUMBER})?[\\s-]*${UNIT}(?:(\\s*(?:-|–|—|to|or)\\s*${NUMBER}[\\s-]*${UNIT})|((?:\\s*,)?(?:\\s+and)?\\s+(${NUMBER})[\\s-]*${UNIT}))?`, "gi");

function number(s: string): number {
  const said = s.toLowerCase();
  if (said in WORDS) return WORDS[said];
  const [, whole, over, under, glyph] = said.match(/^(?:(\d+(?:\.\d+)?)(?!\/))?\s*(?:(\d)\/(\d))?\s*([½¼¾⅓⅔])?$/) ?? [];
  return Number(whole ?? 0) + (under ? Number(over) / Number(under) : 0) + (GLYPHS[glyph] ?? 0);
}
const unit = (u: string) => (/^h/i.test(u) ? 3600 : /^m/i.test(u) ? 60 : 1);

/** The text in pieces. For "8 to 10 minutes" the timer is 8: better to look too early than too late. */
export function timePieces(text: string): (string | Time)[] {
  const out: (string | Time)[] = [];
  let at = 0;
  TIME.lastIndex = 0;
  for (let m; (m = TIME.exec(text)); ) {
    const [, first, u, , , tail, more, u2] = m;
    // "1 hour 20 minutes" is one time, but "5 minutes, 2 minutes" is two.
    const both = tail && unit(u2) < unit(u);
    const all = both ? m[0] : m[0].slice(0, m[0].length - (tail?.length ?? 0));
    TIME.lastIndex = m.index + all.length;
    // "Stirring every 5 minutes" isn't how long it takes.
    if (/\b(every|each)\s+$/i.test(text.slice(0, m.index))) continue;
    const seconds = Math.round(number(first) * unit(u) + (both ? number(more) * unit(u2) : 0));
    if (!(seconds >= 5 && seconds <= 86_400)) continue;
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ text: all, seconds });
    at = m.index + all.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
