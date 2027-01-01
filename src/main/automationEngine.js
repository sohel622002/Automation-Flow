const db = require('./db');
const browserViewManager = require('./browserViewManager');
const selects = require('./selects');
const application = require('./application');
const report = require('./report');

// Pending manual-pause resolvers keyed by entryId, so the "Resume" IPC call
// can unblock the exact run that's waiting.
const pendingResumes = new Map();

// entryIds a "Stop" request has been made for. Checked between steps so an
// in-flight step finishes cleanly instead of being torn down mid-action.
const cancelledEntries = new Set();

class StopError extends Error {
  isStop = true;
}

// Only one run at a time: every run drives the same BrowserView. The record is
// kept after the run ends so a UI that attaches late can replay what happened.
let currentRun = null; // { runId, entryId, active, events }
let eventSeq = 0;

// Who the embedded browser was last seen logged in as, and the page that showed it.
let login = null; // { key, url }

// The step marked "loginCheck" is the first thing only a logged-in user sees.
// Returns where the run should begin: at that step if the session from an
// earlier run is still valid, otherwise at the start.
async function findStartStep(flow, entry, webContents, report) {
  const marker = flow.steps.findIndex((s) => s.type === 'waitForSelector' && s.loginCheck);
  if (marker < 0) return { startAt: 0, marker };

  // Login details are whatever gets filled in before that step.
  const fields = flow.steps.slice(0, marker).filter((s) => s.type === 'fill');
  const key = JSON.stringify([flow.id, ...fields.map((s) => entry.data?.[s.field] ?? '')]);

  if (login && login.key !== key) {
    // Another account: never carry one person's session into another's row.
    await webContents.session.clearStorageData({ storages: ['cookies'] });
    login = null;
  } else if (login) {
    // The page seen after signing in, then the login address itself, which may
    // show the signed-in page to someone who is still signed in.
    const opening = flow.steps.slice(0, marker).find((s) => s.type === 'goto');
    for (const url of new Set([login.url, opening?.url || flow.target_url])) {
      // A redirect is reported as a failed load although a page does arrive.
      await webContents.loadURL(url).catch(() => {});
      if (await isSignedIn(webContents, flow.steps[marker].selector, fields[0]?.selector)) {
        report('Still logged in, login skipped');
        return { startAt: marker, marker, key };
      }
    }
    report('Session has ended, logging in again');
    // Leftovers of the old session must not stand in the way of the new one.
    await webContents.session.clearStorageData({ storages: ['cookies'] });
    login = null;
  }
  return { startAt: 0, marker, key };
}

// Waits for the page to show which it is: signed in, or asking for the login.
async function isSignedIn(webContents, markerSelector, loginBox, timeoutMs = 15000) {
  const look = `document.querySelector(${JSON.stringify(loginBox || null)} || 'input[type=password]') ? 'out' : document.querySelector(${JSON.stringify(markerSelector)}) ? 'in' : ''`;
  const start = Date.now();
  await selects.settle(webContents);
  while (Date.now() - start < timeoutMs) {
    const state = await webContents.executeJavaScript(look).catch(() => '');
    if (state) return state === 'in';
    // A finished page showing neither (an error page) will not change.
    if (!webContents.isLoading() && Date.now() - start > 3000) return false;
    await sleep(200);
  }
  return false;
}

// Puts the cursor where the person has to type (e.g. the captcha box). With no
// selector: the first empty text box after the last one the run filled in.
// Only positions the cursor; nothing is read or typed.
function focusScript(selector) {
  return `
    (function () {
      var el = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : 'null'};
      if (!el && ${!selector}) {
        var boxes = Array.from(document.querySelectorAll('input')).filter(function (i) {
          return ['text', 'password', 'tel', 'number', ''].includes(i.getAttribute('type') || '') && i.offsetParent && !i.disabled && !i.readOnly;
        });
        var last = boxes.map(function (i) { return i.value !== ''; }).lastIndexOf(true);
        el = boxes.slice(last + 1).find(function (i) { return i.value === ''; }) || null;
      }
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.focus();
      return true;
    })();
  `;
}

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

// Some controls reload the page (ASP.NET postback) as soon as they change.
// Returns a function that waits for that reload, so the next step does not act on
// a page that is about to be replaced. Does nothing for ordinary controls.
async function watchForPostback(webContents, selector) {
  const element = `document.querySelector(${JSON.stringify(selector)})`;
  const posts = await webContents.executeJavaScript(`
    (function () {
      var el = ${element};
      var posts = !!el && /__doPostBack/.test((el.getAttribute('onchange') || '') + (el.getAttribute('onclick') || ''));
      if (posts) el.setAttribute('data-flow-old', '1');
      return posts;
    })();
  `);
  return async () => {
    const start = Date.now();
    while (posts && Date.now() - start < 15000) {
      await sleep(200);
      if (webContents.isLoading()) continue;
      try {
        if (await webContents.executeJavaScript(`(function () { var el = ${element}; return !!el && !el.hasAttribute('data-flow-old'); })();`)) return;
      } catch (_) {
        // mid-reload
      }
    }
  };
}

// Page loads are counted for the whole run, and `nav.mark` is the count taken just
// before the last step that can cause a navigation. A page that finished loading
// before this step began (during the step delay or a manual pause) still counts.
async function waitForNavigationOnPage(nav, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (nav.loads > nav.mark) {
      nav.mark += 1; // each wait consumes one load
      return;
    }
    await sleep(100);
  }
  throw new Error('Timed out waiting for navigation');
}

const NAVIGATING_STEPS = new Set(['goto', 'click', 'fill', 'select', 'radio', 'check', 'manualPause']);

/**
 * Starts a run unless one is already active. Returns at once; progress arrives
 * through onEvent.
 */
function startRun(flow, entry, onEvent, { syncField, isReport = false, fromStep } = {}) {
  if (currentRun && currentRun.active) {
    const what = currentRun.syncField ? 'A list sync' : `Entry #${currentRun.entryId}`;
    return { error: `${what} is still running. Stop it or let it finish first.` };
  }
  const run = { runId: Date.now(), entryId: entry.id, syncField: syncField || null, report: isReport, active: true, events: [] };
  if (syncField) run.syncEntry = entry;
  currentRun = run;

  const record = (event, payload) => {
    const full = { ...payload, event, runId: run.runId, seq: ++eventSeq };
    run.events.push(full);
    onEvent(full);
  };

  runEntry(flow, entry, record, syncField, isReport, fromStep)
    .catch((err) => record('error', { entryId: entry.id, message: err.message || String(err) }))
    .finally(() => {
      run.active = false;
    });

  return { started: true, runId: run.runId };
}

function getRun() {
  return currentRun;
}

/**
 * Runs a flow's steps against one entry, driving the shared embedded BrowserView.
 * @param {object} flow - flow record (with parsed field_list/steps)
 * @param {object} entry - entry record (with parsed data)
 * @param {function} onEvent - callback(eventName, payload) for progress reporting
 * @param {string} [syncField] - if set, only run as far as this dropdown, read its
 *   list (and dependent lists) from the website, and leave the row's status alone.
 * @param {boolean} [isReport] - fetching the report of a paid search: the row
 *   stays paid whatever happens, so its status is left alone too.
 * @param {number} [fromStep] - start at this step on the page the website is
 *   already showing, without signing in or loading anything first.
 */
async function runEntry(flow, entry, onEvent, syncField, isReport, fromStep) {
  const emit = (event, payload) => {
    try {
      onEvent && onEvent(event, payload);
    } catch (_) {
      // ignore listener errors
    }
  };

  // A list sync borrows a row's login details; it is not a run of that row.
  const setStatus = (status, extra) => (syncField || isReport ? null : db.updateEntryStatus(entry.id, status, extra));
  const picks = {}; // field -> option chosen on the page during this run

  const webContents = browserViewManager.getWebContents();
  if (!webContents) {
    const message = 'The embedded browser view is not ready.';
    setStatus('failed', { error_message: message });
    emit('error', { entryId: entry.id, message });
    return;
  }

  cancelledEntries.delete(entry.id);
  setStatus('running');
  emit('status', { entryId: entry.id, status: 'running' });

  let result = null;

  const nav = { loads: 0, mark: 0 };
  const onLoad = () => {
    nav.loads += 1;
  };
  webContents.on('did-finish-load', onLoad);

  try {
    const note = (message) => emit('syncProgress', { entryId: entry.id, message });
    const { startAt, marker, key } =
      fromStep === undefined ? await findStartStep(flow, entry, webContents, note) : { startAt: fromStep, marker: -1 };
    const state = { resumed: false, filing: false };

    for (let i = startAt; i < flow.steps.length; i++) {
      if (cancelledEntries.has(entry.id)) throw new StopError();

      const step = flow.steps[i];
      emit('step', { entryId: entry.id, index: i, total: flow.steps.length, step });

      if (NAVIGATING_STEPS.has(step.type)) nav.mark = nav.loads;
      const ctx = { webContents, entry, flow, entryId: entry.id, emit, nav, setStatus, picks, syncing: !!syncField };
      Object.assign(ctx, {
        state,
        report: note,
        throwIfStopped: () => {
          if (cancelledEntries.has(entry.id)) throw new StopError();
        },
        ask: (label) => askPerson(label, ctx),
      });

      if (syncField && step.type === 'select' && step.field === syncField) {
        const summary = await syncList(step, ctx);
        emit('done', { entryId: entry.id, result: summary });
        return;
      }

      if (step.createsApplication && !syncField) {
        application.recordFiling(ctx);
        state.filing = true;
      }
      const outcome = await executeStep(step, ctx);
      // The first box filled after filing shows the website accepted it.
      if (state.filing && ['fill', 'select', 'radio'].includes(step.type)) application.confirmFiling(ctx);
      if (i === marker) login = { key, url: webContents.getURL() };

      if (step.type !== 'manualPause') {
        if (typeof flow.stepDelayMs === 'number') await sleep(flow.stepDelayMs);
        else await selects.settle(webContents);
      }

      // An extract with a field is saved in that column; without one it is the result.
      if (step.type === 'extract' && !step.field) {
        result = step.__lastExtractedValue;
      }
      if (outcome?.jumpTo !== undefined) i = outcome.jumpTo - 1;
      if (outcome?.result) result = outcome.result;
    }

    if (syncField) throw new Error(`The flow has no "select" step for "${syncField}".`);
    setStatus('done', { result });
    emit('done', { entryId: entry.id, result });
  } catch (err) {
    if (err instanceof StopError) {
      setStatus('stopped');
      emit('status', { entryId: entry.id, status: 'stopped' });
    } else {
      const message = err && err.message ? err.message : String(err);
      setStatus('failed', { error_message: message });
      emit('error', { entryId: entry.id, message });
    }
  } finally {
    webContents.removeListener('did-finish-load', onLoad);
    cancelledEntries.delete(entry.id);
    pendingResumes.delete(entry.id);
  }
}

// Hands over to the person and waits for Continue.
async function askPerson(label, ctx, extra) {
  const { entryId, emit, setStatus } = ctx;
  emit('manualPause', { entryId, label, ...extra });
  setStatus('paused');
  emit('status', { entryId, status: 'paused' });
  if ((await waitForResume(entryId)) === 'stop') throw new StopError();
  setStatus('running');
  emit('status', { entryId, status: 'running' });
}

// The person pays on the website, then says how it went. Nothing is assumed.
async function askPayment(step, ctx) {
  const { entryId, emit, setStatus } = ctx;
  emit('manualPause', { entryId, label: step.label, payment: true });
  setStatus('paused');
  emit('status', { entryId, status: 'paused' });

  let answer;
  while (answer !== 'paid' && answer !== 'failed') {
    answer = await waitForResume(entryId);
    if (answer === 'stop') throw new StopError();
  }
  setStatus('running');
  emit('status', { entryId, status: 'running' });
  application.recordPayment(ctx, answer);
  return { result: application.PAID_RESULT };
}

// Waits while the person logs in. A wrong captcha usually reloads the page with
// empty boxes, so fill the login again and put the cursor back. Nothing is ever
// submitted from here.
async function waitForLogin(step, ctx) {
  const { webContents, flow, entryId } = ctx;
  const timeoutMs = step.timeoutMs || 30000;
  const before = flow.steps.slice(0, flow.steps.indexOf(step));
  let deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (cancelledEntries.has(entryId)) throw new StopError();
    if (!webContents.isLoading()) {
      try {
        if (await webContents.executeJavaScript(`!!document.querySelector(${JSON.stringify(step.selector)})`)) return;

        let refilled = false;
        for (const fill of before.filter((b) => b.type === 'fill')) {
          const empty = await webContents.executeJavaScript(
            `(function () { var el = document.querySelector(${JSON.stringify(fill.selector)}); return !!el && el.value === ''; })();`
          );
          if (empty && ctx.entry.data?.[fill.field]) {
            await executeStep(fill, ctx);
            refilled = true;
          }
        }
        const idle = await webContents.executeJavaScript('document.activeElement === document.body');
        if (refilled || idle) {
          for (const focus of before.filter((b) => b.type === 'focus')) await executeStep(focus, ctx);
        }
        if (refilled) deadline = Date.now() + timeoutMs; // a fresh attempt gets the full time
      } catch (_) {
        // the page changed underneath us; look again
      }
    }
    await sleep(500);
  }
  throw new Error(`Timed out waiting for login ("${step.selector}" never appeared)`);
}

// Reads one dropdown's list from the website and saves it. Nothing after it runs.
async function syncList(step, ctx) {
  const { webContents, entry, flow, picks } = ctx;
  const timeoutMs = step.timeoutMs || 30000;
  await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
  const options = await selects.waitForOptions(webContents, step.selector, { timeoutMs });
  selects.saveList(flow, step, picks, entry.data, options);
  return `${options.length} "${step.field}" saved`;
}

// Reads a value off the page into one of the row's columns: by selector, or as
// the number shown under a caption such as "Total Fee". A value that cannot be
// found is logged and left empty, so a filled form is not thrown away over it.
async function saveToRow(step, ctx) {
  const { webContents, entry, entryId, emit } = ctx;
  // The caption is matched literally, so escape it for use in a pattern.
  const caption = String(step.label || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = `${caption}\\s*[*:]?\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)`;
  const script = step.label
    ? `(function () {
        var found = document.body.innerText.match(new RegExp(${JSON.stringify(pattern)}, 'i'));
        return found ? found[1] : '';
      })();`
    : `(function () {
        var el = document.querySelector(${JSON.stringify(step.selector)});
        return el ? String(${step.attribute ? `el.getAttribute(${JSON.stringify(step.attribute)})` : 'el.value || el.textContent'} || '').trim() : '';
      })();`;

  let value = '';
  const start = Date.now();
  while (!value && Date.now() - start < (step.timeoutMs || 10000)) {
    if (cancelledEntries.has(entryId)) throw new StopError();
    value = await webContents.executeJavaScript(script);
    if (!value) await sleep(300);
  }

  // Also written when empty, so an earlier run's amount is never left behind.
  entry.data = { ...entry.data, [step.field]: value };
  db.updateEntryData(entryId, { ...db.getEntry(entryId).data, [step.field]: value });
  emit('dataUpdate', { entryId, field: step.field, value });
  if (!value) emit('syncProgress', { entryId, message: `Could not read "${step.field}" from the page` });
}

async function executeStep(step, ctx) {
  const { webContents, entry, flow, entryId, emit, nav, setStatus, picks, syncing } = ctx;
  const timeoutMs = step.timeoutMs || 30000;

  switch (step.type) {
    case 'goto': {
      const url = step.url || flow.target_url;
      await webContents.loadURL(url);
      return;
    }
    case 'waitForSelector': {
      if (step.loginCheck) await waitForLogin(step, ctx);
      else await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      return;
    }
    case 'waitForNavigation': {
      await waitForNavigationOnPage(nav, timeoutMs);
      return;
    }
    case 'resumeApplication':
      return application.resumeApplication(step, ctx);
    case 'verifyForm':
      return application.verifyForm(step, ctx);
    case 'verifyText':
      return application.verifyText(step, ctx);
    case 'check':
      return application.check(step, ctx);
    case 'readApplicationNo':
      return application.readApplicationNo(step, ctx);
    case 'openReport':
      return report.openReport(step, ctx);
    case 'reviewResults': {
      const results = await report.searchProperty(step, ctx);
      emit('results', { entryId, ...results });
      return askPerson('Tick the rows you want on the website, press Save, then print.', ctx, { review: true });
    }
    case 'click': {
      if (step.text) return application.clickByText(step, ctx);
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
      // Setting the value from code would slip past the box's own length limit.
      const limit = await webContents.executeJavaScript(`document.querySelector(${JSON.stringify(step.selector)}).maxLength`);
      if (limit > 0 && String(value).length > limit) {
        throw new Error(`"${step.field}" is longer than the website allows (${limit} characters).`);
      }
      const reloaded = await watchForPostback(webContents, step.selector);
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
      await reloaded();
      return;
    }
    case 'radio': {
      const wanted = entry.data?.[step.field];
      await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      if (!wanted) return; // leave the website's own choice
      const choices = await webContents.executeJavaScript(`
        Array.from(document.querySelectorAll(${JSON.stringify(step.selector)})).map(function (r, i) {
          return { i: i, id: r.id, checked: r.checked, text: ((r.labels && r.labels[0]) || r).textContent.trim() || r.value };
        });
      `);
      const choice = selects.closestOption(choices, wanted);
      if (!choice) throw new Error(`No "${step.field}" choice matches "${wanted}".`);
      if (choice.checked) return;
      const reloaded = await watchForPostback(webContents, `#${choice.id}`);
      await webContents.executeJavaScript(`document.querySelectorAll(${JSON.stringify(step.selector)})[${choice.i}].click()`);
      await reloaded();
      return;
    }
    case 'select': {
      await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      const matchBy = step.matchBy === 'value' ? 'value' : 'text';
      // A fixed value on the step wins over whatever the row holds.
      const fixed = step.fixedValue;
      const storedValue = fixed || (entry.data ? entry.data[step.field] : undefined);
      const childSelectors = selects.childSteps(flow, step).map((c) => c.selector);
      // An optional dropdown with nothing chosen keeps the website's default.
      if (step.optional && !storedValue) return;

      const options = await selects.waitForOptions(webContents, step.selector, {
        timeoutMs,
        minCount: step.waitForOptionsMin || 1,
        wanted: fixed ? undefined : storedValue,
        wantedKey: matchBy,
      });
      // Every run refreshes the lists it passes through.
      selects.saveList(flow, step, picks, entry.data || {}, options);

      let match = null;
      if (fixed) match = selects.closestOption(options, fixed);
      else match = selects.pickStored(options, storedValue, entry.data?.[selects.codeKey(step.field)], matchBy);
      const sharing = !match && !fixed && matchBy === 'text' ? options.filter((o) => o.text === storedValue).length : 0;
      if (match) {
        await selects.chooseOption(webContents, step.selector, match.value, childSelectors);
        picks[step.field] = match;
        return;
      }

      // Picking something else by hand would save the next list under the wrong parent.
      if (syncing && storedValue && sharing < 2) {
        throw new Error(`"${storedValue}" is no longer in the website's "${step.field}" list. Sync that list first.`);
      }

      // No stored value, or it no longer matches a live option: pause for a
      // manual pick in the embedded browser, then persist whatever the user
      // selected back onto the entry so future runs skip this step.
      emit('manualSelect', {
        entryId,
        field: step.field,
        label:
          sharing > 1
            ? `${sharing} entries are called "${storedValue}" in "${step.field}". Pick the right one in the browser, then continue.`
            : `Select a value for "${step.field}" in the browser, then continue.`,
        options,
      });
      setStatus('paused');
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
        const capturedValue = picked[matchBy];
        const chosen = { [step.field]: capturedValue, [selects.codeKey(step.field)]: picked.value };
        entry.data = { ...entry.data, ...chosen };
        if (syncing) db.setSyncAccount(flow.id, { ...flow.sync_account, ...chosen });
        else db.updateEntryData(entryId, { ...db.getEntry(entryId).data, ...chosen });
        picks[step.field] = picked;
        emit('dataUpdate', { entryId, field: step.field, value: capturedValue });
      }

      setStatus('running');
      emit('status', { entryId, status: 'running' });
      return;
    }
    case 'focus': {
      if (step.selector) await waitForSelectorOnPage(webContents, step.selector, timeoutMs);
      // Not finding a box is no reason to fail: the user can click it instead.
      if (await webContents.executeJavaScript(focusScript(step.selector))) browserViewManager.focus();
      return;
    }
    case 'delay': {
      // Its time is now a limit: it ends as soon as the page is idle.
      await selects.settle(webContents, { timeoutMs: step.ms || 2500 });
      return;
    }
    case 'manualPause':
      if (step.payment && !ctx.syncing) return askPayment(step, ctx);
      return askPerson(step.label || 'Manual action required', ctx);
    case 'extract': {
      if (step.field) return saveToRow(step, ctx);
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

function resumeEntry(entryId, answer) {
  const resolver = pendingResumes.get(entryId);
  if (resolver) {
    pendingResumes.delete(entryId);
    resolver(answer === 'paid' || answer === 'failed' ? answer : 'resume');
    return true;
  }
  return false;
}

function stopEntry(entryId) {
  // A row left as running or paused by an earlier session has no run to cancel.
  if (!currentRun || !currentRun.active || currentRun.entryId !== entryId) {
    cancelledEntries.delete(entryId);
    db.updateEntryStatus(entryId, 'stopped');
    return 'stopped';
  }
  cancelledEntries.add(entryId);
  const resolver = pendingResumes.get(entryId);
  if (resolver) {
    pendingResumes.delete(entryId);
    resolver('stop');
  }
  return true;
}

module.exports = {
  startRun,
  getRun,
  resumeEntry,
  stopEntry,
};
