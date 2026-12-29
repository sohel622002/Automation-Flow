// The flow and dropdown lists that ship with the app, so a new PC needs no setup
// beyond adding its own website user. flow.json is written by
// `npm run export-flow`. It never holds users, passwords or searches.
const bundled = require('./flow.json');
const { sameFlow } = require('./compare');

function installFlow(db) {
  const flows = db.listFlows();
  const ours = flows.find((f) => f.builtin !== null);
  if (ours) {
    // A newer app brings a newer flow. One edited on this PC is no longer "ours".
    if (ours.builtin < bundled.version) db.setBuiltinFlow(ours.id, bundled.flow, bundled.version);
    return;
  }
  const match = flows.find((f) => sameFlow(f, bundled.flow));
  if (match) db.markBuiltin(match.id, bundled.version);
  // Someone's own flow for this website is left as it is.
  else if (!flows.some((f) => f.target_url === bundled.flow.target_url)) {
    db.markBuiltin(db.createFlow(bundled.flow).id, bundled.version);
  }
}

// Only lists this PC has never read are filled in; its own are newer.
function installLists(db) {
  for (const list of bundled.lists) {
    let parentId = null;
    for (const [level, value] of list.parents) parentId = db.findOrCreateHierarchyNode(level, parentId, value).id;
    if (!db.getHierarchySyncedAt(list.level, parentId)) {
      db.saveHierarchyList(list.level, parentId, list.options, list.syncedAt);
    }
  }
}

function install(db) {
  installFlow(db);
  installLists(db);
}

module.exports = { install };
