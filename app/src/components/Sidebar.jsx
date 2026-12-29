import { useState } from 'react';
import Icon from './Icon';

const GROUPS = [
  ['Work', [{ key: 'data', label: 'Searches', icon: 'searches' }]],
  [
    'Set up',
    [
      { key: 'reference', label: 'Lists', icon: 'lists' },
      { key: 'users', label: 'Users', icon: 'users' },
      { key: 'sheet', label: 'Google Sheet', icon: 'sheet' },
      { key: 'builder', label: 'Automation', icon: 'setup' },
    ],
  ],
];

// The app's mark, the same circle as the exe icon.
function Logo() {
  return (
    <svg viewBox="0 0 64 64" className="h-8 w-8 shrink-0" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#7e22ce" />
      <text x="32" y="40" textAnchor="middle" fontSize="23" fontWeight="700" fill="#fff">
        GSR
      </text>
    </svg>
  );
}

export default function Sidebar({ activeTab, onTabChange, flows, currentFlowId, onFlowChange, needsYou, compact }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));

  function toggleTheme() {
    document.documentElement.classList.toggle('dark', !dark);
    localStorage.theme = dark ? 'light' : 'dark';
    setDark(!dark);
  }

  return (
    <nav className={`flex shrink-0 flex-col gap-0.5 p-3 ${compact ? 'w-16' : 'w-56'}`}>
      <div className={`flex items-center gap-2.5 pb-2 pt-1 ${compact ? 'justify-center' : 'px-1.5'}`} title="Garvi Search Report">
        <Logo />
        {!compact && <span className="font-display text-sm font-semibold leading-tight">Garvi Search Report</span>}
      </div>
      {GROUPS.map(([heading, pages]) => (
        <div key={heading} className="mt-3 flex flex-col gap-0.5">
          {!compact && <div className="px-2.5 pb-1 text-xs text-foreground-muted">{heading}</div>}
          {pages.map((page) => {
            const active = activeTab === page.key && !compact;
            return (
              <button
                key={page.key}
                type="button"
                onClick={() => onTabChange(page.key)}
                title={page.label}
                aria-current={activeTab === page.key ? 'page' : undefined}
                className={`focus-ring relative flex h-9 items-center gap-2.5 rounded-md border px-2.5 text-[13px] cursor-pointer ${compact ? 'justify-center' : ''} ${
                  active
                    ? 'border-border bg-surface-100 font-semibold text-foreground shadow-xs'
                    : 'border-transparent text-foreground-light hover:bg-surface-300 hover:text-foreground'
                }`}
              >
                <Icon name={page.icon} className={`h-4 w-4 ${active ? 'text-brand-link' : ''}`} />
                {!compact && page.label}
                {page.key === 'data' && needsYou && (
                  <span
                    className={`rounded-full bg-warning-500 ${compact ? 'absolute right-1.5 top-1.5 h-2 w-2' : 'ml-auto px-2 text-[11px] font-semibold text-[#2b1d00]'}`}
                  >
                    {!compact && 'Your turn'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}

      <div className="mt-auto flex flex-col gap-2">
        {!compact && flows.length > 1 && (
          <label className="px-1 text-xs text-foreground-lighter">
            Website form
            <select
              value={currentFlowId ?? ''}
              onChange={(e) => onFlowChange(Number(e.target.value))}
              className="focus-ring mt-1 w-full rounded-md border border-border-control bg-control px-2 py-1.5 text-[13px] text-foreground"
            >
              {flows.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          onClick={toggleTheme}
          title={dark ? 'Use light theme' : 'Use dark theme'}
          className="focus-ring flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] text-foreground-lighter hover:bg-surface-200 cursor-pointer"
        >
          <Icon name="sun" />
          {!compact && (dark ? 'Light theme' : 'Dark theme')}
        </button>
      </div>
    </nav>
  );
}
