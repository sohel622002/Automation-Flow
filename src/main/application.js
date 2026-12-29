// Applications on the portal: once a row has filed one, later runs continue it
// from "Registered Application" instead of filing a second one. Also the checks
// that stop a run when the website shows something other than the row.
const db = require('./db');
const selects = require('./selects');

// Errors that mean "a person has to look", not "try again".
const FLAG = 'Check needed: ';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const norm = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

// Runs a function inside the website.
const inPage = (webContents, fn, ...args) =>
  webContents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`);

// Asks until the page gives a truthy answer. Returns it, or null on timeout.
async function until(ctx, timeoutMs, probe) {
  const start = Date.now();
  do {
    ctx.throwIfStopped();
    if (!ctx.webContents.isLoading()) {
      try {
        const found = await probe();
        if (found) return found;
      } catch (_) {
        // the page changed underneath us; look again
      }
    }
    await sleep(300);
  } while (Date.now() - start < timeoutMs);
  return null;
}

// ---- Buttons and boxes found by their caption ----

function pressControl(selector, text) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  // Styled radio buttons hide the input itself, so its label counts as visible.
  const seen = (el) => !!el && el.getClientRects().length > 0;
  const usable = (el) => !!el && !el.disabled && (seen(el) || seen(el.labels && el.labels[0]));
  let el = selector ? document.querySelector(selector) : null;
  if (!usable(el) && text) {
    el = Array.from(document.querySelectorAll('input[type=submit],input[type=button],button,a')).find(
      (b) => usable(b) && clean(b.value || b.textContent) === clean(text)
    );
  }
  if (!usable(el)) return false;
  el.scrollIntoView({ block: 'center' });
  el.click();
  return true;
}

function tickBox(text) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const box = Array.from(document.querySelectorAll('input[type=checkbox]')).find((c) =>
    clean((c.labels && c.labels[0] ? c.labels[0] : c.parentElement).textContent).includes(clean(text))
  );
  if (!box || box.disabled) return false;
  box.scrollIntoView({ block: 'center' });
  if (!box.checked) box.click();
  return true;
}

// Presses a control, handing over to the person if it cannot be found. After they
// continue, it is tried once more; if still absent, they have done it themselves.
async function pressOrAsk(step, ctx, fn, args, what) {
  const attempt = () => inPage(ctx.webContents, fn, ...args);
  if (await until(ctx, step.timeoutMs || 20000, attempt)) return;
  if (!step.ask) throw new Error(`Could not find ${what} on the page.`);
  await ctx.ask(step.ask);
  await until(ctx, 3000, attempt);
}

const clickByText = (step, ctx) =>
  pressOrAsk(step, ctx, pressControl, [step.selector || null, step.text], `the "${step.text}" button`);

const check = (step, ctx) => pressOrAsk(step, ctx, tickBox, [step.text], `the "${step.text}" checkbox`);

// ---- Checks ----

// Compares values shown as plain text under captions with the row.
async function verifyText(step, ctx) {
  const expected = (step.expect || []).filter((e) => ctx.entry.data?.[e.field]);
  if (!expected.length) return;
  const read = (captions) =>
    inPage(
      ctx.webContents,
      (list) =>
        list.map((caption) => {
          const escaped = caption.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const found = document.body.innerText.match(new RegExp(escaped + '\\s*[*:]?\\s*([^\\n\\t]+)', 'i'));
          return found ? found[1].trim() : null;
        }),
      captions
    );
  const captions = expected.map((e) => e.caption);
  const values = await until(ctx, step.timeoutMs || 30000, async () => {
    const found = await read(captions);
    return found.every((v) => v !== null) && found;
  });
  if (!values) {
    throw new Error(`The page showing ${captions.join(', ')} did not appear. Check the website for an error message.`);
  }
  const wrong = expected
    .map((e, i) => (norm(values[i]) === norm(ctx.entry.data[e.field]) ? null : `${e.field}: website shows "${values[i]}", this search has "${ctx.entry.data[e.field]}"`))
    .filter(Boolean);
  if (wrong.length) throw new Error(`${FLAG}not sent to payment. ${wrong.join('; ')}.`);
}

// On a continued application the form may already hold details. They must be this
// row's: a different property is never overwritten or submitted.
async function verifyForm(step, ctx) {
  if (!ctx.state.resumed) return;
  const after = ctx.flow.steps.slice(ctx.flow.steps.indexOf(step) + 1);
  const end = after.findIndex((s) => s.type === 'click');
  const inputs = after.slice(0, end < 0 ? after.length : end).filter((s) => ['fill', 'select', 'radio'].includes(s.type));
  if (!inputs.length) return;
  const ready = await until(ctx, step.timeoutMs || 30000, () =>
    inPage(ctx.webContents, (selector) => !!document.querySelector(selector), inputs[0].selector)
  );
  if (!ready) throw new Error('The application form did not open.');

  const shown = await inPage(
    ctx.webContents,
    (list) =>
      list.map(({ type, selector }) => {
        if (type === 'radio') {
          const on = Array.from(document.querySelectorAll(selector)).find((r) => r.checked);
          return on ? { text: ((on.labels && on.labels[0]) || on).textContent.trim(), value: on.value } : null;
        }
        const el = document.querySelector(selector);
        if (!el) return null;
        if (type === 'fill') return { text: el.value.trim(), value: el.value.trim() };
        const option = el.options[el.selectedIndex];
        const text = option ? option.textContent.trim() : '';
        const sharing = Array.from(el.options).filter((o) => o.textContent.trim() === text).length;
        return /^\s*(--|select\b)/i.test(text) || !text ? null : { text, value: el.value, sharing };
      }),
    inputs.map(({ type, selector }) => ({ type, selector }))
  );
  // Nothing typed means nothing was saved yet: the defaults mean nothing.
  if (!inputs.some((s, i) => s.type === 'fill' && shown[i]?.text)) return;

  const wrong = [];
  inputs.forEach((s, i) => {
    const wanted = ctx.entry.data?.[s.field];
    const has = shown[i];
    if (!wanted || !has || !has.text) return;
    const same = norm(s.type === 'select' && s.matchBy === 'value' ? has.value : has.text) === norm(wanted);
    // The same name is not enough where several entries carry it.
    const code = ctx.entry.data?.[selects.codeKey(s.field)];
    const namesake = has.sharing > 1 && code && has.value !== code;
    if (!same || namesake) wrong.push(`${s.field}: website has "${has.text}", this search has "${wanted}"`);
  });
  if (wrong.length) {
    throw new Error(`${FLAG}this application already holds different details, so nothing was changed. ${wrong.join('; ')}.`);
  }
}

// ---- The application record kept on the row ----

function saveApplication(ctx, application) {
  ctx.entry.application = application;
  db.setApplication(ctx.entry.id, application);
  ctx.emit('application', { entryId: ctx.entry.id, application });
}

const appTypeOf = (flow, entry, field) =>
  flow.steps.find((s) => s.type === 'select' && s.field === field)?.fixedValue || entry.data?.[field] || '';

const resumeStepOf = (flow) => flow.steps.find((s) => s.type === 'resumeApplication') || {};

// Noted just before the click that files it, so a failure right after cannot
// lead to a second application.
function recordFiling(ctx) {
  const { flow, entry } = ctx;
  if (entry.application) {
    throw new Error(`${FLAG}this search already has an application, so a second one was not filed.`);
  }
  const config = resumeStepOf(flow);
  const details = { account_id: entry.data.account_id };
  for (const field of [config.districtField, config.officeField]) {
    if (field) details[field] = entry.data[field] || ctx.picks[field]?.text;
  }
  saveApplication(ctx, { at: new Date().toISOString(), confirmed: false, applicationNo: '', details });
}

// The website accepted it: its form for this application is open.
function confirmFiling(ctx) {
  if (ctx.entry.application && !ctx.entry.application.confirmed) {
    saveApplication(ctx, { ...ctx.entry.application, confirmed: true });
  }
}

async function readApplicationNo(step, ctx) {
  if (!ctx.entry.application) return;
  // The payment pages call it "Registration No", and may show it inside a frame.
  const read = () => {
    const found = document.body?.innerText.match(/(?:App?li?cation|Registration)\s*(?:No|Number)\.?\s*[*:-]*\s*(\d{12,20})/i);
    return found ? found[1] : '';
  };
  const number = await until(ctx, step.timeoutMs || 15000, async () => {
    for (const frame of ctx.webContents.mainFrame.framesInSubtree) {
      const value = await frame.executeJavaScript(`(${read})()`).catch(() => '');
      if (value) return value;
    }
    return '';
  });
  if (number) saveApplication(ctx, { ...ctx.entry.application, applicationNo: number, confirmed: true });
}

// ---- How the payment went, as told by the person ----

const PAID_RESULT = 'Payment successful';

const failedMessage = (application) =>
  `Payment failed. Try again to continue application ${application?.applicationNo || 'from Registered Application'}.`;

// Returns the application with the outcome noted: 'paid', 'failed' or null.
const withPayment = (application, payment) => ({
  ...application,
  payment,
  paymentAt: payment ? new Date().toISOString() : null,
});

function recordPayment(ctx, payment) {
  if (ctx.entry.application) saveApplication(ctx, withPayment(ctx.entry.application, payment));
  if (payment === 'failed') throw new Error(failedMessage(ctx.entry.application));
}

// ---- Continuing from "Registered Application" ----

// "26/12/2026 17:05:33" as the portal writes it.
function parseDate(text) {
  const m = String(text).match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
}

function readTable() {
  const clean = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  const key = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  const table = Array.from(document.querySelectorAll('table')).find(
    (t) => t.offsetParent && t.rows.length && Array.from(t.rows[0].cells).some((c) => key(clean(c)) === 'applicationno')
  );
  if (!table) return null;
  const headers = Array.from(table.rows[0].cells).map((c) => key(clean(c)));
  return Array.from(table.rows)
    .slice(1)
    .map((row, i) => {
      const record = { row: i + 1 };
      Array.from(row.cells).forEach((c, n) => (record[headers[n]] = clean(c)));
      return record;
    });
}

function pressProceed(rowNumber) {
  const key = (s) => (s || '').toLowerCase().replace(/[^a-z]/g, '');
  const table = Array.from(document.querySelectorAll('table')).find(
    (t) => t.offsetParent && t.rows.length && Array.from(t.rows[0].cells).some((c) => key(c.textContent) === 'applicationno')
  );
  const control =
    table &&
    table.rows[rowNumber] &&
    Array.from(table.rows[rowNumber].querySelectorAll('a,button,input')).find(
      (el) => key(el.value || el.textContent) === 'proceed'
    );
  if (!control) return false;
  control.click();
  return true;
}

// The visible dropdown offering `wanted`, told apart by its options.
async function chooseByOption(ctx, wanted, what) {
  const read = () =>
    inPage(ctx.webContents, () =>
      Array.from(document.querySelectorAll('select'))
        .filter((s) => s.offsetParent && s.id)
        .map((s) => ({
          selector: '#' + s.id,
          chosen: s.value,
          options: Array.from(s.options).map((o) => ({ value: o.value, text: o.textContent.trim() })),
        }))
    );
  const found = await until(ctx, 15000, async () => {
    for (const list of await read()) {
      const option = selects.closestOption(list.options, wanted);
      if (option) return { list, option };
    }
    return null;
  });
  if (!found) return ctx.ask(`Choose ${what} "${wanted}" on the website, then continue.`);
  if (found.list.chosen !== found.option.value) {
    await selects.chooseOption(ctx.webContents, found.list.selector, found.option.value);
    await selects.settle(ctx.webContents); // the list below reloads
  }
}

async function resumeApplication(step, ctx) {
  const { flow, entry, webContents } = ctx;
  const application = entry.application;
  if (ctx.syncing || !application) return undefined;

  for (const [field, filed] of Object.entries(application.details || {})) {
    const now = entry.data[field];
    if (filed && now && norm(filed) !== norm(now)) {
      const what = field === 'account_id' ? 'the user' : field;
      throw new Error(
        `${FLAG}an application was already filed for this search, but ${what} has been changed since. Change it back, or add the new details as a new search.`
      );
    }
  }

  const year = String(
    application.at ? new Date(application.at).getFullYear() : application.applicationNo.slice(0, 4) || new Date().getFullYear()
  );
  const appType = appTypeOf(flow, entry, step.appTypeField);

  await pressOrAsk(
    { ...step, ask: 'Choose "Registered Application" on the website, then continue.' },
    ctx,
    pressControl,
    [step.radio, null],
    'the "Registered Application" button'
  );
  await selects.settle(webContents);
  await chooseByOption(ctx, year, 'Application Year');
  await chooseByOption(ctx, appType, 'Application Type');

  let rows = await until(ctx, 20000, () => inPage(webContents, readTable));
  if (!rows) {
    await ctx.ask(`Show your ${year} "${appType}" applications on the website, then continue.`);
    rows = await until(ctx, 5000, () => inPage(webContents, readTable));
  }
  if (!rows) throw new Error(`${FLAG}the list of registered applications could not be read. Nothing new was filed.`);

  const district = entry.data[step.districtField];
  const office = entry.data[step.officeField];
  const samePlace = (r) =>
    (!district || norm(r.district) === norm(district)) && (!office || norm(r.subregistraroffice) === norm(office));

  let matches;
  if (application.applicationNo) {
    matches = rows.filter((r) => r.applicationno === application.applicationNo);
  } else {
    // Without a number: same place, filed when this search filed, and not
    // already belonging to another search.
    const taken = db.applicationNumbers(entry.id);
    const filedAt = new Date(application.at).getTime();
    matches = rows.filter((r) => {
      const date = parseDate(r.dateofapplication);
      return (
        samePlace(r) &&
        !taken.includes(r.applicationno) &&
        date &&
        date.getTime() >= filedAt - 3 * 60_000 &&
        date.getTime() <= filedAt + 5 * 60_000
      );
    });
  }
  // The portal can list one application twice.
  matches = [...new Map(matches.map((r) => [r.applicationno, r])).values()];

  const when = application.at ? new Date(application.at).toLocaleString('en-GB') : '';
  if (!matches.length) {
    if (application.applicationNo) {
      throw new Error(`${FLAG}application ${application.applicationNo} is not in the ${year} list.`);
    }
    if (application.confirmed) {
      throw new Error(
        `${FLAG}the application filed on ${when} was not found. Enter its Application No on this search, then run it again.`
      );
    }
    // The website never confirmed the first attempt, so it may not exist.
    await ctx.ask(
      `No application from ${when} is in the list, so it was probably never filed. Continue to file a new one, or stop and check.`
    );
    saveApplication(ctx, null);
    await pressOrAsk(
      { ...step, ask: 'Choose "New Application" on the website, then continue.' },
      ctx,
      pressControl,
      [step.newRadio, null],
      'the "New Application" button'
    );
    await selects.settle(webContents);
    return undefined;
  }
  if (matches.length > 1) {
    throw new Error(
      `${FLAG}more than one application could be this one (${matches.map((r) => r.applicationno).join(', ')}). Enter the right Application No on this search, then run it again.`
    );
  }

  const match = matches[0];
  if (!samePlace(match)) {
    throw new Error(
      `${FLAG}application ${match.applicationno} is for ${match.subregistraroffice}, ${match.district}, not this search's office.`
    );
  }
  saveApplication(ctx, { ...application, applicationNo: match.applicationno, confirmed: true });
  ctx.report(`Continuing application ${match.applicationno}`);

  const payment = norm(match.paymentstatus);
  if (payment && !payment.includes('not initiated')) {
    if (/success|paid|complete|done/.test(payment)) {
      throw new Error(`${FLAG}application ${match.applicationno} shows payment "${match.paymentstatus}".`);
    }
    // Already told that this payment failed: "Pending" is expected then.
    if (application.payment !== 'failed') await ctx.ask(
      `Application ${match.applicationno} shows payment "${match.paymentstatus}". Make sure it was not already paid, then continue.`
    );
  }

  if (!(await inPage(webContents, pressProceed, match.row))) {
    await ctx.ask(`Press "Proceed" for application ${match.applicationno}, then continue.`);
  }

  // Proceed opens the form, or a later page if the application got further.
  const createAt = flow.steps.findIndex((s) => s.createsApplication);
  const formSelector = flow.steps.slice(createAt + 1).find((s) => ['fill', 'select', 'radio'].includes(s.type))?.selector;
  const summaryAt = flow.steps.findIndex((s) => s.type === 'verifyText');
  const summaryCaption = flow.steps[summaryAt]?.expect?.[0]?.caption;
  const page = await until(ctx, 30000, () =>
    inPage(
      webContents,
      (form, caption) => {
        if (form && document.querySelector(form)) return 'form';
        if (caption && document.body.innerText.includes(caption)) return 'summary';
        const declare = Array.from(document.querySelectorAll('input[type=checkbox]')).some((c) =>
          /declaration/i.test(((c.labels && c.labels[0]) || c.parentElement).textContent)
        );
        return declare ? 'declaration' : '';
      },
      formSelector,
      summaryCaption
    )
  );
  if (createAt < 0 || !page) {
    throw new Error(`${FLAG}"Proceed" opened a page this automation does not know. Check the website.`);
  }
  ctx.state.resumed = true;
  const declareAt = flow.steps.findIndex((s) => s.type === 'check');
  return { jumpTo: { form: createAt + 1, summary: summaryAt, declaration: declareAt }[page] };
}

module.exports = {
  FLAG,
  clickByText,
  check,
  verifyText,
  verifyForm,
  resumeApplication,
  readApplicationNo,
  recordFiling,
  confirmFiling,
  recordPayment,
  withPayment,
  failedMessage,
  PAID_RESULT,
  // shared with report.js
  inPage,
  until,
  pressControl,
  pressOrAsk,
  chooseByOption,
  readTable,
  pressProceed,
};
