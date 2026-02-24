function getSheetOrThrow(name) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) {
    throw new Error('Missing required sheet: ' + name);
  }
  return sheet;
}

function getHeaderMap(sheet) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var map = {};
  headers.forEach(function (h, idx) {
    map[h] = idx + 1;
  });
  return map;
}

function readSheetRows(name) {
  var sheet = getSheetOrThrow(name);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  return values.map(function (row, idx) {
    var obj = { _row: idx + 2 };
    headers.forEach(function (h, i) {
      obj[h] = row[i];
    });
    return obj;
  });
}

function updateRowByKey(sheetName, keyColumn, keyValue, updates) {
  var sheet = getSheetOrThrow(sheetName);
  var rows = readSheetRows(sheetName);
  var target = null;
  for (var i = 0; i < rows.length; i += 1) {
    if (String(rows[i][keyColumn]) === String(keyValue)) {
      target = rows[i];
      break;
    }
  }
  if (!target) return false;

  var headerMap = getHeaderMap(sheet);
  Object.keys(updates).forEach(function (col) {
    if (headerMap[col]) {
      sheet.getRange(target._row, headerMap[col]).setValue(updates[col]);
    }
  });

  return true;
}

function mapBy(rows, key) {
  var out = {};
  rows.forEach(function (row) { out[row[key]] = row; });
  return out;
}

function nowIso() {
  return new Date().toISOString();
}

function uuid() {
  return Utilities.getUuid();
}

function toInt(value, fallback) {
  var parsed = parseInt(value, 10);
  return isNaN(parsed) ? fallback : parsed;
}

function toBool(value) {
  var normalized = String(value || '').toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

function safeString(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function normalizeLang(lang) {
  var normalized = String(lang || '').toUpperCase();
  if (normalized === 'HU' || normalized === 'EN') return normalized;
  if (normalized === 'AUTO' || normalized === '') return 'AUTO';
  return 'AUTO';
}

function jsonStringify(obj) {
  return JSON.stringify(obj || {});
}

function chunk(arr, size) {
  var out = [];
  for (var i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

function isPastOrNow(isoOrDate) {
  if (!isoOrDate) return true;
  var d = new Date(isoOrDate);
  if (String(d) === 'Invalid Date') return true;
  return d.getTime() <= Date.now();
}
