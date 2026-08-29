import { useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';

const STEP_TYPES = [
  'goto',
  'waitForSelector',
  'waitForNavigation',
  'click',
  'fill',
  'select',
  'delay',
  'manualPause',
  'extract',
];

function defaultStepFor(type, fieldList) {
  switch (type) {
    case 'goto':
      return { type, url: '' };
    case 'waitForSelector':
      return { type, selector: '', timeoutMs: 30000 };
    case 'waitForNavigation':
      return { type, timeoutMs: 30000 };
    case 'click':
      return { type, selector: '' };
    case 'fill':
      return { type, selector: '', field: fieldList[0] || '' };
    case 'select':
      return { type, selector: '', field: fieldList[0] || '', matchBy: 'text', waitForOptionsMin: 1 };
    case 'delay':
      return { type, ms: 2500 };
    case 'manualPause':
      return { type, label: 'Solve captcha / complete payment, then resume.' };
    case 'extract':
      return { type, selector: '', attribute: '' };
    default:
      return { type };
  }
}

function describeStepType(step) {
  return step.type;
}

function StepFields({ step, index, editingFlow, updateStep }) {
  const set = (key, value) => {
    if (key === 'ms' || key === 'timeoutMs' || key === 'waitForOptionsMin') value = Number(value) || 0;
    updateStep(index, { ...step, [key]: value });
  };

  const inputClass =
    'focus-ring rounded border border-border-control bg-control px-2 py-1 text-xs text-foreground';

  switch (step.type) {
    case 'goto':
      return (
        <input
          className={inputClass}
          placeholder="URL (blank = flow target_url)"
          value={step.url || ''}
          onChange={(e) => set('url', e.target.value)}
        />
      );
    case 'waitForSelector':
      return (
        <>
          <input
            className={inputClass}
            placeholder="CSS selector"
            value={step.selector || ''}
            onChange={(e) => set('selector', e.target.value)}
          />
          <input
            className={inputClass}
            placeholder="timeout ms"
            value={step.timeoutMs || 30000}
            onChange={(e) => set('timeoutMs', e.target.value)}
          />
        </>
      );
    case 'waitForNavigation':
      return (
        <input
          className={inputClass}
          placeholder="timeout ms"
          value={step.timeoutMs || 30000}
          onChange={(e) => set('timeoutMs', e.target.value)}
        />
      );
    case 'click':
      return (
        <input
          className={inputClass}
          placeholder="CSS selector"
          value={step.selector || ''}
          onChange={(e) => set('selector', e.target.value)}
        />
      );
    case 'fill':
      return (
        <>
          <input
            className={inputClass}
            placeholder="CSS selector"
            value={step.selector || ''}
            onChange={(e) => set('selector', e.target.value)}
          />
          <select className={inputClass} value={step.field || ''} onChange={(e) => set('field', e.target.value)}>
            {editingFlow.field_list.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </>
      );
    case 'select':
      return (
        <>
          <input
            className={inputClass}
            placeholder="CSS selector"
            value={step.selector || ''}
            onChange={(e) => set('selector', e.target.value)}
          />
          <select className={inputClass} value={step.field || ''} onChange={(e) => set('field', e.target.value)}>
            {editingFlow.field_list.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          <select className={inputClass} value={step.matchBy || 'text'} onChange={(e) => set('matchBy', e.target.value)}>
            <option value="text">match by text</option>
            <option value="value">match by value</option>
          </select>
          <input
            className={inputClass}
            placeholder="min options to wait for"
            title="For AJAX-dependent dropdowns: wait until at least this many <option>s exist before selecting."
            value={step.waitForOptionsMin || 1}
            onChange={(e) => set('waitForOptionsMin', e.target.value)}
          />
          <select
            className={inputClass}
            title="Which field this select depends on (for cascading reference data, e.g. SRO depends on District)"
            value={step.parentField || ''}
            onChange={(e) => set('parentField', e.target.value || undefined)}
          >
            <option value="">— none (top level) —</option>
            {editingFlow.field_list
              .filter((f) => f !== step.field)
              .map((f) => (
                <option key={f} value={f}>
                  parent: {f}
                </option>
              ))}
          </select>
        </>
      );
    case 'delay':
      return (
        <input
          className={inputClass}
          placeholder="ms"
          value={step.ms || 2500}
          onChange={(e) => set('ms', e.target.value)}
        />
      );
    case 'manualPause':
      return (
        <input
          className={`${inputClass} flex-1`}
          placeholder="Label shown to user"
          value={step.label || ''}
          onChange={(e) => set('label', e.target.value)}
        />
      );
    case 'extract':
      return (
        <>
          <input
            className={inputClass}
            placeholder="CSS selector"
            value={step.selector || ''}
            onChange={(e) => set('selector', e.target.value)}
          />
          <input
            className={inputClass}
            placeholder="attribute (blank = text)"
            value={step.attribute || ''}
            onChange={(e) => set('attribute', e.target.value)}
          />
        </>
      );
    default:
      return null;
  }
}

function FlowForm({ editingFlow, setEditingFlow, onSave, onCancel, error }) {
  const [newField, setNewField] = useState('');
  const [newStepType, setNewStepType] = useState(STEP_TYPES[0]);
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  const update = (patch) => setEditingFlow((f) => ({ ...f, ...patch }));

  function addField() {
    const value = newField.trim();
    if (value && !editingFlow.field_list.includes(value)) {
      update({ field_list: [...editingFlow.field_list, value] });
      setNewField('');
    }
  }

  function removeField(i) {
    update({ field_list: editingFlow.field_list.filter((_, idx) => idx !== i) });
  }

  function addStep() {
    update({ steps: [...editingFlow.steps, defaultStepFor(newStepType, editingFlow.field_list)] });
  }

  function updateStep(index, nextStep) {
    update({ steps: editingFlow.steps.map((s, i) => (i === index ? nextStep : s)) });
  }

  function removeStep(index) {
    update({ steps: editingFlow.steps.filter((_, i) => i !== index) });
  }

  function handleDrop(targetIndex) {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const steps = [...editingFlow.steps];
    const [moved] = steps.splice(dragIndex, 1);
    steps.splice(targetIndex, 0, moved);
    update({ steps });
    setDragIndex(null);
    setDragOverIndex(null);
  }

  const inputClass =
    'focus-ring mt-1 w-full rounded border border-border-control bg-control px-2 py-1.5 text-sm text-foreground';
  const labelClass = 'mt-3 block text-xs font-semibold text-foreground-light';

  return (
    <div className="mx-auto max-w-3xl rounded-lg border border-border bg-surface-100 p-4">
      {error && (
        <div className="mb-3 rounded-md bg-destructive-200 px-3 py-2 text-sm text-destructive-500">{error}</div>
      )}

      <label className={labelClass}>Flow name</label>
      <input
        className={inputClass}
        value={editingFlow.name}
        onChange={(e) => update({ name: e.target.value })}
      />

      <label className={labelClass}>Target URL</label>
      <input
        className={inputClass}
        placeholder="https://example.com/form"
        value={editingFlow.target_url}
        onChange={(e) => update({ target_url: e.target.value })}
      />

      <label className={labelClass}>Fields (used by "fill" steps and shown as table columns)</label>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {editingFlow.field_list.map((f, i) => (
          <span
            key={f}
            className="flex items-center gap-1 rounded-full bg-brand-200 px-2 py-0.5 text-xs text-brand-link"
          >
            {f}
            <button type="button" className="font-bold cursor-pointer" onClick={() => removeField(i)}>
              &times;
            </button>
          </span>
        ))}
      </div>
      <input
        className={inputClass}
        placeholder="field_name, press Enter to add"
        value={newField}
        onChange={(e) => setNewField(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addField();
          }
        }}
      />

      <label className={labelClass}>Steps</label>
      <div className="mt-1.5 space-y-2">
        {editingFlow.steps.map((step, i) => (
          <div
            key={i}
            draggable
            onDragStart={() => setDragIndex(i)}
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOverIndex !== i) setDragOverIndex(i);
            }}
            onDragEnd={() => {
              setDragIndex(null);
              setDragOverIndex(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDrop(i);
            }}
            className={`flex flex-wrap items-start gap-2 rounded-md border p-2.5 ${
              dragOverIndex === i && dragIndex !== null && dragIndex !== i
                ? 'border-brand-500 bg-surface-300'
                : 'border-border-secondary bg-surface-200'
            } ${dragIndex === i ? 'opacity-50' : ''}`}
          >
            <span className="mt-0.5 cursor-grab select-none text-foreground-muted" title="Drag to reorder">
              ⠿
            </span>
            <strong className="text-xs">
              {i + 1}. {describeStepType(step)}
            </strong>
            <div className="flex flex-1 flex-wrap gap-2">
              <StepFields step={step} index={i} editingFlow={editingFlow} updateStep={updateStep} />
            </div>
            <div className="flex gap-1">
              <Button size="tiny" variant="destructive" onClick={() => removeStep(i)}>
                ✕
              </Button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2.5 flex gap-2">
        <select
          className="focus-ring rounded border border-border-control bg-control px-2 py-1.5 text-sm text-foreground"
          value={newStepType}
          onChange={(e) => setNewStepType(e.target.value)}
        >
          {STEP_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <Button onClick={addStep}>+ Add Step</Button>
      </div>

      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={onSave}>
          Save Flow
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export default function FlowBuilderPage({ flows, onFlowsChanged }) {
  const [editingFlow, setEditingFlow] = useState(null);
  const [error, setError] = useState(null);

  function newFlow() {
    setError(null);
    setEditingFlow({ id: null, name: '', target_url: '', field_list: [], steps: [] });
  }

  function editFlow(flow) {
    setError(null);
    setEditingFlow(JSON.parse(JSON.stringify(flow)));
  }

  async function deleteFlow(id) {
    if (!confirm('Delete this flow and all its entries?')) return;
    await api.flows.delete(id);
    onFlowsChanged(null);
  }

  async function saveFlow() {
    const payload = {
      name: editingFlow.name,
      target_url: editingFlow.target_url,
      field_list: editingFlow.field_list,
      steps: editingFlow.steps,
    };
    const result = editingFlow.id
      ? await api.flows.update(editingFlow.id, payload)
      : await api.flows.create(payload);

    if (result && result.error) {
      setError(result.error);
      return;
    }

    setEditingFlow(null);
    setError(null);
    onFlowsChanged(result);
  }

  if (!editingFlow) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="mb-3">
          <Button variant="primary" onClick={newFlow}>
            + New Flow
          </Button>
        </div>
        <ul className="space-y-1.5">
          {flows.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-2 rounded-md border border-border bg-surface-100 px-3 py-2 text-sm"
            >
              <strong>{f.name}</strong>
              <span className="text-foreground-light">— {f.target_url}</span>
              <div className="ml-auto flex gap-1.5">
                <Button onClick={() => editFlow(f)}>Edit</Button>
                <Button variant="destructive" onClick={() => deleteFlow(f.id)}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <FlowForm
      editingFlow={editingFlow}
      setEditingFlow={setEditingFlow}
      onSave={saveFlow}
      onCancel={() => setEditingFlow(null)}
      error={error}
    />
  );
}
