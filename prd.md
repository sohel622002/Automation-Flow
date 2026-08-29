# PRD: Form Automation Desktop App

## 1. Summary

A Windows desktop app (packaged as a single `.exe` via Electron) that semi-automates repetitive web-form submissions. The user maintains a local table of entries (SQLite), defines a reusable "flow" (an ordered sequence of browser actions) per site/form, and runs that flow against any row with one click. The app drives a real, visible Chrome window via Puppeteer, pausing at manual checkpoints (captcha, payment) for the user to complete by hand, then resumes and captures the result back into the row.

This is a personal productivity tool for one user, run locally. No cloud, no multi-user auth, no server component.

## 2. Problem statement

The user currently fills the same web form 20-30 times per batch — same site, same field structure, different data each time — including a captcha and a payment step per submission. Doing this by hand is slow. The captcha and payment steps cannot be automated (by design, and by choice), but the field-filling, navigation, and result-capture around them can be.

## 3. Goals

- Cut the manual, repetitive typing/navigation time per entry to near zero.
- Let the user watch every step happen (no headless/invisible execution).
- Let the user handle captcha and payment manually, with the automation cleanly pausing and resuming around those steps.
- Make the flow (site + steps) reusable and editable without touching code, once built.
- Keep all data local; nothing leaves the user's machine.

## 4. Non-goals (explicitly out of scope)

- No captcha solving or bypass of any kind — the app must not attempt to detect, read, or auto-fill captcha challenges. It only waits for a manual signal from the user.
- No automated payment entry, card storage, or payment-detail autofill.
- No cloud sync, multi-device support, or remote access.
- No multi-user accounts or permissions.
- No support for arbitrary/unknown websites without the user first defining a flow for them.
- No scheduling/unattended overnight runs — this is a supervised tool, one run at a time, user present throughout.

## 5. Target platform

- OS: Windows 10/11 (primary target; cross-platform not required for v1).
- Browser: Google Chrome (installed locally), automated via Puppeteer.
- Distribution: single packaged `.exe` (Electron Builder), no installer complexity required beyond a standard Windows installer or portable exe.

## 6. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| App shell / packaging | Electron | Renders UI, hosts Node.js main process, packages to `.exe` |
| Browser automation | Puppeteer | Drives a separate, visible Chrome instance (`headless: false`) |
| Database | SQLite via `better-sqlite3` | Single local `.db` file, bundled with app data directory |
| UI | HTML/CSS/JS in Electron renderer (plain or lightweight framework — React optional, not required) | Two main pages + a run/progress panel |
| IPC | Electron `ipcMain` / `ipcRenderer` | Renderer (UI) ↔ main process (DB + automation engine) |

## 7. Core concepts / data model

### 7.1 `flows` table
Defines a reusable automation sequence for one target site/form.

| Column | Type | Description |
|---|---|---|
| id | INTEGER PK | |
| name | TEXT | User-facing flow name |
| target_url | TEXT | Starting URL for the flow |
| field_list | TEXT (JSON array) | Field names this flow expects from a row, e.g. `["full_name","id_number","amount"]` |
| steps | TEXT (JSON array) | Ordered list of step objects (see 7.3) |
| created_at / updated_at | TEXT | Timestamps |

### 7.2 `entries` table
One row = one job to run through a flow.

| Column | Type | Description |
|---|---|---|
| id | INTEGER PK | |
| flow_id | INTEGER FK → flows.id | Which flow this entry uses |
| data | TEXT (JSON object) | Field values keyed by field name, matching the flow's `field_list` |
| result | TEXT (nullable) | Captured result value (e.g. the generated number) |
| status | TEXT | One of: `pending`, `running`, `paused`, `done`, `failed` |
| error_message | TEXT (nullable) | Populated if status = failed |
| updated_at | TEXT | Timestamp |

### 7.3 Step object schema (within `flows.steps`)

Each step is one JSON object. Supported `type` values:

| type | Required fields | Behavior |
|---|---|---|
| `goto` | `url` | Navigate to a URL (can be a literal or the flow's `target_url`) |
| `waitForSelector` | `selector`, optional `timeoutMs` | Wait until the selector appears in DOM |
| `waitForNavigation` | optional `timeoutMs` | Wait for the page to finish navigating (post-click) |
| `click` | `selector` | Click the element |
| `fill` | `selector`, `field` | Type the current entry's `data[field]` value into the selector |
| `delay` | `ms` (default 2500) | Fixed pause before proceeding to next step |
| `manualPause` | `label` (shown in UI, e.g. "Solve captcha and click submit") | Halts execution; waits for an explicit "Resume" signal from the UI. No automatic detection of completion. |
| `extract` | `selector`, `attribute` (default: text content) | Reads a value from the page and stores it as the entry's `result` |

Steps execute strictly in order. Every step (except `manualPause`, which has no timer) is followed by the flow-level default delay (2-3s, configurable) before the next step begins, to keep execution visibly paced.

## 8. Features / pages

### 8.1 Data table page
- Displays all entries for a selected flow, as an editable table (columns = the flow's `field_list`, plus Result and Status).
- CRUD: add row, edit cell inline, delete row.
- Per-row "Start" button — runs the selected flow against that row's data.
- Status indicator per row (pending / running / paused / done / failed), updated live during a run.
- Ability to select which flow this table view is showing/editing (a dropdown if multiple flows exist).

### 8.2 Flow builder page
- Create/edit/delete flows.
- Set flow name and target URL.
- Define `field_list` (the field names available to `fill` steps and shown as table columns).
- Add/reorder/remove steps from the step list (7.3), with a simple form per step type (selector input, field dropdown sourced from `field_list`, delay input, label input for manual pauses, etc.).
- Save flow to the `flows` table.
- No live "record my clicks" capture required for v1 — steps are entered manually by the user, matching how the user described the process. (Note as a possible future enhancement, not required now.)

### 8.3 Run / progress panel
- Shown during an active run (as a side panel or overlay, not blocking the Chrome window).
- Displays: which entry is running (e.g. "Entry 7 of 25" if running a batch, or single-entry context if run individually), current step index/description, live log of completed steps.
- On a `manualPause` step: shows the step's `label` and a prominent "Resume" button.
- On completion: shows result value and marks the row done in the table.
- On error (selector not found, timeout, navigation failure): halts that entry, marks it `failed` with the error message, does not crash the app or block other entries from being run individually afterward.

## 9. Execution behavior

- One entry runs at a time; the user watches the Chrome window throughout.
- Default step-to-step delay: 2-3 seconds (configurable constant, not necessarily user-exposed in v1 UI).
- Chrome window is launched via Puppeteer with `headless: false`, and should stay open across the whole run for a given entry (fresh browser/page per entry run is fine and simpler than trying to persist across entries — confirm this assumption during build if it matters for session/cookie continuity).
- `manualPause` blocks the automation engine (e.g. via an awaited Promise resolved by an IPC message from the "Resume" button) — it must not proceed on any timer or automatic page-state detection.
- After resume, execution proceeds to the next step normally (typically a `waitForSelector` or `waitForNavigation` for the resulting page).

## 10. Error handling

- Any step failure (selector not found within timeout, navigation error, etc.) marks the entry `failed`, records `error_message`, stops that entry's run, and returns control to the UI — it must not silently continue or crash the whole app.
- The user can retry a failed entry by hitting "Start" on it again.
- Flow save validation: target URL present, at least one step, `fill` steps reference a field that exists in `field_list`.

## 11. Non-functional requirements

- All data stored locally (SQLite file in the app's user data directory). No network calls other than the automated browser session itself.
- App should start and load the data table within a few seconds.
- No captcha-solving, OCR, or anti-bot-evasion logic anywhere in the codebase.
- No storage of payment details anywhere in the database or code.

## 12. Suggested file structure (for Claude Code to scaffold)

```
/src
  /main
    main.js              # Electron entry point, window creation
    db.js                # SQLite schema + queries (flows, entries CRUD)
    automationEngine.js  # Puppeteer runner: executes a flow's steps against an entry
    ipcHandlers.js        # ipcMain handlers bridging renderer <-> db/engine
  /renderer
    index.html
    dataTablePage.js      # Data table page UI + logic
    flowBuilderPage.js    # Flow builder page UI + logic
    progressPanel.js      # Run/progress panel UI + logic
    styles.css
  preload.js               # contextBridge exposing safe IPC methods to renderer
package.json
```

## 13. Acceptance criteria (v1 "done")

1. User can create a flow with a target URL, field list, and an ordered list of steps of every type in section 7.3.
2. User can add/edit/delete rows in a table tied to a flow, with columns matching that flow's fields.
3. Clicking "Start" on a row launches a visible Chrome window and executes the flow's steps in order against that row's data, with a visible pause between steps.
4. A `manualPause` step halts execution and waits for an explicit UI "Resume" action before continuing — verified it does not proceed automatically.
5. An `extract` step correctly writes a captured value into the row's `result` column, visible in the data table after the run.
6. A deliberately broken step (e.g. wrong selector) fails gracefully: entry marked `failed` with an error message, app remains usable, other rows unaffected.
7. App builds to a single distributable Windows `.exe` that runs without requiring the user to have Node.js or Chrome-for-Puppeteer separately installed (Puppeteer's bundled Chromium, or the user's system Chrome via `executablePath`, should be confirmed and documented during build).

## 14. Open questions to confirm during implementation

- Should Puppeteer use its bundled Chromium or the user's actual installed Chrome (via `executablePath`)? (Affects bundle size and whether existing Chrome logins/sessions are available.)
- Should a flow support multiple `manualPause` steps (e.g. one for captcha, a separate one for payment), or is a single generic pause sufficient? (PRD assumes multiple pauses are supported, since steps are just an ordered list — confirm no special-casing is needed.)
- Should failed entries auto-close their Chrome window, or leave it open for the user to inspect what went wrong?