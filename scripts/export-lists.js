// `npm run export-lists`: copies this PC's synced dropdown lists into
// src/main/builtin/flow.json, which the next exe ships with. The flow in that
// file is edited by hand and is not touched. Users, passwords and searches are
// not read.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const Database = require('better-sqlite3');

const out = path.join(__dirname, '..', 'src', 'main', 'builtin', 'flow.json');

function run() {
  const dir = process.env.FLOW_DATA_DIR || path.join(app.getPath('appData'), 'form-automation-desktop');
  const db = new Database(path.join(dir, 'form-automation.db'), { readonly: true, fileMustExist: true });
  const current = JSON.parse(fs.readFileSync(out, 'utf8'));

  const node = db.prepare('SELECT * FROM hierarchy_nodes WHERE id = ?');
  const lists = db
    .prepare('SELECT * FROM hierarchy_lists ORDER BY parent_id, level')
    .all()
    .map((list) => {
      const parents = [];
      for (let up = node.get(list.parent_id); up; up = node.get(up.parent_id)) parents.unshift([up.level, up.value]);
      const options = db
        .prepare('SELECT value AS text, option_value AS value FROM hierarchy_nodes WHERE level = ? AND parent_id IS ? AND active = 1 ORDER BY id')
        .all(list.level, list.parent_id || null);
      return { level: list.level, parents, syncedAt: list.synced_at, options };
    });

  fs.writeFileSync(out, `${JSON.stringify({ ...current, lists }, null, 1)}\n`);
  console.log(`Exported ${lists.length} dropdown lists. The flow was left as it is.`);
}

app.whenReady().then(() => {
  try {
    run();
    app.exit(0);
  } catch (err) {
    console.error(err.message);
    app.exit(1);
  }
});
