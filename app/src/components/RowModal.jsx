import { useEffect, useState } from 'react';
import api from '../lib/api';
import Button from './Button';
import Modal from './Modal';
import { inputClass, labelClass } from './ui';
import { fieldGroups, label, missingFields } from '../lib/rows';
import { cascadeChain, daysSince, selectSteps, STALE_AFTER_DAYS, syncedLabel, fixedValueOf } from '../lib/flowLists';

// Two villages can share a name, so a row also keeps the website's code.
const codeKey = (field) => `${field}#code`;

// The saved entry a row means; none if several share its name and no code says which.
function pick(nodes, raw, code) {
  const same = nodes.filter((n) => n.value === raw || n.option_value === raw);
  return same.find((n) => n.option_value === code) || (same.length === 1 ? same[0] : undefined);
}

// The saved list for every dropdown field, narrowed by what is chosen above it.
async function loadLists(flow, data) {
  const lists = {};
  for (const step of selectSteps(flow)) {
    let parentId = null;
    if (step.parentField) {
      const parent = pick(lists[step.parentField]?.nodes || [], data[step.parentField], data[codeKey(step.parentField)]);
      if (!parent) {
        lists[step.field] = { nodes: [], waiting: true };
        continue;
      }
      parentId = parent.id;
    }
    lists[step.field] = {
      nodes: await api.hierarchy.list(step.field, parentId),
      syncedAt: await api.hierarchy.syncedAt(step.field, parentId),
    };
  }
  return lists;
}

export default function RowModal({ flow, title, accounts, initialData, onSave, onClose }) {
  const [data, setData] = useState(initialData);
  const [lists, setLists] = useState({});
  const [runtimeFields, setRuntimeFields] = useState({});
  const steps = selectSteps(flow);

  useEffect(() => {
    let cancelled = false;
    loadLists(flow, data).then((next) => {
      if (!cancelled) setLists(next);
    });
    return () => {
      cancelled = true;
    };
  }, [flow, data]);

  const descendants = (field) =>
    steps.filter((s) => s.parentField === field).flatMap((s) => [s.field, ...descendants(s.field)]);

  // Changing a choice clears everything that depends on it.
  function setValue(field, value, code) {
    setData((prev) => {
      const next = { ...prev, [field]: value, [codeKey(field)]: code };
      descendants(field).forEach((f) => {
        next[f] = '';
        next[codeKey(f)] = undefined;
      });
      if (code === undefined) delete next[codeKey(field)];
      return next;
    });
  }

  function toggleRuntime(field) {
    setRuntimeFields((prev) => ({ ...prev, [field]: !prev[field] }));
    setValue(field, '');
  }

  function renderSelect(field, step) {
    const id = `field-${field}`;
    const list = lists[field] || { nodes: [] };
    const value = data[field] || '';
    const stored = (node) => (step.matchBy === 'value' ? (node.option_value ?? node.value) : node.value);
    const chosen = pick(list.nodes, value, data[codeKey(field)]);
    const names = list.nodes.map((n) => n.value);
    const shared = new Set(names.filter((n, i) => names.indexOf(n) !== i));
    const choose = (id) => {
      const node = list.nodes.find((n) => String(n.id) === id);
      if (node) setValue(field, stored(node), step.matchBy === 'value' ? undefined : (node.option_value ?? undefined));
      else setValue(field, '');
    };
    const stale = list.syncedAt && daysSince(list.syncedAt) >= STALE_AFTER_DAYS;

    return (
      <>
        {list.waiting ? (
          <input id={id} disabled className={inputClass} placeholder={`Choose ${label(step.parentField)} first`} />
        ) : list.nodes.length === 0 ? (
          <input
            id={id}
            className={inputClass}
            placeholder="No saved list yet. Type it, or update it in Lists."
            value={value}
            onChange={(e) => setValue(field, e.target.value)}
          />
        ) : (
          <select
            id={id}
            className={inputClass}
            value={chosen ? String(chosen.id) : value ? 'saved' : ''}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Choose…</option>
            {value && !chosen && (
              <option value="saved">
                {value} ({shared.has(value) ? 'choose which one' : 'not in the list'})
              </option>
            )}
            {list.nodes.map((n) => (
              <option key={n.id} value={String(n.id)}>
                {n.value}
                {shared.has(n.value) ? ` (code ${n.option_value})` : ''}
              </option>
            ))}
          </select>
        )}

        {list.nodes.length > 0 && cascadeChain(flow).includes(step) && (
          <div className={`mt-1 text-xs ${stale ? 'text-warning-600' : 'text-foreground-lighter'}`}>
            {syncedLabel(list.syncedAt)}. Something missing? Update it in Lists.
          </div>
        )}
      </>
    );
  }

  const groups = fieldGroups(flow);
  const missing = missingFields(flow, data);

  function renderField(field) {
    const step = steps.find((s) => s.field === field);
    const radio = flow.steps.find((s) => s.type === 'radio' && s.field === field);
    const fill = flow.steps.find((s) => s.type === 'fill' && s.field === field);
    const isRuntime = !!runtimeFields[field];
    const isYear = /year/i.test(field);
    const wide = fill && (fill.maxLength > 20 || /description/i.test(field));
    const id = `field-${field}`;

    return (
      <div key={field} className={wide ? 'sm:col-span-2' : ''}>
        <label className={labelClass} htmlFor={id}>
          {label(field)}
        </label>
        {radio ? (
          <select id={id} className={inputClass} value={data[field] || ''} onChange={(e) => setValue(field, e.target.value)}>
            <option value="">Keep the website's choice</option>
            {(radio.options || []).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : !step ? (
          <input
            id={id}
            maxLength={fill?.maxLength}
            inputMode={isYear ? 'numeric' : undefined}
            placeholder={isYear ? 'YYYY' : undefined}
            className={inputClass}
            value={data[field] || ''}
            onChange={(e) => setValue(field, e.target.value)}
          />
        ) : isRuntime ? (
          <input id={id} disabled className={inputClass} placeholder="You will pick this during the run" />
        ) : (
          renderSelect(field, step)
        )}
        {step && !step.fixedValue && (
          <label className="mt-1.5 flex items-center gap-1.5 text-xs text-foreground-lighter cursor-pointer">
            <input type="checkbox" checked={isRuntime} onChange={() => toggleRuntime(field)} />
            Choose it during the run instead
          </label>
        )}
      </div>
    );
  }

  const section = (heading, fields, before) =>
    (fields.length > 0 || before) && (
      <fieldset className="mb-6">
        <legend className="mb-3 text-sm font-semibold">{heading}</legend>
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
          {before}
          {fields.map(renderField)}
        </div>
      </fieldset>
    );

  return (
    <Modal
      side
      title={title}
      description={flow.name}
      onClose={onClose}
      footer={
        <>
          <p className="mr-auto text-xs text-foreground-lighter">
            {missing.length ? `Still needed before running: ${missing.join(', ')}` : 'Ready to run'}
          </p>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onSave(data)}>
            Save search
          </Button>
        </>
      }
    >
      {section(
        'Sign in as',
        [],
        groups.byAccount && (
          <div>
            <label className={labelClass} htmlFor="field-user">
              User
            </label>
            <select
              id="field-user"
              className={inputClass}
              value={data.account_id || ''}
              onChange={(e) => setValue('account_id', Number(e.target.value) || undefined)}
              autoFocus
            >
              <option value="">Choose…</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.user_name}
                </option>
              ))}
            </select>
            {accounts.length === 0 && (
              <div className="mt-1 text-xs text-warning-600">No saved users yet. Add one on the Users page.</div>
            )}
          </div>
        )
      )}
      {section('Where to search', groups.location)}
      {section('What to search', groups.details)}
      {groups.fixed.length > 0 && (
        <p className="text-xs text-foreground-lighter">
          Always chosen for you: {groups.fixed.map((f) => `${label(f)} "${fixedValueOf(flow, f)}"`).join(', ')}.
        </p>
      )}
      {flow.field_list.length === 0 && (
        <p className="text-sm text-foreground-light">This form has no fields yet. Add them on the Automation page.</p>
      )}
    </Modal>
  );
}
