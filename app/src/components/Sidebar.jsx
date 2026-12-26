import { useState } from 'react';
import Icon from './Icon';

const PAGES = [
  { key: 'data', label: 'Searches', icon: 'searches' },
  { key: 'reference', label: 'Lists', icon: 'lists' },
  { key: 'users', label: 'Users', icon: 'users' },
  { key: 'builder', label: 'Automation', icon: 'setup' },
];

// The app's mark, the same circle as the exe icon.
function Logo() {
  return (
    <svg viewBox="0 0 64 64" className="h-9 w-9 shrink-0" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#2845b8" />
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
    <nav className={`flex shrink-0 flex-col gap-1 border-r border-border bg-surface-100 p-2.5 ${compact ? 'w-14' : 'w-52'}`}>
      <div className={`flex items-center gap-2.5 pb-3 pt-1 ${compact ? 'justify-center' : 'px-1'}`} title="Garvi Search Report">
        <Logo />
        {!compact && <span className="text-[15px] font-semibold leading-tight">Garvi Search Report</span>}
      </div>
      {PAGES.map((page) => (
        <button
          key={page.key}
          type="button"
          onClick={() => onTabChange(page.key)}
          title={page.label}
          aria-current={activeTab === page.key ? 'page' : undefined}
          className={`focus-ring relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm cursor-pointer ${
            activeTab === page.key && !compact
              ? 'bg-brand-200 font-semibold text-brand-link'
              : 'text-foreground-light hover:bg-surface-200 hover:text-foreground'
          }`}
        >
          <Icon name={page.icon} />
          {!compact && page.label}
          {page.key === 'data' && needsYou && (
            <span
              className={`rounded-full bg-warning-500 ${compact ? 'absolute right-1 top-1 h-2.5 w-2.5' : 'ml-auto px-2 text-[11px] font-semibold text-[#2b1d00]'}`}
            >
              {!compact && 'Your turn'}
            </span>
          )}
        </button>
      ))}

      <div className="mt-auto flex flex-col gap-2">
        {!compact && flows.length > 0 && (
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
