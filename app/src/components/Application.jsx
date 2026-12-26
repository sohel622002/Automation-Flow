import { useState } from 'react';
import api from '../lib/api';
import { useFeedback } from '../lib/feedback';
import Button from './Button';
import { inputClass, labelClass } from './ui';

// The application this search has filed on the website, if any. While one is
// recorded, a run continues it and never files a second one.
export default function Application({ entry, locked, onChange }) {
  const filed = entry.application;
  const [number, setNumber] = useState(filed?.applicationNo || '');
  const { toast, confirm } = useFeedback();

  async function save(value) {
    const result = await api.entries.setApplicationNo(entry.id, value);
    if (result.error) return toast(result.error, 'error');
    onChange(result);
    toast(value === null ? 'Application removed from this search' : 'Application No saved');
  }

  async function forget() {
    const yes = await confirm({
      title: 'File a new application next time?',
      body: 'This search will forget the application it filed. The one on the website stays there, and the next run files another.',
      action: 'Forget it',
      danger: true,
    });
    if (yes) save(null);
  }

  async function setPayment(payment) {
    if (payment === 'paid') {
      const yes = await confirm({
        title: 'Mark as paid?',
        body: 'The search is completed and cannot be run again unless you change this.',
        action: 'Payment successful',
      });
      if (!yes) return;
    }
    const result = await api.entries.setPayment(entry.id, payment);
    if (result.error) return toast(result.error, 'error');
    onChange(result);
  }

  const form = (
    <form
      className="mt-4 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(number);
      }}
    >
      <label className="w-64">
        <span className={labelClass}>Application No</span>
        <input
          className={`${inputClass} tabular`}
          inputMode="numeric"
          value={number}
          disabled={locked}
          placeholder={filed ? 'Filed, number not known yet' : 'Not filed yet'}
          onChange={(e) => setNumber(e.target.value)}
        />
      </label>
      <Button type="submit" size="large" disabled={locked || !number || number === filed?.applicationNo}>
        Save number
      </Button>
      {filed && (
        <Button variant="ghost" size="large" disabled={locked} onClick={forget}>
          Forget application
        </Button>
      )}
    </form>
  );

  return (
    <>
      {form}
      {filed && !locked && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-foreground-light">
            Payment: {filed.payment === 'paid' ? 'successful' : filed.payment === 'failed' ? 'failed' : 'not recorded'}
          </span>
          {filed.payment ? (
            <Button size="tiny" variant="ghost" onClick={() => setPayment(null)}>
              Change
            </Button>
          ) : (
            <>
              <Button size="tiny" onClick={() => setPayment('paid')}>
                Payment successful
              </Button>
              <Button size="tiny" onClick={() => setPayment('failed')}>
                Payment failed
              </Button>
            </>
          )}
        </div>
      )}
    </>
  );
}
