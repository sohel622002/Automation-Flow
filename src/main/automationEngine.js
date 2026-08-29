const db = require('./db');
const browserViewManager = require('./browserViewManager');

const DEFAULT_STEP_DELAY_MS = 2500;

// Pending manual-pause resolvers keyed by entryId, so the "Resume" IPC call
// can unblock the exact run that's waiting.
const pendingResumes = new Map();

// entryIds a "Stop" request has been made for. Checked between steps so an
// in-flight step finishes cleanly instead of being torn down mid-action.
const cancelledEntries = new Set();

class StopError extends Error {}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForSelectorOnPage(webContents, selector, timeoutMs) {
  const start = Date.now();
  const check = `!!document.querySelector(${JSON.stringify(selector)})`;
  while (Date.now() - start < timeoutMs) {
    const exists = await webContents.executeJavaScript(check);
    if (exists) return;
    await sleep(200);
  }
  throw new Error(`Timed out waiting for selector "${selector}"`);
}

async function waitForOptionCount(webContents, selector, minCount, timeoutMs) {
  const start = Date.now();
  const check = `(function(){ const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.options.length : 0; })();`;
  while (Date.now() - start < timeoutMs) {
    const count = await webContents.executeJavaScript(check);
    if (count >= minCount) return;
    await sleep(200);
  }
  throw new Error(`Timed out waiting for "${selector}" to have at least ${minCount} option(s)`);
}

// Finds the `select` step (if any) that owns a given field, so a chain of
// parentField references can be walked all the way up to a root.
function findSelectStepForField(flow, fieldName) {
  return flow.steps.find((s) => s.type === 'select' && s.field === fieldName);
}

// Resolves (creating as needed) the hierarchy_nodes id for `step`'s own
// parentField value, walking further up via that parent's own parentField.
// Returns null if `step` has no parentField, or the parent has no value yet.
function resolveHierarchyParentId(flow, step, entry) {
  if (!step.parentField) return null;
  const parentValue = entry.data ? entry.data[step.parentField] : undefined;
  if (!parentValue) return null;
  const parentStep = findSelectStepForField(flow, step.parentField);
  const grandParentId = parentStep ? resolveHierarchyParentId(flow, parentStep, entry) : null;
  const parentNode = db.findOrCreateHierarchyNode(step.parentField, grandParentId, parentValue);
  return parentNode.id;
}

// Best-effort: grows the reference-data tree from a resolved select value.
// Never allowed to fail the run — this is passive bookkeeping, not a
// required step.
function upsertHierarchyForStep(flow, step, entry, label, optionValue) {
  if (!step.field || !label) return;
  try {
    const parentId = resolveHierarchyParentId(flow, step, entry);
    db.findOrCreateHierarchyNode(step.field, parentId, label, optionValue);
  } catch (_) {
    // ignore — hierarchy bookkeeping should never break automation
  }
}

function waitForNavigationOnPage(webContents, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for navigation'));
    }, timeoutMs);
    function onFinish() {
      cleanup();
      resolve();
    }
    function cleanup() {
      clearTimeout(timer);
      webContents.removeListener('did-finish-load', onFinish);
    }
    webContents.once('did-finish-load', onFinish);
  });
}

/**
 * Runs a flow's steps against one entry, driving the shared embedded BrowserView.
 * @param {object} flow - flow record (with parsed field_list/steps)
 * @param {object} entry - entry record (with parsed data)
 * @param {function} onEvent - callback(eventName, payload) for progress reporting
 */
async function runEntry(flow, entry, onEvent) {
  const emit = (event, payload) => {
    try {
      onEvent && onEvent(event, payload);
    } catch (_) {
      // ignore listener errors
    }
  };

  const webContents = browserViewManager.getWebContents();
  if (!webContents) {
    const message = 'The embedded browser view is not ready.';
    db.updateEntryStatus(entry.id, 'failed', { error_message: message });
    emit('error', { entryId: entry.id, message });
    return;
  }

  cancelledEntries.delete(entry.id);
  db.updateEntryStatus(entry.id, 'running');
  emit('status', { entryId: entry.id, status: 'running' });

  let result = null;

  try {
    for (let i = 0; i < flow.steps.length; i++) {
      if (cancelledEntries.has(entry.id)) throw new StopError();

      const step = flow.steps[i];
      emit('step', { entryId: entry.id, index: i, total: flow.steps.length, step });

      await executeStep(step, { webContents, entry, flow, entryId: entry.id, emit });

      if (step.type !== 'manualPause') {
        const delayMs = typeof flow.stepDelayMs === 'number' ? flow.stepDelayMs : DEFAULT_STEP_DELAY_MS;
        await sleep(delayMs);
      }

      if (step.type === 'extract') {
        result = step.__lastExtractedValue;
      }
    }

    const updated = db.updateEntryStatus(entry.id, 'done', { result });
    emit('done', { entryId: entry.id, result: updated.result });
  } catch (err) {
    if (err instanceof StopError) {
      db.updateEntryStatus(entry.id, 'stopped');
      emit('status', { entryId: entry.id, status: 'stopped' });
    } else {
      const message = err && err.message ? err.message : String(err);
      db.updateEntryStatus(entry.id, 'failed', { error_message: message });
      emit('error', { entryId: entry.id, message });
    }
  } finally {
    cancelledEntries.delete(entry.id);
    pendingResumes.delete(entry.id);
  }
}

async function executeStep(step, ctx) {
  const { webContents, entry, flow, entryId, emit } = ctx;
  const timeoutMs = step.timeoutMs || 30000;

  switch (step.type) {
    case 'goto': {
      const url = step.url || flow.target_url;
      await webContents.loadURL(url);
      return;
    }
    case 'waitForSelector': {
      await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      return;
    }
    case 'waitForNavigation': {
      await waitForNavigationOnPage(webContents, timeoutMs);
      return;
    }
    case 'click': {
      await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      const clicked = await webContents.executeJavaScript(`
        (function () {
          const el = document.querySelector(${JSON.stringify(step.selector)});
          if (!el) return false;
          el.scrollIntoView({ block: 'center' });
          el.click();
          return true;
        })();
      `);
      if (!clicked) throw new Error(`Selector not found for click: ${step.selector}`);
      return;
    }
    case 'fill': {
      const value = entry.data ? entry.data[step.field] : undefined;
      if (value === undefined) {
        throw new Error(`Field "${step.field}" has no value for this entry.`);
      }
      await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      const filled = await webContents.executeJavaScript(`
        (function () {
          const el = document.querySelector(${JSON.stringify(step.selector)});
          if (!el) return false;
          el.scrollIntoView({ block: 'center' });
          el.focus();
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set;
          if (setter) { setter.call(el, ${JSON.stringify(String(value))}); } else { el.value = ${JSON.stringify(String(value))}; }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        })();
      `);
      if (!filled) throw new Error(`Selector not found for fill: ${step.selector}`);
      return;
    }
    case 'select': {
      await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      const minCount = step.waitForOptionsMin || 1;
      if (minCount > 1) {
        await waitForOptionCount(webContents, step.selector, minCount, timeoutMs);
      }

      const matchBy = step.matchBy === 'value' ? 'value' : 'text';
      const storedValue = entry.data ? entry.data[step.field] : undefined;

      const options = await webContents.executeJavaScript(`
        (function () {
          const el = document.querySelector(${JSON.stringify(step.selector)});
          if (!el) return null;
          return Array.from(el.options).map(function (o) { return { value: o.value, text: o.textContent.trim() }; });
        })();
      `);
      if (options === null) throw new Error(`Selector not found for select: ${step.selector}`);

      const match = storedValue
        ? options.find((o) => (matchBy === 'value' ? o.value === storedValue : o.text === storedValue))
        : null;

      if (match) {
        await webContents.executeJavaScript(`
          (function () {
            const el = document.querySelector(${JSON.stringify(step.selector)});
            if (!el) return false;
            el.scrollIntoView({ block: 'center' });
            const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
            setter.call(el, ${JSON.stringify(match.value)});
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
          })();
        `);
        upsertHierarchyForStep(flow, step, entry, match.text, match.value);
        return;
      }

      // No stored value, or it no longer matches a live option: pause for a
      // manual pick in the embedded browser, then persist whatever the user
      // selected back onto the entry so future runs skip this step.
      emit('manualSelect', {
        entryId,
        field: step.field,
        label: `Select a value for "${step.field}" in the browser, then continue.`,
        options,
      });
      db.updateEntryStatus(entryId, 'paused');
      emit('status', { entryId, status: 'paused' });

      const outcome = await waitForResume(entryId);
      if (outcome === 'stop') throw new StopError();

      const picked = await webContents.executeJavaScript(`
        (function () {
          const el = document.querySelector(${JSON.stringify(step.selector)});
          if (!el || el.selectedIndex < 0) return null;
          const opt = el.options[el.selectedIndex];
          return { value: el.value, text: opt.textContent.trim() };
        })();
      `);
      if (picked) {
        const capturedValue = matchBy === 'value' ? picked.value : picked.text;
        const updatedEntry = db.updateEntryData(entryId, { ...entry.data, [step.field]: capturedValue });
        entry.data = updatedEntry.data;
        emit('dataUpdate', { entryId, field: step.field, value: capturedValue });
        upsertHierarchyForStep(flow, step, entry, picked.text, picked.value);
      }

      db.updateEntryStatus(entryId, 'running');
      emit('status', { entryId, status: 'running' });
      return;
    }
    case 'delay': {
      await sleep(step.ms || 2500);
      return;
    }
    case 'manualPause': {
      emit('manualPause', { entryId, label: step.label || 'Manual action required' });
      db.updateEntryStatus(entryId, 'paused');
      emit('status', { entryId, status: 'paused' });
      const outcome = await waitForResume(entryId);
      if (outcome === 'stop') throw new StopError();
      db.updateEntryStatus(entryId, 'running');
      emit('status', { entryId, status: 'running' });
      return;
    }
    case 'extract': {
      await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      const value = await webContents.executeJavaScript(`
        (function () {
          const el = document.querySelector(${JSON.stringify(step.selector)});
          if (!el) return null;
          return ${step.attribute ? `el.getAttribute(${JSON.stringify(step.attribute)})` : `el.textContent.trim()`};
        })();
      `);
      step.__lastExtractedValue = value;
      emit('extract', { entryId, value });
      return;
    }
    default:
      throw new Error(`Unknown step type: ${step.type}`);
  }
}

function waitForResume(entryId) {
  return new Promise((resolve) => {
    pendingResumes.set(entryId, resolve);
  });
}

function resumeEntry(entryId) {
  const resolver = pendingResumes.get(entryId);
  if (resolver) {
    pendingResumes.delete(entryId);
    resolver('resume');
    return true;
  }
  return false;
}

function stopEntry(entryId) {
  cancelledEntries.add(entryId);
  const resolver = pendingResumes.get(entryId);
  if (resolver) {
    pendingResumes.delete(entryId);
    resolver('stop');
  }
  return true;
}

module.exports = {
  runEntry,
  resumeEntry,
  stopEntry,
};
