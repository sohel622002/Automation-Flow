import Icon from './Icon';

// The words a person would use for each state. Amber is only ever "your turn".
const STATES = {
  pending: ['Ready to run', 'bg-surface-300 text-foreground-light'],
  incomplete: ['Incomplete', 'border border-dashed border-border-stronger text-foreground-lighter'],
  running: ['Running', 'bg-brand-200 text-brand-link'],
  paused: ['Your turn', 'bg-warning-500 text-[#2b1d00]'],
  done: ['Done', 'bg-success-200 text-success-600'],
  paid: ['Paid', 'bg-success-200 text-success-600'],
  failed: ['Failed', 'bg-destructive-200 text-destructive-600'],
  stopped: ['Stopped', 'bg-surface-300 text-foreground-light'],
};

export default function StatusPill({ status }) {
  const [text, style] = STATES[status] || STATES.pending;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${style}`}>
      {(status === 'done' || status === 'paid') && <Icon name="check" className="h-3 w-3" />}
      {text}
    </span>
  );
}
