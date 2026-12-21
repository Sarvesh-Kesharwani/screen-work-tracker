# Vantage — Screen Work Tracker

<img src="assets/logo.svg" width="112" alt="Vantage eye-and-clock logo" />

**One quiet frame per interval. Jev names the work, Vantage keeps the pattern.**

Vantage is a local-first desktop dashboard built with JavaScript, HTML, and CSS.
At the selected cadence it captures the display under the mouse pointer, sends that JPEG to
[TypeSafe Jev](https://docs.typesafe.ai/models), and records whether the screen
shows the **DSC Project**, **Timepass**, or **Wiki Watch**. Activity that does
not fit any of those is recorded as **Outside tracked scope** and is not added
to any category total.

The renderer is plain HTML/CSS/JS. Electron is the thin JavaScript runtime that
provides capabilities a sandboxed web page cannot safely provide on its own:
desktop capture, a Windows tray icon, a persistent interval timer, and a main
process that keeps `TYPESAFE_API_KEY` away from page scripts.

## What it does

- Captures one screen frame every 1–15 minutes while tracking is active
  (default: every minute). Choose 2, 3, or another interval in Settings.
- Uses Windows' system idle timer to detect AFK. After 5 minutes without
  mouse/keyboard input by default, scheduled captures skip both the screenshot
  and TypeSafe call. Vantage checks for return every 5 seconds and captures as
  soon as activity resumes. The AFK threshold is configurable from 1–30 minutes.
- Uses the display under the mouse cursor, resized to a TypeSafe-safe JPEG.
- Sends the frame and category rubric to `jev-1.16.0` using TypeSafe's official
  JavaScript SDK and image input.
- Shows today's classified time, attention mix, 24-hour rhythm strip, recent
  frames, confidence, latency, and measured token usage.
- Estimates the real daily TypeSafe cost in USD and INR from live token usage.
- Stores the cadence on each frame, so switching from 1 to 2 or 3 minutes
  mid-day does not rewrite the weight of earlier samples.
- Lets categories, names, and Jev descriptions be edited from Settings.
- Exports history as CSV, opens the local data folder, pauses tracking, captures
  immediately, and clears history.
- Hides its own window for the instant of capture so the dashboard does not
  classify itself. It returns to the foreground immediately afterward.
- Keeps running in the Windows tray after the window is closed. Choose **Quit
  Vantage** in the tray menu to stop it.

## Current categories

| Category | Visible meaning |
| --- | --- |
| `dsc-project` | Work that adds to or directly advances `D:\2. Projects\1. wiki-explorer\31. projects\stage2 - asbtractTheory - vtnqas` or one of its child folders. **VS Code:** Explorer/breadcrumb/title shows that tree while folders, files, code, or notes are created or edited. **Codex:** the active task, prompt, diff, file paths, or output is specifically about that folder or one of its child projects/topics. **Chrome:** a ChatGPT thread or Google search/page is specifically serving that folder or a child project. |
| `timepass` | Movies, YouTube, Instagram, reels, social feeds, games, casual browsing, personal chat, or other leisure. It is not a catch-all for unrelated work. |
| `wiki-watch` | The local `wiki-watch` experience: green Subject Watch logo, V1/V2/V3 watch navigation, subject/folder selectors, chapter lists, and video-study player. |

An internal `outside-tracked-scope` option follows TypeSafe's recommended
no-match pattern. Other repositories, generic Codex tasks, unrelated ChatGPT or
Google sessions, settings, and ambiguous frames land there. They use API tokens
and remain visible in Recent captures as **NOT COUNTED**, but add zero minutes
to DSC, Timepass, Wiki Watch, or the day's tracked total.

Code owns one additional guard: if Jev selects DSC with confidence below
**0.65**, Vantage records the frame as `low-confidence-dsc` and does not count
it. This caught a real Alt-Tab frame that the visual model scored only 0.35.
Frames produced by the older generic rubric remain in history as **LEGACY · NOT
COUNTED** and are excluded from today's totals and the current cost average.

Open the sliders button or press `Ctrl+,` to edit the visible categories and
their Jev definitions. The exact-folder rubric is also migrated automatically
for existing local settings that still contain the original generic DSC text.

## Run

Requirements:

- Windows 10/11
- Node.js 22.15 or newer
- A TypeSafe API key stored in the user environment variable
  `TYPESAFE_API_KEY`

```powershell
Set-Location 'D:\2. Projects\1. screen-work-tracker'
npm install
npx electron --version   # first run downloads Electron's Windows runtime
npm start
```

`Track.cmd` starts the same app without a console window. After a fresh
`npm install`, its first run can finish Electron's lazy Windows runtime download;
later launches are immediate.

```powershell
track
```

The key is read only by Electron's main process and is never committed, written
to the project, or exposed to the renderer.

## Windows hotkey and Quick CMD

The companion integration lives in `D:\2. Projects\Hotkeys`:

- `commands/track.cmd` — `track` command
- `hotkeys/ScreenWorkTracker.ahk` — `Ctrl+Alt+T`
- `hotkeys/StartMediaHotkeys.cmd` — starts the hotkey script with the others
- `commands/quick-cmd-help.txt` and `README.md` — discoverable command/binding

The command and help file are deployed to
`D:\Program Files\PortableSoftwares\Commands`, which is already on this user's
`PATH`. The AHK script is running and also deployed to `D:\Program Files\Hotkeys`.

`track` or `Ctrl+Alt+T` opens Vantage. If Vantage is already in the tray, the
new launch focuses that same window instead of creating a second tracker.

## Data and privacy

Runtime data lives outside the repository:

```text
%APPDATA%\Vantage\tracking-data\
  settings.json
  history.json
  snapshots\
```

- One JPEG is sent to TypeSafe Jev for each classified frame. That is the
  feature's core data flow; pause tracking whenever screen sharing is not
  appropriate.
- AFK periods send nothing and create no snapshot or history row. They appear
  only as gaps in the timeline. Input activity itself stays inside Windows'
  idle-time API and is not uploaded.
- The API key remains in the main process and is redacted from stored errors.
- History is local, capped at 10,000 entries and 45 days.
- Only the newest 60 local JPEG snapshots are retained. Older snapshots are
  deleted automatically.
- **Clear history** removes local entries and snapshots immediately. It does not
  delete request records that may exist in the TypeSafe account console.
- TypeSafe's model documentation states that Jev is not trained on customer
  requests or responses. Review TypeSafe's current legal terms for account-level
  retention details.

## Cost for 16 hours a day

The Settings selector controls API call frequency and the live cost estimate.
For 16 active tracked hours:

| Cadence | Jev calls/day | Intro rate, through 31 Dec 2026 | Standard rate, from 1 Jan 2027 |
| --- | ---: | ---: | ---: |
| Every 1 minute | 960 | **₹9.68/day** · $0.1045 | **₹19.36/day** · $0.2091 |
| Every 2 minutes | 480 | **₹4.84/day** · $0.0523 | **₹9.68/day** · $0.1045 |
| Every 3 minutes | 320 | **₹3.23/day** · $0.0348 | **₹6.45/day** · $0.0697 |

The revised structured rubric adds tool-specific evidence and the outside-scope
option. Three live frames under this rubric measured 5,184, 5,184, and 5,187
input tokens: an average of **5,185 tokens/frame**. Using that live average:

```text
960 × 5,185 = 4,977,600 input tokens/day
```

The table uses the current TypeSafe Jev 1.16 introductory rate of **$0.021 per
million input tokens** (through 31 December 2026 UTC) and the standard
**$0.042** rate afterward; output tokens are free.

The app displays the rate that is effective for the current date and updates its
estimate from every current-rubric `usage.input_tokens` reading; superseded
rubric samples are ignored for this average. Token counts can move with display
geometry, screen detail, and rubric edits, so treat a few percent of variance as
normal. These figures cover TypeSafe API
usage only; there is no hosting or database bill for this local app.

AFK skipping makes these figures an upper bound for 16 active hours: skipped
minutes make no Jev request and add no API cost.

Pricing sources checked on 21 December 2026:

- <https://docs.typesafe.ai/models>
- <https://open.er-api.com/v6/latest/USD>

## Test

```powershell
npm run check
npm test
```

The unit tests cover AFK threshold normalization/gating, per-frame cadence
weights, 1/2/3-minute daily estimates,
exact-folder/tool criteria, outside-scope mapping and
exclusion from tracked time, billable usage for ignored frames, local-day
filtering, category totals, timeline gaps and dominance, duration formatting,
measured usage aggregation, conic chart data, the introductory/standard pricing
boundary, and the 960-call daily estimate.

To inspect Jev's live decision for one prepared PNG/JPEG without changing local
history:

```powershell
node scripts/probe-classifier.mjs 'C:\path\to\prepared-frame.jpg'
```

The image must be within TypeSafe's 280–1568 px per-side input limits.

## Project map

```text
main.js              Electron lifecycle, tray, capture, TypeSafe SDK, storage, IPC
preload.js           Minimal context-isolated renderer bridge
renderer.js          Dashboard rendering and interactions
index.html           Semantic application layout
styles.css           Responsive visual system and motion
src/analytics.js     Pure day, timeline, category, and cost calculations
src/activity.js      AFK threshold rules and idle gate
src/taxonomy.js      Exact DSC folder rule, Jev criteria, outside-scope mapping
tests/               Node test suite
scripts/             Reproducible single-frame classifier probe
assets/              Hand-built SVG mark and generated PNG app icon
Track.cmd            No-console Windows launcher
```
