const path = require('path');
const { app, BrowserWindow, crashReporter, dialog } = require('electron');

const isDevBackend = !app.isPackaged && process.argv.includes('--dev-backend');

// `npm start`: the normal app, with its UI served by Vite so changes show at once.
const devUiUrl = !app.isPackaged && process.env.FLOW_UI_URL;

// The data folder keeps its first name, so renaming the app never hides saved
// users and searches. Must be set before db.js loads.
app.setPath('userData', path.join(app.getPath('appData'), 'form-automation-desktop'));

// Optional separate data folder for development.
if (!app.isPackaged && process.env.FLOW_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.FLOW_DATA_DIR));
}

// One copy at a time for each data folder: two would work on the same searches.
if (!app.requestSingleInstanceLock()) {
  console.log('Garvi Search Report is already open. Close it first.');
  app.exit(0);
  return;
}

if (isDevBackend) {
  // Keep a dump of any native crash, and say in the terminal what went away.
  crashReporter.start({ uploadToServer: false });
  app.on('render-process-gone', (_e, _wc, details) => console.log(`[dev] a page process ended: ${details.reason}`));
  app.on('child-process-gone', (_e, details) => console.log(`[dev] ${details.type} process ended: ${details.reason}`));
}

const { registerIpcHandlers } = require('./ipcHandlers');
const browserViewManager = require('./browserViewManager');
const engine = require('./automationEngine');

let mainWindow;

// Opening the app again brings the open one forward.
app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

// Closing ends a run for good, so it is asked about first.
function confirmClose(event) {
  const run = engine.getRun();
  if (!run?.active) return;
  const choice = dialog.showMessageBoxSync(mainWindow, {
    type: 'warning',
    title: 'A run is in progress',
    message: 'Close and end the run?',
    detail: run.syncField
      ? 'The list being updated will not be saved.'
      : run.report
        ? 'Your payment stays recorded. You can press Get report again later.'
        : 'If you have paid, open this search later and record how the payment went.',
    buttons: ['Keep it open', 'Close anyway'],
    defaultId: 0,
    cancelId: 0,
  });
  if (choice === 0) event.preventDefault();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: isDevBackend ? 'Garvi Search Report (dev backend): automation window' : 'Garvi Search Report',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  browserViewManager.createBrowserView(mainWindow);
  // The dev backend restarts itself on code changes, so it is not asked there.
  if (!isDevBackend) mainWindow.on('close', confirmClose);

  if (isDevBackend) {
    // The UI lives in your browser; this window is just the target website.
    const fillWindow = () => {
      const { width, height } = mainWindow.getContentBounds();
      browserViewManager.setBounds({ x: 0, y: 0, width, height });
    };
    mainWindow.on('resize', fillWindow);
    mainWindow.on('close', () => {
      console.log('[dev] automation window closing');
      process.send?.('window-closed');
    });
    fillWindow();
  } else if (devUiUrl) {
    // A full page reload never tells the website view to hide, so do it here.
    mainWindow.webContents.on('did-start-loading', () => browserViewManager.hide());
    mainWindow.loadURL(devUiUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', '..', 'app', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  if (isDevBackend) {
    require('./devServer').startDevServer();
  } else {
    registerIpcHandlers(() => mainWindow);
  }
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
