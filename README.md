# Vantage — Screen Work Tracker

<img src="assets/logo.svg" width="112" alt="Vantage eye-and-clock logo" />

**One quiet frame each minute. Jev names the work, Vantage keeps the pattern.**

Vantage is a local-first desktop dashboard built with JavaScript, HTML, and CSS.
Every minute it captures the display under the mouse pointer, sends that JPEG to
[TypeSafe Jev](https://docs.typesafe.ai/models), and records whether the screen
shows the **DSC Project**, **Timepass**, or **Wiki Watch**.

The renderer is plain HTML/CSS/JS. Electron is the thin JavaScript runtime that
provides capabilities a sandboxed web page cannot safely provide on its own:
desktop capture, a Windows tray icon, a persistent minute timer, and a main
process that keeps `TYPESAFE_API_KEY` away from page scripts.

## What it does

- Captures one screen frame every 60 seconds while tracking is active.
- Uses the display under the mouse cursor, resized to a TypeSafe-safe JPEG.
- Sends the frame and category rubric to `jev-1.16.0` using TypeSafe's official
  JavaScript SDK and image input.
- Shows today's classified time, attention mix, 24-hour rhythm strip, recent
  frames, confidence, latency, and measured token usage.
- Estimates the real daily TypeSafe cost in USD and INR from live token usage.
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
| `dsc-project` | Active DSC project work: editor/IDE, terminal, coding agents, project docs, research, debugging, testing, deployment, or project dashboards. |
| `timepass` | Movies, YouTube, Instagram, reels, social feeds, games, casual browsing, personal chat, or other leisure. |
| `wiki-watch` | The local `wiki-watch` experience: green Subject Watch logo, V1/V2/V3 watch navigation, subject/folder selectors, chapter lists, and video-study player. |

These are starting definitions, not permanent rules. Open the sliders button or
press `Ctrl+,` to change the taxonomy and the exact evidence Jev should use.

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

At one frame per minute:

```text
16 hours × 60 minutes = 960 Jev calls/day
```

Four live frames from this PC measured 4,507, 4,508, 4,503, and 4,504 total
input tokens: an average of **4,505.5 tokens/frame**. Using a representative
**4,506-token** frame as the estimate:

```text
960 × 4,506 ≈ 4,325,760 input tokens/day
```

At the current TypeSafe Jev 1.16 introductory rate of **$0.021 per million
input tokens** (through 31 December 2026 UTC), with output tokens free:

| Basis | USD/day | INR/day at ₹92.585127/USD |
| --- | ---: | ---: |
| Live measured, introductory rate | $0.0909 | **₹8.41** |
| Same usage, standard rate from 1 Jan 2027 | $0.1817 | **₹16.82** |

The app displays the rate that is effective for the current date and updates its
estimate from every successful live `usage.input_tokens` reading. Token counts
can move slightly with display geometry, screen detail, and prompt/rubric edits,
so treat a few percent of variance as normal. These figures cover TypeSafe API
usage only; there is no hosting or database bill for this local app.

Pricing sources checked on 21 December 2026:

- <https://docs.typesafe.ai/models>
- <https://open.er-api.com/v6/latest/USD>

## Test

```powershell
npm run check
npm test
```

The unit tests cover local-day filtering, category totals, timeline gaps and
dominance, duration formatting, measured usage aggregation, conic chart data,
the introductory/standard pricing boundary, and the 960-call daily estimate.

## Project map

```text
main.js              Electron lifecycle, tray, capture, TypeSafe SDK, storage, IPC
preload.js           Minimal context-isolated renderer bridge
renderer.js          Dashboard rendering and interactions
index.html           Semantic application layout
styles.css           Responsive visual system and motion
src/analytics.js     Pure day, timeline, category, and cost calculations
tests/               Node test suite
assets/              Hand-built SVG mark and generated PNG app icon
Track.cmd            No-console Windows launcher
```
