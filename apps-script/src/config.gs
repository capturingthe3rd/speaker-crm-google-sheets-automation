function getConfig(key, fallback) {
  var rows = readSheetRows('Config');
  for (var i = 0; i < rows.length; i += 1) {
    if (rows[i].key === key) {
      return String(rows[i].value);
    }
  }
  return fallback;
}

function getBool(key, fallback) {
  var value = String(getConfig(key, fallback ? 'true' : 'false')).toLowerCase();
  return value === 'true' || value === '1' || value === 'yes';
}

function getInt(key, fallback) {
  var parsed = parseInt(getConfig(key, String(fallback)), 10);
  return isNaN(parsed) ? fallback : parsed;
}

function getAllowedDomains() {
  var raw = getConfig('ALLOWED_DOMAINS', '').trim();
  if (!raw) return [];
  return raw.split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
}
