import { app, BrowserWindow, Menu, Tray, desktopCapturer, dialog, ipcMain, nativeImage, powerMonitor, screen, shell } from "electron";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { choice, image, TypeSafeClient } from "@typesafe-ai/sdk";
import {
  AFK_RECHECK_MS,
  normalizeAfkThresholdMinutes,
  shouldSkipForAfk,
} from "./src/activity.js";
import {
  CLASSIFIER_VERSION,
  CLASSIFIER_INSTRUCTIONS,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  DSC_PROJECT_DESCRIPTION,
  LEGACY_DSC_DESCRIPTION,
  MIN_DSC_CONFIDENCE,
  OUTSIDE_SCOPE_ID,
  buildClassifierCriteria,
  interpretCategoryChoice,
} from "./src/taxonomy.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_NAME = "Vantage";
const MODEL = "jev-1.16.0";
const DEFAULT_CAPTURE_INTERVAL_MINUTES = 1;
const MIN_CAPTURE_INTERVAL_MINUTES = 1;
const MAX_CAPTURE_INTERVAL_MINUTES = 15;
const FIRST_CAPTURE_DELAY_MS = 1_800;
const MAX_HISTORY = 10_000;
const MAX_SNAPSHOTS = 60;
const MAX_IMAGE_SIDE = 1536;
const MIN_IMAGE_SIDE = 280;

let mainWindow = null;
let tray = null;
let isQuitting = false;
let tracking = true;
let busy = false;
let captureTimer = null;
let nextCaptureAt = null;
let isAfk = false;
let afkSince = null;
let lastError = null;
let history = [];
let settings = structuredClone(DEFAULT_SETTINGS);
let paths = null;

app.setName(APP_NAME);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) app.quit();

app.on("second-instance", () => showWindow());
app.on("before-quit", () => {
  isQuitting = true;
  clearCaptureTimer();
});
app.on("window-all-closed", () => {
  // The tray keeps tracking alive. Quit explicitly from the tray or the app UI.
});
app.on("activate", () => showWindow());

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function resolvePaths() {
  const dataDirectory = path.join(app.getPath("userData"), "tracking-data");
  return {
    dataDirectory,
    historyFile: path.join(dataDirectory, "history.json"),
    settingsFile: path.join(dataDirectory, "settings.json"),
    snapshotsDirectory: path.join(dataDirectory, "snapshots"),
  };
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error?.code !== "ENOENT") console.warn(`Could not read ${path.basename(file)}:`, error.message);
    return structuredClone(fallback);
  }
}

async function writeJson(file, value) {
  const temporary = `${file}.tmp`;
  await writeFile(temporary, JSON.stringify(value), "utf8");
  await rename(temporary, file);
}

function captureIntervalMinutes() {
  return settings?.captureIntervalMinutes || DEFAULT_CAPTURE_INTERVAL_MINUTES;
}

function captureIntervalMs() {
  return captureIntervalMinutes() * 60_000;
}

function slugify(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
}

function clampText(value, maximum, fallback = "") {
  return String(value ?? fallback).trim().replace(/\s+/g, " ").slice(0, maximum);
}

function normalizeSettings(candidate) {
  const incoming = Array.isArray(candidate?.categories) ? candidate.categories : [];
  const requestedInterval = Number(candidate?.captureIntervalMinutes);
  const captureIntervalMinutes = Number.isFinite(requestedInterval)
    ? Math.min(
        MAX_CAPTURE_INTERVAL_MINUTES,
        Math.max(MIN_CAPTURE_INTERVAL_MINUTES, Math.round(requestedInterval)),
      )
    : DEFAULT_CAPTURE_INTERVAL_MINUTES;
  const idleThresholdMinutes = normalizeAfkThresholdMinutes(candidate?.idleThresholdMinutes);
  const used = new Set();
  const categories = [];

  for (const [index, raw] of incoming.entries()) {
    if (categories.length >= 12) break;
    const label = clampText(raw?.label, 40);
    if (!label) continue;
    let id = slugify(raw?.id || label);
    if (!id) id = `category-${index + 1}`;
    while (used.has(id)) id = `${id.slice(0, 31)}-${categories.length + 1}`;
    let description = clampText(raw?.description, 700);
    if (id === "dsc-project" && description === LEGACY_DSC_DESCRIPTION) {
      description = DSC_PROJECT_DESCRIPTION;
    }
    if (!description) continue;
    used.add(id);
    categories.push({ id, label, description });
  }

  return {
    captureIntervalMinutes,
    idleThresholdMinutes,
    categories: categories.length >= 2 ? categories : structuredClone(DEFAULT_CATEGORIES),
  };
}

function normalizeHistory(candidate) {
  if (!Array.isArray(candidate)) return [];
  return candidate
    .filter((entry) => entry && typeof entry.id === "string" && typeof entry.capturedAt === "string")
    .filter((entry) => !Number.isNaN(new Date(entry.capturedAt).getTime()))
    .map((entry) => {
      if (
        entry.status === "ok" &&
        entry.rubricVersion >= CLASSIFIER_VERSION &&
        entry.category === "dsc-project" &&
        (Number(entry.confidence) || 0) < MIN_DSC_CONFIDENCE
      ) {
        return {
          ...entry,
          status: "ignored",
          category: OUTSIDE_SCOPE_ID,
          modelChoice: entry.modelChoice || "dsc-project",
          decisionReason: "low-confidence-dsc",
        };
      }
      return entry;
    })
    .sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt))
    .slice(0, MAX_HISTORY);
}

function publicState() {
  return {
    appName: APP_NAME,
    version: app.getVersion(),
    settings,
    entries: history,
    tracking,
    busy,
    nextCaptureAt,
    isAfk,
    afkSince,
    idleSeconds: powerMonitor.getSystemIdleTime(),
    idleThresholdMinutes: settings.idleThresholdMinutes,
    intervalMinutes: captureIntervalMinutes(),
    intervalSeconds: captureIntervalMs() / 1000,
    maxSnapshots: MAX_SNAPSHOTS,
    apiConfigured: Boolean(process.env.TYPESAFE_API_KEY?.trim()),
    model: MODEL,
    lastError,
    dataDirectory: paths.dataDirectory,
  };
}

function broadcastState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("tracker:update", publicState());
  rebuildTrayMenu();
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function createWindow() {
  const iconPath = path.join(__dirname, "assets", "icon.png");
  const icon = existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 980,
    minHeight: 700,
    show: false,
    backgroundColor: "#080b10",
    title: "Vantage — Screen Work Tracker",
    icon,
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#080b10",
      symbolColor: "#d9e2ea",
      height: 48,
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file:")) event.preventDefault();
  });
  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    broadcastState();
  });
  mainWindow.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  await mainWindow.loadFile(path.join(__dirname, "index.html"));
}

function createTray() {
  const iconPath = path.join(__dirname, "assets", "icon.png");
  let trayIcon = existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath)
    : nativeImage.createFromPath(path.join(__dirname, "assets", "logo.svg"));
  trayIcon = trayIcon.resize({ width: 32, height: 32 });
  tray = new Tray(trayIcon);
  tray.setToolTip("Vantage — screen work tracker");
  tray.on("click", showWindow);
  rebuildTrayMenu();
}

function rebuildTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Vantage", click: showWindow },
      { type: "separator" },
      {
        label: tracking ? "Pause tracking" : "Resume tracking",
        click: () => setTracking(!tracking),
      },
      ...(tracking && isAfk
        ? [{ label: "AFK — waiting for input", enabled: false }]
        : []),
      {
        label: busy ? "Capturing…" : "Capture now",
        enabled: !busy,
        click: () => runCapture("manual"),
      },
      { type: "separator" },
      {
        label: "Quit Vantage",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function clearCaptureTimer() {
  if (captureTimer) clearTimeout(captureTimer);
  captureTimer = null;
}

function scheduleCapture(delay = captureIntervalMs()) {
  clearCaptureTimer();
  if (!tracking) {
    nextCaptureAt = null;
    broadcastState();
    return;
  }
  nextCaptureAt = Date.now() + delay;
  captureTimer = setTimeout(async () => {
    const scheduledFor = nextCaptureAt;
    captureTimer = null;
    nextCaptureAt = null;
    if (tracking && !busy) {
      const idleSeconds = powerMonitor.getSystemIdleTime();
      if (shouldSkipForAfk(idleSeconds, settings.idleThresholdMinutes)) {
        isAfk = true;
        afkSince ??= Date.now() - idleSeconds * 1000;
        scheduleCapture(AFK_RECHECK_MS);
        return;
      }
      isAfk = false;
      afkSince = null;
      await runCapture("scheduled");
    }
    if (tracking && !captureTimer) {
      const next = Math.max(
        (scheduledFor ?? Date.now()) + captureIntervalMs(),
        Date.now() + 1_000,
      );
      scheduleCapture(next - Date.now());
    }
  }, delay);
  broadcastState();
}

function setTracking(nextValue) {
  tracking = Boolean(nextValue);
  isAfk = false;
  afkSince = null;
  if (tracking) {
    scheduleCapture(FIRST_CAPTURE_DELAY_MS);
  } else {
    clearCaptureTimer();
    nextCaptureAt = null;
    broadcastState();
  }
}

function errorMessage(error) {
  const message =
    error?.status && error?.message
      ? `TypeSafe ${error.status}: ${error.message}`
      : error?.message || String(error || "Unknown error");
  return message.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").slice(0, 500);
}

async function takeScreenshotBuffer() {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const width = Math.max(1, display.size.width);
  const height = Math.max(1, display.size.height);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
  const thumbnailSize = {
    width: Math.max(MIN_IMAGE_SIDE, Math.round(width * scale)),
    height: Math.max(MIN_IMAGE_SIDE, Math.round(height * scale)),
  };
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize,
    fetchWindowIcons: false,
  });
  const source =
    sources.find((candidate) => String(candidate.display_id) === String(display.id)) || sources[0];
  if (!source || source.thumbnail.isEmpty()) throw new Error("Windows returned no screen image.");

  let shot = source.thumbnail;
  const size = shot.getSize();
  const longest = Math.max(size.width, size.height);
  if (longest > MAX_IMAGE_SIDE) {
    const ratio = MAX_IMAGE_SIDE / longest;
    shot = shot.resize({
      width: Math.round(size.width * ratio),
      height: Math.round(size.height * ratio),
      quality: "best",
    });
  }
  const finalSize = shot.getSize();
  if (finalSize.width < MIN_IMAGE_SIDE || finalSize.height < MIN_IMAGE_SIDE) {
    throw new Error(`Screen image is below TypeSafe's minimum: ${finalSize.width}×${finalSize.height}.`);
  }
  return shot.toJPEG(82);
}

async function classifyScreenshot(jpegBuffer) {
  const apiKey = process.env.TYPESAFE_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "TYPESAFE_API_KEY is not set for this Windows user. Add it, then restart Vantage.",
    );
  }
  const client = new TypeSafeClient({
    apiKey,
    defaultModel: MODEL,
    timeout: 45_000,
    defaultHeaders: { "TypeSafe-Danger-Zone-Images": "true" },
  });
  const criteria = buildClassifierCriteria(settings.categories);
  return client.systemOne({
    model: MODEL,
    state: {
      context:
        "A desktop screenshot was captured automatically for personal work-time classification. The person consented to this local tracker sending it to TypeSafe Jev.",
      screenshot: image(jpegBuffer),
    },
    questions: {
      category: choice(CLASSIFIER_INSTRUCTIONS, criteria),
    },
  });
}

async function vanishFromCapture() {
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized()) {
    return () => {};
  }
  const wasFocused = mainWindow.isFocused();
  mainWindow.hide();
  await sleep(240);
  return () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (wasFocused) {
      mainWindow.show();
      mainWindow.focus();
    } else {
      mainWindow.showInactive();
    }
  };
}

function snapshotFilename(capturedAt, id) {
  const stamp = capturedAt.replace(/[:.]/g, "-");
  return `${stamp}-${id.slice(0, 8)}.jpg`;
}

async function pruneSnapshots() {
  const imageEntries = history.filter(
    (entry) => (entry.status === "ok" || entry.status === "ignored") && entry.imageFile,
  );
  const keep = new Set(imageEntries.slice(0, MAX_SNAPSHOTS).map((entry) => entry.imageFile));
  for (const entry of imageEntries.slice(MAX_SNAPSHOTS)) delete entry.imageFile;
  try {
    const names = await readdir(paths.snapshotsDirectory);
    await Promise.all(
      names
        .filter((name) => !keep.has(name))
        .map((name) => rm(path.join(paths.snapshotsDirectory, name), { force: true })),
    );
  } catch (error) {
    console.warn("Snapshot cleanup skipped:", error.message);
  }
}

async function pruneHistory() {
  const oldest = Date.now() - 45 * 24 * 60 * 60 * 1000;
  history = history
    .filter((entry) => new Date(entry.capturedAt).getTime() >= oldest)
    .slice(0, MAX_HISTORY);
}

async function runCapture(trigger) {
  if (busy) return false;
  isAfk = false;
  afkSince = null;
  busy = true;
  lastError = null;
  broadcastState();
  const startedAt = Date.now();
  const capturedAt = new Date().toISOString();
  const intervalMinutes = captureIntervalMinutes();
  const id = randomUUID();
  let restoreWindow = () => {};

  try {
    restoreWindow = await vanishFromCapture();
    const jpeg = await takeScreenshotBuffer();
    // Only hide for the short OS capture. The busy dashboard returns while Jev thinks.
    restoreWindow();
    restoreWindow = () => {};
    const response = await classifyScreenshot(jpeg);
    const answer = response?.answers?.category;
    if (!answer || answer.type !== "choice") throw new Error("TypeSafe returned no category choice.");
    const confidence = Number(answer.confidence) || 0;
    const interpretation = interpretCategoryChoice(answer.choice, settings.categories, confidence);
    if (!interpretation) {
      throw new Error(`TypeSafe returned an unknown category: ${answer.choice}`);
    }

    const imageFile = snapshotFilename(capturedAt, id);
    await writeFile(path.join(paths.snapshotsDirectory, imageFile), jpeg);
    const entry = {
      id,
      capturedAt,
      status: interpretation.status,
      category: interpretation.category,
      modelChoice: answer.choice,
      decisionReason: interpretation.reason || null,
      confidence,
      probabilities: answer.probabilities || {},
      model: response.model || MODEL,
      rubricVersion: CLASSIFIER_VERSION,
      intervalMinutes,
      inputTokens: Number(response.usage?.input_tokens) || 0,
      outputTokens: Number(response.usage?.output_tokens) || 0,
      durationMs: Date.now() - startedAt,
      imageFile,
      trigger,
    };
    history.unshift(entry);
    await pruneHistory();
    await pruneSnapshots();
    await writeJson(paths.historyFile, history);
  } catch (error) {
    lastError = errorMessage(error);
    history.unshift({
      id,
      capturedAt,
      status: "error",
      error: lastError,
      durationMs: Date.now() - startedAt,
      trigger,
    });
    await pruneHistory();
    await writeJson(paths.historyFile, history).catch(() => {});
  } finally {
    restoreWindow();
    busy = false;
    broadcastState();
  }
  return true;
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

async function exportCsv() {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Export Vantage history",
    defaultPath: `vantage-history-${new Date().toISOString().slice(0, 10)}.csv`,
    filters: [{ name: "CSV", extensions: ["csv"] }],
  });
  if (result.canceled || !result.filePath) return { saved: false };
  const labels = Object.fromEntries(settings.categories.map((category) => [category.id, category.label]));
  const header = [
    "captured_at",
    "status",
    "category",
    "label",
    "confidence",
    "input_tokens",
    "output_tokens",
    "model",
    "rubric_version",
    "interval_minutes",
    "model_choice",
    "decision_reason",
    "duration_ms",
    "trigger",
    "error",
  ];
  const rows = history.map((entry) =>
    [
      entry.capturedAt,
      entry.status,
      entry.category || "",
      labels[entry.category] || "",
      entry.confidence ?? "",
      entry.inputTokens ?? "",
      entry.outputTokens ?? "",
      entry.model || "",
      entry.rubricVersion ?? "",
      entry.intervalMinutes ?? "",
      entry.modelChoice || entry.category || "",
      entry.decisionReason || "",
      entry.durationMs ?? "",
      entry.trigger || "",
      entry.error || "",
    ]
      .map(csvCell)
      .join(","),
  );
  await writeFile(result.filePath, `${header.join(",")}\r\n${rows.join("\r\n")}\r\n`, "utf8");
  return { saved: true, filePath: result.filePath };
}

function registerIpc() {
  ipcMain.handle("tracker:get-state", () => publicState());
  ipcMain.handle("tracker:set-tracking", (_event, value) => {
    setTracking(value);
    return publicState();
  });
  ipcMain.handle("tracker:capture-now", async () => {
    if (busy) return { started: false, reason: "busy" };
    await runCapture("manual");
    if (tracking) scheduleCapture(captureIntervalMs());
    return { started: true };
  });
  ipcMain.handle("tracker:get-snapshot", async (_event, id) => {
    const entry = history.find((candidate) => candidate.id === id);
    if (!entry?.imageFile) return null;
    const safeName = path.basename(entry.imageFile);
    try {
      const bytes = await readFile(path.join(paths.snapshotsDirectory, safeName));
      return `data:image/jpeg;base64,${bytes.toString("base64")}`;
    } catch {
      return null;
    }
  });
  ipcMain.handle("tracker:save-settings", async (_event, candidate) => {
    const previousInterval = captureIntervalMinutes();
    settings = normalizeSettings(candidate);
    await writeJson(paths.settingsFile, settings);
    lastError = null;
    if (tracking && previousInterval !== captureIntervalMinutes()) {
      scheduleCapture(captureIntervalMs());
    } else {
      broadcastState();
    }
    return publicState();
  });
  ipcMain.handle("tracker:reset-categories", async () => {
    const previousInterval = captureIntervalMinutes();
    settings = normalizeSettings(structuredClone(DEFAULT_SETTINGS));
    await writeJson(paths.settingsFile, settings);
    if (tracking && previousInterval !== captureIntervalMinutes()) {
      scheduleCapture(captureIntervalMs());
    } else {
      broadcastState();
    }
    return publicState();
  });
  ipcMain.handle("tracker:export-csv", () => exportCsv());
  ipcMain.handle("tracker:open-data-folder", async () => {
    await shell.openPath(paths.dataDirectory);
    return true;
  });
  ipcMain.handle("tracker:clear-history", async () => {
    if (busy) return { cleared: false, reason: "busy" };
    history = [];
    await rm(paths.snapshotsDirectory, { recursive: true, force: true });
    await mkdir(paths.snapshotsDirectory, { recursive: true });
    await writeJson(paths.historyFile, history);
    lastError = null;
    broadcastState();
    return { cleared: true };
  });
  ipcMain.handle("tracker:quit", () => {
    isQuitting = true;
    app.quit();
  });
}

async function bootstrap() {
  paths = resolvePaths();
  await mkdir(paths.snapshotsDirectory, { recursive: true });
  settings = normalizeSettings(await readJson(paths.settingsFile, DEFAULT_SETTINGS));
  history = normalizeHistory(await readJson(paths.historyFile, []));
  await pruneHistory();
  await writeJson(paths.settingsFile, settings);
  await pruneSnapshots();
  await writeJson(paths.historyFile, history);
  registerIpc();
  await createWindow();
  createTray();
  scheduleCapture(FIRST_CAPTURE_DELAY_MS);
}

if (gotSingleInstanceLock) {
  app.whenReady().then(bootstrap).catch((error) => {
    dialog.showErrorBox("Vantage could not start", error?.stack || String(error));
    isQuitting = true;
    app.quit();
  });
}
