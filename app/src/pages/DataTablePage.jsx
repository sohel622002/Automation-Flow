import { Fragment, useEffect, useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import StatusPill from '../components/StatusPill';
import RowModal from '../components/RowModal';
import { inputClass, panelClass } from '../components/ui';
import Application from '../components/Application';
import { useFeedback } from '../lib/feedback';
import { fieldGroups, label, missingFields, rowSummary } from '../lib/rows';

const FILTERS = [
  ['all', 'All', () => true],
  ['todo', 'To run', (s) => ['pending', 'incomplete', 'stopped'].includes(s)],
  ['you', 'Your turn', (s) => s === 'paused'],
  ['done', 'Done', (s) => s === 'done'],
  ['failed', 'Failed', (s) => s === 'failed'],
];

function emptyData(fieldList) {
  const data = {};
  fieldList.forEach((f) => (data[f] = ''));
  return data;
}

// A date as the date box writes it, in local time: 2026-12-26.
const dayOf = (when) => new Date(when).toLocaleDateString('en-CA');
const today = () => dayOf(Date.now());
const readable = (when) => new Date(when).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
// Until the app is restarted after an update, rows may not carry their own date yet.
const addedAt = (entry) => entry.created_at || entry.updated_at;

export default function DataTablePage({
  flow,
  accounts,
  onStartRun,
  activeEntryId,
  onShowRun,
  onRunEnd,
  onGoTo,
  registerRowStatusUpdater,
}) {
  const [entries, setEntries] = useState([]);
  const [editing, setEditing] = useState(null); // { entry, data } | null; entry is null for a new search
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);
  const [date, setDate] = useState(today); // '' shows every date
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const { toast, confirm } = useFeedback();

  useEffect(() => {
    let cancelled = false;
    if (flow) {
      api.entries.list(flow.id).then((list) => {
        if (!cancelled) setEntries(list);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [flow]);

  useEffect(() => {
    registerRowStatusUpdater((entryId, status, extra = {}) => {
      setEntries((prev) =>
        prev.map((e) => (e.id === entryId ? { ...e, ...(status !== undefined ? { status } : {}), ...extra } : e))
      );
    });
    return () => registerRowStatusUpdater(null);
  }, [registerRowStatusUpdater]);

  if (!flow) {
    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader title="Searches" description="No website form is set up yet." />
        <Button variant="primary" onClick={() => onGoTo('builder')}>
          Set one up
        </Button>
      </div>
    );
  }

  const groups = fieldGroups(flow);
  const userNameOf = (entry) => accounts.find((a) => a.id === entry.data.account_id)?.user_name || '';
  const statusOf = (entry) =>
    ['pending', 'stopped'].includes(entry.status) && missingFields(flow, entry.data).length ? 'incomplete' : entry.status;

  async function saveRow(form) {
    // A row that uses a saved user keeps only its account_id, never the login.
    const data = { ...form };
    if (groups.byAccount) {
      delete data.user_name;
      delete data.password;
    }
    try {
      if (editing.entry) {
        const entry = await api.entries.updateData(editing.entry.id, data);
        setEntries((prev) => prev.map((e) => (e.id === entry.id ? entry : e)));
      } else {
        const entry = await api.entries.create(flow.id, data);
        setEntries((prev) => [...prev, entry]);
        // Newest first: the new row is at the top of today's first page.
        setFilter('all');
        setQuery('');
        setDate(today());
        setPage(0);
      }
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    toast('Search saved');
    setEditing(null);
  }

  function openForm(entry, source = entry) {
    const data = { ...emptyData(flow.field_list), ...source?.data };
    // A copy starts without what was read from the website for the original.
    if (!entry) groups.read.forEach((f) => (data[f] = ''));
    setEditing({ entry, data });
  }

  async function deleteRow(entry) {
    const yes = await confirm({
      title: 'Delete this search?',
      body: `"${rowSummary(flow, entry).title}" will be removed. This cannot be undone.`,
      action: 'Delete search',
      danger: true,
    });
    if (!yes) return;
    await api.entries.delete(entry.id);
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    toast('Search deleted');
  }

  async function startRun(entry) {
    const result = await api.run.start(entry.id);
    if (result.error) {
      toast(result.error, 'error');
      return;
    }
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, status: 'running' } : e)));
    onStartRun(flow, entry, result.runId);
  }

  // The row stays paid; only the run view shows how this goes.
  async function getReport(entry) {
    const result = await api.run.report(entry.id);
    if (result.error) {
      toast(result.error, 'error');
      return;
    }
    onStartRun(result.flow, entry, result.runId, undefined, true);
  }

  async function stopRun(entry) {
    // A live run reports 'stopped' itself once the current step ends. 'stopped' is
    // returned only when there was no run behind this row.
    if ((await api.run.stop(entry.id)) !== 'stopped') return;
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, status: 'stopped' } : e)));
    if (entry.id === activeEntryId) onRunEnd();
  }

  // Columns, in the order they are looked for: who, where, what, when, cost, outcome.
  const yearFields = groups.details.filter((f) => /year/i.test(f));
  const detailFields = groups.details.filter((f) => !/year/i.test(f));
  const headings = [
    ...(groups.byAccount ? ['User'] : []),
    ...groups.location.map((f) => (f === 'Sub Registrar Office' ? 'SRO' : label(f))),
    'Details',
    ...(yearFields.length ? ['Years'] : []),
    ...(groups.read.length ? ['Total fee'] : []),
    'Status',
  ];
  headings.unshift('Date');

  const needle = query.trim().toLowerCase();
  const test = FILTERS.find(([key]) => key === filter)[2];
  const found = (e) =>
    !needle ||
    [...Object.values(e.data), userNameOf(e), e.result, e.application?.applicationNo].join(' ').toLowerCase().includes(needle);
  // The row being run stays in view whatever date is picked.
  const onDate = (e) => !date || e.id === activeEntryId || dayOf(addedAt(e)) === date;
  const scoped = entries.filter(onDate);
  const matching = scoped.filter((e) => test(statusOf(e)) && found(e)).sort((a, b) => b.id - a.id);
  const elsewhere = date ? entries.filter((e) => !onDate(e) && test(statusOf(e)) && found(e)).length : 0;
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = matching.slice(current * pageSize, (current + 1) * pageSize);

  // Anywhere on a row opens it, except its buttons and status. Dragging to copy
  // a number is not a click.
  function toggleRow(event, id) {
    if (event.target.closest('button, a, input, select, label, [data-no-toggle]')) return;
    if (window.getSelection().toString()) return;
    setOpenId((openNow) => (openNow === id ? null : id));
  }

  function pickDate(value) {
    setDate(value);
    setPage(0);
  }
  const hasUser = !groups.byAccount || accounts.length > 0;

  return (
    <div className="mx-auto max-w-[100rem]">
      <PageHeader title="Searches" description={`Each one is filled into ${flow.name} for you, one run at a time.`}>
        <Button variant="primary" size="large" onClick={() => openForm(null)}>
          <Icon name="plus" />
          New search
        </Button>
      </PageHeader>

      {!hasUser && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-400 bg-warning-200 px-4 py-3">
          <p className="text-sm text-warning-600">Add a website user first, so searches can sign in.</p>
          <Button onClick={() => onGoTo('users')}>Add a user</Button>
        </div>
      )}

      {editing && (
        <RowModal
          flow={flow}
          title={editing.entry ? 'Edit search' : 'New search'}
          accounts={accounts}
          initialData={editing.data}
          onSave={saveRow}
          onClose={() => setEditing(null)}
        />
      )}

      {entries.length === 0 ? (
        <div className={`${panelClass} px-6 py-12 text-center`}>
          <p className="text-base font-semibold">No searches yet</p>
          <p className="mx-auto mt-1 max-w-[46ch] text-sm text-foreground-lighter">
            Add one with its location and details, then press Start. You only step in to sign in and to check the form.
          </p>
          <Button variant="primary" className="mt-4" onClick={() => openForm(null)}>
            New search
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Show">
              {FILTERS.map(([key, text, match]) => {
                const count = scoped.filter((e) => match(statusOf(e))).length;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={filter === key}
                    onClick={() => {
                      setFilter(key);
                      setPage(0);
                    }}
                    className={`focus-ring tabular rounded-full border px-3 py-1 text-[13px] cursor-pointer ${
                      filter === key
                        ? 'border-foreground bg-foreground font-semibold text-background'
                        : 'border-border-control text-foreground-light hover:bg-surface-100'
                    }`}
                  >
                    {text} <span className="opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-[13px] text-foreground-light">
                Added on
                <input
                  type="date"
                  value={date}
                  max={today()}
                  onChange={(e) => pickDate(e.target.value)}
                  className={`${inputClass} !w-40`}
                />
              </label>
              {date !== today() && <Button onClick={() => pickDate(today())}>Today</Button>}
              {date && <Button onClick={() => pickDate('')}>All dates</Button>}
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="Find by village, number, user…"
                aria-label="Find a search"
                className={`${inputClass} !w-64`}
              />
            </div>
          </div>

          {/* The table scrolls in its own frame, both ways, under a fixed header. */}
          {/* Keyed so that a new page starts at its top. */}
          <div key={current} className={`${panelClass} max-h-[calc(100vh-16rem)] min-h-52 overflow-auto`}>
          <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr>
                {headings.map((heading, i) => (
                  <th
                    key={heading}
                    className={`sticky top-0 z-10 whitespace-nowrap border-b border-border-strong bg-surface-200 px-2 py-2 text-xs font-semibold text-foreground-light first:pl-3 ${i === headings.length - 1 ? '!right-0 !z-20 border-l' : ''} ${heading === 'Total fee' ? 'text-right' : ''} ${heading === 'Date' ? '!pl-8' : ''}`}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={headings.length} className="px-5 py-8 text-center text-sm text-foreground-lighter">
                    {date && scoped.length === 0 ? `No searches added on ${readable(`${date}T00:00`)}.` : 'Nothing here.'}
                    {elsewhere > 0 && (
                      <Button className="ml-3" onClick={() => pickDate('')}>
                        Show {elsewhere} from other dates
                      </Button>
                    )}
                  </td>
                </tr>
              )}
              {shown.map((entry) => {
                const status = statusOf(entry);
                const summary = rowSummary(flow, entry);
                const active = entry.id === activeEntryId;
                const open = openId === entry.id;
                const paid = entry.application?.payment === 'paid';
                const missing = missingFields(flow, entry.data);
                const main = detailFields.find((field) => /description/i.test(field)) || detailFields[0];
                const rest = detailFields
                  .filter((field) => field !== main && entry.data[field] && !/payment|land.?type/i.test(field))
                  .sort((a, b) => /text/i.test(b) - /text/i.test(a));
                const years = yearFields.map((field) => entry.data[field]).filter(Boolean);
                const cell = 'border-b border-border px-2 py-2 align-top group-last:border-b-0';
                return (
                  <Fragment key={entry.id}>
                    <tr
                      onClick={(e) => toggleRow(e, entry.id)}
                      className={`group cursor-pointer ${status === 'paused' ? 'bg-warning-200' : 'bg-surface-100 hover:bg-selection'}`}>
                      <td className={`${cell} tabular whitespace-nowrap pl-2`}>
                        <div className="flex items-start gap-1.5">
                          <button
                            type="button"
                            onClick={() => setOpenId(open ? null : entry.id)}
                            aria-expanded={open}
                            aria-label={open ? 'Hide details' : 'Show details'}
                            className="focus-ring rounded p-0.5 text-foreground-muted hover:text-foreground cursor-pointer"
                          >
                            <Icon name="chevron" className={`h-3.5 w-3.5 ${open ? 'rotate-90' : ''}`} />
                          </button>
                          <div>
                            {readable(addedAt(entry))}
                            <div className="text-xs text-foreground-lighter">
                              {new Date(addedAt(entry)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}
                            </div>
                          </div>
                        </div>
                      </td>
                      {groups.byAccount && (
                        <td className={cell}>
                          <div className="max-w-32 truncate font-semibold" title={userNameOf(entry)}>
                            {userNameOf(entry) || 'No user'}
                          </div>
                        </td>
                      )}
                      {groups.location.map((field) => (
                        <td key={field} className={`${cell} whitespace-nowrap`}>
                          {entry.data[field] || <span className="text-foreground-muted">Not set</span>}
                        </td>
                      ))}
                      <td className={`${cell} w-full min-w-56 max-w-56`}>
                        <div className="line-clamp-3 wrap-anywhere" title={entry.data[main]}>
                          {entry.data[main] || <span className="text-foreground-muted">Not set</span>}
                        </div>
                        <div className="mt-0.5 wrap-anywhere text-xs text-foreground-lighter">
                          {rest.map((field) => (
                            <span key={field} className="mr-3" title={`${label(field)}: ${entry.data[field]}`}>
                              {label(field)}: {entry.data[field]}
                            </span>
                          ))}
                        </div>
                        {entry.application && (
                          <div className="tabular text-xs text-foreground-light">
                            {entry.application.applicationNo
                              ? `Application ${entry.application.applicationNo}`
                              : 'Application filed, number not known'}
                          </div>
                        )}
                      </td>
                      {yearFields.length > 0 && (
                        <td className={`${cell} tabular whitespace-nowrap`}>{years.join('–')}</td>
                      )}
                      {groups.read.length > 0 && (
                        <td className={`${cell} tabular whitespace-nowrap text-right font-semibold`}>
                          {summary.amount && `₹${summary.amount.value}`}
                        </td>
                      )}
                      <td className={`${cell} sticky right-0 border-l bg-inherit`}>
                        <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                        {entry.status === 'failed' && entry.error_message ? (
                          <span
                            data-no-toggle
                            tabIndex={0}
                            title={entry.error_message.replace('Check needed: ', '')}
                            className="focus-ring cursor-help rounded-full"
                          >
                            <StatusPill status={status} />
                          </span>
                        ) : (
                          <span data-no-toggle className="cursor-default">
                            <StatusPill status={paid ? 'paid' : status} />
                          </span>
                        )}
                        <div className="flex gap-1 empty:hidden">
                          {active ? (
                            <>
                              <Button size="tiny" variant="ghost" onClick={() => stopRun(entry)}>
                                Stop
                              </Button>
                              <Button size="tiny" variant={status === 'paused' ? 'warning' : 'primary'} onClick={onShowRun}>
                                View run
                              </Button>
                            </>
                          ) : status === 'running' || status === 'paused' ? (
                            <Button size="tiny" onClick={() => stopRun(entry)}>
                              Stop
                            </Button>
                          ) : paid ? (
                            <Button
                              size="tiny"
                              variant="primary"
                              disabled={activeEntryId !== null || !entry.application.applicationNo}
                              title={
                                !entry.application.applicationNo
                                  ? 'Enter the Application No first'
                                  : activeEntryId !== null
                                    ? 'Another run is in progress'
                                    : undefined
                              }
                              onClick={() => getReport(entry)}
                            >
                              Get report
                            </Button>
                          ) : status === 'incomplete' ? (
                            <Button size="tiny" onClick={() => openForm(entry)}>
                              Add details
                            </Button>
                          ) : (
                            <Button
                              size="tiny"
                              variant={status === 'done' ? 'default' : 'primary'}
                              disabled={activeEntryId !== null}
                              title={activeEntryId !== null ? 'Another run is in progress' : undefined}
                              onClick={() => startRun(entry)}
                            >
                              {status === 'done' ? 'Run again' : status === 'failed' ? 'Try again' : 'Start'}
                            </Button>
                          )}
                        </div>
                        </div>
                      </td>
                    </tr>

                    {open && (
                      <tr>
                        <td colSpan={headings.length} className="border-b border-border bg-surface-75 px-9 py-4">
                      {entry.status === 'failed' && entry.error_message && (
                        <p className="mb-3 text-destructive-600">{entry.error_message.replace('Check needed: ', '')}</p>
                      )}
                      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3">
                        {[...groups.location, ...groups.details, ...groups.read].map((f) => (
                          <div key={f}>
                            <dt className="text-xs text-foreground-lighter">{label(f)}</dt>
                            <dd className="wrap-break-word text-sm">{entry.data[f] || 'Not set'}</dd>
                          </div>
                        ))}
                        {entry.result && (
                          <div>
                            <dt className="text-xs text-foreground-lighter">Result</dt>
                            <dd className="wrap-break-word text-sm">{entry.result}</dd>
                          </div>
                        )}
                      </dl>
                      {missing.length > 0 && (
                        <p className="mt-3 text-[13px] text-warning-600">Still needed: {missing.join(', ')}</p>
                      )}
                      <Application
                        key={entry.application?.applicationNo || 'none'}
                        entry={entry}
                        locked={active}
                        onChange={(next) => setEntries((prev) => prev.map((e) => (e.id === next.id ? next : e)))}
                      />
                      <div className="mt-4 flex gap-1.5">
                        <Button disabled={active} onClick={() => openForm(entry)}>
                          Edit
                        </Button>
                        <Button onClick={() => openForm(null, entry)}>Duplicate</Button>
                        <Button variant="destructive" disabled={active} onClick={() => deleteRow(entry)}>
                          Delete
                        </Button>
                      </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          </div>

          <div className="tabular mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-foreground-light">
            <span>
              {matching.length === 0
                ? 'No searches'
                : `Showing ${(current * pageSize + 1).toLocaleString('en-IN')}–${(current * pageSize + shown.length).toLocaleString('en-IN')} of ${matching.length.toLocaleString('en-IN')}`}
              {elsewhere > 0 && needle && shown.length > 0 && (
                <Button variant="ghost" size="tiny" className="ml-2" onClick={() => pickDate('')}>
                  {elsewhere} more on other dates
                </Button>
              )}
            </span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5">
                Rows per page
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(0);
                  }}
                  className={`${inputClass} !w-20 !py-1`}
                >
                  {[25, 50, 100].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <Button disabled={current === 0} onClick={() => setPage(current - 1)}>
                Previous
              </Button>
              <span>
                Page {current + 1} of {pages}
              </span>
              <Button disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
