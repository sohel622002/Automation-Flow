const path = require('path');
const fs = require('fs');
const { app } = require('electron');
const Database = require('better-sqlite3');
const { createStore } = require('./accounts');
const { sameFlow } = require('./builtin/compare');

const userDataDir = app.getPath('userData');
if (!fs.existsSync(userDataDir)) fs.mkdirSync(userDataDir, { recursive: true });
const dbPath = path.join(userDataDir, 'form-automation.db');

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS flows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    target_url TEXT NOT NULL,
    field_list TEXT NOT NULL DEFAULT '[]',
    steps TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    flow_id INTEGER NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    result TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    error_message TEXT,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (flow_id) REFERENCES flows(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS hierarchy_nodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL,
    parent_id INTEGER,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (parent_id) REFERENCES hierarchy_nodes(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS hierarchy_lists (
    level TEXT NOT NULL,
    parent_id INTEGER NOT NULL, -- 0 for a top-level list
    synced_at TEXT NOT NULL,
    PRIMARY KEY (level, parent_id)
  );
  CREATE INDEX IF NOT EXISTS idx_hierarchy_nodes_level_parent ON hierarchy_nodes(level, parent_id);
`);

// Migration: existing databases created before `option_value` existed.
const hierarchyColumns = db.prepare("PRAGMA table_info(hierarchy_nodes)").all().map((c) => c.name);
if (!hierarchyColumns.includes('option_value')) {
  db.exec('ALTER TABLE hierarchy_nodes ADD COLUMN option_value TEXT');
}

// Options that disappear from the website are hidden, not deleted.
if (!hierarchyColumns.includes('active')) {
  db.exec('ALTER TABLE hierarchy_nodes ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
}

// Login used only for reading dropdown lists, kept apart from the data rows.
if (!db.prepare('PRAGMA table_info(flows)').all().some((c) => c.name === 'sync_account')) {
  db.exec("ALTER TABLE flows ADD COLUMN sync_account TEXT NOT NULL DEFAULT '{}'");
}

// The version of the app's own flow that a row holds; empty for any other flow.
if (!db.prepare('PRAGMA table_info(flows)').all().some((c) => c.name === 'builtin')) {
  db.exec('ALTER TABLE flows ADD COLUMN builtin INTEGER');
}

const accounts = createStore(db);
if (accounts.needsMigration()) {
  // Keep a copy from before logins were moved out of the rows.
  const backup = path.join(userDataDir, 'form-automation-before-users.db');
  if (!fs.existsSync(backup)) db.prepare('VACUUM INTO ?').run(backup);
  accounts.migrate();
}

if (!db.prepare('PRAGMA table_info(entries)').all().some((c) => c.name === 'application')) {
  db.exec('ALTER TABLE entries ADD COLUMN application TEXT');
}

// The application a row has filed on the website: { at, confirmed, applicationNo, details }.
function setApplication(id, application) {
  db.prepare('UPDATE entries SET application = ?, updated_at = ? WHERE id = ?')
    .run(application ? JSON.stringify(application) : null, now(), id);
  return getEntry(id);
}

// Numbers that already belong to other rows.
function applicationNumbers(exceptId) {
  return db
    .prepare('SELECT application FROM entries WHERE application IS NOT NULL AND id != ?')
    .all(exceptId)
    .map((row) => JSON.parse(row.application).applicationNo)
    .filter(Boolean);
}

function now() {
  return new Date().toISOString();
}

if (!db.prepare('PRAGMA table_info(entries)').all().some((c) => c.name === 'created_at')) {
  db.exec('ALTER TABLE entries ADD COLUMN created_at TEXT');
  // When older rows were added was never kept; their last change is the closest there is.
  db.exec('UPDATE entries SET created_at = updated_at');
}

// ---- Small settings, and the lines the Google Sheet already has ----

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sheet_rows (id TEXT PRIMARY KEY, line TEXT NOT NULL);
`);

const getSetting = (key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value;
const setSetting = (key, value) => db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);
const sheetSent = () => new Map(db.prepare('SELECT id, line FROM sheet_rows').all().map((r) => [r.id, r.line]));

function setSheetSent(id, line) {
  if (line === null) db.prepare('DELETE FROM sheet_rows WHERE id = ?').run(id);
  else db.prepare('INSERT OR REPLACE INTO sheet_rows (id, line) VALUES (?, ?)').run(id, line);
}

// ---- Flows ----

function listFlows() {
  const rows = db.prepare('SELECT * FROM flows ORDER BY id').all();
  return rows.map(deserializeFlow);
}

function getFlow(id) {
  const row = db.prepare('SELECT * FROM flows WHERE id = ?').get(id);
  return row ? deserializeFlow(row) : null;
}

function createFlow({ name, target_url, field_list, steps }) {
  const ts = now();
  const info = db.prepare(`
    INSERT INTO flows (name, target_url, field_list, steps, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(name, target_url, JSON.stringify(field_list || []), JSON.stringify(steps || []), ts, ts);
  return getFlow(info.lastInsertRowid);
}

function updateFlow(id, { name, target_url, field_list, steps }) {
  const ts = now();
  // Once changed here it is this PC's own, and app updates leave it alone.
  const before = getFlow(id);
  if (before && !sameFlow(before, { target_url, field_list: field_list || [], steps: steps || [] })) markBuiltin(id, null);
  db.prepare(`
    UPDATE flows SET name = ?, target_url = ?, field_list = ?, steps = ?, updated_at = ?
    WHERE id = ?
  `).run(name, target_url, JSON.stringify(field_list || []), JSON.stringify(steps || []), ts, id);
  return getFlow(id);
}

function markBuiltin(id, version) {
  db.prepare('UPDATE flows SET builtin = ? WHERE id = ?').run(version, id);
}

// Replaces the app's own flow with a newer one; its searches stay.
function setBuiltinFlow(id, { name, target_url, field_list, steps }, version) {
  db.prepare('UPDATE flows SET name = ?, target_url = ?, field_list = ?, steps = ?, builtin = ?, updated_at = ? WHERE id = ?')
    .run(name, target_url, JSON.stringify(field_list), JSON.stringify(steps), version, now(), id);
}

function deleteFlow(id) {
  db.prepare('DELETE FROM flows WHERE id = ?').run(id);
  return true;
}

function setSyncAccount(id, account) {
  db.prepare('UPDATE flows SET sync_account = ? WHERE id = ?').run(JSON.stringify(account || {}), id);
  return true;
}

function deserializeFlow(row) {
  return {
    ...row,
    field_list: JSON.parse(row.field_list || '[]'),
    steps: JSON.parse(row.steps || '[]'),
    sync_account: JSON.parse(row.sync_account || '{}'),
  };
}

// ---- Entries ----

function listEntries(flowId) {
  const rows = db.prepare('SELECT * FROM entries WHERE flow_id = ? ORDER BY id').all(flowId);
  return rows.map(deserializeEntry);
}

function getEntry(id) {
  const row = db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
  return row ? deserializeEntry(row) : null;
}

function createEntry(flowId, data) {
  const ts = now();
  const info = db.prepare(`
    INSERT INTO entries (flow_id, data, result, status, error_message, updated_at, created_at)
    VALUES (?, ?, NULL, 'pending', NULL, ?, ?)
  `).run(flowId, JSON.stringify(data || {}), ts, ts);
  return getEntry(info.lastInsertRowid);
}

function updateEntryData(id, data) {
  db.prepare('UPDATE entries SET data = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(data || {}), now(), id);
  return getEntry(id);
}

function updateEntryStatus(id, status, { result, error_message } = {}) {
  const current = getEntry(id);
  if (!current) return null;
  const nextResult = result !== undefined ? result : current.result;
  const nextError = error_message !== undefined ? error_message : (status === 'failed' ? current.error_message : null);
  db.prepare(`
    UPDATE entries SET status = ?, result = ?, error_message = ?, updated_at = ?
    WHERE id = ?
  `).run(status, nextResult, nextError, now(), id);
  return getEntry(id);
}

// At start no run is going, so a row still marked as in one was cut off.
function stopInterrupted() {
  return db.prepare("UPDATE entries SET status = 'stopped', updated_at = ? WHERE status IN ('running', 'paused')").run(now()).changes;
}

function deleteEntry(id) {
  db.prepare('DELETE FROM entries WHERE id = ?').run(id);
  return true;
}

function deserializeEntry(row) {
  return {
    ...row,
    application: row.application ? JSON.parse(row.application) : null,
    data: JSON.parse(row.data || '{}'),
  };
}

// ---- Hierarchy nodes (generic tree, keyed by field name as "level") ----

function listHierarchyNodes(level, parentId) {
  return db
    .prepare('SELECT * FROM hierarchy_nodes WHERE level = ? AND parent_id IS ? AND active = 1 ORDER BY value')
    .all(level, parentId ?? null);
}

function getHierarchyNode(id) {
  return db.prepare('SELECT * FROM hierarchy_nodes WHERE id = ?').get(id);
}

function findOrCreateHierarchyNode(level, parentId, value, optionValue) {
  const trimmed = String(value).trim();
  // Where a name is used twice, the code picks the right one.
  const existing = db
    .prepare('SELECT * FROM hierarchy_nodes WHERE level = ? AND parent_id IS ? AND value = ? ORDER BY option_value IS ? DESC')
    .get(level, parentId ?? null, trimmed, optionValue ?? null);
  if (existing) {
    if (optionValue !== undefined && optionValue !== null && existing.option_value !== optionValue) {
      db.prepare('UPDATE hierarchy_nodes SET option_value = ? WHERE id = ?').run(optionValue, existing.id);
      return getHierarchyNode(existing.id);
    }
    return existing;
  }
  const info = db
    .prepare('INSERT INTO hierarchy_nodes (level, parent_id, value, option_value, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(level, parentId ?? null, trimmed, optionValue ?? null, now());
  return getHierarchyNode(info.lastInsertRowid);
}

// A row may store either the label or the website's code.
function findHierarchyNode(level, parentId, raw) {
  return db
    .prepare('SELECT * FROM hierarchy_nodes WHERE level = ? AND parent_id IS ? AND (value = ? OR option_value = ?) ORDER BY active DESC')
    .get(level, parentId ?? null, raw, raw);
}

// Makes the saved list match what the website shows now. Entries are matched by
// the website's code first, so a renamed entry is updated rather than duplicated.
const saveHierarchyList = db.transaction((level, parentId, options, syncedAt) => {
  const existing = db.prepare('SELECT * FROM hierarchy_nodes WHERE level = ? AND parent_id IS ?').all(level, parentId ?? null);
  const seen = new Set();
  for (const { text, value } of options) {
    const node =
      existing.find((n) => !seen.has(n.id) && n.option_value === value) ||
      existing.find((n) => !seen.has(n.id) && n.value === text);
    if (node) {
      db.prepare('UPDATE hierarchy_nodes SET value = ?, option_value = ?, active = 1 WHERE id = ?').run(text, value, node.id);
      seen.add(node.id);
    } else {
      const info = db
        .prepare('INSERT INTO hierarchy_nodes (level, parent_id, value, option_value, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(level, parentId ?? null, text, value, now());
      seen.add(Number(info.lastInsertRowid));
    }
  }
  for (const node of existing) {
    if (!seen.has(node.id)) db.prepare('UPDATE hierarchy_nodes SET active = 0 WHERE id = ?').run(node.id);
  }
  db.prepare('INSERT OR REPLACE INTO hierarchy_lists (level, parent_id, synced_at) VALUES (?, ?, ?)').run(level, parentId ?? 0, syncedAt || now());
});

function getHierarchySyncedAt(level, parentId) {
  const row = db.prepare('SELECT synced_at FROM hierarchy_lists WHERE level = ? AND parent_id = ?').get(level, parentId ?? 0);
  return row ? row.synced_at : null;
}

function deleteHierarchyNode(id) {
  db.prepare('DELETE FROM hierarchy_nodes WHERE id = ?').run(id);
  return true;
}

module.exports = {
  setApplication,
  applicationNumbers,
  accounts,
  listFlows,
  getFlow,
  createFlow,
  updateFlow,
  markBuiltin,
  setBuiltinFlow,
  deleteFlow,
  setSyncAccount,
  listEntries,
  getEntry,
  createEntry,
  updateEntryData,
  updateEntryStatus,
  deleteEntry,
  stopInterrupted,
  getSetting,
  setSetting,
  sheetSent,
  setSheetSent,
  listHierarchyNodes,
  getHierarchyNode,
  findOrCreateHierarchyNode,
  deleteHierarchyNode,
  findHierarchyNode,
  saveHierarchyList,
  getHierarchySyncedAt,
};
