// Turns a flow's raw fields and steps into what a person needs to see.
import { cascadeChain, fixedValueOf, isReadFromSite, usesAccounts } from './flowLists';

const LOGIN = ['user_name', 'password'];

export const label = (field) =>
  field === 'user_name' ? 'User name' : field.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

// The fields of a flow, grouped the way a form presents them.
export function fieldGroups(flow) {
  const chain = cascadeChain(flow).map((s) => s.field);
  const byAccount = usesAccounts(flow);
  const rest = flow.field_list.filter((f) => !(byAccount && LOGIN.includes(f)) && !chain.includes(f));
  return {
    byAccount,
    location: chain.filter((f) => flow.field_list.includes(f)),
    fixed: rest.filter((f) => fixedValueOf(flow, f)),
    read: rest.filter((f) => isReadFromSite(flow, f)),
    details: rest.filter((f) => !fixedValueOf(flow, f) && !isReadFromSite(flow, f)),
  };
}

// What still has to be typed or chosen before a run can succeed. Dropdowns left
// empty are not listed: the run simply pauses so they can be picked there.
export function missingFields(flow, data) {
  const { byAccount } = fieldGroups(flow);
  const typed = flow.steps
    .filter((s) => s.type === 'fill' && !(byAccount && LOGIN.includes(s.field)) && !data[s.field])
    .map((s) => label(s.field));
  return [...(byAccount && !data.account_id ? ['User'] : []), ...new Set(typed)];
}

export function rowSummary(flow, entry) {
  const groups = fieldGroups(flow);
  const data = entry.data;
  const place = [...groups.location].reverse().map((f) => data[f]).filter(Boolean);
  const typed = groups.details.filter((f) => data[f]);
  const title = place[0] || data[typed[0]] || `Row ${entry.id}`;
  const subtitle = place.slice(1).join(', ');
  const facts = (place[0] ? typed : typed.slice(1)).slice(0, 4).map((f) => ({ label: label(f), value: data[f] }));
  const total = [...groups.read].reverse().find((f) => data[f]);
  return { title, subtitle, facts, amount: total ? { label: label(total), value: data[total] } : null };
}

// The run as a handful of stages rather than every technical step.
export function stages(flow) {
  const chain = cascadeChain(flow);
  const last = (test) => flow.steps.reduce((found, s, i) => (test(s) ? i : found), -1);
  const signIn = ['Sign in', last((s) => s.type === 'waitForSelector' && s.loginCheck)];
  const opening = flow.steps.findIndex((s) => s.type === 'openReport');
  const list = opening >= 0 ? [signIn, ['Open the application', opening], ['Choose documents', flow.steps.length - 1]] : [
    signIn,
    [chain.length ? 'Choose location' : null, chain.length ? flow.steps.indexOf(chain.at(-1)) : -1],
    ['Fill in details', last((s) => s.type === 'fill' || s.type === 'radio')],
    ['Check the form', last((s) => s.type === 'verifyText') - 1],
    ['Payment', flow.steps.length - 1],
  ];
  const result = [];
  let from = 0;
  for (const [name, to] of list) {
    if (!name || to < from) continue;
    result.push({ name, from, to });
    from = to + 1;
  }
  return result;
}

export function describeStep(step) {
  switch (step.type) {
    case 'goto':
      return 'Open the website';
    case 'waitForSelector':
      return step.loginCheck ? 'Wait for you to sign in' : 'Wait for the page';
    case 'waitForNavigation':
      return 'Wait for the next page';
    case 'click':
      return step.text ? `Press ${step.text}` : 'Press a button on the page';
    case 'fill':
      return `Type ${label(step.field)}`;
    case 'select':
      return `Choose ${label(step.field)}`;
    case 'radio':
      return `Choose ${label(step.field)}`;
    case 'focus':
      return 'Put the cursor where you type';
    case 'delay':
      return 'Short pause';
    case 'manualPause':
      return 'Stop for you';
    case 'openReport':
      return 'Open the paid application';
    case 'reviewResults':
      return 'Search the property';
    case 'resumeApplication':
      return 'Continue an earlier application';
    case 'verifyForm':
      return 'Check the form matches';
    case 'verifyText':
      return 'Check the details before payment';
    case 'check':
      return `Tick ${step.text}`;
    case 'readApplicationNo':
      return 'Note the Application No';
    case 'extract':
      return step.field ? `Read ${label(step.field)}` : 'Read the result';
    default:
      return step.type;
  }
}
