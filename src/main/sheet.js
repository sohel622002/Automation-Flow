// Copies the searches to a Google Sheet, one way, through a small script attached
// to the sheet (sheet-script.gs). What was last sent is remembered, so whatever
// differs is sent: a new or changed search, and a deleted one as "Deleted".
// Nothing is lost while offline; it goes with the next try.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOOK_EVERY = 5000;
const WAIT_AFTER_FAILURE = 60_000;
const BATCH = 200;
const ADDRESS = /^https:\/\/script\.google\.com\/(a\/)?[^?#\s]*macros\/s\/[\w-]+\/exec$/;

// The sign-in is never part of what is sent.
const PRIVATE = /user_?name|password/i;
const STATUS = { pending: 'Not run', running: 'Running', paused: 'Your turn', done: 'Done', failed: 'Failed', stopped: 'Stopped' };

const heading = (field) => (field === 'Sub Registrar Office' ? 'SRO' : field.replace(/_/g, ' '));
const pad = (n) => String(n).padStart(2, '0');
const when = (iso) => {
  const d = new Date(iso);
  return iso ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}` : '';
};

// Every search as a line of the sheet.
function buildRows(flows, entriesOf, users, install) {
  const fields = [...new Set(flows.flatMap((f) => f.field_list))].filter((f) => !PRIVATE.test(f));
  const columns = [
    'ID',
    'Added',
    'User',
    ...fields.map(heading),
    'Status',
    'Application No',
    'Payment',
    'Documents ticked',
    'Problem',
    'Last updated',
  ];
  const userName = new Map(users.map((u) => [u.id, u.user_name]));
  const rows = [];
  for (const flow of flows) {
    for (const entry of entriesOf(flow.id)) {
      const application = entry.application || {};
      const row = {
        ID: `${install}-${entry.id}`,
        Added: when(entry.created_at || entry.updated_at),
        User: userName.get(entry.data.account_id) || '',
      };
      for (const field of fields) {
        const value = String(entry.data[field] ?? '');
        const amount = Number(value.replace(/,/g, ''));
        // Fees go as numbers, so that the sheet can add them up.
        row[heading(field)] = /fee/i.test(field) && value && Number.isFinite(amount) ? amount : value;
      }
      row.Status = application.payment === 'paid' ? 'Paid' : STATUS[entry.status] || entry.status;
      row['Application No'] = application.applicationNo || '';
      row.Payment = application.payment === 'paid' ? 'Successful' : application.payment === 'failed' ? 'Failed' : '';
      row['Documents ticked'] = (application.documents || []).map((d) => `${d.no}/${d.year}`).join(', ');
      row.Problem = entry.status === 'failed' ? String(entry.error_message || '').replace('Check needed: ', '') : '';
      row['Last updated'] = when(entry.updated_at);
      rows.push(row);
    }
  }
  return { columns, rows };
}

// `sent` maps an ID to the line as it was last accepted by the sheet. With
// `everything`, unchanged lines are sent too.
function changes(rows, sent, now, everything) {
  const present = new Set(rows.map((r) => r.ID));
  const changed = rows.filter((r) => everything || sent.get(r.ID) !== JSON.stringify(r));
  const deleted = [...sent]
    .filter(([id]) => !present.has(id))
    .map(([, line]) => ({ ...JSON.parse(line), Status: 'Deleted', 'Last updated': when(now) }));
  return { changed, deleted };
}

async function post(url, columns, rows) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ app: 'garvi-search-report', columns, rows }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error('Google could not be reached. It will be tried again.');
  }
  const answer = await response.json().catch(() => null);
  if (!answer) {
    throw new Error('The address did not answer like the script. Check that "Who has access" is set to "Anyone".');
  }
  if (!answer.ok) throw new Error(`The sheet could not be written: ${answer.error}`);
}

function createSheetSync(db, { allow = () => false } = {}) {
  let sending = null;
  let error = '';
  let lastAt = db.getSetting('sheet_last_at') || '';
  let notBefore = 0;
  let timer = null;

  const url = () => db.getSetting('sheet_url') || '';

  function pending() {
    let install = db.getSetting('install_id');
    if (!install) db.setSetting('install_id', (install = crypto.randomBytes(3).toString('hex')));
    const { columns, rows } = buildRows(db.listFlows(), db.listEntries, db.accounts.list(), install);
    return { columns, ...changes(rows, db.sheetSent(), new Date().toISOString(), db.getSetting('sheet_all') === '1') };
  }

  async function send() {
    const target = url();
    if (!target) return;
    notBefore = 0;
    const { columns, changed, deleted } = pending();
    const all = [...changed, ...deleted];
    if (!all.length) {
      error = '';
      return;
    }
    const gone = new Set(deleted.map((r) => r.ID));
    for (let i = 0; i < all.length; i += BATCH) {
      const batch = all.slice(i, i + BATCH);
      await post(target, columns, batch);
      if (url() !== target) return; // another sheet was chosen meanwhile
      for (const row of batch) db.setSheetSent(row.ID, gone.has(row.ID) ? null : JSON.stringify(row));
    }
    db.setSetting('sheet_all', '');
    error = '';
    lastAt = new Date().toISOString();
    db.setSetting('sheet_last_at', lastAt);
  }

  // One send at a time; a failure waits a while before the next try.
  function sync({ now = false } = {}) {
    if (sending) return sending;
    if (!now && Date.now() < notBefore) return Promise.resolve();
    sending = send()
      .catch((err) => {
        error = err.message;
        notBefore = Date.now() + WAIT_AFTER_FAILURE;
      })
      .finally(() => {
        sending = null;
      });
    return sending;
  }

  function status() {
    const target = url();
    const { changed, deleted } = target ? pending() : { changed: [], deleted: [] };
    return { url: target, waiting: changed.length + deleted.length, lastAt, error, sending: !!sending };
  }

  return {
    status,
    sync,
    setUrl(value) {
      const next = String(value || '').trim();
      if (next && !ADDRESS.test(next) && !allow(next)) {
        return { error: 'That is not a web app address. It starts with https://script.google.com/ and ends with /exec.' };
      }
      if (next !== url()) {
        db.setSetting('sheet_url', next);
        db.setSetting('sheet_all', '1'); // a new sheet gets everything
        error = '';
        notBefore = 0;
        lastAt = '';
        db.setSetting('sheet_last_at', '');
      }
      sync({ now: true });
      return status();
    },
    async sendNow() {
      await sync({ now: true });
      return status();
    },
    // Writes every line again, e.g. after lines were removed from the sheet by hand.
    async resend() {
      await sending;
      db.setSetting('sheet_all', '1');
      await sync({ now: true });
      return status();
    },
    script: () => fs.readFileSync(path.join(__dirname, 'sheet-script.gs'), 'utf8'),
    start() {
      if (!timer) timer = setInterval(sync, LOOK_EVERY);
      return this;
    },
  };
}

module.exports = { createSheetSync, buildRows, changes };
