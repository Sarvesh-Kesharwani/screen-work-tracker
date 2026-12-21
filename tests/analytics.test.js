import test from "node:test";
import assert from "node:assert/strict";
import {
  PRICING,
  buildDayTimeline,
  costForTokens,
  createConicGradient,
  effectiveUsdRate,
  entriesForLocalDay,
  estimateDailyCost,
  formatDuration,
  summarizeEntries,
  totalUsage,
} from "../src/analytics.js";

function entry(iso, category, tokens = 1000) {
  return {
    id: iso,
    capturedAt: iso,
    status: "ok",
    category,
    inputTokens: tokens,
  };
}

test("filters successful captures to the current local day", () => {
  const now = new Date(2026, 11, 21, 14, 30);
  const entries = [
    entry(new Date(2026, 11, 21, 9, 0).toISOString(), "dsc-project"),
    entry(new Date(2026, 11, 20, 23, 59).toISOString(), "timepass"),
    { ...entry(new Date(2026, 11, 21, 10, 0).toISOString(), "timepass"), status: "error" },
  ];
  assert.equal(entriesForLocalDay(entries, now).length, 1);
  assert.equal(entriesForLocalDay(entries, now)[0].category, "dsc-project");
});

test("summarizes category minutes and includes custom categories", () => {
  const entries = [
    entry("2026-12-21T09:00:00.000Z", "dsc-project"),
    entry("2026-12-21T09:01:00.000Z", "dsc-project"),
    entry("2026-12-21T09:02:00.000Z", "timepass"),
    entry("2026-12-21T09:03:00.000Z", "reading"),
  ];
  const result = summarizeEntries(entries, ["dsc-project", "timepass"]);
  assert.equal(result.samples, 4);
  assert.equal(result.trackedMinutes, 4);
  assert.deepEqual(result.categories, { "dsc-project": 2, timepass: 1, reading: 1 });
});

test("builds a 48-slice local-day timeline with gaps and a dominant category", () => {
  const now = new Date(2026, 11, 21, 12, 0);
  const at = (hour, minute) => new Date(2026, 11, 21, hour, minute).toISOString();
  const entries = [
    entry(at(10, 0), "dsc-project"),
    entry(at(10, 1), "timepass"),
    entry(at(10, 2), "dsc-project"),
  ];
  const timeline = buildDayTimeline(entries, now, 48);
  assert.equal(timeline.length, 48);
  assert.equal(timeline.filter((slice) => slice.category).length, 1);
  const populated = timeline.find((slice) => slice.category);
  assert.equal(populated.category, "dsc-project");
  assert.equal(populated.minutes, 3);
  assert.ok(timeline.filter((slice) => !slice.category).length >= 46);
});

test("formats durations compactly", () => {
  assert.equal(formatDuration(0), "0m");
  assert.equal(formatDuration(45), "45m");
  assert.equal(formatDuration(60), "1h");
  assert.equal(formatDuration(61), "1h 1m");
});

test("each capture contributes the cadence active when it was taken", () => {
  const now = new Date(2026, 11, 21, 12, 0);
  const entries = [
    {
      ...entry(new Date(2026, 11, 21, 10, 0).toISOString(), "dsc-project"),
      intervalMinutes: 1,
    },
    {
      ...entry(new Date(2026, 11, 21, 10, 2).toISOString(), "dsc-project"),
      intervalMinutes: 2,
    },
    {
      ...entry(new Date(2026, 11, 21, 10, 5).toISOString(), "timepass"),
      intervalMinutes: 3,
    },
  ];
  const summary = summarizeEntries(entries, ["dsc-project", "timepass"]);
  assert.equal(summary.samples, 3);
  assert.equal(summary.trackedMinutes, 6);
  assert.deepEqual(summary.categories, { "dsc-project": 3, timepass: 3 });
  const timeline = buildDayTimeline(entries, now, 48);
  assert.equal(timeline.reduce((sum, slice) => sum + slice.minutes, 0), 6);
});

test("applies the documented introductory and standard Jev rates", () => {
  assert.equal(effectiveUsdRate(new Date("2026-12-31T23:59:59Z")), 0.021);
  assert.equal(effectiveUsdRate(new Date("2027-01-01T00:00:00Z")), 0.042);
  const intro = costForTokens(1_000_000, new Date("2026-12-21T00:00:00Z"));
  assert.ok(Math.abs(intro.usd - 0.021) < 1e-12);
  assert.ok(Math.abs(intro.inr - 0.021 * PRICING.usdToInr) < 1e-10);
});

test("estimates a 16-hour day from 960 calls and measured input tokens", () => {
  const intro = estimateDailyCost({
    averageInputTokens: 2_000,
    now: new Date("2026-12-21T00:00:00Z"),
  });
  assert.equal(intro.captures, 960);
  assert.equal(intro.inputTokens, 1_920_000);
  assert.ok(Math.abs(intro.usd - 0.04032) < 1e-12);
  assert.ok(Math.abs(intro.inr - 3.733032) < 0.001);

  const standard = estimateDailyCost({
    averageInputTokens: 2_000,
    now: new Date("2027-01-01T00:00:00Z"),
  });
  assert.ok(Math.abs(standard.usd - 0.08064) < 1e-12);
});

test("daily call count and cost scale with a 2- or 3-minute cadence", () => {
  const twoMinutes = estimateDailyCost({
    averageInputTokens: 5_185,
    intervalMinutes: 2,
    now: new Date("2026-12-21T00:00:00Z"),
  });
  assert.equal(twoMinutes.captures, 480);
  assert.equal(twoMinutes.intervalMinutes, 2);
  assert.ok(Math.abs(twoMinutes.usd - 0.0522648) < 1e-12);

  const threeMinutes = estimateDailyCost({
    averageInputTokens: 5_185,
    intervalMinutes: 3,
    now: new Date("2026-12-21T00:00:00Z"),
  });
  assert.equal(threeMinutes.captures, 320);
  assert.equal(threeMinutes.intervalMinutes, 3);
  assert.ok(Math.abs(threeMinutes.usd - 0.0348432) < 1e-12);
});

test("aggregates measured usage and ignores failed captures", () => {
  const result = totalUsage([
    entry("2026-12-21T09:00:00.000Z", "timepass", 1200),
    entry("2026-12-21T09:01:00.000Z", "dsc-project", 1800),
    {
      ...entry("2026-12-21T09:01:30.000Z", "outside-scope", 900),
      status: "ignored",
    },
    { id: "bad", status: "error", capturedAt: "2026-12-21T09:02:00.000Z", inputTokens: 9999 },
  ]);
  assert.equal(result.inputTokens, 3900);
  assert.equal(result.captures, 3);
  assert.equal(result.averageInputTokens, 1300);
});

test("keeps outside-scope and failed frames out of tracked time", () => {
  const now = new Date(2026, 11, 21, 12, 0);
  const entries = [
    entry(new Date(2026, 11, 21, 11, 58).toISOString(), "dsc-project"),
    {
      ...entry(new Date(2026, 11, 21, 11, 59).toISOString(), "outside-scope"),
      status: "ignored",
    },
    { id: "failed", status: "error", capturedAt: new Date(2026, 11, 21, 12, 0).toISOString() },
  ];
  const today = entriesForLocalDay(entries, now);
  assert.equal(today.length, 1);
  assert.equal(today[0].category, "dsc-project");
  const summary = summarizeEntries(entries, ["dsc-project", "timepass", "wiki-watch"]);
  assert.equal(summary.trackedMinutes, 1);
  assert.equal(summary.samples, 1);
});

test("cost average can exclude usage from an older classifier rubric", () => {
  const result = totalUsage(
    [
      { ...entry("2026-12-21T09:00:00.000Z", "dsc-project", 4500), rubricVersion: 1 },
      { ...entry("2026-12-21T09:01:00.000Z", "dsc-project", 5000), rubricVersion: 2 },
      {
        ...entry("2026-12-21T09:02:00.000Z", "outside-scope", 5200),
        status: "ignored",
        rubricVersion: 2,
      },
    ],
    2,
  );
  assert.equal(result.captures, 2);
  assert.equal(result.inputTokens, 10_200);
  assert.equal(result.averageInputTokens, 5_100);
});

test("tracked-time analytics exclude entries from a superseded rubric", () => {
  const now = new Date(2026, 11, 21, 12, 0);
  const entries = [
    {
      ...entry(new Date(2026, 11, 21, 11, 57).toISOString(), "dsc-project", 4500),
      rubricVersion: 1,
    },
    {
      ...entry(new Date(2026, 11, 21, 11, 58).toISOString(), "dsc-project", 5000),
      rubricVersion: 2,
    },
    {
      ...entry(new Date(2026, 11, 21, 11, 59).toISOString(), "outside-scope", 5200),
      status: "ignored",
      rubricVersion: 2,
    },
  ];
  const current = entriesForLocalDay(entries, now, 2);
  assert.equal(current.length, 1);
  const summary = summarizeEntries(entries, ["dsc-project"], 1, 2);
  assert.equal(summary.trackedMinutes, 1);
  const timeline = buildDayTimeline(entries, now, 48, 1, 2);
  assert.equal(timeline.reduce((sum, slice) => sum + slice.minutes, 0), 1);
});

test("renders a conic gradient from category totals", () => {
  const gradient = createConicGradient(
    { work: 30, leisure: 10 },
    { work: "#dcff64", leisure: "#ff7966" },
    40,
  );
  assert.match(gradient, /^conic-gradient\(#dcff64 0\.00deg 270\.00deg/);
  assert.match(gradient, /#ff7966 270\.00deg 360\.00deg/);
});
