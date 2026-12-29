import Application from './Application';
import Button from './Button';
import Modal from './Modal';
import StatusPill from './StatusPill';
import { label, missingFields } from '../lib/rows';

// Everything about one search, as a table of what each field holds.
export default function SearchDetails({ flow, entry, groups, userName, status, added, locked, onChange, onEdit, onClose }) {
  const missing = missingFields(flow, entry.data);
  const rows = [
    ...(groups.byAccount ? [['User', userName || 'No user']] : []),
    ...[...groups.location, ...groups.details, ...groups.read].map((f) => [label(f), entry.data[f]]),
    ...(entry.result ? [['Result', entry.result]] : []),
    ...(entry.application?.documents?.length
      ? [['Documents ticked', entry.application.documents.map((d) => `${d.no} / ${d.year}`).join(', ')]]
      : []),
  ];

  return (
    <Modal
      wide
      title="Search details"
      description={`Added on ${added}`}
      onClose={onClose}
      footer={
        <>
          <Button disabled={locked} onClick={onEdit}>
            Edit search
          </Button>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="mb-3">
        <StatusPill status={status} />
      </div>
      {entry.status === 'failed' && entry.error_message && (
        <p className="mb-3 text-[13px] text-destructive-600">{entry.error_message.replace('Check needed: ', '')}</p>
      )}
      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-left text-[13px]">
          <tbody className="divide-y divide-border-secondary">
            {rows.map(([name, value]) => (
              <tr key={name}>
                <th scope="row" className="w-44 bg-surface-75 px-3 py-2 align-top text-xs font-medium text-foreground-lighter">
                  {name}
                </th>
                <td className="wrap-anywhere px-3 py-2 align-top">
                  {value || <span className="text-foreground-muted">Not set</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {missing.length > 0 && <p className="mt-3 text-[13px] text-warning-600">Still needed: {missing.join(', ')}</p>}
      <Application key={entry.application?.applicationNo || 'none'} entry={entry} locked={locked} onChange={onChange} />
    </Modal>
  );
}
