const path = require('path');
const fs = require('fs');
const { app } = require('electron');
const Database = require('better-sqlite3');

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
  CREATE INDEX IF NOT EXISTS idx_hierarchy_nodes_level_parent ON hierarchy_nodes(level, parent_id);
`);

// Migration: existing databases created before `option_value` existed.
const hierarchyColumns = db.prepare("PRAGMA table_info(hierarchy_nodes)").all().map((c) => c.name);
if (!hierarchyColumns.includes('option_value')) {
  db.exec('ALTER TABLE hierarchy_nodes ADD COLUMN option_value TEXT');
}

function now() {
  return new Date().toISOString();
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
  db.prepare(`
    UPDATE flows SET name = ?, target_url = ?, field_list = ?, steps = ?, updated_at = ?
    WHERE id = ?
  `).run(name, target_url, JSON.stringify(field_list || []), JSON.stringify(steps || []), ts, id);
  return getFlow(id);
}

function deleteFlow(id) {
  db.prepare('DELETE FROM flows WHERE id = ?').run(id);
  return true;
}

function deserializeFlow(row) {
  return {
    ...row,
    field_list: JSON.parse(row.field_list || '[]'),
    steps: JSON.parse(row.steps || '[]'),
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
    INSERT INTO entries (flow_id, data, result, status, error_message, updated_at)
    VALUES (?, ?, NULL, 'pending', NULL, ?)
  `).run(flowId, JSON.stringify(data || {}), ts);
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

function deleteEntry(id) {
  db.prepare('DELETE FROM entries WHERE id = ?').run(id);
  return true;
}

function deserializeEntry(row) {
  return {
    ...row,
    data: JSON.parse(row.data || '{}'),
  };
}

// ---- Hierarchy nodes (generic tree, keyed by field name as "level") ----

function listHierarchyNodes(level, parentId) {
  return db
    .prepare('SELECT * FROM hierarchy_nodes WHERE level = ? AND parent_id IS ? ORDER BY value')
    .all(level, parentId ?? null);
}

function getHierarchyNode(id) {
  return db.prepare('SELECT * FROM hierarchy_nodes WHERE id = ?').get(id);
}

function findOrCreateHierarchyNode(level, parentId, value, optionValue) {
  const trimmed = String(value).trim();
  const existing = db
    .prepare('SELECT * FROM hierarchy_nodes WHERE level = ? AND parent_id IS ? AND value = ?')
    .get(level, parentId ?? null, trimmed);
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

function deleteHierarchyNode(id) {
  db.prepare('DELETE FROM hierarchy_nodes WHERE id = ?').run(id);
  return true;
}

module.exports = {
  listFlows,
  getFlow,
  createFlow,
  updateFlow,
  deleteFlow,
  listEntries,
  getEntry,
  createEntry,
  updateEntryData,
  updateEntryStatus,
  deleteEntry,
  listHierarchyNodes,
  getHierarchyNode,
  findOrCreateHierarchyNode,
  deleteHierarchyNode,
};
