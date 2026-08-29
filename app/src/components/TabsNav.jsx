export default function TabsNav({ activeTab, onTabChange, flows, currentFlowId, onFlowChange }) {
  return (
    <nav className="flex items-center gap-2 bg-surface-100 border-b border-border px-4 py-2.5">
      {[
        { key: 'data', label: 'Data Table' },
        { key: 'builder', label: 'Flow Builder' },
        { key: 'reference', label: 'Reference Data' },
      ].map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onTabChange(tab.key)}
          className={`focus-ring rounded-md px-3.5 py-1.5 text-sm cursor-pointer ${
            activeTab === tab.key
              ? 'bg-surface-300 text-foreground'
              : 'text-foreground-light hover:text-foreground'
          }`}
        >
          {tab.label}
        </button>
      ))}
      <div className="ml-auto flex items-center gap-2 text-xs text-foreground-light">
        <label htmlFor="flowSelect">Flow:</label>
        <select
          id="flowSelect"
          value={currentFlowId ?? ''}
          onChange={(e) => onFlowChange(Number(e.target.value))}
          className="focus-ring rounded border border-border-control bg-control px-2 py-1 text-foreground"
        >
          {flows.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </div>
    </nav>
  );
}
