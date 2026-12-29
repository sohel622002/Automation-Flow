// `npm run export-flow`: copies this PC's flow and synced dropdown lists into
// src/main/builtin/flow.json, which the next exe ships with. Users, passwords,
// searches and the sync account are not read.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const Database = require('better-sqlite3');

const out = path.join(__dirname, '..', 'src', 'main', 'builtin', 'flow.json');

function run() {
  const dir = process.env.FLOW_DATA_DIR || path.join(app.getPath('appData'), 'form-automation-desktop');
  const db = new Database(path.join(dir, 'form-automation.db'), { readonly: true, fileMustExist: true });
  const previous = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;

  const flows = db.prepare('SELECT name, target_url, field_list, steps FROM flows ORDER BY id').all();
  const row = flows.length === 1 ? flows[0] : flows.find((f) => f.target_url === previous?.flow.target_url);
  if (!row) throw new Error(`Could not tell which of the ${flows.length} flows to export.`);
  const flow = { name: row.name, target_url: row.target_url, field_list: JSON.parse(row.field_list), steps: JSON.parse(row.steps) };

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

  // The version rises only when the flow changes, which is what makes PCs take it.
  const { sameFlow } = require('../src/main/builtin/compare');
  const version = previous ? previous.version + (sameFlow(previous.flow, flow) ? 0 : 1) : 1;
  fs.writeFileSync(out, `${JSON.stringify({ version, flow, lists }, null, 1)}\n`);
  console.log(`Exported "${flow.name}" (version ${version}): ${flow.steps.length} steps, ${lists.length} lists.`);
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
