var TABLE_SCHEMAS = {
  Events: [
    'event_id', 'event_name', 'timezone', 'start_date', 'end_date', 'venue',
    'default_language', 'status', 'calendar_id', 'updated_at'
  ],
  Speakers: [
    'speaker_id', 'event_id', 'first_name', 'last_name', 'email', 'language_pref',
    'topic_title', 'session_start', 'session_end', 'session_timezone', 'status',
    'calendar_event_id', 'last_email_template', 'last_email_message_id', 'last_contacted_at',
    'version', 'updated_at'
  ],
  Templates: [
    'template_key', 'language', 'subject_template', 'body_template', 'is_active', 'updated_at'
  ],
  DispatchQueue: [
    'queue_id', 'speaker_id', 'event_id', 'action_type', 'template_key', 'idempotency_key',
    'scheduled_at', 'attempt_count', 'status', 'last_error', 'created_at', 'updated_at'
  ],
  AuditLog: [
    'log_id', 'timestamp', 'severity', 'module', 'action', 'entity_type', 'entity_id',
    'idempotency_key', 'result', 'details_json'
  ],
  Config: ['key', 'value']
};

var CONFIG_DEFAULTS = {
  DRY_RUN: 'true',
  MAX_BATCH_SIZE: '20',
  MAX_RETRIES: '4',
  ALLOWED_DOMAINS: '',
  DEFAULT_FROM_NAME: 'Speaker Operations'
};

function initializeSchema() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABLE_SCHEMAS).forEach(function (tabName) {
    var sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    }
    ensureHeaders(sheet, TABLE_SCHEMAS[tabName]);
  });

  seedConfigDefaults();

  SpreadsheetApp.getActive().toast('Schema verified/initialized', 'Speaker Ops', 5);
}

function ensureHeaders(sheet, headers) {
  var range = sheet.getRange(1, 1, 1, headers.length);
  var current = range.getValues()[0];
  var mismatch = current.join('|') !== headers.join('|');
  if (mismatch) {
    range.setValues([headers]);
  }
}

function seedConfigDefaults() {
  var configSheet = getSheetOrThrow('Config');
  var rows = readSheetRows('Config');
  var existing = {};
  rows.forEach(function (row) {
    if (row.key) existing[row.key] = String(row.value);
  });

  var valuesToAppend = [];
  Object.keys(CONFIG_DEFAULTS).forEach(function (key) {
    if (existing[key] === undefined || existing[key] === '') {
      valuesToAppend.push([key, CONFIG_DEFAULTS[key]]);
    }
  });

  if (valuesToAppend.length > 0) {
    configSheet.getRange(configSheet.getLastRow() + 1, 1, valuesToAppend.length, 2).setValues(valuesToAppend);
  }
}
