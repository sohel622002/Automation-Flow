// Finds the documents whose remarks mention all the given words and numbers.
// Remarks mix Gujarati, Devanagari and English digits, so all are read as English
// ones. Each digit is one character either way, so positions still fit the
// original text.
export const englishDigits = (text) =>
  String(text).replace(/[૦-૯०-९]/g, (d) => String.fromCharCode(48 + (d.charCodeAt(0) & 15) - 6));

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// A typed term as it is compared: spaces tidied, no stray "." or "/" at the ends.
const tidy = (term) =>
  englishDigits(term)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\/+|[./]+$/g, '')
    .toLowerCase();

function pattern(term) {
  // Numbers match whole and by value: 40 is in "40/2" and "40.00" but not in
  // 401, 2040, 27.40 or 40.5; 190.50 and 190.5 are the same.
  const number = term.match(/^(\d+(?:\/\d+)*)(?:\.(\d+))?$/);
  if (number) {
    const [, whole, part = ''] = number;
    const decimals = part.replace(/0+$/, '');
    const tail = decimals ? `\\.${decimals}0*` : '(?:\\.0+)?';
    return new RegExp(`(?<![0-9])(?<![0-9]\\.)${escape(whole)}${tail}(?![0-9])(?!\\.[0-9])`, 'g');
  }
  // Words match wherever they appear, without cutting a number in half.
  const before = /^\d/.test(term) ? '(?<![0-9])' : '';
  const after = /\d$/.test(term) ? '(?![0-9])' : '';
  return new RegExp(`${before}${escape(term).replace(/\\\//g, '/')}${after}`, 'gi');
}

// Only the rows mentioning every one of the terms, in the website's order.
export function matchDocuments(rows, terms) {
  const wanted = [...new Set(terms.map(tidy).filter(Boolean))];
  if (!wanted.length) return [];
  const patterns = wanted.map(pattern);
  const found = [];
  rows.forEach((row, index) => {
    const text = englishDigits(row.remarks);
    const spans = [];
    for (const re of patterns) {
      const all = [...text.matchAll(re)];
      if (!all.length) return;
      all.forEach((m) => spans.push([m.index, m.index + m[0].length]));
    }
    found.push({ ...row, index, spans: spans.sort((a, b) => a[0] - b[0]) });
  });
  return found;
}

// Documents whose number contains the digits typed, so a number only partly
// known is still found. The exact one comes first, then those starting with it.
export function matchNumber(rows, digits) {
  if (!digits) return [];
  const rank = (no) => (no === digits ? 0 : no.startsWith(digits) ? 1 : 2);
  return rows
    .map((row, index) => ({ ...row, index, spans: [] }))
    .filter((row) => englishDigits(row.no).includes(digits))
    .sort((a, b) => rank(englishDigits(a.no)) - rank(englishDigits(b.no)) || a.index - b.index);
}

// The text around every mention, cut into plain and matched pieces.
export function excerpt(text, spans, around = 40) {
  const windows = [];
  for (const [start, end] of spans) {
    const last = windows.at(-1);
    if (last && start - around <= last.to) {
      last.to = Math.min(text.length, Math.max(last.to, end + around));
      last.hits.push([start, end]);
    } else {
      windows.push({ from: Math.max(0, start - around), to: Math.min(text.length, end + around), hits: [[start, end]] });
    }
  }
  const parts = [];
  let shownTo = 0;
  for (const { from, to, hits } of windows) {
    if (from > shownTo) parts.push([' … ', false]);
    let at = Math.max(from, shownTo);
    for (const [start, end] of hits) {
      if (start < at) continue;
      parts.push([text.slice(at, start), false], [text.slice(start, end), true]);
      at = end;
    }
    parts.push([text.slice(at, to), false]);
    shownTo = to;
  }
  if (shownTo < text.length) parts.push([' …', false]);
  return parts;
}
