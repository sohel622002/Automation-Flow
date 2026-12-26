# Form Automation Desktop: Project Analysis

Analysed on 26 December 2026, at commit `7f62720` ("first commit").

## 1. What it is

A Windows desktop app that semi-automates filling the same web form many times with different data.

- You keep the data as rows in a local table.
- You define a **flow**: the ordered browser actions for one form.
- You press **Start** on a row, and the app performs the actions in a browser panel you can watch.
- It **pauses** where a person is needed (captcha, payment), and continues when you press **Resume**.

It is a single-user tool. There is no server, cloud sync or login. It does not solve captchas or store payment details by design.

The motivating case, from [prd.md](prd.md): the same form filled 20 to 30 times per batch. The reference-data feature uses District, SRO and Mouje as its example, which suggests an Indian land or registration portal. That is an inference; no target site is named or configured in the code.

## 2. How to use it

The pages are in the left sidebar. The form (flow) being used is picked at the bottom of it.

1. **Automation** page: a flow has a name, website address, field names and steps. Drag steps to reorder; click one to edit its settings.
2. **Users** page: save each website login once.
3. **Searches** page: **New search** opens a side form. A row missing typed values or a user shows **Incomplete** and offers **Add details**. Click a row to see everything in it, **Edit**, **Duplicate** or **Delete** it. There is no in-cell editing.
4. Press **Start**. The run screen shows the current stage on the left and the website on the right (default zoom 50%). Raw steps and the log are under **Technical details**.
5. When it needs you, an amber **Your turn** card appears. Do the part on the website, then press **Continue the run**. Amber is used only for this.
6. Fees read from the website show on the row and the run screen; other extracted values are the row's result.

The table lists newest first, 25, 50 or 100 to a page. **Added on** filters by the date a search was created (`entries.created_at`) and starts at today; **All dates** shows everything. The tab counts follow the chosen date.

You can go back to the list during a run and return with **View run**. One run is allowed at a time.

### Step types

| Type | Settings | What it does |
|---|---|---|
| `goto` | `url` (blank means the flow's target URL) | Loads a page |
| `waitForSelector` | `selector`, `timeoutMs` | Waits for an element |
| `waitForNavigation` | `timeoutMs` | Waits for a page load caused by the last `goto`, `click`, `fill`, `select` or `manualPause` |
| `click` | `selector` | Waits for the element, then clicks it |
| `fill` | `selector`, `field` | Sets an input or textarea to the row's value and fires `input` and `change` |
| `select` | `selector`, `field`, `matchBy`, `waitForOptionsMin`, `parentField` | Chooses a dropdown option; pauses for a manual pick if the row has no matching value. With `fixedValue`, always picks the closest matching option and nobody is asked for it |
| `focus` | `selector` (optional) | Puts the cursor where you need to type |
| `radio` | `selector` (all the buttons), `field`, `options` | Chooses the radio button matching the row; blank leaves the site's choice |
| `delay` | `ms` (default 2500) | Waits |
| `manualPause` | `label` | Stops until you press Resume |
| `extract` | `selector` or `label` (caption before a number), `attribute`, `field` (optional) | Reads a value into the column named by `field`, or into the row's result |
| `resumeApplication` | `radio`, `newRadio`, `appTypeField`, `districtField`, `officeField` | If the row already filed an application, continues it from Registered Application |
| `verifyForm` | | On a continued application, stops if the saved form differs from the row |
| `verifyText` | `expect` (caption and field pairs) | Stops if the values shown differ from the row |
| `check` | `text`, `ask` | Ticks the checkbox with that caption |
| `readApplicationNo` | | Saves the Application No if the page shows one |

A `click` may name the button by `text` and give an `ask` message: if the button is not found, the person is asked to do it. A `click` with `createsApplication` files the application.

Selectors are CSS selectors, found with the browser's inspector on the target site. The default timeout is 30 s. Every step except `manualPause` is followed by a fixed 2.5 s pause.

### Applications and retries

The website files an application at the first Save & Continue. The row records it just before that click, and every later run continues it ([application.js](src/main/application.js), column `entries.application`).

- The Application No is taken from the Registered Application list. Without a number, the match is district, office and filing time (3 minutes before to 5 after), excluding numbers held by other rows. No match or several: the run stops.
- A run also stops if the row's user, district or office changed after filing, if the website's form or summary shows other details, or if payment shows as made.
- The number can be typed on the row, or the application forgotten so that a new one is filed.
- At the payment page the person answers **Payment successful** or **Payment failed** (a `manualPause` with `payment: true`). Paid rows are complete and cannot be run again; failed rows can be retried. The answer can also be given or changed on the row.
- The number is also read from "Registration No" on the payment pages, including inside frames.
- Reading the Mouje list files an application on the sync account each time.

### Search report (paid searches)

- A paid row offers **Get report** (`run:report`, `src/main/report.js`). It reuses the flow's sign-in steps, finds the application in Registered Application **by Application No only**, presses Proceed and then **Search Property**, and reads every document listed.
- The run pauses there. The sidebar takes any number of words or numbers and suggests the documents whose Remarks contain **all** of them (numbers whole and by value, so 190.5 = 190.50; words as written, any case; Gujarati and Devanagari digits count). Pressing a suggestion scrolls the website to that row.
- Ticking rows, **Save** and printing are done by the person. A report run never changes the row's status.

### `select` and reference data

- If a row's dropdown value is empty (or you tick **Choose it during the run instead**), the run pauses, you choose in the page, and the choice is saved to the row.
- Each selection is also added to a shared tree of known values. Setting `parentField` makes it cascade (District, then SRO, then Mouje).
- The new-search form offers these saved values as cascading dropdowns; the **Lists** page shows and updates them.

### Users (saved logins)

The **Users** page holds each website login once. For flows with `user_name` and `password` fields, rows and the sync account store only an `account_id`; the login is looked up when a run starts ([accounts.js](src/main/accounts.js), table `accounts`). Passwords are still unencrypted in the local database. A user in use cannot be deleted.

### Logging in with a captcha

The captcha is always typed by the person. The flow does the rest:

- A `focus` step puts the cursor in the next empty box after the password (or in a given selector).
- Tick **means "logged in"** on the `waitForSelector` for something only a logged-in user sees. The run then continues by itself after login, refills the login if a wrong captcha empties the form, and later rows skip the login while the session lasts. A row with a different user name gets a fresh login.

### Dropdown lists (District, SRO, Mouje)

Managed on the **Lists** page, for the form picked in the sidebar.

- Save the **login used to update lists** there first (a dummy login, plus anything the flow needs before District, such as Application Type). It is kept apart from the data rows.
- **Update** on the District column reads the districts only. Select a district and **Update** its offices; select an office and **Update** its villages. Each press reads one list and nothing after it.
- Reading Mouje presses Save & Continue (`#ContentPlaceHolder1_btnnewapplication`) with the sync account, then reads `#ContentPlaceHolder1_ddlvillage`.
- The new-search form only picks from the saved lists. Normal runs also refresh the lists they pass through.
- Entries are matched by the website's code, then by name. Entries no longer on the site are hidden. A list older than 30 days shows a warning.
- The flow needs a `select` step per level with `parentField` set. Code: [selects.js](src/main/selects.js), [ReferenceDataPage.jsx](app/src/pages/ReferenceDataPage.jsx).

## 3. Setup, run and package

Verified here with Node 22.16.0 and npm 10.9.2.

```bash
npm install
npm start      # the app with instant UI updates (Vite + Electron)
npm run start:built  # installs app/ dependencies, builds the UI, launches Electron
npm run dist   # builds a portable Windows .exe into dist/
```

- **Native module:** `better-sqlite3` must be compiled for Electron's Node version, and there is no `postinstall` script that does it. If a fresh clone fails with a `NODE_MODULE_VERSION` error, run `npm run rebuild`. This was not tested on a fresh clone.
- **No tests.** `npm run lint` inside `app/` reports one warning (`DataTablePage.jsx:36`).
- **The exe:** `dist/Form Automation 1.0.0.exe` (72 MB, portable, unsigned, default Electron icon) was rebuilt on 26 December 2026. The unpacked build was launched and loaded its UI and database.
- **Build config:** `build.directories.app` is set to `"."` in `package.json`. Without it, electron-builder takes the UI folder `app/` to be the application root and the build fails.

### Development mode: UI in the browser

Run in two terminals, then open http://localhost:5173:

```bash
npm run dev:backend    # Electron: database, automation, window showing the target site
npm run dev:frontend   # Vite dev server with hot reload
```

- The automation needs Electron's browser panel, so the backend is Electron, not plain Node.
- The target site shows in the Electron window. Do manual steps there and press Resume in the browser.
- [devServer.js](src/main/devServer.js) serves the same handlers as IPC over HTTP on `127.0.0.1:3001`: `POST /api/invoke` for calls and `GET /api/events` for run events. It accepts only the Vite origin.
- [api.js](app/src/lib/api.js) uses `window.api` inside Electron and HTTP in a dev browser. A new backend method must be added in `ipcHandlers.js`, `preload.js` and `api.js`.
- The dev API is never started in the packaged app, and the HTTP client is left out of the production UI.
- [dev-backend.js](scripts/dev-backend.js) restarts the backend when `src/` or `preload.js` changes, which ends any run in progress. Dev mode uses your real database unless `FLOW_DATA_DIR` points elsewhere.

### Data location

`%APPDATA%\form-automation-desktop\form-automation.db` (SQLite, WAL mode). Back up the `.db` file with its `-wal` file while the app is closed. The embedded browser's cookies and cache are kept in the same folder, so site logins carry across rows and restarts.

## 4. Tech stack

| Layer | Used | Installed or declared version |
|---|---|---|
| Desktop shell | Electron | 32.3.3 |
| Browser automation | Electron `BrowserView` + `executeJavaScript` | part of Electron |
| Database | `better-sqlite3` | 11.10.0 |
| UI | React, plain JavaScript (JSX) | ^19.2.8 |
| UI build | Vite | 8.2.2 |
| Styling | Tailwind CSS | ^4.3.3 |
| Lint | oxlint | ^1.79.0 |
| Packaging | electron-builder, `portable` target | 25.1.8 |

## 5. Architecture

```
React UI (app/src)
   |  window.api.*            (preload.js, contextBridge)
   v
ipcHandlers.js ---> db.js ---> SQLite
   |
   v
automationEngine.js ---> browserViewManager.js ---> BrowserView (the target website)
   |
   +--- 'run:event' messages back to the UI
```

The window is isolated properly: `contextIsolation` is on and `nodeIntegration` is off, for both the app UI and the embedded page.

| File | Role |
|---|---|
| [main.js](src/main/main.js) | Creates the 1400x900 window and the BrowserView |
| [ipcHandlers.js](src/main/ipcHandlers.js) | IPC endpoints and flow validation |
| [db.js](src/main/db.js) | Schema, one migration, all queries |
| [automationEngine.js](src/main/automationEngine.js) | Runs steps; handles pause, resume and stop |
| [browserViewManager.js](src/main/browserViewManager.js) | Positions, hides and zooms the embedded page |
| [preload.js](preload.js) | The `window.api` surface |
| [App.jsx](app/src/App.jsx) | Sidebar pages, selected flow, backend connection, switching into the run view |
| [DataTablePage.jsx](app/src/pages/DataTablePage.jsx) | The searches table: filters, search box, row details, Start and Stop |
| [FlowBuilderPage.jsx](app/src/pages/FlowBuilderPage.jsx) | Flow and step editor |
| [ReferenceDataPage.jsx](app/src/pages/ReferenceDataPage.jsx) | The Lists page: list-reading login and updating |
| [RunView.jsx](app/src/pages/RunView.jsx) | Run screen: Your turn card, stages, technical details |
| [rows.js](app/src/lib/rows.js) | Plain-language labels, row summaries, missing fields, run stages |
| [index.css](app/src/index.css) | Light and dark colour tokens |
| [BrowserViewSlot.jsx](app/src/components/BrowserViewSlot.jsx) | Reports the on-screen rectangle for the native view |

### IPC channels

- `flows:list|get|create|update|delete`
- `accounts:list|save|delete`
- `entries:list|create|updateData|delete`
- `run:start|get|resume|stop`, plus the `run:event` stream (`status`, `step`, `manualPause`, `manualSelect`, `dataUpdate`, `extract`, `done`, `error`)
- `browserView:setBounds|hide|zoomIn|zoomOut|zoomReset|getZoom`
- `hierarchy:list|create|delete|syncedAt`, and `run:sync`, `flows:setSyncAccount`

### Data model

- `flows`: `id, name, target_url, field_list (JSON), steps (JSON), sync_account (JSON), created_at, updated_at`
- `entries`: `id, flow_id, data (JSON), result, status, error_message, updated_at`. Deleting a flow deletes its rows.
- `hierarchy_nodes`: `id, level (field name), parent_id, value (label), option_value, created_at`. Deleting a node deletes its children. `active` hides entries gone from the website.
- `hierarchy_lists`: `level, parent_id, synced_at`, one row per list read from the website.

Statuses: `pending`, `running`, `paused`, `done`, `failed`, `stopped`.

## 6. How it works internally

- `run:start` returns immediately; progress arrives as events.
- The engine walks the steps in order, driving the page with injected JavaScript. Waiting is a 200 ms poll.
- A pause is a promise stored by row ID; **Resume** or **Stop** resolves it.
- **Stop** takes effect between steps, or immediately if the run is paused. On a row left over from an earlier session it just marks the row `stopped`.
- The engine keeps the current run's events in memory. The UI builds the run view from them (`run:get` plus the live stream), so it can be reopened or survive a page reload.
- Page loads are counted for the whole run, so a load that finishes before `waitForNavigation` starts still counts.
- Any thrown error marks the row `failed` with the message.
- The BrowserView is a native layer drawn above the HTML, so React measures an empty box and sends its coordinates to the main process.

## 7. How it was built

Git holds a single commit, so the order of development is not recorded. The repository shows this much:

1. A product spec was written first ([prd.md](prd.md)), and its section 12 was intended for Claude Code to scaffold from.
2. The main process follows that suggested layout closely.
3. The UI became a Vite + React app in `app/` (the spec suggested plain files in `src/renderer/`). [app/README.md](app/README.md) is still the unedited Vite template.
4. The UI was styled from [.claude/design.md](.claude/design.md), a summary of the Supabase design system: semantic colour tokens in [index.css](app/src/index.css), dark theme by default, square corners.
5. `select` steps, the reference-data tree, `stopped` status and zoom go beyond the spec, so were probably added later.

## 8. Differences from the PRD

| PRD | Code |
|---|---|
| Puppeteer driving a separate, visible Chrome | Embedded Electron BrowserView; Puppeteer is not installed |
| Configurable step delay | The engine reads `flow.stepDelayMs`, which is never stored, so it is always 2.5 s |
| Flow validation in section 10 | Done, and extended to `select` fields |
| "Entry 7 of 25" batch context | No batch runs; one row at a time |
| Portable exe or installer | Portable exe |

[README.md](README.md) still says "visible Chrome window"; it is really the embedded view.

## 9. Known issues

Found by reading the code. None was reproduced in the running app.

Three larger problems were fixed on 26 December 2026: a paused run could not be reopened, `waitForNavigation` could time out after a successful load, and two runs could overlap.

**Narrower cases**

1. With `matchBy: value` on a parent dropdown, the tree can gain a duplicate parent named after the option value rather than its label (`resolveHierarchyParentId`).
2. After closing the app mid-run, the row stays `running` or `paused`. Press Stop to clear it.
3. A field added to a flow after rows exist has no value in those rows, so a `fill` step fails until the cell is edited.
4. `fill` pointed at a `<select>` element will throw; use a `select` step.
5. The Reference Data tab shows one chain (the deepest cascade).
6. Saved values are shared by field name across all flows.

**Limits of the approach**

- Elements inside iframes are not reachable.
- Popups opened by the site are not controlled by the flow.
- Zoom resets to 50% on every page load.
- Row data is stored unencrypted. The run view masks fields named like passwords or PINs, but the table does not.
- `BrowserView` is deprecated in current Electron; `WebContentsView` is the replacement when upgrading.

## 10. Suggested next steps

1. Add a `postinstall` script for the native rebuild.
2. Add automated tests for the automation engine.
3. Move from `BrowserView` to `WebContentsView` when upgrading Electron.
