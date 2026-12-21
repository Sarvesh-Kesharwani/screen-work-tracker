import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_AFK_THRESHOLD_MINUTES,
  MAX_AFK_THRESHOLD_MINUTES,
  MIN_AFK_THRESHOLD_MINUTES,
  normalizeAfkThresholdMinutes,
  shouldSkipForAfk,
} from "../src/activity.js";

test("normalizes AFK thresholds and defaults missing values to five minutes", () => {
  assert.equal(normalizeAfkThresholdMinutes(undefined), DEFAULT_AFK_THRESHOLD_MINUTES);
  assert.equal(normalizeAfkThresholdMinutes("garbage"), 5);
  assert.equal(normalizeAfkThresholdMinutes(0), MIN_AFK_THRESHOLD_MINUTES);
  assert.equal(normalizeAfkThresholdMinutes(999), MAX_AFK_THRESHOLD_MINUTES);
  assert.equal(normalizeAfkThresholdMinutes(2.6), 3);
});

test("AFK gate skips at the exact threshold and stays active below it", () => {
  assert.equal(shouldSkipForAfk(299, 5), false);
  assert.equal(shouldSkipForAfk(300, 5), true);
  assert.equal(shouldSkipForAfk(59, 1), false);
  assert.equal(shouldSkipForAfk(60, 1), true);
  assert.equal(shouldSkipForAfk(0, 5), false);
});
