import { useEffect, useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';
import StatusPill from '../components/StatusPill';
import Modal from '../components/Modal';

function emptyData(fieldList) {
  const data = {};
  fieldList.forEach((f) => (data[f] = ''));
  return data;
}

// Maps field -> { parentField } for every field driven by a `select` step,
// so the Add Row modal can render it as a hierarchy-backed cascading picker.
function getHierarchyInfo(flow) {
  const info = {};
  flow.steps.forEach((s) => {
    if (s.type === 'select' && s.field) {
      info[s.field] = { parentField: s.parentField || null, matchBy: s.matchBy === 'value' ? 'value' : 'text' };
    }
  });
  return info;
}

export default function DataTablePage({ flow, onStartRun, registerRowStatusUpdater }) {
  const [entries, setEntries] = useState([]);
  const [newRowOpen, setNewRowOpen] = useState(false);
  const [newRowData, setNewRowData] = useState({});
  const [nodeSelections, setNodeSelections] = useState({});
  const [levelOptions, setLevelOptions] = useState({});
  const [runtimeFields, setRuntimeFields] = useState({});

  useEffect(() => {
    let cancelled = false;
    if (!flow) {
      setEntries([]);
      return;
    }
    api.entries.list(flow.id).then((list) => {
      if (!cancelled) setEntries(list);
    });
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
    return <p className="text-foreground-light text-sm">No flow selected. Create one in the Flow Builder tab.</p>;
  }

  async function openAddRow() {
    setNewRowData(emptyData(flow.field_list));
    setNodeSelections({});
    setRuntimeFields({});
    setNewRowOpen(true);

    const info = getHierarchyInfo(flow);
    const rootFields = Object.keys(info).filter((f) => !info[f].parentField);
    const entries = await Promise.all(rootFields.map(async (f) => [f, await api.hierarchy.list(f, null)]));
    setLevelOptions(Object.fromEntries(entries));
  }

  function collectDescendantFields(info, field) {
    const result = [];
    Object.keys(info).forEach((f) => {
      if (info[f].parentField === field) {
        result.push(f);
        result.push(...collectDescendantFields(info, f));
      }
    });
    return result;
  }

  async function selectHierarchyValue(field, node) {
    const info = getHierarchyInfo(flow);
    const descendants = collectDescendantFields(info, field);
    const storedValue = info[field].matchBy === 'value' ? node.option_value ?? node.value : node.value;

    setNewRowData((prev) => {
      const next = { ...prev, [field]: storedValue };
      descendants.forEach((f) => (next[f] = ''));
      return next;
    });
    setNodeSelections((prev) => {
      const next = { ...prev, [field]: node.id };
      descendants.forEach((f) => delete next[f]);
      return next;
    });
    setLevelOptions((prev) => {
      const next = { ...prev };
      descendants.forEach((f) => delete next[f]);
      return next;
    });

    const directChildren = Object.keys(info).filter((f) => info[f].parentField === field);
    const childEntries = await Promise.all(
      directChildren.map(async (f) => [f, await api.hierarchy.list(f, node.id)])
    );
    setLevelOptions((prev) => ({ ...prev, ...Object.fromEntries(childEntries) }));
  }

  function setFreeTextValue(field, value) {
    setNewRowData((prev) => ({ ...prev, [field]: value }));
    setNodeSelections((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function toggleRuntimeField(field) {
    setRuntimeFields((prev) => ({ ...prev, [field]: !prev[field] }));
    setNewRowData((prev) => ({ ...prev, [field]: '' }));
    setNodeSelections((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function confirmAddRow() {
    const entry = await api.entries.create(flow.id, newRowData);
    setEntries((prev) => [...prev, entry]);
    setNewRowOpen(false);
  }

  async function saveCell(entry, field, value) {
    const trimmed = value.trim();
    const nextData = { ...entry.data, [field]: trimmed };
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, data: nextData } : e)));
    await api.entries.updateData(entry.id, nextData);
  }

  async function deleteRow(entry) {
    if (!confirm('Delete this row?')) return;
    await api.entries.delete(entry.id);
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
  }

  async function startRun(entry) {
    onStartRun(flow, entry);
    const result = await api.run.start(entry.id);
    if (result && result.error) {
      alert(result.error);
      return;
    }
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, status: 'running' } : e)));
  }

  async function stopRun(entry) {
    await api.run.stop(entry.id);
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, status: 'stopped' } : e)));
  }

  return (
    <div>
      <div className="mb-3 flex gap-2">
        <Button variant="primary" onClick={openAddRow}>
          + Add Row
        </Button>
      </div>

      {newRowOpen && (
        <Modal
          title="Add Row"
          onClose={() => setNewRowOpen(false)}
          footer={
            <>
              <Button onClick={() => setNewRowOpen(false)}>Cancel</Button>
              <Button variant="primary" onClick={confirmAddRow}>
                Save
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {(() => {
              const hierarchyInfo = getHierarchyInfo(flow);
              const inputClass =
                'focus-ring w-full rounded border border-border-control bg-control px-2 py-1.5 text-sm text-foreground disabled:opacity-50';

              return flow.field_list.map((field) => {
                const info = hierarchyInfo[field];
                if (!info) {
                  return (
                    <div key={field}>
                      <label className="mb-1 block text-xs font-semibold text-foreground-light">{field}</label>
                      <input
                        className={inputClass}
                        value={newRowData[field] || ''}
                        onChange={(e) => setFreeTextValue(field, e.target.value)}
                        autoFocus={field === flow.field_list[0]}
                      />
                    </div>
                  );
                }

                const isRuntime = !!runtimeFields[field];
                const parentField = info.parentField;
                const parentUnresolved = parentField && !nodeSelections[parentField];
                const options = levelOptions[field] || [];

                return (
                  <div key={field}>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="block text-xs font-semibold text-foreground-light">{field}</label>
                      <label className="flex items-center gap-1 text-[11px] text-foreground-lighter cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isRuntime}
                          onChange={() => toggleRuntimeField(field)}
                        />
                        Select at runtime
                      </label>
                    </div>

                    {isRuntime ? (
                      <input
                        disabled
                        className={inputClass}
                        placeholder="Will pause during the run so you can pick it live"
                      />
                    ) : parentUnresolved || options.length === 0 ? (
                      <input
                        className={inputClass}
                        placeholder={
                          parentUnresolved
                            ? `Choose "${parentField}" first, or type a value`
                            : 'No saved values yet — type one'
                        }
                        value={newRowData[field] || ''}
                        onChange={(e) => setFreeTextValue(field, e.target.value)}
                      />
                    ) : (
                      <select
                        className={inputClass}
                        value={nodeSelections[field] || ''}
                        onChange={(e) => {
                          const node = options.find((o) => String(o.id) === e.target.value);
                          if (node) selectHierarchyValue(field, node);
                        }}
                      >
                        <option value="">— choose —</option>
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.value}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              });
            })()}
            {flow.field_list.length === 0 && (
              <p className="text-sm text-foreground-light">
                This flow has no fields defined. Add fields in the Flow Builder tab.
              </p>
            )}
          </div>
        </Modal>
      )}
      <div className="overflow-auto rounded-md border border-border">
        <table className="w-full border-collapse bg-surface-100 text-sm">
          <thead>
            <tr>
              {flow.field_list.map((f) => (
                <th key={f} className="border-b border-border bg-surface-200 px-3 py-1.5 text-left font-medium">
                  {f}
                </th>
              ))}
              <th className="border-b border-border bg-surface-200 px-3 py-1.5 text-left font-medium">Result</th>
              <th className="border-b border-border bg-surface-200 px-3 py-1.5 text-left font-medium">Status</th>
              <th className="border-b border-border bg-surface-200 px-3 py-1.5 text-left font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className="hover:bg-selection">
                {flow.field_list.map((field) => (
                  <td
                    key={field}
                    contentEditable
                    suppressContentEditableWarning
                    onBlur={(e) => saveCell(entry, field, e.currentTarget.textContent)}
                    className="focus-inset border-b border-border px-3 py-1.5 cursor-text"
                  >
                    {entry.data[field] || ''}
                  </td>
                ))}
                <td className="border-b border-border px-3 py-1.5">{entry.result || ''}</td>
                <td className="border-b border-border px-3 py-1.5">
                  <StatusPill status={entry.status} />
                </td>
                <td className="border-b border-border px-3 py-1.5">
                  <div className="flex gap-1.5">
                    {entry.status === 'running' || entry.status === 'paused' ? (
                      <Button variant="warning" onClick={() => stopRun(entry)}>
                        Stop
                      </Button>
                    ) : (
                      <Button variant="primary" onClick={() => startRun(entry)}>
                        Start
                      </Button>
                    )}
                    <Button variant="destructive" onClick={() => deleteRow(entry)}>
                      Delete
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
