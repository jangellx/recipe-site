import { test } from "node:test";
import assert from "node:assert/strict";
import { byWeek } from "../src/weeks.ts";

const at = (iso: string) => ({ created_at: Date.parse(iso) / 1000 });
const now = at("2026-12-22T20:00:00-05:00").created_at; // A Tuesday
const labels = (...times: string[]) => byWeek(times.map(at), "America/New_York", now).map((w) => `${w.label}: ${w.items.length}`);

test("weeks run Monday to Sunday in local time", () => {
  assert.deepEqual(labels("2026-12-22T12:00:00-05:00", "2026-12-21T00:30:00-05:00", "2026-12-20T23:30:00-05:00", "2026-12-14T00:00:00-05:00", "2026-12-13T12:00:00-05:00"),
    ["This week: 2", "Last week: 2", "Week of Dec 7: 1"]);
});

test("other years are named, across clock changes too", () => {
  assert.deepEqual(labels("2026-11-01T23:30:00-05:00", "2026-10-26T00:10:00-04:00", "2025-12-30T12:00:00-05:00"), ["Week of Oct 26: 2", "Week of Dec 29, 2025: 1"]);
  assert.deepEqual(labels(), []);
});

test("deliveries go by delivery date: this week, then ahead, then back", () => {
  const d = (delivery: string) => ({ ...at("2026-12-22T12:00:00-05:00"), delivery });
  assert.deepEqual(byWeek([d("2026-12-01"), d("2026-12-16"), d("2026-12-23"), d("2026-12-29"), d("2027-01-05")], "America/New_York", now).map((w) => w.label),
    ["This week", "Next week", "Week of Jan 4, 2027", "Last week", "Week of Nov 30"]);
});
