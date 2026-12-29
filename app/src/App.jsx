import { useCallback, useEffect, useRef, useState } from 'react';
import api from './lib/api';
import Button from './components/Button';
import Sidebar from './components/Sidebar';
import { useFeedback } from './lib/feedback';
import DataTablePage from './pages/DataTablePage';
import FlowBuilderPage from './pages/FlowBuilderPage';
import ReferenceDataPage from './pages/ReferenceDataPage';
import RunView from './pages/RunView';
import SheetPage from './pages/SheetPage';
import UsersPage from './pages/UsersPage';

export default function App() {
  const [flows, setFlows] = useState([]);
  const [currentFlowId, setCurrentFlowId] = useState(null);
  const [activeTab, setActiveTab] = useState('data');
  // The run view stays mounted while hidden, so a paused run can be reopened.
  const [runTarget, setRunTarget] = useState(null); // { flow, entry, runId } | null
  const [runVisible, setRunVisible] = useState(false);
  const [runActive, setRunActive] = useState(false);

  const [accounts, setAccounts] = useState([]);
  const rowStatusUpdaterRef = useRef(null);
  const [runStatus, setRunStatus] = useState(null);
  const { toast } = useFeedback();

  // 'loading' | 'ready' | 'offline' (the backend did not answer)
  const [connection, setConnection] = useState('loading');

  // Asks again until the backend answers, so a restart is picked up by itself.
  useEffect(() => {
    let timer;
    const load = () =>
      Promise.all([api.flows.list(), api.accounts.list()]).then(
        ([list, savedAccounts]) => {
          setFlows(list);
          setAccounts(savedAccounts);
          if (list.length) setCurrentFlowId(list[0].id);
          setConnection('ready');
        },
        () => {
          setConnection('offline');
          timer = setTimeout(load, 2000);
        }
      );
    load();
    return () => clearTimeout(timer);
  }, []);

  const reloadAccounts = useCallback(async () => setAccounts(await api.accounts.list()), []);

  // Reattach to a run that is still going after the UI was reloaded.
  useEffect(() => {
    if (connection !== 'ready') return;
    api.run.get().then((run) => {
      if (!run?.active) return;
      setRunTarget({ flow: run.flow, entry: run.entry, runId: run.runId, syncField: run.syncField, report: run.report });
      setRunActive(true);
      setRunVisible(true);
    });
  }, [connection]);

  const currentFlow = flows.find((f) => f.id === currentFlowId) || null;

  const registerRowStatusUpdater = useCallback((fn) => {
    rowStatusUpdaterRef.current = fn;
  }, []);

  // keepRow: a report run shows its own progress and leaves the row as it is.
  const handleRowStatusUpdate = useCallback((entryId, status, extra, keepRow) => {
    if (!keepRow) rowStatusUpdaterRef.current?.(entryId, status, extra);
    if (status) setRunStatus(status);
    // A red flag is shown wherever the person happens to be.
    if (extra?.error_message?.startsWith('Check needed')) toast(extra.error_message, 'error');
  }, [toast]);

  async function reloadFlows() {
    setFlows(await api.flows.list());
  }

  async function handleSync(field, parents) {
    const result = await api.run.sync(currentFlow.id, field, parents);
    if (result.error) {
      toast(result.error, 'error');
      return;
    }
    const entry = { id: 0, data: { ...currentFlow.sync_account, ...parents } };
    handleStartRun(currentFlow, entry, result.runId, field);
  }

  async function handleFlowsChanged(savedFlow) {
    const list = await api.flows.list();
    setFlows(list);
    if (savedFlow) {
      setCurrentFlowId(savedFlow.id);
    } else if (currentFlowId && !list.find((f) => f.id === currentFlowId)) {
      setCurrentFlowId(list[0]?.id ?? null);
    }
    setActiveTab('data');
  }

  function handleTabChange(tab) {
    setRunVisible(false);
    setActiveTab(tab);
  }

  function handleStartRun(flow, entry, runId, syncField, report) {
    setRunTarget({ flow, entry, runId, syncField, report });
    setRunActive(true);
    setRunStatus('running');
    setRunVisible(true);
  }

  const handleRunEnd = useCallback(() => setRunActive(false), []);

  if (connection !== 'ready') {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-1 p-6 text-center">
        {connection === 'offline' && (
          <>
            <p className="text-lg font-semibold">The app engine is not running</p>
            <p className="max-w-[48ch] text-sm text-foreground-lighter">
              Your searches are safe. Start it with "npm run dev:backend", and this page will connect by itself.
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-screen">
      <Sidebar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        flows={flows}
        currentFlowId={currentFlowId}
        onFlowChange={setCurrentFlowId}
        needsYou={runActive && runStatus === 'paused'}
        compact={runVisible}
      />

      <main className="relative my-2 mr-2 flex flex-1 overflow-hidden rounded-xl border border-border bg-surface-100 shadow-xs">
        <div className={`flex-1 overflow-hidden ${runVisible ? 'hidden' : 'flex'}`}>
          <section className={`flex-1 overflow-auto px-7 py-5 ${activeTab === 'data' ? 'block' : 'hidden'}`}>
            <DataTablePage
              flow={currentFlow}
              accounts={accounts}
              onStartRun={handleStartRun}
              activeEntryId={runActive ? runTarget.entry.id : null}
              onShowRun={() => setRunVisible(true)}
              onRunEnd={handleRunEnd}
              onGoTo={handleTabChange}
              registerRowStatusUpdater={registerRowStatusUpdater}
            />
          </section>
          <section className={`flex-1 overflow-auto px-7 py-5 ${activeTab === 'users' ? 'block' : 'hidden'}`}>
            <UsersPage accounts={accounts} onChanged={reloadAccounts} />
          </section>
          <section className={`flex-1 overflow-auto px-7 py-5 ${activeTab === 'sheet' ? 'block' : 'hidden'}`}>
            <SheetPage active={activeTab === 'sheet' && !runVisible} />
          </section>
          <section className={`flex-1 overflow-auto px-7 py-5 ${activeTab === 'builder' ? 'block' : 'hidden'}`}>
            <FlowBuilderPage flows={flows} onFlowsChanged={handleFlowsChanged} />
          </section>
          <section className={`flex-1 overflow-auto px-7 py-5 ${activeTab === 'reference' ? 'block' : 'hidden'}`}>
            {runActive && (
              <div className="mx-auto mb-3 max-w-5xl">
                <Button onClick={() => setRunVisible(true)}>Back to the run</Button>
              </div>
            )}
            <ReferenceDataPage
              flow={currentFlow}
              accounts={accounts}
              runActive={runActive}
              onSync={handleSync}
              onAccountSaved={reloadFlows}
            />
          </section>
        </div>

        {runTarget && (
          <RunView
            key={runTarget.runId}
            runId={runTarget.runId}
            flow={runTarget.flow}
            syncField={runTarget.syncField}
            report={runTarget.report}
            entry={runTarget.entry}
            visible={runVisible}
            onBack={() => setRunVisible(false)}
            onSynced={() => setRunVisible(false)}
            onEnd={handleRunEnd}
            onRowStatusUpdate={handleRowStatusUpdate}
          />
        )}
      </main>
    </div>
  );
}
