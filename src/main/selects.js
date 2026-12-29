// Everything about website dropdowns: reading them, choosing in them, waiting for
// dependent ones to reload, and saving their options as local lists.
const db = require('./db');

// Two villages can share a name, so a row also keeps the website's code.
const codeKey = (field) => `${field}#code`;

// The option a row means. Null if it is not there, or if several share its name
// and no code says which.
function pickStored(options, stored, code, matchBy) {
  if (!stored) return null;
  if (matchBy === 'value') return options.find((o) => o.value === stored) || null;
  const same = options.filter((o) => o.text === stored);
  return same.find((o) => o.value === code) || (same.length === 1 ? same[0] : null);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Waits only while the page is busy: loading, or in an ASP.NET partial update.
// It must be seen idle twice running, so that a reload which a control starts a
// moment after being used is not missed.
async function settle(webContents, { everyMs = 150, timeoutMs = 30000 } = {}) {
  const busy = `document.readyState !== 'complete' || !!(window.Sys && Sys.WebForms && Sys.WebForms.PageRequestManager && Sys.WebForms.PageRequestManager.getInstance().get_isInAsyncPostBack())`;
  const start = Date.now();
  let idle = 0;
  while (idle < 2 && Date.now() - start < timeoutMs) {
    await sleep(everyMs);
    let working = webContents.isLoading();
    if (!working) working = await webContents.executeJavaScript(busy).catch(() => true);
    idle = working ? 0 : idle + 1;
  }
}

// "---Select Sub-Registar Office---" and the like are not real choices.
function isPlaceholder({ value, text }) {
  return value === '' || value === '-1' || /^\s*(--|select\b|choose\b)/i.test(text) || (value === '0' && /select/i.test(text));
}

const STALE = 'data-flow-stale';

// Resolves to null while the element is missing or the page is loading.
async function readSelect(webContents, selector) {
  if (webContents.isLoading()) return null;
  try {
    return await webContents.executeJavaScript(`
      (function () {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        return {
          value: el.value,
          options: Array.from(el.options).map(function (o) {
            return { value: o.value, text: o.textContent.trim(), stale: o.hasAttribute('${STALE}') };
          }),
        };
      })();
    `);
  } catch (_) {
    return null; // the page was replaced while we were reading it
  }
}

// Waits for the dropdown to hold real options that are not left over from a
// previous parent choice, and (optionally) for them to include `wanted`.
async function waitForOptions(webContents, selector, { timeoutMs, minCount = 1, wanted, wantedKey }) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    const state = await readSelect(webContents, selector);
    if (state) {
      const real = state.options.filter((o) => !isPlaceholder(o));
      if (real.length && !real.some((o) => o.stale) && state.options.length >= minCount) {
        last = real;
        // Give a late-loading list a few seconds to show the stored value.
        if (!wanted || real.some((o) => o[wantedKey] === wanted) || Date.now() - start > 5000) return real;
      }
    }
    await sleep(200);
  }
  if (last) return last;
  throw new Error(`Timed out waiting for options in "${selector}"`);
}

// Chooses an option. If that changes the value, the options of the dependent
// dropdowns are marked first, so their old contents are never mistaken for new.
async function chooseOption(webContents, selector, value, childSelectors = []) {
  const chosen = await webContents.executeJavaScript(`
    (function () {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      if (el.value !== ${JSON.stringify(value)}) {
        ${JSON.stringify(childSelectors)}.forEach(function (child) {
          const c = document.querySelector(child);
          if (c) Array.from(c.options).forEach(function (o) { o.setAttribute('${STALE}', '1'); });
        });
      }
      el.scrollIntoView({ block: 'center' });
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })();
  `);
  if (!chosen) throw new Error(`Selector not found for select: ${selector}`);
}

const selectStepFor = (flow, field) => flow.steps.find((s) => s.type === 'select' && s.field === field);

const childSteps = (flow, step) => flow.steps.filter((s) => s.type === 'select' && s.parentField === step.field);

// Id of the saved node that `step`'s list belongs under: null for a top-level
// list, undefined when the parent choice is not known.
function parentIdFor(flow, step, picks, data) {
  if (!step.parentField) return null;
  const parentStep = selectStepFor(flow, step.parentField);
  const above = parentStep ? parentIdFor(flow, parentStep, picks, data) : null;
  if (above === undefined) return undefined;
  const pick = picks[step.parentField];
  if (pick) return db.findOrCreateHierarchyNode(step.parentField, above, pick.text, pick.value).id;
  const raw = data[step.parentField];
  if (!raw) return undefined;
  return (db.findHierarchyNode(step.parentField, above, raw) || db.findOrCreateHierarchyNode(step.parentField, above, raw)).id;
}

// Saving lists is bookkeeping: it must never fail a normal run.
function saveList(flow, step, picks, data, options) {
  try {
    const parentId = parentIdFor(flow, step, picks, data);
    if (parentId !== undefined) db.saveHierarchyList(step.field, parentId, options);
  } catch (err) {
    console.error(`Could not save the "${step.field}" list: ${err.message}`);
  }
}

// The option whose label best matches `wanted`, ignoring case, spacing and
// punctuation. Failing that, the one sharing most of its words (at least 3/4).
function closestOption(options, wanted) {
  const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const target = words(wanted);
  const exact = options.find((o) => words(o.text).join(' ') === target.join(' '));
  if (exact) return exact;
  const scored = options.map((o) => {
    const own = words(o.text);
    const shared = target.filter((w) => own.includes(w)).length;
    return { o, score: shared / Math.max(target.length, own.length, 1) };
  });
  scored.sort((a, b) => b.score - a.score);
  // A tie means there is no telling which was meant.
  return scored[0]?.score >= 0.75 && scored[0].score !== scored[1]?.score ? scored[0].o : null;
}

module.exports = {
  codeKey,
  pickStored,
  settle,
  closestOption,
  waitForOptions,
  chooseOption,
  selectStepFor,
  childSteps,
  saveList,
};
