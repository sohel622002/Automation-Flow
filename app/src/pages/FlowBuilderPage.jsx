import { useState } from 'react';
import Button from '../components/Button';
import PageHeader from '../components/PageHeader';
import { panelClass } from '../components/ui';
import { describeStep } from '../lib/rows';

// Read only. The form is edited in src/main/builtin/flow.json.
export default function FlowBuilderPage({ flows }) {
  const [openId, setOpenId] = useState(null);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Automation"
        description="The steps the app performs on each website. They are fixed and change only with the app."
      />
      <ul className={`${panelClass} divide-y divide-border`}>
        {flows.map((f) => (
          <li key={f.id} className="px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{f.name}</p>
                <p className="truncate text-xs text-foreground-lighter">
                  {f.steps.length} steps on {f.target_url}
                </p>
              </div>
              <Button aria-expanded={openId === f.id} onClick={() => setOpenId(openId === f.id ? null : f.id)}>
                {openId === f.id ? 'Hide steps' : 'View steps'}
              </Button>
            </div>
            {openId === f.id && (
              <ol className="mt-3 space-y-1 text-sm text-foreground-light">
                {f.steps.map((step, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="tabular w-6 shrink-0 text-right text-foreground-lighter">{i + 1}.</span>
                    <span>{describeStep(step)}</span>
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
