// The search report of a paid application: open it from "Registered Application",
// run "Search Property" and read the documents listed. Choosing rows, saving and
// printing are left to the person: nothing here ticks a box or presses Save.
const application = require('./application');
const selects = require('./selects');

const { FLAG, inPage, until, pressControl, pressOrAsk, chooseByOption, readTable, pressProceed } = application;

// The same sign-in steps as a search, then the report. Null if the flow has no
// "Registered Application" step to start from.
function flowFor(flow) {
  const at = flow.steps.findIndex((s) => s.type === 'resumeApplication');
  if (at < 0) return null;
  // The fixed Application Type sits on a later step that the report leaves out.
  const step = flow.steps[at];
  const appType = flow.steps.find((s) => s.type === 'select' && s.field === step.appTypeField)?.fixedValue;
  return {
    ...flow,
    steps: [...flow.steps.slice(0, at), { ...step, type: 'openReport', appType }, { type: 'reviewResults' }],
  };
}

// The application is found by its number and nothing else.
async function openReport(step, ctx) {
  const { entry, webContents } = ctx;
  const number = entry.application.applicationNo;
  const year = /^20\d\d/.test(number) ? number.slice(0, 4) : String(new Date(entry.application.at || Date.now()).getFullYear());

  await pressOrAsk(
    { ...step, ask: 'Choose "Registered Application" on the website, then continue.' },
    ctx,
    pressControl,
    [step.radio, null],
    'the "Registered Application" button'
  );
  await selects.settle(webContents);
  await chooseByOption(ctx, year, 'Application Year');
  await chooseByOption(ctx, step.appType || entry.data[step.appTypeField] || 'Search With EC Report', 'Application Type');

  const find = async () => (await inPage(webContents, readTable))?.find((r) => r.applicationno === number);
  let row = await until(ctx, 20000, find);
  if (!row) {
    await ctx.ask(`Show application ${number} in the list on the website, then continue.`);
    row = await until(ctx, 5000, find);
  }
  if (!row) throw new Error(`${FLAG}application ${number} is not in the ${year} list.`);

  ctx.report(`Opening application ${number}`);
  if (!(await inPage(webContents, pressProceed, row.row))) {
    await ctx.ask(`Press "Proceed" for application ${number}, then continue.`);
  }
}

// Runs inside the website. The column headings may sit in a table of their own,
// so the rows are recognised by their shape.
function readResults(target) {
  const clean = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const key = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  const trs = Array.from(document.querySelectorAll('tr'));
  const header = trs.find((tr) => {
    const names = Array.from(tr.cells, (c) => key(clean(c)));
    return names.includes('documentno') && names.includes('remarks');
  });
  if (!header) return null;
  const names = Array.from(header.cells, (c) => key(clean(c)));
  const cell = (tr, name) => clean(tr.cells[names.indexOf(name)]);
  if (target === 'ticked') {
    // A table that is drawn again (after Save, say) loses this mark, so an empty
    // list from it is not read as the person having unticked everything.
    if (!window.__flowWatching) {
      window.__flowWatching = true;
      document.addEventListener('change', (e) => e.target.closest?.('table')?.setAttribute('data-flow-touched', '1'), true);
    }
    const boxes = Array.from(document.querySelectorAll('input[type=checkbox]:checked'));
    return {
      touched: !!document.querySelector('table[data-flow-touched]'),
      rows: boxes
        .map((box) => box.closest('tr'))
        .filter((tr) => tr && tr !== header && tr.cells.length === names.length)
        .map((tr) => ({ no: cell(tr, 'documentno'), year: cell(tr, 'documentyear') })),
    };
  }

  const data = trs.filter((tr) => tr !== header && tr.cells.length === names.length && (tr.querySelector('input[type=checkbox]') || /^\d+$/.test(cell(tr, 'documentno'))));

  if (target) {
    // Scroll to one row and outline it. Its checkbox is left as it is.
    const same = (tr) => tr && cell(tr, 'documentno') === target.no && cell(tr, 'documentyear') === target.year;
    const found = same(data[target.index]) ? data[target.index] : data.find(same);
    if (!found) return false;
    document.querySelectorAll('[data-flow-mark]').forEach((tr) => {
      tr.style.outline = '';
      tr.removeAttribute('data-flow-mark');
    });
    found.setAttribute('data-flow-mark', '1');
    found.style.outline = '4px solid #f59e0b';
    found.scrollIntoView({ block: 'center' });
    return true;
  }

  const count = document.body.innerText.match(/Number of Documents?\s*:*\s*(\d+)/i);
  return {
    total: count ? Number(count[1]) : null,
    rows: data.map((tr) => ({
      no: cell(tr, 'documentno'),
      year: cell(tr, 'documentyear'),
      remarks: cell(tr, 'remarks'),
      survey: [cell(tr, 'surveyno'), cell(tr, 'surveynoext')].filter(Boolean).join(' '),
    })),
  };
}

// Waits until the number of rows has stopped growing.
function waitForResults(ctx, timeoutMs) {
  let seen = 0;
  return until(ctx, timeoutMs, async () => {
    const found = await inPage(ctx.webContents, readResults);
    const count = found?.rows.length || 0;
    const settled = count > 0 && count === seen;
    seen = count;
    return settled ? found : null;
  });
}

// Whether the website is already showing the page the documents are read from.
async function isDocumentPage(webContents) {
  const button = await inPage(webContents, () =>
    Array.from(document.querySelectorAll('input[type=submit],input[type=button],button,a')).some(
      (b) => (b.value || b.textContent).replace(/\s+/g, ' ').trim().toLowerCase() === 'search property' && b.getClientRects().length
    )
  ).catch(() => false);
  if (button) return true;
  return !!(await inPage(webContents, readResults).catch(() => null))?.rows.length;
}

// Returns what was read, for the person to work through.
async function searchProperty(step, ctx) {
  // A list already on the page is read as it is.
  if (!(await inPage(ctx.webContents, readResults).catch(() => null))?.rows.length) {
    await pressOrAsk(
      { text: 'Search Property', timeoutMs: step.timeoutMs || 30000, ask: 'Press "Search Property" on the website, then continue.' },
      ctx,
      pressControl,
      [null, 'Search Property'],
      'the "Search Property" button'
    );
  }
  let results = await waitForResults(ctx, 120000);
  if (!results) {
    await ctx.ask('No documents are showing yet. When the list is on the website, continue.');
    results = await waitForResults(ctx, 10000);
  }
  if (!results) throw new Error(`${FLAG}no list of documents could be read from the website.`);
  return results;
}

const showRow = (webContents, target) => inPage(webContents, readResults, target);

// Brings the website's Save button into view. It is not pressed.
const showSave = (webContents) =>
  inPage(webContents, () => {
    const button = Array.from(document.querySelectorAll('input[type=submit],input[type=button],button')).find(
      (b) => (b.value || b.textContent).trim().toLowerCase() === 'save' && b.getClientRects().length
    );
    if (button) button.scrollIntoView({ block: 'center' });
    return !!button;
  });

module.exports = { flowFor, isDocumentPage, openReport, searchProperty, showRow, showSave, readResults };
