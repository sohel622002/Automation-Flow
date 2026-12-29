// Garvi Search Report: keeps the "Searches" tab of this spreadsheet up to date.
//
// In the Google Sheet: Extensions > Apps Script. Replace everything there with
// this file and press Save. Then Deploy > New deployment > Web app, with
// "Execute as: Me" and "Who has access: Anyone". Copy the web app URL into the
// app. Keep that URL to yourself: whoever has it can write to this sheet.
//
// Lines are matched by the ID column. You may sort the sheet, or add columns of
// your own; only the columns the app sends are written.

var TAB = 'Searches';

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.app !== 'garvi-search-report') throw new Error('Not from the app');
    save(body.columns, body.rows);
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function reply(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

// Text is never read as a formula or a number.
function safe(value) {
  return typeof value === 'string' && value !== '' ? "'" + value : value;
}

function save(columns, rows) {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(TAB) || book.insertSheet(TAB);

  var headers = sheet.getLastColumn() ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
  columns.forEach(function (name) {
    if (headers.indexOf(name) < 0) headers.push(name);
  });
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);

  var count = Math.max(sheet.getLastRow() - 1, 0);
  var idColumn = headers.indexOf('ID') + 1;
  var ids = count
    ? sheet.getRange(2, idColumn, count, 1).getValues().map(function (r) { return String(r[0]); })
    : [];
  var places = rows.map(function (row) {
    var at = ids.indexOf(row.ID);
    if (at < 0) at = ids.push(row.ID) - 1;
    return at;
  });
  if (!ids.length) return;

  // One column at a time, so columns added by hand are left alone.
  columns.forEach(function (name) {
    var range = sheet.getRange(2, headers.indexOf(name) + 1, ids.length, 1);
    var values = range.getValues();
    rows.forEach(function (row, i) {
      values[places[i]][0] = row[name] === undefined ? '' : row[name];
    });
    range.setValues(values.map(function (r) { return [safe(r[0])]; }));
  });
}
