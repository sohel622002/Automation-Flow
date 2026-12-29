import { useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';
import PageHeader from '../components/PageHeader';
import { inputClass, labelClass, panelClass } from '../components/ui';
import { useFeedback } from '../lib/feedback';

const EMPTY = { id: null, user_name: '', password: '' };

export default function UsersPage({ accounts, onChanged }) {
  const [form, setForm] = useState(EMPTY);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const { toast, confirm } = useFeedback();

  async function save(e) {
    e.preventDefault();
    const result = await api.accounts.save(form);
    if (result.error) return setError(result.error);
    setError(null);
    setForm(EMPTY);
    toast('User saved');
    await onChanged();
  }

  async function remove(account) {
    const yes = await confirm({
      title: 'Delete this user?',
      body: `The saved login "${account.user_name}" will be removed.`,
      action: 'Delete user',
      danger: true,
    });
    if (!yes) return;
    const result = await api.accounts.delete(account.id);
    if (result.error) return setError(result.error);
    setError(null);
    if (form.id === account.id) setForm(EMPTY);
    await onChanged();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Users" description="Website logins that searches sign in with. They are stored on this computer." />

      <form onSubmit={save} className={`${panelClass} mb-4 p-4`}>
        <h2 className="mb-3 text-sm font-semibold">{form.id ? 'Change this user' : 'Add a user'}</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-44 flex-1">
            <span className={labelClass}>User name</span>
            <input
              className={inputClass}
              value={form.user_name}
              onChange={(e) => setForm({ ...form, user_name: e.target.value })}
            />
          </label>
          <label className="min-w-44 flex-1">
            <span className={labelClass}>Password</span>
            <input
              className={inputClass}
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </label>
          <Button variant="primary" size="large" type="submit">
            {form.id ? 'Save changes' : 'Add user'}
          </Button>
          {form.id && (
            <Button size="large" onClick={() => setForm(EMPTY)}>
              Cancel
            </Button>
          )}
        </div>
        <label className="mt-2 flex w-fit items-center gap-1.5 text-xs text-foreground-lighter cursor-pointer">
          <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
          Show password
        </label>
        {error && <p className="mt-2 text-sm text-destructive-600">{error}</p>}
      </form>

      <ul className={`${panelClass} divide-y divide-border`}>
        {accounts.map((account) => (
          <li key={account.id} className="flex items-center gap-3 px-4 py-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-200 text-sm font-semibold text-brand-link">
              {account.user_name.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate font-semibold">{account.user_name}</span>
            <Button variant="ghost" onClick={() => setForm(account)}>
              Edit
            </Button>
            <Button variant="ghost" className="hover:!text-destructive-500" onClick={() => remove(account)}>
              Delete
            </Button>
          </li>
        ))}
        {accounts.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-foreground-lighter">No users yet. Add one above.</li>
        )}
      </ul>
    </div>
  );
}
