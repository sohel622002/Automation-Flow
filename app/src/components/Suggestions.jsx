import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { excerpt, matchDocuments } from '../lib/matchDocs';
import Button from './Button';
import Icon from './Icon';
import { inputClass } from './ui';

const PAGE = 100;

// Suggests which documents to look at. Picking them stays with the person.
export default function Suggestions({ rows, total, onShow }) {
  const [inputs, setInputs] = useState([{ id: 0, value: '' }]);
  const [limit, setLimit] = useState(PAGE);
  const [shownRow, setShownRow] = useState(null);
  const nextId = useRef(1);
  const typed = useDeferredValue(inputs);
  const numbers = useMemo(() => typed.map((i) => i.value), [typed]);
  const matches = useMemo(() => matchDocuments(rows, numbers), [rows, numbers]);
  const searching = numbers.some(Boolean);

  function change(id, value) {
    // Digits in any of the three scripts, and "/" for numbers such as 32/1.
    const clean = value.replace(/[^0-9૦-૯०-९/]/g, '');
    setInputs((now) => now.map((i) => (i.id === id ? { ...i, value: clean } : i)));
    setLimit(PAGE);
  }
  const add = () => setInputs((now) => [...now, { id: nextId.current++, value: '' }]);
  const remove = (id) => setInputs((now) => now.filter((i) => i.id !== id));

  async function show(match) {
    setShownRow(match.index);
    await onShow({ index: match.index, no: match.no, year: match.year });
  }

  return (
    <section className="mb-5" aria-label="Suggested documents">
      <p className="text-sm font-semibold">
        Find documents by number
        <span className="ml-2 font-normal text-foreground-lighter">{rows.length.toLocaleString('en-IN')} read</span>
      </p>
      {total !== null && total > rows.length && (
        <p className="mt-2 rounded-md bg-warning-200 px-3 py-2 text-[13px] text-warning-600">
          The website says there are {total.toLocaleString('en-IN')} documents, but only {rows.length.toLocaleString('en-IN')}{' '}
          could be read. Check the rest on the website.
        </p>
      )}

      <div className="mt-2 grid grid-cols-2 gap-2">
        {inputs.map((input, i) => (
          <div key={input.id} className="flex items-center gap-1">
            <input
              className={`${inputClass} tabular`}
              inputMode="numeric"
              aria-label={`Number ${i + 1}`}
              placeholder="Number"
              value={input.value}
              autoFocus={i > 0}
              onChange={(e) => change(input.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && input.value) add();
              }}
            />
            {inputs.length > 1 && (
              <Button variant="ghost" aria-label={`Remove number ${i + 1}`} onClick={() => remove(input.id)}>
                ✕
              </Button>
            )}
          </div>
        ))}
      </div>
      <Button size="tiny" className="mt-2" onClick={add}>
        <Icon name="plus" />
        Add a number
      </Button>

      {searching && (
        <p className="mt-4 text-[13px] text-foreground-light" aria-live="polite">
          {matches.length
            ? `${matches.length.toLocaleString('en-IN')} ${matches.length === 1 ? 'document has' : 'documents have'} ${
                numbers.filter(Boolean).length > 1 ? 'all of these numbers' : 'this number'
              }. Press one to see it on the website.`
            : `No document has ${numbers.filter(Boolean).length > 1 ? 'all of these numbers together' : 'this number'}.`}
        </p>
      )}

      <ul className="mt-2 space-y-1.5">
        {matches.slice(0, limit).map((match) => (
          <li key={match.index}>
            <button
              type="button"
              onClick={() => show(match)}
              className={`focus-ring w-full rounded-lg border px-3 py-2 text-left cursor-pointer hover:bg-selection ${
                shownRow === match.index ? 'border-warning-500 bg-warning-200' : 'border-border'
              }`}
            >
              <span className="tabular block text-sm font-semibold">
                Document {match.no} / {match.year}
              </span>
              <span className="mt-1 block wrap-break-word text-xs text-foreground-light">
                {excerpt(match.remarks, match.spans).map(([text, hit], i) =>
                  hit ? (
                    <mark key={i} className="rounded-sm bg-warning-400 px-0.5 font-semibold text-foreground">
                      {text}
                    </mark>
                  ) : (
                    text
                  )
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {matches.length > limit && (
        <Button size="tiny" className="mt-2" onClick={() => setLimit(limit + PAGE)}>
          Show more ({(matches.length - limit).toLocaleString('en-IN')} left)
        </Button>
      )}
    </section>
  );
}
