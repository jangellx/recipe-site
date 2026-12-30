// The Markdown a description may have: bullets, numbers, headings, bold, italics and links. It's only read here;
// src/pages.tsx turns it into HTML, so text from other websites is escaped like everything else.

export type Inline = string | { bold: string } | { italic: string } | { link: string; to: string };
export type Block = { kind: "heading"; text: string } | { kind: "text"; lines: string[] } | { kind: "bullets" | "numbers"; items: string[]; start?: number };

const BULLET = /^[-*+•–]\s+(.+)$/;
const NUMBER = /^(\d{1,3})[.)]\s+(.+)$/;

export function blocks(text: string): Block[] {
  const all: Block[] = [];
  let gap = true; // A blank line starts a new paragraph, but a list can go on after one
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const last = all.at(-1);
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    const bullet = line.match(BULLET);
    const number = line.match(NUMBER);
    if (!line) gap = true;
    else if (/^([-*_]\s*){3,}$/.test(line)) gap = true;
    else {
      if (heading) all.push({ kind: "heading", text: heading[1] });
      else if (bullet) last?.kind === "bullets" ? last.items.push(bullet[1]) : all.push({ kind: "bullets", items: [bullet[1]] });
      else if (number) last?.kind === "numbers" ? last.items.push(number[2]) : all.push({ kind: "numbers", items: [number[2]], start: Number(number[1]) });
      // An indented line carries on the item above.
      else if (!gap && /^\s/.test(raw) && last && "items" in last) last.items.push(`${last.items.pop()} ${line}`);
      else if (!gap && last?.kind === "text") last.lines.push(line);
      else all.push({ kind: "text", lines: [line] });
      gap = false;
    }
  }
  return all;
}

// Asterisks and underscores within a word, or with spaces around them, are only themselves.
const MARKS = /\[([^\][]+)\]\((https:\/\/[^\s()]+)\)|\*\*(\S(?:.*?\S)?)\*\*|(?<!\w)__(\S(?:.*?\S)?)__(?!\w)|(?<![\w*])\*([^*\s](?:[^*]*[^*\s])?)\*(?![\w*])|(?<!\w)_([^_\s](?:[^_]*[^_\s])?)_(?!\w)/g;

export function inline(text: string): Inline[] {
  const parts: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(MARKS)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    const [, link, to, bold, bold2, italic, italic2] = m;
    parts.push(link ? { link, to } : bold ?? bold2 ? { bold: bold ?? bold2 } : { italic: italic ?? italic2 });
    at = m.index + m[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

const words = (text: string) => inline(text).map((p) => (typeof p === "string" ? p : "bold" in p ? p.bold : "italic" in p ? p.italic : p.link)).join("");

/** Without its marks, for HomeView, which shows text as it is. */
export const withoutMarkdown = (text: string) => blocks(text).map((b) =>
  b.kind === "heading" ? words(b.text)
    : b.kind === "text" ? b.lines.map(words).join("\n")
      : b.items.map((item, i) => `${b.kind === "bullets" ? "•" : `${b.start! + i}.`} ${words(item)}`).join("\n")).join("\n\n");
