import { useCallback, useEffect, useRef, useState } from 'react';
import api from './lib/api';
import TabsNav from './components/TabsNav';
import DataTablePage from './pages/DataTablePage';
import FlowBuilderPage from './pages/FlowBuilderPage';
import ReferenceDataPage from './pages/ReferenceDataPage';
import RunView from './pages/RunView';

export default function App() {
  const [flows, setFlows] = useState([]);
  const [currentFlowId, setCurrentFlowId] = useState(null);
  const [activeTab, setActiveTab] = useState('data');
  const [runTarget, setRunTarget] = useState(null); // { flow, entry } | null

  const rowStatusUpdaterRef = useRef(null);

  useEffect(() => {
    api.flows.list().then((list) => {
      setFlows(list);
      if (list.length) setCurrentFlowId(list[0].id);
    });
  }, []);

  const currentFlow = flows.find((f) => f.id === currentFlowId) || null;

  const registerRowStatusUpdater = useCallback((fn) => {
    rowStatusUpdaterRef.current = fn;
  }, []);

  const handleRowStatusUpdate = useCallback((entryId, status, extra) => {
    rowStatusUpdaterRef.current?.(entryId, status, extra);
  }, []);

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
    if (runTarget) setRunTarget(null);
    setActiveTab(tab);
  }

  function handleStartRun(flow, entry) {
    setRunTarget({ flow, entry });
  }

  return (
    <div className="flex h-screen flex-col">
      <TabsNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        flows={flows}
        currentFlowId={currentFlowId}
        onFlowChange={setCurrentFlowId}
      />

      <main className="relative flex flex-1 overflow-hidden">
        <div className={`flex-1 overflow-hidden ${runTarget ? 'hidden' : 'flex'}`}>
          <section className={`flex-1 overflow-auto p-4 ${activeTab === 'data' ? 'block' : 'hidden'}`}>
            <DataTablePage
              flow={currentFlow}
              onStartRun={handleStartRun}
              registerRowStatusUpdater={registerRowStatusUpdater}
            />
          </section>
          <section className={`flex-1 overflow-auto p-4 ${activeTab === 'builder' ? 'block' : 'hidden'}`}>
            <FlowBuilderPage flows={flows} onFlowsChanged={handleFlowsChanged} />
          </section>
          <section className={`flex-1 overflow-auto p-4 ${activeTab === 'reference' ? 'block' : 'hidden'}`}>
            <ReferenceDataPage flows={flows} />
          </section>
        </div>

        {runTarget && (
          <RunView
            flow={runTarget.flow}
            entry={runTarget.entry}
            onBack={() => setRunTarget(null)}
            onRowStatusUpdate={handleRowStatusUpdate}
          />
        )}
      </main>
    </div>
  );
}
