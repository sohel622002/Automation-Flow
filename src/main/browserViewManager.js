const { BrowserView } = require('electron');
const db = require('./db');

const DEFAULT_ZOOM = 0.5;

let view = null;
let hostWindow = null;
// The person's own choice, kept across pages, runs and restarts.
let zoom = DEFAULT_ZOOM;

// A page load or another website brings its own zoom, so ours is put back.
function applyZoom() {
  if (view) view.webContents.setZoomFactor(zoom);
}

function createBrowserView(mainWindow) {
  hostWindow = mainWindow;
  view = new BrowserView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  view.setBackgroundColor('#111111');
  mainWindow.setBrowserView(view);
  view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  zoom = Number(db.getSetting('website_zoom')) || DEFAULT_ZOOM;
  applyZoom();
  view.webContents.on('did-navigate', applyZoom);
  view.webContents.on('did-finish-load', applyZoom);

  mainWindow.on('closed', () => {
    view = null;
    hostWindow = null;
  });

  return view;
}

function getWebContents() {
  return view ? view.webContents : null;
}

function setBounds(bounds) {
  if (!view) return;
  view.setBounds({
    x: Math.max(0, Math.round(bounds.x)),
    y: Math.max(0, Math.round(bounds.y)),
    width: Math.max(0, Math.round(bounds.width)),
    height: Math.max(0, Math.round(bounds.height)),
  });
}

// So that typing goes straight into the page.
function focus() {
  if (!view || !hostWindow) return;
  hostWindow.focus();
  view.webContents.focus();
}

function hide() {
  if (!view) return;
  view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.1;

function getZoomFactor() {
  return zoom;
}

function setZoomFactor(factor) {
  if (!view) return 1;
  zoom = Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, factor)) * 100) / 100;
  applyZoom();
  db.setSetting('website_zoom', String(zoom));
  return zoom;
}

function zoomIn() {
  return setZoomFactor(getZoomFactor() + ZOOM_STEP);
}

function zoomOut() {
  return setZoomFactor(getZoomFactor() - ZOOM_STEP);
}

function zoomReset() {
  return setZoomFactor(DEFAULT_ZOOM);
}

module.exports = {
  createBrowserView,
  getWebContents,
  setBounds,
  hide,
  focus,
  getZoomFactor,
  zoomIn,
  zoomOut,
  zoomReset,
};
