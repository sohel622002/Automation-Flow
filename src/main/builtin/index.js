// The flow and dropdown lists that ship with the app, so a new PC needs no setup
// beyond adding its own website user. flow.json is the only place the flow is
// edited: the copy in the database is replaced by it on every start. It never
// holds users, passwords or searches.
const bundled = require('./flow.json');
const { sameFlow } = require('./compare');

function installFlow(db) {
  const flows = db.listFlows();
  // A flow for this website from before it shipped with the app is taken over.
  const ours = flows.find((f) => f.builtin !== null) || flows.find((f) => f.target_url === bundled.flow.target_url);
  if (!ours) {
    db.markBuiltin(db.createFlow(bundled.flow).id, bundled.version);
  } else if (ours.builtin !== bundled.version || ours.name !== bundled.flow.name || !sameFlow(ours, bundled.flow)) {
    db.setBuiltinFlow(ours.id, bundled.flow, bundled.version);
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
