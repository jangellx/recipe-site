import { test } from "node:test";
import assert from "node:assert/strict";
import { blocks, inline, withoutMarkdown } from "../src/markdown.ts";

test("paragraphs, lists and headings", () => {
  assert.deepEqual(blocks("Chewy.\r\nQuick.\r\n\r\n## Why flat?\r\nA few causes:\r\n- Warm pans\r\n  and warm dough\r\n\r\n- Soft butter\r\n\r\n2. Chill\r\n3) Bake\r\nEnjoy."), [
    { kind: "text", lines: ["Chewy.", "Quick."] },
    { kind: "heading", text: "Why flat?" },
    { kind: "text", lines: ["A few causes:"] },
    { kind: "bullets", items: ["Warm pans and warm dough", "Soft butter"] },
    { kind: "numbers", items: ["Chill", "Bake"], start: 2 },
    { kind: "text", lines: ["Enjoy."] },
  ]);
  assert.deepEqual(blocks(""), []);
});

test("bold, italics and links", () => {
  assert.deepEqual(inline("**Warm pans:** melt *butter* __too__ _soon_, says [a baker](https://example.com/a)."), [
    { bold: "Warm pans:" }, " melt ", { italic: "butter" }, " ", { bold: "too" }, " ", { italic: "soon" }, ", says ", { link: "a baker", to: "https://example.com/a" }, ".",
  ]);
  // Only web addresses, and nothing that merely has the characters in it.
  for (const same of ["[x](javascript:alert(1))", "[x](http://example.com)", "2 * 3 * 4", "a_b_c", "*see the note", "5 - 6 minutes", "<b>hi</b>"]) assert.deepEqual(inline(same), [same]);
});

test("HomeView gets it without the marks", () => {
  assert.equal(withoutMarkdown("**Chewy** and quick.\n\n# Why flat?\n- *Warm* pans\n- Soft butter\n\n1. Chill"), "Chewy and quick.\n\nWhy flat?\n\n• Warm pans\n• Soft butter\n\n1. Chill");
  assert.equal(withoutMarkdown("Plain text.\nTwo lines."), "Plain text.\nTwo lines.");
});
