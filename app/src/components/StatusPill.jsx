// The words a person would use for each state, told by a dot. Only "your turn"
// is filled in: it is the one state that waits on you. Amber means nothing else.
const STATES = {
  pending: ['Ready to run', 'bg-foreground-muted'],
  incomplete: ['Incomplete', 'border-[1.5px] border-foreground-muted'],
  running: ['Running', 'bg-brand-500 animate-pulse'],
  paused: ['Your turn', 'bg-warning-500'],
  done: ['Done', 'bg-success-600'],
  paid: ['Paid', 'bg-success-600'],
  failed: ['Failed', 'bg-destructive-500'],
  stopped: ['Stopped', 'bg-border-stronger'],
};

export default function StatusPill({ status }) {
  const [text, dot] = STATES[status] || STATES.pending;
  const chip = status === 'paused' ? 'rounded-full bg-warning-300 px-2.5 py-0.5 font-semibold text-warning-600' : 'text-foreground-light';
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] ${chip}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
      {text}
    </span>
  );
}
