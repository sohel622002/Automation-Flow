import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { englishDigits, excerpt, matchDocuments, matchNumber } from '../lib/matchDocs';
import Button from './Button';
import Icon from './Icon';
import { inputClass } from './ui';

const PAGE = 100;
const keyOf = (doc) => `${doc.no}/${doc.year}`;

// The documents ticked on the website, looked at once a second.
function useTicked(onShow) {
  const [ticked, setTicked] = useState([]);
  const look = useRef(onShow);
  useEffect(() => {
    look.current = onShow;
  });
  useEffect(() => {
    const timer = setInterval(async () => {
      const found = await look.current('ticked').catch(() => null);
      // Nothing to go by (the list is not on the page): keep what was last seen.
      if (!found?.rows || (!found.rows.length && !found.touched)) return;
      setTicked((now) => (now.map(keyOf).join() === found.rows.map(keyOf).join() ? now : found.rows));
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  return ticked;
}

// What is remembered: the documents ticked now, and earlier ones that have not
// been seen on the website this time. One ticked and then unticked is dropped.
function useKept(saved, ticked, onKeep) {
  const [before] = useState(saved);
  const seen = useRef(new Set());
  const last = useRef(JSON.stringify(before));
  const keep = useRef(onKeep);
  useEffect(() => {
    keep.current = onKeep;
  });
  useEffect(() => {
    ticked.forEach((doc) => seen.current.add(keyOf(doc)));
    const kept = [...before.filter((doc) => !seen.current.has(keyOf(doc))), ...ticked];
    const next = JSON.stringify(kept);
    if (next === last.current) return;
    last.current = next;
    keep.current(kept);
  }, [ticked, before]);
  return before;
}

// Suggests which documents to look at. Picking them stays with the person.
export default function Suggestions({ rows, total, onShow, searchText = '', saved = [], onKeep }) {
  const [inputs, setInputs] = useState([{ id: 0, value: searchText }]);
  const [number, setNumber] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [shownRow, setShownRow] = useState(null);
  const nextId = useRef(1);
  const ticked = useTicked(onShow);
  const isTicked = useMemo(() => new Set(ticked.map(keyOf)), [ticked]);
  const before = useKept(saved, ticked, onKeep);
  const earlier = before.filter((doc) => !isTicked.has(keyOf(doc)));
  const typed = useDeferredValue(inputs);
  const terms = useMemo(() => typed.map((i) => i.value.trim()).filter(Boolean), [typed]);
  const typedNumber = useDeferredValue(number);
  // A document number is searched on its own: the Remarks boxes are left out.
  const matches = useMemo(
    () => (typedNumber ? matchNumber(rows, typedNumber) : matchDocuments(rows, terms)),
    [rows, terms, typedNumber]
  );
  const searching = !!typedNumber || terms.length > 0;
  const these = typedNumber
    ? `${typedNumber} in the number`
    : terms.length > 1
      ? 'all of these'
      : 'this';

  function change(id, value) {
    setInputs((now) => now.map((i) => (i.id === id ? { ...i, value } : i)));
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
      <div className="sticky -top-4 z-10 -mx-5 mb-3 border-b border-border bg-surface-100 px-5 py-3" aria-label="Ticked documents">
        <p className="text-sm font-semibold">
          Ticked
          <span className="tabular ml-2 font-normal text-foreground-lighter">{ticked.length || 'none yet'}</span>
        </p>
        {ticked.length > 0 && (
          <ul className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {ticked.map((doc) => (
              <li key={keyOf(doc)}>
                <button
                  type="button"
                  title="Show on the website"
                  onClick={() => onShow(doc)}
                  className="focus-ring tabular rounded-full bg-success-200 px-2.5 py-0.5 text-xs font-semibold text-success-600 cursor-pointer"
                >
                  {doc.no} / {doc.year}
                </button>
              </li>
            ))}
          </ul>
        )}
        {earlier.length > 0 && (
          <>
            <p className="mt-2 text-xs text-foreground-lighter">Ticked last time</p>
            <ul className="mt-1 flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
              {earlier.map((doc) => (
                <li key={keyOf(doc)}>
                  <button
                    type="button"
                    title="Show on the website"
                    onClick={() => onShow(doc)}
                    className="focus-ring tabular rounded-full border border-border-strong px-2.5 py-0.5 text-xs text-foreground-light cursor-pointer"
                  >
                    {doc.no} / {doc.year}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <p className="text-sm font-semibold">
        Find documents
        <span className="ml-2 font-normal text-foreground-lighter">{rows.length.toLocaleString('en-IN')} read</span>
      </p>
      {total !== null && total > rows.length && (
        <p className="mt-2 rounded-md bg-warning-200 px-3 py-2 text-[13px] text-warning-600">
          The website says there are {total.toLocaleString('en-IN')} documents, but only {rows.length.toLocaleString('en-IN')}{' '}
          could be read. Check the rest on the website.
        </p>
      )}

      <label className="mt-2 block">
        <span className="text-xs text-foreground-light">Document number</span>
        <input
          className={`${inputClass} tabular mt-1`}
          inputMode="numeric"
          placeholder="Full or part of a number"
          value={number}
          onChange={(e) => {
            setNumber(englishDigits(e.target.value).replace(/\D/g, ''));
            setLimit(PAGE);
          }}
        />
      </label>

      <p className="mt-3 text-xs text-foreground-light">
        {number ? 'Remarks are not searched while a document number is typed.' : 'Words or numbers in Remarks'}
      </p>
      <div className={`mt-1 grid grid-cols-2 gap-2 ${number ? 'opacity-50' : ''}`}>
        {inputs.map((input, i) => (
          <div key={input.id} className="flex items-center gap-1">
            <input
              className={`${inputClass} tabular`}
              aria-label={`Search ${i + 1}`}
              placeholder="Word or number"
              value={input.value}
              autoFocus={i > 0}
              onChange={(e) => change(input.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && input.value) add();
              }}
            />
            {inputs.length > 1 && (
              <Button variant="ghost" aria-label={`Remove search ${i + 1}`} onClick={() => remove(input.id)}>
                ✕
              </Button>
            )}
          </div>
        ))}
      </div>
      <Button size="tiny" className="mt-2" onClick={add}>
        <Icon name="plus" />
        Add another
      </Button>

      {searching && (
        <p className="mt-4 text-[13px] text-foreground-light" aria-live="polite">
          {matches.length
            ? `${matches.length.toLocaleString('en-IN')} ${matches.length === 1 ? 'document has' : 'documents have'} ${these}. Press one to see it on the website.`
            : `No document has ${these}${!typedNumber && terms.length > 1 ? ' together' : ''}.`}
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
              <span className="tabular flex items-center justify-between gap-2 text-sm font-semibold">
                Document {match.no} / {match.year}
                {isTicked.has(keyOf(match)) && (
                  <span className="flex items-center gap-1 text-xs text-success-600">
                    <Icon name="check" className="h-3.5 w-3.5" />
                    Ticked
                  </span>
                )}
              </span>
              <span
                className={`mt-1 wrap-break-word text-xs text-foreground-light ${match.spans.length ? 'block' : 'line-clamp-3'}`}
              >
                {!match.spans.length && match.remarks}
                {match.spans.length > 0 && excerpt(match.remarks, match.spans).map(([text, hit], i) =>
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
