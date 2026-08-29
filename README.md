# Form Automation Desktop

Semi-automated web form submission tool with a visible Chrome window, manual pause checkpoints, and local SQLite storage.

## Requirements

- Node.js
- npm

## Setup

```bash
npm install
```

## Development

Build the renderer app and launch Electron:

```bash
npm start
```

## Build

Create a distributable package:

```bash
npm run dist
```

## Project Structure

- `src/` — Electron main process and backend logic
- `app/` — renderer (frontend) application
- `preload.js` — Electron preload script
