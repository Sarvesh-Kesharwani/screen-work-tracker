export const DEFAULT_AFK_THRESHOLD_MINUTES = 5;
export const MIN_AFK_THRESHOLD_MINUTES = 1;
export const MAX_AFK_THRESHOLD_MINUTES = 30;
export const AFK_RECHECK_MS = 5_000;

export function normalizeAfkThresholdMinutes(value) {
  const requested = Number(value);
  if (!Number.isFinite(requested)) return DEFAULT_AFK_THRESHOLD_MINUTES;
  return Math.min(
    MAX_AFK_THRESHOLD_MINUTES,
    Math.max(MIN_AFK_THRESHOLD_MINUTES, Math.round(requested)),
  );
}

export function shouldSkipForAfk(idleSeconds, thresholdMinutes) {
  const idle = Math.max(0, Number(idleSeconds) || 0);
  return idle >= normalizeAfkThresholdMinutes(thresholdMinutes) * 60;
}
