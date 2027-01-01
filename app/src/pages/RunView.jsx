import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';
import StatusPill from '../components/StatusPill';
import BrowserViewSlot from '../components/BrowserViewSlot';
import Icon from '../components/Icon';
import Suggestions from '../components/Suggestions';
import { useFeedback } from '../lib/feedback';
import { describeStep, fieldGroups, label, rowSummary, stages } from '../lib/rows';

// The view is derived from the run's events, so replayed and live events are
// handled the same way.
function applyEvent(state, payload) {
  const addLog = (line) => [...state.log, line];

  switch (payload.event) {
    case 'status':
      return {
        ...state,
        runStatus: payload.status,
        manualPause: payload.status === 'paused' ? state.manualPause : null,
        log: payload.status === 'stopped' ? addLog('Stopped by user') : state.log,
      };
    case 'step':
      return {
        ...state,
        runStatus: 'running',
        manualPause: null,
        activeStepIndex: payload.index,
        log: addLog(`Step ${payload.index + 1}/${payload.total}: ${payload.step.type}`),
      };
    case 'manualPause':
      return {
        ...state,
        runStatus: 'paused',
        manualPause: { label: payload.label, payment: payload.payment, review: payload.review },
        log: addLog(`Paused: ${payload.label}`),
      };
    case 'manualSelect':
      return {
        ...state,
        runStatus: 'paused',
        manualPause: { label: payload.label },
        log: addLog(`Paused: select a value for "${payload.field}"`),
      };
    case 'dataUpdate':
      return {
        ...state,
        data: { ...state.data, [payload.field]: payload.value },
        log: addLog(`Saved "${payload.field}" = ${payload.value}`),
      };
    case 'results':
      return {
        ...state,
        results: { rows: payload.rows, total: payload.total },
        log: addLog(`Read ${payload.rows.length} documents`),
      };
    case 'application':
      return { ...state, application: payload.application };
    case 'syncProgress':
      return { ...state, log: addLog(payload.message) };
    case 'extract':
      return { ...state, log: addLog(`Extracted value: ${payload.value}`) };
    case 'done':
      return {
        ...state,
        runStatus: 'done',
        result: payload.result,
        log: addLog(`Done. Result: ${payload.result || '(none)'}`),
      };
    case 'error':
      return {
        ...state,
        runStatus: 'failed',
        manualPause: null,
        failedMessage: payload.message,
        log: addLog(`Error: ${payload.message}`),
      };
    default:
      return state;
  }
}

const ENDED = ['done', 'failed', 'stopped'];

export default function RunView({ flow, syncField, report, entry, runId, visible, onBack, onSynced, onEnd, onRowStatusUpdate, onStartReport }) {
  const [events, setEvents] = useState([]);
  const logRef = useRef(null);
  const { toast } = useFeedback();

  useEffect(() => {
    // Keyed by sequence number: the replay and the live stream may overlap.
    const merge = (incoming) =>
      setEvents((prev) => {
        const bySeq = new Map(prev.map((e) => [e.seq, e]));
        incoming.forEach((e) => bySeq.set(e.seq, e));
        return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
      });

    const unsubscribe = api.run.onEvent((payload) => {
      if (payload.runId === runId) merge([payload]);
    });
    // Catch up on anything sent before this view was listening.
    api.run.get().then((run) => {
      if (run?.runId === runId) merge(run.events);
    });
    return unsubscribe;
  }, [runId]);

  const { runStatus, activeStepIndex, failedMessage, log, manualPause, data, result, application, results } = useMemo(
    () =>
      events.reduce(applyEvent, {
        runStatus: 'running',
        activeStepIndex: -1,
        failedMessage: null,
        log: [],
        manualPause: null,
        data: entry.data || {},
        application: entry.application,
        result: undefined,
      }),
    [events, entry.data, entry.application]
  );

  // Keep the table row in step with the run, even while this view is hidden.
  useEffect(() => {
    if (!events.length) return;
    // A list sync only borrows the row's login, so the row's status stays as it is.
    if (report) {
      onRowStatusUpdate(entry.id, runStatus, runStatus === 'failed' ? { error_message: failedMessage } : undefined, true);
    } else onRowStatusUpdate(
      entry.id,
      syncField ? undefined : runStatus,
      syncField
        ? { data }
        : {
            data,
            application,
            ...(runStatus === 'done' ? { result } : {}),
            ...(runStatus === 'failed' ? { error_message: failedMessage } : {}),
          }
    );
    if (ENDED.includes(runStatus)) onEnd();
  }, [events.length, runStatus, data, result, application, failedMessage, syncField, report, entry.id, onRowStatusUpdate, onEnd]);

  // A finished sync has nothing more to show: go back to the lists.
  const synced = !!syncField && runStatus === 'done';
  useEffect(() => {
    if (synced) onSynced();
    // Only when it finishes, so reopening the view does not close it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synced]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log, visible]);

  function resume(answer) {
    return api.run.resume(entry.id, answer);
  }

  // Saved on the search as they are ticked; the row is told without touching its status.
  async function keepDocuments(documents) {
    const saved = await api.entries.setDocuments(entry.id, documents);
    if (!saved.error) onRowStatusUpdate(entry.id, undefined, { application: saved.application });
  }

  // After paying, the website is often already on the page listing the documents.
  async function findHere() {
    const started = await api.run.report(entry.id, { onPage: true });
    if (started.error) return toast(started.error, 'error');
    onStartReport(started.flow, { ...entry, data, application }, started.runId);
  }

  const searchText = entry.data[flow.field_list.find((f) => /search.?text/i.test(f))] || '';
  const ended = ENDED.includes(runStatus);
  const groups = fieldGroups(flow);
  const summary = syncField ? null : rowSummary(flow, { ...entry, data });
  const phases = stages(flow);
  const stateOf = (phase) =>
    runStatus === 'done' || activeStepIndex > phase.to ? 'done' : activeStepIndex >= phase.from ? 'active' : 'pending';
  const readValues = groups.read.filter((f) => data[f]);
  const shownValues = [...groups.location, ...groups.details].filter((f) => data[f]);
  // A sync stops partway through the form, so the stages of a full run do not apply.
  const stepText = flow.steps[activeStepIndex] ? describeStep(flow.steps[activeStepIndex]) : 'Starting';

  return (
    <div className={`flex-1 overflow-hidden ${visible ? 'flex' : 'hidden'}`}>
      <aside className="flex w-96 shrink-0 flex-col overflow-hidden border-r border-border bg-surface-100">
        <div className="border-b border-border px-5 pb-4 pt-3">
          <button
            type="button"
            onClick={onBack}
            className="focus-ring -ml-1 mb-3 flex items-center gap-1 rounded text-[13px] text-foreground-lighter hover:text-foreground cursor-pointer"
          >
            <Icon name="back" />
            {syncField ? 'Back to lists' : 'Back to searches'}
          </button>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-semibold leading-tight">
                {syncField ? `Updating the ${label(syncField)} list` : summary.title}
              </h2>
              <p className="truncate text-[13px] text-foreground-lighter">{summary?.subtitle || flow.name}</p>
            </div>
            <StatusPill status={runStatus} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div aria-live="assertive">
            {manualPause && (
              <div className={`rounded-lg border border-warning-400 bg-warning-200 ${manualPause.review ? 'mb-4 p-3' : 'mb-5 p-4'}`}>
                <p className={`font-semibold text-warning-600 ${manualPause.review ? 'text-sm' : 'text-xl'}`}>Your turn</p>
                <p className={`mt-1 text-foreground ${manualPause.review ? 'text-[13px]' : 'text-[15px]'}`}>{manualPause.label}</p>
                {manualPause.review ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button onClick={() => api.report.show(entry.id, 'save')}>Go to the Save button</Button>
                    <Button variant="warning" onClick={() => resume()}>
                      I have saved and printed
                    </Button>
                  </div>
                ) : manualPause.payment ? (
                  <div className="mt-3 flex flex-col gap-2">
                    <Button variant="success" size="large" className="w-full" onClick={() => resume('paid')}>
                      Payment successful
                    </Button>
                    <Button variant="destructive" size="large" className="w-full" onClick={() => resume('failed')}>
                      Payment failed
                    </Button>
                  </div>
                ) : (
                  <>
                    <p className="mt-2 text-[13px] text-foreground-light">Do it on the website, then come back here.</p>
                    <Button variant="warning" size="large" className="mt-3 w-full" onClick={() => resume()}>
                      Continue the run
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {results && (
            <Suggestions
              {...results}
              searchText={searchText}
              saved={entry.application?.documents}
              onKeep={keepDocuments}
              onShow={(target) => api.report.show(entry.id, target)}
            />
          )}

          {runStatus === 'running' && (
            <p className="mb-5 rounded-lg bg-brand-200 px-4 py-3 text-sm text-brand-link">{stepText}…</p>
          )}
          {runStatus === 'failed' && (
            <div className="mb-5 rounded-lg border border-destructive-400 bg-destructive-200 p-4 text-sm text-destructive-600">
              <p className="font-semibold">
                {failedMessage.startsWith('Check needed') ? 'Stopped: please check this' : `Stopped at: ${stepText.toLowerCase()}`}
              </p>
              <p className="mt-1 wrap-break-word">{failedMessage.replace('Check needed: ', '')}</p>
              <p className="mt-2 text-foreground-light">
                {report
                  ? 'Your payment is still recorded. Go back and press Get report to try again.'
                  : application
                  ? 'Trying again continues the same application. A second one is not filed.'
                  : 'Go back and press Try again on this search.'}
              </p>
            </div>
          )}
          {runStatus === 'done' && (
            <div className="mb-5 rounded-lg bg-success-200 px-4 py-3 text-success-600">
              {report ? (
                <>
                  <p className="font-semibold">Finished</p>
                  <p className="mt-1 text-sm">The website stays open if you still need to print.</p>
                </>
              ) : application?.payment === 'paid' ? (
                <>
                  <p className="text-xl font-semibold">Payment successful</p>
                  <p className="mt-1 text-sm">
                    This search is complete
                    {application.applicationNo && `. Application No ${application.applicationNo}`}.
                  </p>
                  <p className="mt-3 text-sm text-foreground">
                    When the website shows the page with <strong>Search Property</strong>, press this.
                  </p>
                  <Button variant="primary" size="large" className="mt-2 w-full" onClick={findHere}>
                    Find documents
                  </Button>
                </>
              ) : (
                <>
                  <p className="font-semibold">Finished</p>
                  {result && <p className="mt-1 text-sm">{result}</p>}
                </>
              )}
            </div>
          )}

          {application && (
            <p className="mb-5 flex justify-between gap-3 text-sm">
              <span className="text-foreground-light">Application No</span>
              <span className="tabular font-semibold">{application.applicationNo || 'Filed, number not known yet'}</span>
            </p>
          )}

          {readValues.length > 0 && !report && (
            <dl className="mb-5 rounded-lg border border-border px-4 py-2">
              {readValues.map((f) => (
                <div key={f} className="flex justify-between gap-3 py-1 text-sm">
                  <dt className="text-foreground-light">{label(f)}</dt>
                  <dd className="tabular font-semibold">₹{data[f]}</dd>
                </div>
              ))}
            </dl>
          )}

          {!syncField && !results && (
            <ol className="mb-5" aria-label="Progress">
              {phases.map((phase, i) => {
                const state = stateOf(phase);
                return (
                  <li key={phase.name} className="relative flex items-center gap-3 pb-4 last:pb-0">
                    {i < phases.length - 1 && (
                      <span className={`absolute left-[11px] top-6 h-4 w-px ${state === 'done' ? 'bg-brand-500' : 'bg-border-strong'}`} />
                    )}
                    <span
                      className={`tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        state === 'done'
                          ? 'bg-brand-500 text-on-brand'
                          : state === 'active'
                            ? 'border-2 border-brand-500 text-brand-link'
                            : 'border border-border-strong text-foreground-muted'
                      }`}
                    >
                      {state === 'done' ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span className={state === 'active' ? 'text-sm font-semibold' : 'text-sm text-foreground-lighter'}>
                      {phase.name}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {shownValues.length > 0 && !syncField && !report && (
            <details className="border-t border-border py-3" open={!!manualPause}>
              <summary className="focus-ring cursor-pointer text-sm font-semibold">What is being filled in</summary>
              <dl className="mt-2">
                {shownValues.map((f) => (
                  <div key={f} className="flex justify-between gap-4 py-1 text-[13px]">
                    <dt className="shrink-0 text-foreground-lighter">{label(f)}</dt>
                    <dd className="min-w-0 wrap-break-word text-right">{data[f]}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}

          <details className="border-t border-border py-3">
            <summary className="focus-ring cursor-pointer text-sm font-semibold">Technical details</summary>
            <ol className="mt-2 space-y-0.5 text-xs">
              {flow.steps.map((step, i) => (
                <li
                  key={i}
                  className={
                    i === activeStepIndex && !ended
                      ? 'font-semibold text-foreground'
                      : i < activeStepIndex || runStatus === 'done'
                        ? 'text-foreground-light'
                        : 'text-foreground-muted'
                  }
                >
                  {i + 1}. {describeStep(step)}
                </li>
              ))}
            </ol>
            <ul ref={logRef} className="mt-3 max-h-40 overflow-y-auto rounded-md bg-surface-200 p-2 font-mono text-[11px]">
              {log.map((line, i) => (
                <li key={i} className="wrap-break-word py-0.5">
                  {line}
                </li>
              ))}
            </ul>
          </details>
        </div>
      </aside>
      {/* Unmounting the slot hides the native view, which would otherwise cover the table. */}
      {visible && <BrowserViewSlot />}
    </div>
  );
}
