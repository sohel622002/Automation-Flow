// "npm start": the desktop app as it will ship, except that its UI comes from the
// Vite dev server, so UI changes show at once. Restart it for backend changes.
// Plain Node; not part of the packaged app.
const path = require('path');
const { spawn } = require('child_process');
const electron = require('electron'); // outside Electron this is the path to its executable

const root = path.join(__dirname, '..');
const url = 'http://localhost:5173';

const isUp = () => fetch(url).then((res) => res.ok, () => false);

async function main() {
  let vite = null;
  // A dev server that is already running is used as it is.
  if (!(await isUp())) {
    const appDir = path.join(root, 'app');
    vite = spawn(process.execPath, [path.join(appDir, 'node_modules', 'vite', 'bin', 'vite.js')], {
      cwd: appDir,
      stdio: 'inherit',
    });
    vite.on('exit', (code) => process.exit(code ?? 1)); // it says why itself
    const deadline = Date.now() + 30_000;
    while (!(await isUp())) {
      if (Date.now() > deadline) throw new Error(`The UI server did not start on ${url}`);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  const child = spawn(electron, ['.', ...process.argv.slice(2)], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, FLOW_UI_URL: url },
  });
  child.on('exit', (code) => {
    vite?.removeAllListeners('exit');
    vite?.kill();
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
