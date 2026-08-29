import { useEffect, useRef, useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';
import StatusPill from '../components/StatusPill';
import BrowserViewSlot from '../components/BrowserViewSlot';

function describeStep(step) {
  switch (step.type) {
    case 'goto':
      return `Go to ${step.url || '(flow target URL)'}`;
    case 'waitForSelector':
      return `Wait for ${step.selector}`;
    case 'waitForNavigation':
      return 'Wait for navigation';
    case 'click':
      return `Click ${step.selector}`;
    case 'fill':
      return `Fill "${step.field}" into ${step.selector}`;
    case 'select':
      return `Select "${step.field}" in ${step.selector}`;
    case 'delay':
      return `Delay ${step.ms || 2500}ms`;
    case 'manualPause':
      return `Manual pause: ${step.label || ''}`;
    case 'extract':
      return `Extract from ${step.selector}`;
    default:
      return step.type;
  }
}

function StepIcon({ state }) {
  if (state === 'done') {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-brand-500" fill="none">
        <circle cx="8" cy="8" r="7" className="fill-brand-200" />
        <path d="M5 8.2l2 2 4-4.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === 'active') {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-brand-500" fill="none">
        <circle cx="8" cy="8" r="7" className="fill-brand-200" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="8" cy="8" r="2.5" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-foreground-muted" fill="none">
      <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export default function RunView({ flow, entry, onBack, onRowStatusUpdate }) {
  const [runStatus, setRunStatus] = useState('running');
  const [activeStepIndex, setActiveStepIndex] = useState(-1);
  const [failedMessage, setFailedMessage] = useState(null);
  const [log, setLog] = useState([]);
  const [manualPause, setManualPause] = useState(null);
  const [entryData, setEntryData] = useState(entry.data || {});
  const logRef = useRef(null);

  const total = flow.steps.length;
  const currentNum = activeStepIndex >= 0 ? activeStepIndex + 1 : 0;
  const progressPct = total ? Math.round((Math.min(currentNum, total) / total) * 100) : 0;

  useEffect(() => {
    if (!api) return undefined;
    const unsubscribe = api.run.onEvent((payload) => {
      if (payload.entryId !== entry.id) return;

      switch (payload.event) {
        case 'status':
          setRunStatus(payload.status);
          if (payload.status === 'stopped') {
            setManualPause(null);
            setLog((prev) => [...prev, 'Stopped by user']);
          }
          onRowStatusUpdate(payload.entryId, payload.status);
          break;
        case 'step':
          setRunStatus('running');
          setLog((prev) => [...prev, `Step ${payload.index + 1}/${payload.total}: ${payload.step.type}`]);
          setManualPause(null);
          setActiveStepIndex(payload.index);
          break;
        case 'manualPause':
          setRunStatus('paused');
          setManualPause({ label: payload.label, entryId: payload.entryId });
          setLog((prev) => [...prev, `Paused: ${payload.label}`]);
          break;
        case 'manualSelect':
          setRunStatus('paused');
          setManualPause({ label: payload.label, entryId: payload.entryId });
          setLog((prev) => [...prev, `Paused: select a value for "${payload.field}"`]);
          break;
        case 'dataUpdate':
          setEntryData((prev) => {
            const next = { ...prev, [payload.field]: payload.value };
            onRowStatusUpdate(payload.entryId, undefined, { data: next });
            return next;
          });
          setLog((prev) => [...prev, `Saved "${payload.field}" = ${payload.value}`]);
          break;
        case 'extract':
          setLog((prev) => [...prev, `Extracted value: ${payload.value}`]);
          break;
        case 'done':
          setLog((prev) => [...prev, `Done. Result: ${payload.result || '(none)'}`]);
          setRunStatus('done');
          setActiveStepIndex(total - 1);
          onRowStatusUpdate(payload.entryId, 'done', { result: payload.result });
          break;
        case 'error':
          setLog((prev) => [...prev, `Error: ${payload.message}`]);
          setRunStatus('failed');
          setFailedMessage(payload.message);
          onRowStatusUpdate(payload.entryId, 'failed', { error_message: payload.message });
          break;
        default:
          break;
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.id, onRowStatusUpdate]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  async function resume() {
    setManualPause(null);
    await api.run.resume(entry.id);
  }

  return (
    <div className="flex flex-1 overflow-hidden">
      <aside className="flex w-90 shrink-0 flex-col overflow-hidden border-r border-border bg-surface-100 text-sm">
        <div className="overflow-y-auto p-4">
          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-base font-semibold leading-tight">{flow.name}</h3>
            <StatusPill status={runStatus} />
          </div>

          <a
            href={flow.target_url}
            title={flow.target_url}
            onClick={(e) => e.preventDefault()}
            className="mt-1.5 block truncate text-xs text-brand-link"
          >
            {flow.target_url}
          </a>

          <div className="mt-2 flex items-center gap-2">
            <span className="rounded bg-surface-300 px-1.5 py-0.5 font-mono text-[11px] text-foreground-light">
              Entry #{entry.id}
            </span>
          </div>

          {/* Field values */}
          {flow.field_list.length > 0 && (
            <div className="mt-3 space-y-1 border border-border-secondary bg-surface-200 p-2.5">
              {flow.field_list.map((field) => {
                const isSecret = /password|secret|pin\b/i.test(field);
                const value = entryData?.[field] || '';
                return (
                  <div key={field} className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="shrink-0 text-foreground-lighter">{field}</span>
                    <span className="min-w-0 truncate font-mono text-foreground" title={isSecret ? undefined : value}>
                      {value ? (isSecret ? '•'.repeat(Math.min(value.length, 10)) : value) : (
                        <span className="text-foreground-muted">—</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Progress */}
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs text-foreground-light">
              <span>
                {runStatus === 'failed'
                  ? `Failed at step ${currentNum || '?'} of ${total}`
                  : runStatus === 'done'
                    ? 'Completed'
                    : `Step ${currentNum} of ${total}`}
              </span>
              <span className="font-mono">{progressPct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-300">
              <div
                className={`h-full rounded-full transition-all ${
                  runStatus === 'failed' ? 'bg-destructive-500' : 'bg-brand-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {failedMessage && runStatus === 'failed' && (
            <div className="mt-3 rounded-md bg-destructive-200 p-3 text-xs text-destructive-500">
              {failedMessage}
            </div>
          )}

          {manualPause && (
            <div className="mt-3 rounded-md bg-warning-200 p-3">
              <div className="text-xs font-medium text-warning-600">Action needed</div>
              <div className="mt-0.5 text-warning-600">{manualPause.label}</div>
              <Button variant="warning" className="mt-2.5 w-full" onClick={resume}>
                Resume
              </Button>
            </div>
          )}

          {/* Step list */}
          <div className="mt-5 text-xs font-semibold uppercase tracking-wide text-foreground-lighter">Steps</div>
          <ol className="mt-1.5 list-none space-y-0.5 p-0">
            {flow.steps.map((s, i) => {
              const state = i < activeStepIndex || runStatus === 'done' ? 'done' : i === activeStepIndex ? 'active' : 'pending';
              return (
                <li
                  key={i}
                  className={`flex items-start gap-2 rounded px-2 py-1.5 text-xs ${
                    state === 'active' ? 'bg-surface-300 font-medium text-foreground' : 'text-foreground-lighter'
                  }`}
                >
                  <span className="mt-0.5">
                    <StepIcon state={state} />
                  </span>
                  <span className="min-w-0 wrap-break-word">{describeStep(s)}</span>
                </li>
              );
            })}
          </ol>

          {/* Activity log */}
          <div className="mt-5 text-xs font-semibold uppercase tracking-wide text-foreground-lighter">
            Activity Log
          </div>
          <ul
            ref={logRef}
            className="mt-1.5 max-h-40 list-none space-y-0 overflow-y-auto rounded-md border border-border-secondary bg-surface-200 p-0 font-mono text-[11px]"
          >
            {log.length === 0 && <li className="px-2.5 py-2 text-foreground-muted">Waiting for events…</li>}
            {log.map((line, i) => (
              <li key={i} className="border-b border-border-secondary px-2.5 py-1.5 last:border-b-0">
                {line}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-auto border-t border-border p-4">
          <Button className="w-full" onClick={onBack}>
            Back to Table
          </Button>
        </div>
      </aside>
      <BrowserViewSlot />
    </div>
  );
}
