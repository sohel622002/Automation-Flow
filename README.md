# Garvi Search Report

Semi-automated web form submission tool with a visible Chrome window, manual pause checkpoints, and local SQLite storage.

## Requirements

- Node.js
- npm

## Setup

```bash
npm install
```

## Development

### Desktop app with instant UI updates

```
npm start
```

One command: it starts Vite (or uses one already running) and opens the app window on it. UI changes appear at once; close the window and run it again after changing anything in `src/` or `preload.js`. `npm run start:built` builds the UI first and runs it as the exe would.

### Frontend and backend separately (UI in your browser, hot reload)

Run each in its own terminal:

```bash
npm run dev:backend    # Electron: database, automation, and a window showing the target site
npm run dev:frontend   # Vite dev server
```

Then open http://localhost:5173.

- The target site appears in the Electron window, not in the browser tab. Solve captchas there, then press Resume in the browser.
- UI changes reload instantly. The backend restarts itself when you save a file in `src/` or `preload.js`, which ends any run in progress.
- The backend serves a local API on `127.0.0.1:3001` for that origin only. It never runs in the packaged `.exe`.
- Dev mode uses the same database as the real app. To use a separate one, set `FLOW_DATA_DIR` to a folder before starting the backend.

### Full app, as it will be packaged

```bash
npm run start:built
```

If Electron reports a `NODE_MODULE_VERSION` error, run `npm run rebuild`.

## Build

Create a distributable package:

```bash
npm run dist
```

## Project Structure

- `src/` — Electron main process and backend logic
- `app/` — renderer (frontend) application
- `preload.js` — Electron preload script

## The built-in flow

The flow and the synced dropdown lists ship inside the app (`src/main/builtin/flow.json`), so a new PC only needs a website user. No users, passwords or searches are included.

When the website changes: fix the step on the **Automation** page, run `npm run export-flow`, then `npm run dist` and share the new exe. PCs that have not edited the flow themselves take the newer one on start.
