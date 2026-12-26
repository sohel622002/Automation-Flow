// Runs the dev backend (Electron) and restarts it when backend code changes.
// Plain Node, started by "npm run dev:backend". Not part of the packaged app.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const electron = require('electron'); // outside Electron this is the path to its executable

const root = path.join(__dirname, '..');
let child = null;
let restarting = false;
let timer = null;
let closedByUser = false;
let crashes = []; // times of recent crashes

function start() {
  closedByUser = false;
  child = spawn(electron, ['.', '--dev-backend', ...process.argv.slice(2)], {
    cwd: root,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
  });
  child.on('message', (message) => {
    if (message === 'window-closed') closedByUser = true;
  });
  child.on('exit', (code) => {
    child = null;
    if (restarting) {
      restarting = false;
      start();
    } else if (code === 0 || closedByUser) {
      if (code !== 0) console.log(`[dev] Electron crashed (code ${code}) while closing. Nothing was lost.`);
      process.exit(0); // you closed the window
    } else {
      crashes = [...crashes.filter((t) => Date.now() - t < 60_000), Date.now()];
      if (crashes.length > 3) {
        console.log(`[dev] backend exited with code ${code} again. Waiting for a file change...`);
      } else {
        console.log(`[dev] backend exited with code ${code}. The lines above show the last thing it did. Restarting...`);
        start();
      }
    }
  });
}

function restart(file) {
  console.log(`[dev] ${file} changed, restarting backend...`);
  if (!child) return start();
  restarting = true;
  child.kill(); // the new one starts once this one has released the port
}

function onChange(file) {
  clearTimeout(timer); // editors often report one save several times
  timer = setTimeout(() => restart(file), 300);
}

fs.watch(path.join(root, 'src'), { recursive: true }, (_event, file) => onChange(`src/${file}`));
// Watch the folder, not preload.js itself: editors that save by renaming would drop a file watch.
fs.watch(root, (_event, file) => {
  if (file === 'preload.js') onChange(file);
});

process.on('SIGINT', () => {
  if (child) child.kill();
  process.exit(0);
});

start();
