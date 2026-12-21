import {
  PRICING,
  buildDayTimeline,
  categoryShare,
  createConicGradient,
  effectiveUsdRate,
  entriesForLocalDay,
  estimateDailyCost,
  formatDuration,
  startOfLocalDay,
  summarizeEntries,
  totalUsage,
} from "./src/analytics.js";
import { CLASSIFIER_VERSION, DEFAULT_CATEGORIES, OUTSIDE_SCOPE_ID } from "./src/taxonomy.js";

const api = window.vantage;
const PALETTE = [
  "#dcff64",
  "#ff7966",
  "#58d9ff",
  "#b7a2ff",
  "#ffc45c",
  "#62edc0",
  "#f58fb6",
  "#86a8ff",
  "#ff9f5a",
  "#c6e66f",
  "#72e4da",
  "#e3a6ff",
];

const ICONS = {
  code: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 4l-3 16"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.5v13l11-6.5-11-6.5Z"/><path d="M4 4.2c.2-.8.8-1.2 1.6-1.2h12.8c.8 0 1.4.4 1.6 1.2M4 19.8c.2.8.8 1.2 1.6 1.2h12.8c.8 0 1.4-.4 1.6-1.2"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.2c2.7-.6 5.3-.1 8 1.6 2.7-1.7 5.3-2.2 8-1.6v13c-2.7-.6-5.3-.1-8 1.6-2.7-1.7-5.3-2.2-8-1.6v-13Z"/><path d="M12 6.8v13M8 9.2h1.8M8 12.2h1.8M14.2 9.2H16M14.2 12.2H16"/></svg>',
  diamond: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 8 6-8 12L4 9l8-6Z"/><path d="m4 9 8 3 8-3M12 12v9"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg>',
  live: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 8 6-8 6V6Z" /></svg>',
};

const $ = (id) => document.getElementById(id);
const elements = {
  titlebarStatus: $("titlebarStatus"),
  statusText: $("statusText"),
  quietButton: $("quietButton"),
  trackingButton: $("trackingButton"),
  trackingButtonIcon: $("trackingButtonIcon"),
  trackingButtonLabel: $("trackingButtonLabel"),
  captureButton: $("captureButton"),
  captureButtonLabel: $("captureButtonLabel"),
  settingsButton: $("settingsButton"),
  cadenceDescription: $("cadenceDescription"),
  apiWarning: $("apiWarning"),
  latestTitle: $("latestTitle"),
  latestTime: $("latestTime"),
  snapshotStage: $("snapshotStage"),
  snapshotPlaceholder: $("snapshotPlaceholder"),
  latestSnapshot: $("latestSnapshot"),
  snapshotBusy: $("snapshotBusy"),
  latestModel: $("latestModel"),
  latestUsage: $("latestUsage"),
  latestLatency: $("latestLatency"),
  verdictIcon: $("verdictIcon"),
  verdictLabel: $("verdictLabel"),
  confidenceValue: $("confidenceValue"),
  confidenceFill: $("confidenceFill"),
  todayDate: $("todayDate"),
  trackedTotal: $("trackedTotal"),
  sampleWeightLabel: $("sampleWeightLabel"),
  statGrid: $("statGrid"),
  rhythmLegend: $("rhythmLegend"),
  timeline: $("timeline"),
  timelineAxis: $("timelineAxis"),
  timelineInsight: $("timelineInsight"),
  sampleCountChip: $("sampleCountChip"),
  donut: $("donut"),
  donutTotal: $("donutTotal"),
  donutList: $("donutList"),
  captureList: $("captureList"),
  exportButton: $("exportButton"),
  dailyCostInr: $("dailyCostInr"),
  dailyCostUsd: $("dailyCostUsd"),
  tokenRate: $("tokenRate"),
  averageTokens: $("averageTokens"),
  fxRate: $("fxRate"),
  pricingNote: $("pricingNote"),
  dailyCallCount: $("dailyCallCount"),
  appVersion: $("appVersion"),
  snapshotLimit: $("snapshotLimit"),
  settingsDialog: $("settingsDialog"),
  settingsForm: $("settingsForm"),
  dialogCloseButton: $("dialogCloseButton"),
  cancelSettingsButton: $("cancelSettingsButton"),
  saveSettingsButton: $("saveSettingsButton"),
  resetCategoriesButton: $("resetCategoriesButton"),
  captureIntervalSelect: $("captureIntervalSelect"),
  idleThresholdSelect: $("idleThresholdSelect"),
  addCategoryButton: $("addCategoryButton"),
  categoryEditor: $("categoryEditor"),
  dialogApiOrb: $("dialogApiOrb"),
  dialogApiTitle: $("dialogApiTitle"),
  dialogApiSubtitle: $("dialogApiSubtitle"),
  dialogDataPath: $("dialogDataPath"),
  openDataButton: $("openDataButton"),
  clearHistoryButton: $("clearHistoryButton"),
  toastRegion: $("toastRegion"),
};

let appState = null;
let settingsDraft = [];
let latestRequest = 0;
let lastRenderedLatestId = null;
const snapshotCache = new Map();
const thumbnailRefs = new Map();

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function categoryConfig(state = appState) {
  const categories = state?.settings?.categories || DEFAULT_CATEGORIES;
  const palette = Object.fromEntries(categories.map((category, index) => [category.id, PALETTE[index % PALETTE.length]]));
  return { categories, palette };
}

function iconFor(category, index = 0) {
  if (category?.id === "dsc-project") return ICONS.code;
  if (category?.id === "timepass") return ICONS.play;
  if (category?.id === "wiki-watch") return ICONS.book;
  if (category?.label?.toLowerCase().includes("code")) return ICONS.code;
  if (category?.label?.toLowerCase().includes("watch")) return ICONS.book;
  return index % 4 === 1 ? ICONS.diamond : ICONS.diamond;
}

function paletteColor(id) {
  return categoryConfig().palette[id] || PALETTE[PALETTE.indexOf(id) >= 0 ? PALETTE.indexOf(id) : 3];
}

function formatClock(timestamp) {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

function formatFrameDate(timestamp) {
  const date = new Date(timestamp);
  const today = new Date();
  if (startOfLocalDay(date) === startOfLocalDay(today)) return `Today · ${formatClock(date)}`;
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function compactNumber(value) {
  return new Intl.NumberFormat("en-IN").format(Math.round(Number(value) || 0));
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast${type === "error" ? " is-error" : ""}`;
  toast.textContent = message;
  elements.toastRegion.append(toast);
  window.setTimeout(() => {
    toast.classList.add("is-leaving");
    window.setTimeout(() => toast.remove(), 190);
  }, 4_300);
}

function handleError(error) {
  console.error(error);
  showToast(error?.message || String(error), "error");
}

function renderStatus(now = Date.now()) {
  if (!appState) return;
  elements.titlebarStatus.classList.toggle("is-paused", !appState.tracking);
  elements.titlebarStatus.classList.toggle("is-busy", appState.busy);
  elements.titlebarStatus.classList.toggle("is-afk", appState.tracking && appState.isAfk);
  elements.snapshotStage.classList.toggle("is-busy", appState.busy);
  elements.snapshotBusy.hidden = !appState.busy;
  elements.captureButton.disabled = appState.busy;
  elements.trackingButton.disabled = appState.busy;
  elements.captureButtonLabel.textContent = appState.busy ? "Reading frame…" : "Capture now";
  elements.trackingButtonLabel.textContent = appState.tracking ? "Pause tracking" : "Resume tracking";
  elements.trackingButtonIcon.innerHTML = appState.tracking ? ICONS.pause : ICONS.live;

  if (appState.busy) {
    elements.statusText.textContent = "LIVE · JEV IS LOOKING";
  } else if (!appState.tracking) {
    elements.statusText.textContent = "PAUSED · NO CAPTURES";
  } else if (appState.isAfk) {
    elements.statusText.textContent = "AFK · WAITING FOR INPUT";
  } else if (appState.nextCaptureAt) {
    const seconds = Math.max(0, Math.ceil((appState.nextCaptureAt - now) / 1000));
    const minutesPart = Math.floor(seconds / 60);
    const secondsPart = seconds % 60;
    elements.statusText.textContent =
      seconds <= 3
        ? "LIVE · CAPTURING SOON"
        : `LIVE · NEXT FRAME IN ${String(minutesPart).padStart(2, "0")}:${String(secondsPart).padStart(2, "0")}`;
  } else {
    elements.statusText.textContent = "LIVE · STARTING";
  }
}

async function getSnapshot(entry) {
  if (!entry?.imageFile) return null;
  if (snapshotCache.has(entry.id)) return snapshotCache.get(entry.id);
  const source = await api.getSnapshot(entry.id);
  if (source) snapshotCache.set(entry.id, source);
  return source;
}

async function renderLatest(entries, now) {
  const entry = entries[0];
  const { categories } = categoryConfig();
  const category = categories.find((candidate) => candidate.id === entry?.category);
  const categoryIndex = categories.findIndex((candidate) => candidate.id === entry?.category);
  const stale = entry?.status === "ok" && (Number(entry?.rubricVersion) || 0) < CLASSIFIER_VERSION;
  const ignored =
    (entry?.status === "ignored" && entry?.category === OUTSIDE_SCOPE_ID) || stale;
  const classified = (entry?.status === "ok" && category) || ignored;
  const displayLabel = stale ? "Old DSC rule" : ignored ? "Outside tracked scope" : category?.label;
  const color = ignored ? "#81909b" : category ? paletteColor(category.id) : "#73808b";

  if (classified) {
    elements.latestTitle.textContent = stale
      ? "Legacy frame — not counted"
      : ignored
        ? "Outside tracked work"
        : `${displayLabel} in focus`;
    elements.latestTime.textContent = formatFrameDate(entry.capturedAt);
    elements.latestModel.textContent = String(entry.model || appState.model).toUpperCase();
    elements.latestUsage.textContent = `${compactNumber(entry.inputTokens)} TOKENS`;
    elements.latestLatency.textContent = `${((entry.durationMs || 0) / 1000).toFixed(1)} SEC`;
    elements.verdictIcon.innerHTML = ignored ? ICONS.diamond : iconFor(category, categoryIndex);
    elements.verdictIcon.style.background = color;
    elements.verdictLabel.textContent = ignored ? "Not counted" : displayLabel;
    elements.confidenceValue.textContent = `${Math.round((entry.confidence || 0) * 100)}%`;
    elements.confidenceFill.style.width = `${Math.max(0, Math.min(100, (entry.confidence || 0) * 100))}%`;
    elements.confidenceFill.style.background = `linear-gradient(90deg, ${color}, var(--mint))`;

    if (lastRenderedLatestId !== entry.id) {
      latestRequest += 1;
      const request = latestRequest;
      lastRenderedLatestId = entry.id;
      const cached = snapshotCache.get(entry.id);
      if (cached) {
        elements.latestSnapshot.src = cached;
        elements.latestSnapshot.hidden = false;
        elements.snapshotPlaceholder.hidden = true;
      } else {
        elements.latestSnapshot.hidden = true;
        elements.snapshotPlaceholder.hidden = false;
      }
      try {
        const source = await getSnapshot(entry);
        if (request !== latestRequest) return;
        if (source) {
          elements.latestSnapshot.src = source;
          elements.latestSnapshot.hidden = false;
          elements.snapshotPlaceholder.hidden = true;
        }
      } catch {
        // The classification remains useful even if a local preview file is unavailable.
      }
    }
    return;
  }

  latestRequest += 1;
  lastRenderedLatestId = null;
  elements.latestSnapshot.hidden = true;
  elements.snapshotPlaceholder.hidden = false;
  elements.latestModel.textContent = String(appState.model || "JEV-1.16.0").toUpperCase();
  elements.latestUsage.textContent = "— TOKENS";
  elements.latestLatency.textContent = "— SEC";
  elements.verdictIcon.innerHTML = ICONS.diamond;
  elements.verdictIcon.style.background = "#1a232d";
  elements.confidenceValue.textContent = "—";
  elements.confidenceFill.style.width = "0%";

  if (entry?.status === "error") {
    elements.latestTitle.textContent = "That frame slipped away";
    elements.latestTime.textContent = formatFrameDate(entry.capturedAt);
    elements.latestModel.textContent = String(appState.model).toUpperCase();
    elements.latestUsage.textContent = "0 TOKENS";
    elements.latestLatency.textContent = `${((entry.durationMs || 0) / 1000).toFixed(1)} SEC`;
    elements.verdictLabel.textContent = "Unclassified — see recent captures";
  } else if (appState.busy) {
    elements.latestTitle.textContent = "Reading the current frame";
    elements.latestTime.textContent = formatClock(now);
    elements.verdictLabel.textContent = "Jev is deciding";
  } else {
    elements.latestTitle.textContent = "Waiting for the first look";
    elements.latestTime.textContent = "—";
    elements.verdictLabel.textContent = "No frames yet";
  }
}

function renderToday(todayEntries, now) {
  const { categories, palette } = categoryConfig();
  const ids = categories.map((category) => category.id);
  const summary = summarizeEntries(todayEntries, ids, 1, CLASSIFIER_VERSION);
  const total = summary.trackedMinutes;
  const cadence = appState.intervalMinutes || 1;

  elements.cadenceDescription.textContent =
    cadence === 1
      ? "One quiet frame each minute while you’re active."
      : `One quiet frame every ${cadence} minutes while you’re active.`;
  elements.sampleWeightLabel.textContent =
    cadence === 1 ? "each frame = 1 minute" : `each new frame = ${cadence} minutes`;

  elements.todayDate.textContent = new Date(now)
    .toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" })
    .toUpperCase();
  elements.trackedTotal.textContent = formatDuration(total);
  elements.sampleCountChip.textContent = `${summary.samples} ${summary.samples === 1 ? "FRAME" : "FRAMES"}`;

  elements.statGrid.innerHTML = categories
    .map((category, index) => {
      const minutes = summary.categories[category.id] || 0;
      const share = categoryShare(minutes, total);
      return `
        <article class="stat-card" style="--category-color:${palette[category.id]};animation-delay:${index * 55}ms">
          <span class="stat-icon">${iconFor(category, index)}</span>
          <div class="stat-copy">
            <span>${escapeHtml(category.label)}</span>
            <small>${share.toFixed(0)}% OF CLASSIFIED TIME</small>
          </div>
          <div class="stat-value">
            <strong>${formatDuration(minutes)}</strong>
            <small>${minutes} MIN</small>
          </div>
        </article>`;
    })
    .join("");

  renderTimeline(todayEntries, now, summary, categories, palette);
  renderDonut(summary, categories, palette);
}

function renderTimeline(todayEntries, now, summary, categories, palette) {
  const slices = buildDayTimeline(appState.entries, new Date(now), 48, 1, CLASSIFIER_VERSION);
  const currentSlice = Math.min(47, Math.floor(((now - startOfLocalDay(now)) / 86_400_000) * 48));
  const categoryMap = Object.fromEntries(categories.map((category) => [category.id, category]));

  elements.rhythmLegend.innerHTML = categories
    .map(
      (category) =>
        `<span class="legend-item"><i class="legend-dot" style="--dot-color:${palette[category.id]}"></i>${escapeHtml(category.label)}</span>`,
    )
    .join("");

  elements.timeline.innerHTML = slices
    .map((slice) => {
      const color = slice.category ? palette[slice.category] : "";
      const label = slice.category ? categoryMap[slice.category]?.label || slice.category : "No classified frame";
      const startTime = formatClock(slice.start);
      return `<div class="timeline-slice${slice.category ? " has-data" : ""}${slice.index === currentSlice && appState.tracking ? " current" : ""}"
        style="--slice-color:${color}"
        title="${escapeHtml(`${startTime} · ${label} · ${slice.minutes} min`)}"
        aria-label="${escapeHtml(`${startTime}, ${label}, ${slice.minutes} minutes`)}"></div>`;
    })
    .join("");

  elements.timelineAxis.innerHTML = ["00:00", "06:00", "12:00", "18:00", "24:00"]
    .map((label) => `<span>${label}</span>`)
    .join("");

  const ranked = Object.entries(summary.categories).sort((a, b) => b[1] - a[1]);
  const leader = ranked[0];
  if (!summary.trackedMinutes || !leader || !categoryMap[leader[0]]) {
    elements.timelineInsight.textContent = "The story starts with your first frame.";
  } else {
    const share = categoryShare(leader[1], summary.trackedMinutes);
    elements.timelineInsight.textContent = `${categoryMap[leader[0]].label} leads at ${share.toFixed(0)}% of classified time.`;
  }
}

function renderDonut(summary, categories, palette) {
  const total = summary.trackedMinutes;
  elements.donutTotal.textContent = formatDuration(total);
  elements.donut.style.background = createConicGradient(summary.categories, palette, total);
  elements.donutList.innerHTML = categories
    .map((category) => {
      const minutes = summary.categories[category.id] || 0;
      const share = categoryShare(minutes, total);
      return `
        <div class="donut-row" style="--category-color:${palette[category.id]}">
          <i></i>
          <span>${escapeHtml(category.label)}</span>
          <strong>${share.toFixed(0)}% · ${formatDuration(minutes)}</strong>
        </div>`;
    })
    .join("");
}

function renderCaptureList(entries) {
  thumbnailRefs.clear();
  const recent = entries.slice(0, 8);
  const cadence = appState.intervalMinutes || 1;
  if (!recent.length) {
    const frameWeight = cadence === 1 ? "classified minute" : `classified ${cadence}-minute block`;
    elements.captureList.innerHTML = `
      <div class="empty-captures">
        <img src="assets/logo.svg" alt="" />
        <strong>No signals recorded yet</strong>
        <span>Vantage will place each ${frameWeight} here. Keep the window open or let it run quietly in the tray.</span>
      </div>`;
    return;
  }

  const { categories } = categoryConfig();
  const categoryMap = Object.fromEntries(categories.map((category) => [category.id, category]));
  elements.captureList.innerHTML = recent
    .map((entry) => {
      const stale = entry.status === "ok" && (Number(entry.rubricVersion) || 0) < CLASSIFIER_VERSION;
      const counted = entry.status === "ok" && !stale;
      const ignored = entry.status === "ignored" || stale;
      const classified = entry.status === "ok" || entry.status === "ignored";
      const failed = entry.status === "error";
      const category = categoryMap[entry.category];
      const label = counted
        ? category?.label || entry.category
        : stale
          ? "Old classifier rule"
        : ignored
          ? "Outside tracked scope"
          : "Capture failed";
      const color = counted ? paletteColor(entry.category) : ignored ? "#81909b" : "#ff6b6b";
      const detail = classified
        ? `${compactNumber(entry.inputTokens)} tokens · ${(entry.durationMs / 1000).toFixed(1)}s · ${entry.trigger === "manual" ? "Manual" : "Scheduled"}`
        : entry.error || "Unknown capture error";
      const badge = counted
        ? `${Math.round((entry.confidence || 0) * 100)}% sure`
        : stale
          ? "LEGACY · NOT COUNTED"
        : ignored
          ? "NOT COUNTED"
          : "ERROR";
      return `
        <div class="capture-row${failed ? " is-error" : ""}${ignored ? " is-ignored" : ""}" style="--row-color:${color}">
          <div class="capture-thumb">
            ${classified ? `<img data-entry-id="${escapeHtml(entry.id)}" alt="" hidden />` : ""}
            <span></span>
          </div>
          <div class="capture-main">
            <strong>${escapeHtml(label)}</strong>
            <span title="${escapeHtml(detail)}">${escapeHtml(detail)}</span>
          </div>
          <span class="capture-time">${escapeHtml(formatClock(entry.capturedAt))}</span>
          <span class="capture-confidence">${escapeHtml(badge)}</span>
        </div>`;
    })
    .join("");

  const imageElements = elements.captureList.querySelectorAll(".capture-row .capture-thumb img");
  for (const image of imageElements) thumbnailRefs.set(image.dataset.entryId, image);
  for (const [id, image] of thumbnailRefs) {
    const entry = recent.find((candidate) => candidate.id === id);
    getSnapshot(entry)
      .then((source) => {
        if (!source || thumbnailRefs.get(id) !== image) return;
        image.src = source;
        image.hidden = false;
      })
      .catch(() => {});
  }
}

function renderCost(entries, now) {
  const usage = totalUsage(entries, CLASSIFIER_VERSION);
  const rate = effectiveUsdRate(new Date(now));
  const intervalMinutes = appState.intervalMinutes || 1;
  const dailyCalls = Math.round((16 * 60) / intervalMinutes);
  elements.dailyCallCount.textContent = dailyCalls;

  elements.tokenRate.textContent = `$${rate.toFixed(3)} / M`;
  elements.fxRate.textContent = `₹${PRICING.usdToInr.toFixed(2)} / $`;
  if (!usage.captures || !usage.averageInputTokens) {
    elements.dailyCostInr.textContent = "—";
    elements.dailyCostUsd.textContent = "Waiting for one measured usage sample";
    elements.averageTokens.textContent = "—";
    elements.pricingNote.textContent =
      rate === PRICING.introductoryUsdPerMillion
        ? "Jev 1.16 introductory rate through 31 Dec 2026 · output tokens free."
        : "Jev 1.16 standard rate · output tokens are free.";
    return;
  }

  const estimate = estimateDailyCost({
    averageInputTokens: usage.averageInputTokens,
    intervalMinutes,
    now: new Date(now),
  });
  const inrDigits = estimate.inr < 10 ? 1 : 0;
  elements.dailyCostInr.textContent = estimate.inr.toLocaleString("en-IN", {
    minimumFractionDigits: inrDigits,
    maximumFractionDigits: inrDigits,
  });
  elements.dailyCostUsd.textContent = `$${estimate.usd.toFixed(4)} USD · ${estimate.captures} calls × ${compactNumber(usage.averageInputTokens)} input tokens`;
  elements.averageTokens.textContent = `${compactNumber(usage.averageInputTokens)} tok`;
  elements.pricingNote.textContent =
    rate === PRICING.introductoryUsdPerMillion
      ? `Every ${intervalMinutes}m · live average over ${usage.captures} ${usage.captures === 1 ? "frame" : "frames"} · introductory rate through 31 Dec 2026 · output free.`
      : `Every ${intervalMinutes}m · live average over ${usage.captures} ${usage.captures === 1 ? "frame" : "frames"} · standard rate · output free.`;
}

function renderAll(now = Date.now()) {
  if (!appState) return;
  const todayEntries = entriesForLocalDay(appState.entries, new Date(now), CLASSIFIER_VERSION);
  elements.apiWarning.hidden = appState.apiConfigured;
  elements.appVersion.textContent = appState.version;
  elements.snapshotLimit.textContent = appState.maxSnapshots;
  renderStatus(now);
  renderLatest(appState.entries, now);
  renderToday(todayEntries, now);
  renderCaptureList(appState.entries);
  renderCost(appState.entries, now);
}

function applyState(next) {
  appState = next;
  renderAll();
}

function populateSettings() {
  settingsDraft = structuredClone(appState.settings.categories);
  elements.captureIntervalSelect.value = String(appState.settings.captureIntervalMinutes || 1);
  elements.idleThresholdSelect.value = String(appState.settings.idleThresholdMinutes || 5);
  elements.dialogApiOrb.classList.toggle("is-missing", !appState.apiConfigured);
  elements.dialogApiTitle.textContent = appState.apiConfigured
    ? "TypeSafe connection ready"
    : "TypeSafe API key is missing";
  elements.dialogApiSubtitle.textContent = appState.apiConfigured
    ? "Key comes from TYPESAFE_API_KEY · never stored in this repo"
    : "Set TYPESAFE_API_KEY for your Windows user, then restart Vantage";
  elements.dialogDataPath.textContent = appState.dataDirectory;
  renderCategoryEditor();
}

function renderCategoryEditor() {
  elements.categoryEditor.replaceChildren();
  elements.addCategoryButton.disabled = settingsDraft.length >= 12;

  settingsDraft.forEach((category, index) => {
    const row = document.createElement("div");
    row.className = "editor-row";

    const label = document.createElement("input");
    label.type = "text";
    label.maxLength = 40;
    label.placeholder = "Category name";
    label.value = category.label;
    label.setAttribute("aria-label", `Category ${index + 1} name`);
    label.style.setProperty("--editor-color", PALETTE[index % PALETTE.length]);
    label.addEventListener("input", () => {
      settingsDraft[index].label = label.value;
    });

    const description = document.createElement("textarea");
    description.maxLength = 700;
    description.placeholder = "Describe exactly what should count as this category…";
    description.value = category.description;
    description.setAttribute("aria-label", `${category.label || `Category ${index + 1}`} description`);
    description.addEventListener("input", () => {
      settingsDraft[index].description = description.value;
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-category";
    remove.title = settingsDraft.length <= 2 ? "At least two categories are required" : "Remove category";
    remove.disabled = settingsDraft.length <= 2;
    remove.setAttribute("aria-label", `Remove ${category.label || "category"}`);
    remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3M8 10v7M12 10v7M16 10v7M7 7l1 13h8l1-13"/></svg>';
    remove.addEventListener("click", () => {
      if (settingsDraft.length <= 2) return;
      settingsDraft.splice(index, 1);
      renderCategoryEditor();
    });

    row.append(label, description, remove);
    elements.categoryEditor.append(row);
  });
}

function openSettings() {
  if (!appState) return;
  populateSettings();
  elements.settingsDialog.showModal();
}

function closeSettings() {
  if (elements.settingsDialog.open) elements.settingsDialog.close();
}

async function saveSettings(event) {
  event.preventDefault();
  const cleaned = settingsDraft.map((category) => ({
    ...category,
    label: category.label.trim(),
    description: category.description.trim(),
  }));
  if (cleaned.length < 2) {
    showToast("Keep at least two categories.", "error");
    return;
  }
  const blank = cleaned.find((category) => !category.label || !category.description);
  if (blank) {
    showToast("Every category needs a name and a description for Jev.", "error");
    return;
  }
  const duplicateNames = new Set();
  for (const category of cleaned) {
    const normalized = category.label.toLowerCase();
    if (duplicateNames.has(normalized)) {
      showToast("Category names must be unique.", "error");
      return;
    }
    duplicateNames.add(normalized);
  }
  elements.saveSettingsButton.disabled = true;
  try {
    const captureIntervalMinutes = Number(elements.captureIntervalSelect.value);
    const idleThresholdMinutes = Number(elements.idleThresholdSelect.value);
    const next = await api.saveSettings({
      categories: cleaned,
      captureIntervalMinutes,
      idleThresholdMinutes,
    });
    applyState(next);
    closeSettings();
    showToast(`Saved. Every ${captureIntervalMinutes}m · AFK after ${idleThresholdMinutes}m idle.`);
  } catch (error) {
    handleError(error);
  } finally {
    elements.saveSettingsButton.disabled = false;
  }
}

async function resetCategories() {
  try {
    const next = await api.resetCategories();
    applyState(next);
    populateSettings();
    showToast("Default categories, 1-minute cadence, and 5-minute AFK rule restored.");
  } catch (error) {
    handleError(error);
  }
}

async function clearHistory() {
  const confirmed = window.confirm(
    "Clear all Vantage history and local snapshots?\n\nThis cannot be undone. The next scheduled capture will start a new history.",
  );
  if (!confirmed) return;
  try {
    const result = await api.clearHistory();
    if (!result.cleared) {
      showToast("A capture is in progress. Try again in a moment.", "error");
      return;
    }
    snapshotCache.clear();
    lastRenderedLatestId = null;
    showToast("History and local snapshots cleared.");
  } catch (error) {
    handleError(error);
  }
}

function bindEvents() {
  api.onUpdate(applyState);

  elements.trackingButton.addEventListener("click", async () => {
    try {
      applyState(await api.setTracking(!appState.tracking));
    } catch (error) {
      handleError(error);
    }
  });

  elements.captureButton.addEventListener("click", async () => {
    try {
      const result = await api.captureNow();
      if (!result.started) showToast("Jev is already reading a frame.", "error");
    } catch (error) {
      handleError(error);
    }
  });

  elements.quietButton.addEventListener("click", () => window.close());
  elements.settingsButton.addEventListener("click", openSettings);
  elements.dialogCloseButton.addEventListener("click", closeSettings);
  elements.cancelSettingsButton.addEventListener("click", closeSettings);
  elements.settingsForm.addEventListener("submit", saveSettings);
  elements.resetCategoriesButton.addEventListener("click", resetCategories);
  elements.addCategoryButton.addEventListener("click", () => {
    if (settingsDraft.length >= 12) return;
    settingsDraft.push({
      id: `custom-${Date.now()}`,
      label: "New category",
      description: "",
    });
    renderCategoryEditor();
    const labels = elements.categoryEditor.querySelectorAll('input[type="text"]');
    labels[labels.length - 1]?.focus();
    labels[labels.length - 1]?.select();
  });
  elements.openDataButton.addEventListener("click", () => api.openDataFolder().catch(handleError));
  elements.clearHistoryButton.addEventListener("click", clearHistory);
  elements.exportButton.addEventListener("click", async () => {
    try {
      const result = await api.exportCsv();
      if (result.saved) showToast("History exported to CSV.");
    } catch (error) {
      handleError(error);
    }
  });
  elements.settingsDialog.addEventListener("click", (event) => {
    if (event.target === elements.settingsDialog) closeSettings();
  });
  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "," && !elements.settingsDialog.open) {
      event.preventDefault();
      openSettings();
    }
  });
}

async function start() {
  bindEvents();
  try {
    applyState(await api.getState());
  } catch (error) {
    handleError(error);
    return;
  }
  window.setInterval(() => renderStatus(Date.now()), 250);
  window.setInterval(() => {
    if (appState && startOfLocalDay(new Date()) !== startOfLocalDay(new Date(appState.entries[0]?.capturedAt || Date.now()))) {
      renderAll();
    }
  }, 30_000);
}

start();
