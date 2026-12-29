const { app, clipboard, ipcMain } = require('electron');
const db = require('./db');
const builtin = require('./builtin');
const application = require('./application');
const report = require('./report');
const engine = require('./automationEngine');
const browserViewManager = require('./browserViewManager');
const { usesAccounts } = require('./accounts');
const { createSheetSync } = require('./sheet');

function validateFlow({ name, target_url, field_list, steps }) {
  const errors = [];
  if (!name || !String(name).trim()) errors.push('Flow name is required.');
  if (!target_url || !String(target_url).trim()) errors.push('Target URL is required.');
  if (!Array.isArray(steps) || steps.length === 0) errors.push('At least one step is required.');
  const fields = Array.isArray(field_list) ? field_list : [];
  if (Array.isArray(steps)) {
    for (const step of steps) {
      if (['fill', 'select', 'radio'].includes(step.type) && !fields.includes(step.field)) {
        errors.push(`Step references unknown field "${step.field}".`);
      }
    }
  }
  return errors;
}

// Channel name -> handler. Shared by Electron IPC and the dev-only HTTP server
// (devServer.js), so both frontends run exactly the same backend code.
// `send` delivers a run event to whichever frontend is listening.
function createHandlers(send) {
  builtin.install(db);
  db.stopInterrupted();
  // While developing, a stand-in on this PC may take the sheet's place.
  const local = (url) => !app.isPackaged && /^http:\/\/127\.0\.0\.1:\d+\//.test(url);
  const sheet = createSheetSync(db, { allow: local }).start();

  // The login is looked up only at run time; it is never stored with the row.
  const withLogin = (flow, entry) => {
    if (!usesAccounts(flow)) return entry;
    const data = db.accounts.resolve(entry.data);
    return data.user_name && data.password ? { ...entry, data } : null;
  };

  return {
    // ---- Flows ----
    'flows:list': () => db.listFlows(),
    'flows:get': (id) => db.getFlow(id),

    'flows:create': (flow) => {
      const errors = validateFlow(flow);
      if (errors.length) return { error: errors.join(' ') };
      return db.createFlow(flow);
    },

    'flows:update': (id, flow) => {
      const errors = validateFlow(flow);
      if (errors.length) return { error: errors.join(' ') };
      return db.updateFlow(id, flow);
    },

    'flows:delete': (id) => db.deleteFlow(id),
    'flows:setSyncAccount': (id, account) => db.setSyncAccount(id, account),

    // ---- Saved website logins ----
    'accounts:list': () => db.accounts.list(),
    'accounts:save': (account) => db.accounts.save(account),
    'accounts:delete': (id) => db.accounts.remove(id),

    // ---- Entries ----
    'entries:list': (flowId) => db.listEntries(flowId),
    'entries:create': (flowId, data) => db.createEntry(flowId, data),
    'entries:updateData': (id, data) => db.updateEntryData(id, data),
    'entries:delete': (id) => db.deleteEntry(id),
    // A number typed by the person, or null to forget the application.
    'entries:setApplicationNo': (id, number) => {
      if (number === null) return db.setApplication(id, null);
      const applicationNo = String(number).replace(/\s/g, '');
      if (!/^\d{12,20}$/.test(applicationNo)) return { error: 'An Application No is 12 to 20 digits.' };
      const current = db.getEntry(id)?.application || { at: null, details: {} };
      // A different number is a different application: its payment is not known.
      const other = current.applicationNo && current.applicationNo !== applicationNo;
      return db.setApplication(id, { ...current, ...(other ? { payment: null, documents: [] } : {}), applicationNo, confirmed: true });
    },
    // The outcome told from the row, e.g. when the run is no longer open.
    'entries:setPayment': (id, payment) => {
      const entry = db.getEntry(id);
      if (!entry?.application) return { error: 'This search has no application.' };
      if (![null, 'paid', 'failed'].includes(payment)) return { error: 'Unknown payment result.' };
      const next = application.withPayment(entry.application, payment);
      db.setApplication(id, next);
      if (payment === 'paid') db.updateEntryStatus(id, 'done', { result: application.PAID_RESULT });
      else if (payment === 'failed') db.updateEntryStatus(id, 'failed', { error_message: application.failedMessage(next) });
      else db.updateEntryStatus(id, 'stopped');
      return db.getEntry(id);
    },

    // Which documents of the report were ticked, so they can be followed up.
    'entries:setDocuments': (id, documents) => {
      const entry = db.getEntry(id);
      if (!entry?.application || !Array.isArray(documents)) return { error: 'This search has no application.' };
      const kept = documents.map((d) => ({ no: String(d.no), year: String(d.year) }));
      return db.setApplication(id, { ...entry.application, documents: kept });
    },

    // ---- The Google Sheet copy ----
    'sheet:status': () => sheet.status(),
    'sheet:setUrl': (url) => sheet.setUrl(url),
    'sheet:resend': () => sheet.resend(),
    'sheet:copyScript': () => {
      clipboard.writeText(sheet.script());
      return true;
    },

    // ---- Automation run ----
    'run:start': (entryId) => {
      const entry = db.getEntry(entryId);
      if (!entry) return { error: 'Entry not found.' };
      const flow = db.getFlow(entry.flow_id);
      if (!flow) return { error: 'Flow not found for this entry.' };

      if (entry.application?.payment === 'paid') return { error: 'This search is already paid.' };

      const ready = withLogin(flow, entry);
      if (!ready) return { error: 'Choose a user for this row first (Edit).' };

      // Progress is streamed via 'run:event'.
      return engine.startRun(flow, ready, send);
    },

    // The search report of a paid row. The row itself is not changed by it.
    'run:report': (entryId) => {
      const entry = db.getEntry(entryId);
      if (!entry) return { error: 'Entry not found.' };
      if (entry.application?.payment !== 'paid') return { error: 'The report is available once the search is paid.' };
      if (!entry.application.applicationNo) return { error: 'Enter the Application No on this search first.' };
      const flow = db.getFlow(entry.flow_id);
      const steps = flow && report.flowFor(flow);
      if (!steps) return { error: 'This flow cannot open a registered application.' };
      const ready = withLogin(flow, entry);
      if (!ready) return { error: 'Choose a user for this row first (Edit).' };
      const started = engine.startRun(steps, ready, send, { isReport: true });
      return started.error ? started : { ...started, flow: steps };
    },

    // Scrolls the website to a suggested row, or to its Save button. Presses nothing.
    'report:show': (entryId, target) => {
      const run = engine.getRun();
      const webContents = browserViewManager.getWebContents();
      if (!run?.report || run.entryId !== entryId || !webContents) return false;
      return target === 'save' ? report.showSave(webContents) : report.showRow(webContents, target);
    },

    // The current or most recent run, so the UI can (re)attach to it.
    'run:get': () => {
      const run = engine.getRun();
      if (!run) return null;
      const entry = run.syncEntry || db.getEntry(run.entryId);
      let flow = entry && db.getFlow(entry.flow_id);
      if (flow && run.report) flow = report.flowFor(flow);
      // A sync run keeps its own entry, which includes the password: leave that out.
      const { syncEntry, ...rest } = run;
      const data = entry ? { ...entry.data } : {};
      delete data.password;
      return flow ? { ...rest, entry: { ...entry, data }, flow } : null;
    },

    // Logs in with the flow's sync account, goes as far as the dropdown for
    // `field` (choosing `parents` on the way) and reads that one list.
    'run:sync': (flowId, field, parents) => {
      const flow = db.getFlow(flowId);
      if (!flow) return { error: 'Flow not found.' };
      // Not a data row: id 0 is never stored.
      const entry = { id: 0, flow_id: flow.id, data: { ...flow.sync_account, ...parents } };
      const ready = withLogin(flow, entry);
      if (!ready) return { error: 'Choose a user for the sync account first.' };
      return engine.startRun(flow, ready, send, { syncField: field });
    },

    'run:resume': (entryId, answer) => engine.resumeEntry(entryId, answer),
    'run:stop': (entryId) => engine.stopEntry(entryId),

    // ---- Embedded browser view positioning ----
    'browserView:setBounds': (bounds) => {
      browserViewManager.setBounds(bounds);
      return true;
    },

    'browserView:hide': () => {
      browserViewManager.hide();
      return true;
    },

    'browserView:zoomIn': () => browserViewManager.zoomIn(),
    'browserView:zoomOut': () => browserViewManager.zoomOut(),
    'browserView:zoomReset': () => browserViewManager.zoomReset(),
    'browserView:getZoom': () => browserViewManager.getZoomFactor(),

    // ---- Reference-data hierarchy (District/SRO/Mouje-style trees) ----
    'hierarchy:list': (level, parentId) => db.listHierarchyNodes(level, parentId),
    'hierarchy:create': (level, parentId, value, optionValue) =>
      db.findOrCreateHierarchyNode(level, parentId, value, optionValue),
    'hierarchy:syncedAt': (level, parentId) => db.getHierarchySyncedAt(level, parentId),
    'hierarchy:delete': (id) => db.deleteHierarchyNode(id),
  };
}

function registerIpcHandlers(getMainWindow) {
  const handlers = createHandlers((payload) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) win.webContents.send('run:event', payload);
  });
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_e, ...args) => handler(...args));
  }
}

module.exports = { createHandlers, registerIpcHandlers };
