import { useEffect, useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';
import PageHeader from '../components/PageHeader';
import { inputClass, panelClass } from '../components/ui';
import { label as fieldLabel } from '../lib/rows';
import {
  cascadeChain,
  daysSince,
  STALE_AFTER_DAYS,
  syncAccountFields,
  syncedLabel,
  usesAccounts,
} from '../lib/flowLists';

// What the sync account still has to be given, the login counting as one "user".
function neededFields(flow) {
  const fields = syncAccountFields(flow);
  if (!usesAccounts(flow)) return fields;
  return ['account_id', ...fields.filter((f) => f !== 'user_name' && f !== 'password')];
}

// The login used only for reading lists, kept apart from the data rows.
function SyncAccount({ flow, accounts, onSaved }) {
  const fields = neededFields(flow);
  const complete = fields.every((f) => flow.sync_account[f]);
  const [open, setOpen] = useState(!complete);
  const [values, setValues] = useState(flow.sync_account);

  async function save(e) {
    e.preventDefault();
    await api.flows.setSyncAccount(flow.id, values);
    await onSaved();
    setOpen(false);
  }

  return (
    <div className={`${panelClass} mb-4 p-4`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Login used to update lists</h2>
          <p className="text-xs text-foreground-lighter">
            {!open && complete ? 'Set. ' : ''}Use a spare account: it only reads the lists and never files anything.
          </p>
        </div>
        {!open && (
          <Button size="tiny" onClick={() => setOpen(true)}>
            Change
          </Button>
        )}
      </div>
      {open && (
        <form onSubmit={save} className="mt-2 flex flex-wrap items-end gap-2">
          {fields.map((field) => (
            <label key={field} className="w-52 text-xs font-semibold text-foreground-light">
              {field === 'account_id' ? 'User' : fieldLabel(field)}
              {field === 'account_id' ? (
                <select
                  className={inputClass}
                  value={values.account_id || ''}
                  onChange={(e) => setValues({ ...values, account_id: Number(e.target.value) || undefined })}
                >
                  <option value="">Choose…</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.user_name}
                    </option>
                  ))}
                </select>
              ) : (
              <input
                className={inputClass}
                type={/password/i.test(field) ? 'password' : 'text'}
                value={values[field] || ''}
                onChange={(e) => setValues({ ...values, [field]: e.target.value })}
              />
              )}
            </label>
          ))}
          <Button variant="primary" type="submit">
            Save login
          </Button>
        </form>
      )}
    </div>
  );
}

function Column({ title, list, selectedId, waitingFor, syncDisabled, onSelect, onSync }) {
  const [search, setSearch] = useState('');
  const nodes = (list?.nodes || []).filter((n) => n.value.toLowerCase().includes(search.toLowerCase()));
  const stale = list?.syncedAt && daysSince(list.syncedAt) >= STALE_AFTER_DAYS;

  return (
    <div className="flex min-w-60 flex-1 flex-col border-r border-border last:border-r-0">
      <div className="space-y-1.5 border-b border-border px-3 py-3">
        <div className="text-sm font-semibold">
          {title}
          {list?.nodes.length > 0 && ` (${list.nodes.length})`}
        </div>
        {!waitingFor && (
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] ${stale || !list?.syncedAt ? 'text-warning-600' : 'text-foreground-lighter'}`}>
              {syncedLabel(list?.syncedAt)}
            </span>
            <Button size="tiny" disabled={syncDisabled} onClick={onSync}>
              Update
            </Button>
          </div>
        )}
        {list?.nodes.length > 10 && (
          <input className={inputClass} placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {waitingFor ? (
          <p className="p-3 text-xs text-foreground-muted">Pick a {waitingFor} to see these.</p>
        ) : nodes.length === 0 ? (
          <p className="p-3 text-xs text-foreground-muted">
            {search ? 'No match.' : 'Nothing saved yet. Press Update.'}
          </p>
        ) : (
          <ul>
            {nodes.map((node) => (
              <li key={node.id}>
                <button
                  type="button"
                  onClick={() => onSelect(node)}
                  className={`focus-inset w-full truncate border-b border-border-secondary px-3 py-1.5 text-left text-sm cursor-pointer ${
                    selectedId === node.id ? 'bg-brand-200 font-semibold text-brand-link' : 'text-foreground-light hover:bg-surface-200'
                  }`}
                >
                  {node.value}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Lists({ flow, accounts, runActive, onSync, onAccountSaved }) {
  const [selection, setSelection] = useState([]); // one chosen node per level
  const [lists, setLists] = useState([]);
  const chain = cascadeChain(flow);

  // Reloaded when the choice changes and when a run (e.g. a sync) ends.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const levels = cascadeChain(flow);
      const next = [];
      for (let depth = 0; depth < levels.length; depth++) {
        if (depth > 0 && !selection[depth - 1]) break;
        const parentId = depth > 0 ? selection[depth - 1].id : null;
        next.push({
          nodes: await api.hierarchy.list(levels[depth].field, parentId),
          syncedAt: await api.hierarchy.syncedAt(levels[depth].field, parentId),
        });
      }
      if (!cancelled) setLists(next);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [flow, selection, runActive]);

  if (chain.length === 0) {
    return (
      <p className="text-sm text-foreground-light">
        This form has no linked dropdowns, so there are no lists to keep up to date.
      </p>
    );
  }

  function sync(depth) {
    // The chosen values above this level, in the form the flow's steps expect.
    const parents = {};
    chain.slice(0, depth).forEach((step, i) => {
      const node = selection[i];
      parents[step.field] = step.matchBy === 'value' ? (node.option_value ?? node.value) : node.value;
    });
    onSync(chain[depth].field, parents);
  }

  const accountReady = neededFields(flow).every((f) => flow.sync_account[f]);

  return (
    <div className="flex flex-col">
      <SyncAccount flow={flow} accounts={accounts} onSaved={onAccountSaved} />
      {!accountReady && <p className="mb-2 text-xs text-warning-600">Choose and save a login above to turn on Update.</p>}
      <div className={`${panelClass} flex h-[55vh] min-h-72 overflow-x-auto`}>
        {chain.map((step, depth) => (
          <Column
            key={step.field}
            title={fieldLabel(step.field)}
            list={lists[depth]}
            selectedId={selection[depth]?.id}
            waitingFor={depth > 0 && !selection[depth - 1] ? fieldLabel(chain[depth - 1].field) : null}
            syncDisabled={!accountReady || runActive}
            onSelect={(node) => setSelection([...selection.slice(0, depth), node])}
            onSync={() => sync(depth)}
          />
        ))}
      </div>
    </div>
  );
}

export default function ReferenceDataPage({ flow, ...props }) {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Lists"
        description="The dropdown choices offered when you add a search. Update one when the website has something new."
      />
      {/* Keyed so that switching forms starts with a clean selection. */}
      {flow ? <Lists key={flow.id} flow={flow} {...props} /> : <p className="text-sm">No website form is set up yet.</p>}
    </div>
  );
}
