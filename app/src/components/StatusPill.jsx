const STYLES = {
  pending: 'bg-surface-300 text-foreground-light',
  running: 'bg-brand-200 text-brand-link',
  paused: 'bg-warning-200 text-warning-600',
  done: 'bg-brand-200 text-brand-link',
  failed: 'bg-destructive-200 text-destructive-500',
  stopped: 'bg-surface-300 text-foreground-light',
};

export default function StatusPill({ status }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${STYLES[status] || STYLES.pending}`}
    >
      {status}
    </span>
  );
}
