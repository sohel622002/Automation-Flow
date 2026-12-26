// How a flow's `select` steps relate to each other, for the list UI.
export const STALE_AFTER_DAYS = 30;

export const selectSteps = (flow) => flow.steps.filter((s) => s.type === 'select' && s.field);

// The flow's cascade, top first, e.g. District, Sub Registrar Office, Mouje.
export function cascadeChain(flow) {
  const steps = selectSteps(flow);
  const childOf = (step) => steps.find((s) => s.parentField === step.field);
  const chain = [];
  let step = steps.find((s) => !s.parentField && childOf(s));
  while (step && !chain.includes(step)) {
    chain.push(step);
    step = childOf(step);
  }
  return chain;
}

// What the sync account has to provide: everything the flow fills or selects
// that is not itself one of the synced lists (login, Application Type, ...).
export function syncAccountFields(flow) {
  const chain = cascadeChain(flow);
  const inChain = new Set(chain.map((s) => s.field));
  // Only what comes before the last list: a sync never gets further than that.
  const used = flow.steps.slice(0, flow.steps.indexOf(chain.at(-1))).filter(
    (s) => ['fill', 'select'].includes(s.type) && !inChain.has(s.field) && !s.fixedValue
  );
  return [...new Set(used.map((s) => s.field))];
}

// The value a step always chooses for this field, if it has one.
export const fixedValueOf = (flow, field) => selectSteps(flow).find((s) => s.field === field)?.fixedValue;

// Flows with both of these fields log in with a saved user instead of typed text.
export const usesAccounts = (flow) => ['user_name', 'password'].every((f) => flow.field_list.includes(f));

// Columns the run fills in by reading the website; nobody types them.
export const isReadFromSite = (flow, field) => flow.steps.some((s) => s.type === 'extract' && s.field === field);

export const daysSince = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

export function syncedLabel(iso) {
  if (!iso) return 'Never synced';
  const days = daysSince(iso);
  return days === 0 ? 'Synced today' : `Synced ${days} day${days === 1 ? '' : 's'} ago`;
}
