import { useEffect, useState } from 'react';
import api from '../lib/api';
import Button from '../components/Button';
import PageHeader from '../components/PageHeader';
import { inputClass, labelClass, panelClass } from '../components/ui';
import { useFeedback } from '../lib/feedback';

const STEPS = [
  'Create a Google Sheet, then open Extensions > Apps Script.',
  'Press "Copy script" below, replace everything in the editor with it, and press Save.',
  'Press Deploy > New deployment, choose "Web app", set "Execute as: Me" and "Who has access: Anyone", then Deploy and allow it.',
  'Copy the web app URL and paste it here.',
];

// Connects the Google Sheet that the searches are copied to.
export default function SheetPage({ active }) {
  const [status, setStatus] = useState(null);
  const [url, setUrl] = useState(null); // what is typed; null while unchanged
  const [error, setError] = useState('');
  const { toast, confirm } = useFeedback();

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const look = () =>
      api.sheet.status().then(
        (next) => !cancelled && setStatus(next),
        () => {}
      );
    look();
    const timer = setInterval(look, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active]);

  async function connect(value) {
    const result = await api.sheet.setUrl(value);
    if (result.error && !('url' in result)) return setError(result.error);
    setError('');
    setUrl(null);
    setStatus(result);
    toast(value ? 'Google Sheet connected' : 'Google Sheet disconnected');
  }

  async function disconnect() {
    const yes = await confirm({
      title: 'Stop updating the sheet?',
      body: 'What is already in the sheet stays there.',
      action: 'Disconnect',
    });
    if (yes) connect('');
  }

  async function copyScript() {
    await api.sheet.copyScript();
    toast('Script copied');
  }

  if (!status) return null;
  const typed = url ?? status.url;
  const state = status.error
    ? status.error
    : status.sending
      ? 'Sending…'
      : status.waiting
        ? `${status.waiting.toLocaleString('en-IN')} waiting to be sent`
        : status.lastAt
          ? `Up to date. Last sent ${new Date(status.lastAt).toLocaleString('en-GB')}.`
          : 'Nothing to send yet.';

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Google Sheet"
        description="Keeps a copy of your searches in a sheet. Changes in the sheet do not come back to the app."
      />

      <form
        className={`${panelClass} mb-4 p-4`}
        onSubmit={(e) => {
          e.preventDefault();
          connect(typed);
        }}
      >
        <label className={labelClass} htmlFor="sheet-url">
          Web app URL
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="sheet-url"
            className={`${inputClass} min-w-64 flex-1`}
            placeholder="https://script.google.com/macros/s/…/exec"
            value={typed}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button variant="primary" size="large" type="submit" disabled={!typed.trim() || typed.trim() === status.url}>
            Connect
          </Button>
        </div>
        {error && <p className="mt-2 text-sm text-destructive-600">{error}</p>}
        {status.url && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <p role="status" className={`text-[13px] ${status.error ? 'text-destructive-600' : 'text-foreground-light'}`}>
              {state}
            </p>
            <div className="flex gap-2">
              <Button disabled={status.sending} onClick={async () => setStatus(await api.sheet.resend())}>
                Send everything again
              </Button>
              <Button variant="ghost" onClick={disconnect}>
                Disconnect
              </Button>
            </div>
          </div>
        )}
      </form>

      <div className={`${panelClass} p-4`}>
        <h2 className="mb-3 text-sm font-semibold">Setting it up, once</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-foreground-light">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <Button className="mt-3" onClick={copyScript}>
          Copy script
        </Button>
        <p className="mt-3 text-xs text-foreground-lighter">
          Sent: user name, property details, application numbers and status. Passwords are never sent. Keep the URL to
          yourself, since anyone who has it can write to the sheet.
        </p>
      </div>
    </div>
  );
}
