// The search report of a paid application: open it from "Registered Application",
// run "Search Property" and read the documents listed. Choosing rows, saving and
// printing are left to the person: nothing here ticks a box or presses Save.
const application = require('./application');

const { FLAG, inPage, until, pressControl, pressOrAsk, chooseByOption, readTable, pressProceed, appTypeOf } = application;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The same sign-in steps as a search, then the report. Null if the flow has no
// "Registered Application" step to start from.
function flowFor(flow) {
  const at = flow.steps.findIndex((s) => s.type === 'resumeApplication');
  if (at < 0) return null;
  return {
    ...flow,
    steps: [...flow.steps.slice(0, at), { ...flow.steps[at], type: 'openReport' }, { type: 'reviewResults' }],
  };
}

// The application is found by its number and nothing else.
async function openReport(step, ctx) {
  const { flow, entry, webContents } = ctx;
  const number = entry.application.applicationNo;
  const year = /^20\d\d/.test(number) ? number.slice(0, 4) : String(new Date(entry.application.at || Date.now()).getFullYear());

  await pressOrAsk(
    { ...step, ask: 'Choose "Registered Application" on the website, then continue.' },
    ctx,
    pressControl,
    [step.radio, null],
    'the "Registered Application" button'
  );
  await sleep(1500);
  await chooseByOption(ctx, year, 'Application Year');
  await chooseByOption(ctx, appTypeOf(flow, entry, step.appTypeField), 'Application Type');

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

// Returns what was read, for the person to work through.
async function searchProperty(step, ctx) {
  await pressOrAsk(
    { text: 'Search Property', timeoutMs: step.timeoutMs || 30000, ask: 'Press "Search Property" on the website, then continue.' },
    ctx,
    pressControl,
    [null, 'Search Property'],
    'the "Search Property" button'
  );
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

module.exports = { flowFor, openReport, searchProperty, showRow, showSave, readResults };
