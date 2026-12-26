const { BrowserView } = require('electron');

const DEFAULT_ZOOM = 0.5;

let view = null;
let hostWindow = null;

function createBrowserView(mainWindow) {
  hostWindow = mainWindow;
  view = new BrowserView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  view.setBackgroundColor('#0b0f1a');
  mainWindow.setBrowserView(view);
  view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  view.webContents.setZoomFactor(DEFAULT_ZOOM);
  view.webContents.on('did-finish-load', () => {
    view.webContents.setZoomFactor(DEFAULT_ZOOM);
  });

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
  if (!view) return 1;
  return view.webContents.getZoomFactor();
}

function setZoomFactor(factor) {
  if (!view) return 1;
  const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, factor));
  view.webContents.setZoomFactor(clamped);
  return clamped;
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
