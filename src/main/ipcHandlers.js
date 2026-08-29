const { ipcMain } = require('electron');
const db = require('./db');
const engine = require('./automationEngine');
const browserViewManager = require('./browserViewManager');

function validateFlow({ name, target_url, field_list, steps }) {
  const errors = [];
  if (!name || !String(name).trim()) errors.push('Flow name is required.');
  if (!target_url || !String(target_url).trim()) errors.push('Target URL is required.');
  if (!Array.isArray(steps) || steps.length === 0) errors.push('At least one step is required.');
  const fields = Array.isArray(field_list) ? field_list : [];
  if (Array.isArray(steps)) {
    for (const step of steps) {
      if ((step.type === 'fill' || step.type === 'select') && !fields.includes(step.field)) {
        errors.push(`Step references unknown field "${step.field}".`);
      }
    }
  }
  return errors;
}

function registerIpcHandlers(getMainWindow) {
  // ---- Flows ----
  ipcMain.handle('flows:list', () => db.listFlows());
  ipcMain.handle('flows:get', (_e, id) => db.getFlow(id));

  ipcMain.handle('flows:create', (_e, flow) => {
    const errors = validateFlow(flow);
    if (errors.length) return { error: errors.join(' ') };
    return db.createFlow(flow);
  });

  ipcMain.handle('flows:update', (_e, id, flow) => {
    const errors = validateFlow(flow);
    if (errors.length) return { error: errors.join(' ') };
    return db.updateFlow(id, flow);
  });

  ipcMain.handle('flows:delete', (_e, id) => db.deleteFlow(id));

  // ---- Entries ----
  ipcMain.handle('entries:list', (_e, flowId) => db.listEntries(flowId));
  ipcMain.handle('entries:create', (_e, flowId, data) => db.createEntry(flowId, data));
  ipcMain.handle('entries:updateData', (_e, id, data) => db.updateEntryData(id, data));
  ipcMain.handle('entries:delete', (_e, id) => db.deleteEntry(id));

  // ---- Automation run ----
  ipcMain.handle('run:start', async (_e, entryId) => {
    const entry = db.getEntry(entryId);
    if (!entry) return { error: 'Entry not found.' };
    const flow = db.getFlow(entry.flow_id);
    if (!flow) return { error: 'Flow not found for this entry.' };

    const win = getMainWindow();
    const onEvent = (event, payload) => {
      if (win && !win.isDestroyed()) {
        win.webContents.send('run:event', { event, ...payload });
      }
    };

    // Fire and forget: progress is streamed via 'run:event'.
    engine.runEntry(flow, entry, onEvent).catch((err) => {
      onEvent('error', { entryId, message: err.message || String(err) });
    });

    return { started: true };
  });

  ipcMain.handle('run:resume', (_e, entryId) => {
    return engine.resumeEntry(entryId);
  });

  ipcMain.handle('run:stop', (_e, entryId) => {
    return engine.stopEntry(entryId);
  });

  // ---- Embedded browser view positioning ----
  ipcMain.handle('browserView:setBounds', (_e, bounds) => {
    browserViewManager.setBounds(bounds);
    return true;
  });

  ipcMain.handle('browserView:hide', () => {
    browserViewManager.hide();
    return true;
  });

  ipcMain.handle('browserView:zoomIn', () => browserViewManager.zoomIn());
  ipcMain.handle('browserView:zoomOut', () => browserViewManager.zoomOut());
  ipcMain.handle('browserView:zoomReset', () => browserViewManager.zoomReset());
  ipcMain.handle('browserView:getZoom', () => browserViewManager.getZoomFactor());

  // ---- Reference-data hierarchy (District/SRO/Mouje-style trees) ----
  ipcMain.handle('hierarchy:list', (_e, level, parentId) => db.listHierarchyNodes(level, parentId));
  ipcMain.handle('hierarchy:create', (_e, level, parentId, value, optionValue) =>
    db.findOrCreateHierarchyNode(level, parentId, value, optionValue)
  );
  ipcMain.handle('hierarchy:delete', (_e, id) => db.deleteHierarchyNode(id));
}

module.exports = { registerIpcHandlers };
