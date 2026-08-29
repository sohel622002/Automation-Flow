import { useEffect, useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';

function levelsFromFlows(flows) {
  // Discover the hierarchy shape from every flow's `select` steps: a field
  // with no parentField is a root level; others are children of parentField.
  const levels = new Map(); // field -> { field, parentField }
  flows.forEach((flow) => {
    flow.steps.forEach((step) => {
      if (step.type === 'select' && step.field) {
        levels.set(step.field, { field: step.field, parentField: step.parentField || null });
      }
    });
  });
  const roots = [...levels.values()].filter((l) => !l.parentField || !levels.has(l.parentField));
  return { levels, roots };
}

function Column({ title, nodes, selectedId, onSelect, onAdd, onDelete, disabled }) {
  const [newValue, setNewValue] = useState('');

  async function handleAdd() {
    const value = newValue.trim();
    if (!value) return;
    await onAdd(value);
    setNewValue('');
  }

  return (
    <div className="flex w-64 shrink-0 flex-col border-r border-border last:border-r-0">
      <div className="border-b border-border bg-surface-200 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-foreground-lighter">
        {title}
      </div>
      <div className="flex-1 overflow-y-auto">
        {disabled ? (
          <p className="p-3 text-xs text-foreground-muted">Select a value in the previous column first.</p>
        ) : nodes.length === 0 ? (
          <p className="p-3 text-xs text-foreground-muted">No values yet.</p>
        ) : (
          <ul>
            {nodes.map((node) => (
              <li
                key={node.id}
                className={`flex items-center justify-between gap-2 border-b border-border-secondary px-3 py-1.5 text-sm cursor-pointer ${
                  selectedId === node.id ? 'bg-selection text-foreground' : 'text-foreground-light hover:bg-surface-200'
                }`}
                onClick={() => onSelect(node)}
              >
                <span className="min-w-0 truncate">{node.value}</span>
                <button
                  type="button"
                  className="focus-ring shrink-0 text-foreground-muted hover:text-destructive-500 cursor-pointer"
                  title="Delete (and its children)"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(node);
                  }}
                >
                  &times;
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!disabled && (
        <div className="flex gap-1 border-t border-border p-2">
          <input
            className="focus-ring w-full rounded border border-border-control bg-control px-2 py-1 text-xs text-foreground"
            placeholder="Add value…"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
          />
          <Button size="tiny" onClick={handleAdd}>
            Add
          </Button>
        </div>
      )}
    </div>
  );
}

export default function ReferenceDataPage({ flows }) {
  const chain = buildChain(flows);

  const [selection, setSelection] = useState([]); // array of selected node objects, one per level
  const [nodesByDepth, setNodesByDepth] = useState({}); // depth -> nodes[]

  useEffect(() => {
    if (chain.length === 0) return;
    api.hierarchy.list(chain[0].field, null).then((nodes) => {
      setNodesByDepth({ 0: nodes });
    });
    setSelection([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flows.length]);

  function buildChain(allFlows) {
    const { levels, roots: rootLevels } = levelsFromFlows(allFlows);
    if (rootLevels.length === 0) return [];
    // Follow the first root's chain of children (one level per depth).
    const result = [rootLevels[0]];
    let current = rootLevels[0];
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const child = [...levels.values()].find((l) => l.parentField === current.field);
      if (!child) break;
      result.push(child);
      current = child;
    }
    return result;
  }

  async function selectAt(depth, node) {
    const nextSelection = selection.slice(0, depth);
    nextSelection[depth] = node;
    setSelection(nextSelection);

    if (depth + 1 < chain.length) {
      const childNodes = await api.hierarchy.list(chain[depth + 1].field, node.id);
      setNodesByDepth((prev) => {
        const next = { ...prev, [depth + 1]: childNodes };
        for (let d = depth + 2; d < chain.length; d++) delete next[d];
        return next;
      });
    }
  }

  async function addAt(depth, value) {
    const parentId = depth > 0 ? selection[depth - 1]?.id ?? null : null;
    const level = chain[depth].field;
    const created = await api.hierarchy.create(level, parentId, value);
    setNodesByDepth((prev) => ({
      ...prev,
      [depth]: [...(prev[depth] || []), created].sort((a, b) => a.value.localeCompare(b.value)),
    }));
  }

  async function deleteAt(depth, node) {
    if (!confirm(`Delete "${node.value}"? This also deletes anything under it.`)) return;
    await api.hierarchy.delete(node.id);
    setNodesByDepth((prev) => ({ ...prev, [depth]: (prev[depth] || []).filter((n) => n.id !== node.id) }));
    if (selection[depth]?.id === node.id) {
      const nextSelection = selection.slice(0, depth);
      setSelection(nextSelection);
      setNodesByDepth((prev) => {
        const next = { ...prev };
        for (let d = depth + 1; d < chain.length; d++) delete next[d];
        return next;
      });
    }
  }

  if (chain.length === 0) {
    return (
      <p className="text-sm text-foreground-light">
        No cascading fields defined yet. Add a "select" step with a parent field in the Flow Builder tab to see it
        here (e.g. a "sro" select step with parent field "district").
      </p>
    );
  }

  return (
    <div>
      <p className="mb-3 text-xs text-foreground-lighter">
        Reusable reference data for cascading dropdowns, shared across every flow.
      </p>
      <div className="flex overflow-x-auto rounded-md border border-border bg-surface-100">
        {chain.map((level, depth) => (
          <Column
            key={level.field}
            title={level.field}
            nodes={nodesByDepth[depth] || []}
            selectedId={selection[depth]?.id}
            disabled={depth > 0 && !selection[depth - 1]}
            onSelect={(node) => selectAt(depth, node)}
            onAdd={(value) => addAt(depth, value)}
            onDelete={(node) => deleteAt(depth, node)}
          />
        ))}
      </div>
    </div>
  );
}
