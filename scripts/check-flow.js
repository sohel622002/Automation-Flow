// `npm run check-flow`: catches mistakes made while editing flow.json by hand.
const { flow } = require('../src/main/builtin/flow.json');

const TYPES = [
  'goto', 'waitForSelector', 'waitForNavigation', 'click', 'fill', 'select', 'focus', 'radio', 'delay',
  'manualPause', 'extract', 'resumeApplication', 'verifyForm', 'verifyText', 'check', 'readApplicationNo',
];

const errors = [];
if (!flow.name?.trim()) errors.push('The flow has no name.');
if (!flow.target_url?.startsWith('https://')) errors.push('target_url must start with https://');
flow.steps.forEach((step, i) => {
  const at = `Step ${i + 1} (${step.type})`;
  if (!TYPES.includes(step.type)) errors.push(`${at}: unknown type.`);
  const needsField = ['fill', 'select', 'radio'].includes(step.type);
  if ((needsField || step.field) && !flow.field_list.includes(step.field)) errors.push(`${at}: unknown field "${step.field}".`);
  if ((needsField || step.type === 'waitForSelector') && !step.selector) errors.push(`${at}: no selector.`);
});
// Without these, a run could file twice or pay for the wrong details.
for (const type of ['resumeApplication', 'verifyForm', 'verifyText', 'readApplicationNo']) {
  if (!flow.steps.some((s) => s.type === type)) errors.push(`The "${type}" step is missing.`);
}
if (!flow.steps.some((s) => s.createsApplication)) errors.push('No click is marked "createsApplication".');
if (!flow.steps.some((s) => s.payment)) errors.push('No pause is marked "payment".');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`flow.json is fine: ${flow.steps.length} steps.`);
