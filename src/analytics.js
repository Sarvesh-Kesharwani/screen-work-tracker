export const MINUTE_MS = 60_000;
export const TRACKED_HOURS_PER_DAY = 16;

export const PRICING = Object.freeze({
  introductoryUsdPerMillion: 0.021,
  standardUsdPerMillion: 0.042,
  introductoryUntil: Date.UTC(2027, 0, 1),
  usdToInr: 92.585127,
  rateUpdatedAt: "2026-12-21T00:02:31Z",
});

export function startOfLocalDay(value = new Date()) {
  const date = new Date(value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function endOfLocalDay(value = new Date()) {
  const date = new Date(value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

export function isSameLocalDay(a, b) {
  return startOfLocalDay(a) === startOfLocalDay(b);
}

export function successfulEntries(entries, minimumRubricVersion = 0) {
  return entries.filter(
    (entry) =>
      entry &&
      entry.status === "ok" &&
      (Number(entry.rubricVersion) || 0) >= minimumRubricVersion,
  );
}

export function billableEntries(entries) {
  return entries.filter(
    (entry) => entry && (entry.status === "ok" || entry.status === "ignored"),
  );
}

export function entriesForLocalDay(entries, now = new Date(), minimumRubricVersion = 0) {
  const dayStart = startOfLocalDay(now);
  const dayEnd = endOfLocalDay(now);
  return successfulEntries(entries, minimumRubricVersion).filter((entry) => {
    const timestamp = new Date(entry.capturedAt).getTime();
    return timestamp >= dayStart && timestamp < dayEnd;
  });
}

export function summarizeEntries(
  entries,
  categoryIds = [],
  minutesPerSample = 1,
  minimumRubricVersion = 0,
) {
  const categories = Object.fromEntries(categoryIds.map((id) => [id, 0]));
  let trackedMinutes = 0;

  const counted = successfulEntries(entries, minimumRubricVersion);
  for (const entry of counted) {
    const sampleMinutes = Math.max(0.1, Number(entry.intervalMinutes) || minutesPerSample);
    if (!(entry.category in categories)) categories[entry.category] = 0;
    categories[entry.category] += sampleMinutes;
    trackedMinutes += sampleMinutes;
  }

  return {
    trackedMinutes,
    samples: counted.length,
    categories,
  };
}

/**
 * Splits the local day into equal slices and chooses the dominant category in each
 * slice. Empty slices remain null so pauses and API failures look like gaps.
 */
export function buildDayTimeline(
  entries,
  now = new Date(),
  slices = 48,
  minutesPerSample = 1,
  minimumRubricVersion = 0,
) {
  const start = startOfLocalDay(now);
  const span = 24 * 60 * 60 * 1000;
  const sliceMs = span / slices;
  const buckets = Array.from({ length: slices }, () => new Map());

  for (const entry of entriesForLocalDay(entries, now, minimumRubricVersion)) {
    const timestamp = new Date(entry.capturedAt).getTime();
    const index = Math.min(slices - 1, Math.max(0, Math.floor(((timestamp - start) / span) * slices)));
    const bucket = buckets[index];
    const record = bucket.get(entry.category) || { minutes: 0, latest: 0 };
    record.minutes += Math.max(0.1, Number(entry.intervalMinutes) || minutesPerSample);
    record.latest = Math.max(record.latest, timestamp);
    bucket.set(entry.category, record);
  }

  return buckets.map((bucket, index) => {
    const ranked = [...bucket.entries()].sort(
      (a, b) => b[1].minutes - a[1].minutes || b[1].latest - a[1].latest,
    );
    return {
      index,
      start: start + index * sliceMs,
      end: start + (index + 1) * sliceMs,
      category: ranked[0]?.[0] ?? null,
      minutes: [...bucket.values()].reduce((sum, item) => sum + item.minutes, 0),
    };
  });
}

export function formatDuration(totalMinutes) {
  const minutes = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

export function unixToLocalInputValue(value) {
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * MINUTE_MS).toISOString().slice(0, 16);
}

export function effectiveUsdRate(now = new Date()) {
  return new Date(now).getTime() < PRICING.introductoryUntil
    ? PRICING.introductoryUsdPerMillion
    : PRICING.standardUsdPerMillion;
}

export function costForTokens(tokens, now = new Date(), usdToInr = PRICING.usdToInr) {
  const inputTokens = Math.max(0, Number(tokens) || 0);
  const usd = (inputTokens / 1_000_000) * effectiveUsdRate(now);
  return { usd, inr: usd * usdToInr };
}

export function totalUsage(entries, minimumRubricVersion = 0) {
  const billable = billableEntries(entries).filter(
    (entry) => (Number(entry.rubricVersion) || 0) >= minimumRubricVersion,
  );
  const inputTokens = billable.reduce((sum, entry) => sum + (Number(entry.inputTokens) || 0), 0);
  return {
    inputTokens,
    captures: billable.length,
    averageInputTokens: billable.length ? inputTokens / billable.length : 0,
  };
}

export function estimateDailyCost({
  averageInputTokens,
  trackedHours = TRACKED_HOURS_PER_DAY,
  intervalMinutes = 1,
  now = new Date(),
  usdToInr = PRICING.usdToInr,
} = {}) {
  const minutesPerFrame = Math.min(15, Math.max(1, Math.round(Number(intervalMinutes) || 1)));
  const captures = Math.round((trackedHours * 60) / minutesPerFrame);
  const tokens = Math.max(0, Number(averageInputTokens) || 0) * captures;
  return {
    intervalMinutes: minutesPerFrame,
    captures,
    inputTokens: tokens,
    ...costForTokens(tokens, now, usdToInr),
  };
}

export function categoryShare(minutes, totalMinutes) {
  if (!totalMinutes) return 0;
  return Math.min(100, Math.max(0, (minutes / totalMinutes) * 100));
}

export function createConicGradient(categoryMinutes, palette, totalMinutes) {
  if (!totalMinutes) return "conic-gradient(#202832 0deg 360deg)";
  let cursor = 0;
  const segments = [];
  for (const [id, minutes] of Object.entries(categoryMinutes)) {
    if (!minutes) continue;
    const end = cursor + categoryShare(minutes, totalMinutes) * 3.6;
    segments.push(`${palette[id] || "#8b96a8"} ${cursor.toFixed(2)}deg ${end.toFixed(2)}deg`);
    cursor = end;
  }
  if (!segments.length) return "conic-gradient(#202832 0deg 360deg)";
  if (cursor < 359.99) segments.push(`#19212a ${cursor.toFixed(2)}deg 360deg`);
  return `conic-gradient(${segments.join(", ")})`;
}
