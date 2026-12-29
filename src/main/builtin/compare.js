// Whether two flows do the same thing; the name does not count.
const sameFlow = (a, b) =>
  JSON.stringify([a.target_url, a.field_list, a.steps]) === JSON.stringify([b.target_url, b.field_list, b.steps]);

module.exports = { sameFlow };
