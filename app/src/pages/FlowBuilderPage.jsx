import { useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { panelClass } from '../components/ui';
import { useFeedback } from '../lib/feedback';
import { describeStep } from '../lib/rows';

const STEP_TYPES = [
  'goto',
  'waitForSelector',
  'waitForNavigation',
  'click',
  'fill',
  'select',
  'focus',
  'radio',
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
    case 'focus':
      return { type, selector: '' };
    case 'radio':
      return { type, selector: '', field: fieldList[0] || '', options: [] };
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

const STEP_NAMES = {
  goto: 'Open a page',
  waitForSelector: 'Wait for something to appear',
  waitForNavigation: 'Wait for the next page',
  click: 'Press a button',
  fill: 'Type a field',
  select: 'Pick from a dropdown',
  focus: 'Place the cursor',
  radio: 'Pick an option button',
  delay: 'Pause briefly',
  manualPause: 'Stop for you',
  extract: 'Read a value',
  resumeApplication: 'Continue an earlier application',
  verifyForm: 'Check the form matches',
  verifyText: 'Check details before payment',
  check: 'Tick a checkbox',
  readApplicationNo: 'Note the Application No',
};

const title = (step) => (['fill', 'select', 'radio', 'extract'].includes(step.type) && !step.field ? STEP_NAMES[step.type] : describeStep(step));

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
          <label
            className="flex items-center gap-1 text-xs text-foreground-light"
            title="Tick on the first thing only a logged-in user sees. Later rows then skip the login while the session lasts."
          >
            <input type="checkbox" checked={!!step.loginCheck} onChange={(e) => set('loginCheck', e.target.checked)} />
            means "logged in"
          </label>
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
    case 'focus':
      return (
        <input
          className={`${inputClass} flex-1`}
          placeholder="CSS selector (blank = next empty box after the last filled one)"
          value={step.selector || ''}
          onChange={(e) => set('selector', e.target.value)}
        />
      );
    case 'radio':
      return (
        <>
          <input
            className={inputClass}
            placeholder="CSS selector matching all the buttons"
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
          <input
            className={`${inputClass} flex-1`}
            placeholder="choices offered in Add Row, separated by |"
            value={(step.options || []).join('|')}
            onChange={(e) => set('options', e.target.value.split('|'))}
          />
        </>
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
            placeholder="always choose (optional)"
            title="If set, every run picks the option closest to this label and no one is asked for it."
            value={step.fixedValue || ''}
            onChange={(e) => set('fixedValue', e.target.value || undefined)}
          />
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
          <select
            className={inputClass}
            title="Which column to save the value in"
            value={step.field || ''}
            onChange={(e) => set('field', e.target.value || undefined)}
          >
            <option value="">save as Result</option>
            {editingFlow.field_list.map((f) => (
              <option key={f} value={f}>
                save in {f}
              </option>
            ))}
          </select>
          <input
            className={inputClass}
            placeholder="caption before the number (instead of selector)"
            title="Only when saving in a column"
            value={step.label || ''}
            onChange={(e) => set('label', e.target.value || undefined)}
          />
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
  const [openStep, setOpenStep] = useState(null);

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
    setOpenStep(editingFlow.steps.length);
  }

  function updateStep(index, nextStep) {
    update({ steps: editingFlow.steps.map((s, i) => (i === index ? nextStep : s)) });
  }

  function removeStep(index) {
    update({ steps: editingFlow.steps.filter((_, i) => i !== index) });
    setOpenStep(null);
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
    setOpenStep(null);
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

      <label className={labelClass}>Name</label>
      <input
        className={inputClass}
        value={editingFlow.name}
        onChange={(e) => update({ name: e.target.value })}
      />

      <label className={labelClass}>Website address</label>
      <input
        className={inputClass}
        placeholder="https://example.com/form"
        value={editingFlow.target_url}
        onChange={(e) => update({ target_url: e.target.value })}
      />

      <label className={labelClass}>Fields you fill in for each search</label>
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
        placeholder="Type a field name, then press Enter"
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
            className={`flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5 ${
              dragOverIndex === i && dragIndex !== null && dragIndex !== i
                ? 'border-brand-500 bg-surface-300'
                : 'border-border bg-surface-100'
            } ${dragIndex === i ? 'opacity-50' : ''}`}
          >
            <span className="cursor-grab select-none text-foreground-muted" title="Drag to reorder">
              ⠿
            </span>
            <button
              type="button"
              aria-expanded={openStep === i}
              onClick={() => setOpenStep(openStep === i ? null : i)}
              className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded text-left text-sm cursor-pointer"
            >
              <span className="tabular w-6 shrink-0 text-right text-foreground-lighter">{i + 1}.</span>
              <span className="truncate">{title(step)}</span>
              <Icon name="chevron" className={`ml-auto h-4 w-4 text-foreground-muted ${openStep === i ? 'rotate-90' : ''}`} />
            </button>
            <Button size="tiny" variant="ghost" aria-label={`Remove step ${i + 1}`} onClick={() => removeStep(i)}>
              <Icon name="close" className="h-3.5 w-3.5" />
            </Button>
            {openStep === i && (
              <div className="flex w-full flex-wrap items-center gap-2 pb-1 pl-8 pt-1">
                <StepFields step={step} index={i} editingFlow={editingFlow} updateStep={updateStep} />
              </div>
            )}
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
              {STEP_NAMES[t]}
            </option>
          ))}
        </select>
        <Button onClick={addStep}>Add step</Button>
      </div>

      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={onSave}>
          Save changes
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export default function FlowBuilderPage({ flows, onFlowsChanged }) {
  const [editingFlow, setEditingFlow] = useState(null);
  const [error, setError] = useState(null);
  const { confirm } = useFeedback();

  function newFlow() {
    setError(null);
    setEditingFlow({ id: null, name: '', target_url: '', field_list: [], steps: [] });
  }

  function editFlow(flow) {
    setError(null);
    setEditingFlow(JSON.parse(JSON.stringify(flow)));
  }

  async function deleteFlow(id) {
    const yes = await confirm({
      title: 'Delete this form?',
      body: 'The automation and every search saved for it will be removed. This cannot be undone.',
      action: 'Delete form',
      danger: true,
    });
    if (!yes) return;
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

  const header = (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Automation"
        description="The steps the app performs on each website. You only need this page when a website changes."
      >
        {!editingFlow && <Button onClick={newFlow}>Set up another form</Button>}
      </PageHeader>
    </div>
  );

  if (!editingFlow) {
    return (
      <>
        {header}
        <ul className={`${panelClass} mx-auto max-w-3xl divide-y divide-border`}>
          {flows.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{f.name}</p>
                <p className="truncate text-xs text-foreground-lighter">
                  {f.steps.length} steps on {f.target_url}
                </p>
              </div>
              <Button onClick={() => editFlow(f)}>Edit</Button>
              <Button variant="destructive" onClick={() => deleteFlow(f.id)}>
                Delete
              </Button>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      {header}
      <FlowForm
      editingFlow={editingFlow}
      setEditingFlow={setEditingFlow}
      onSave={saveFlow}
      onCancel={() => setEditingFlow(null)}
      error={error}
    />
    </>
  );
}
