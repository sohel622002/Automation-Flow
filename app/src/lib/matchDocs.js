// Finds the documents whose remarks mention any of the given numbers. Remarks mix
// Gujarati, Devanagari and English digits, so all are read as English ones. Each
// digit is one character either way, so positions still fit the original text.
export const englishDigits = (text) =>
  String(text).replace(/[૦-૯०-९]/g, (d) => String.fromCharCode(48 + (d.charCodeAt(0) & 15) - 6));

// Whole numbers only: 40 is not found in 401, 2040 or 27.40, but is in "40/2".
const pattern = (number) =>
  new RegExp(`(?<![0-9])(?<![0-9]\\.)${number.replace(/\//g, '\\/')}(?![0-9])(?!\\.[0-9])`, 'g');

// Only the rows naming every one of the numbers, in the website's order.
export function matchDocuments(rows, numbers) {
  const wanted = [...new Set(numbers.map((n) => englishDigits(n).replace(/^\/+|\/+$/g, '')).filter(Boolean))];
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
