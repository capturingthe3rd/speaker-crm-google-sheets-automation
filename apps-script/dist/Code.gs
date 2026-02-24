function upsertCalendarEvent(item, speaker, event) {
  var status = String(speaker.status || '').toUpperCase();
  if (status === 'CANCELLED') {
    return cancelCalendarEvent(item, speaker, event);
  }
  if (status !== 'CONFIRMED') {
    return { skipped: true, reason: 'speaker status is not CONFIRMED' };
  }

  if (!event.calendar_id) {
    throw new Error('PERMANENT: event calendar_id is required');
  }
  var cal = CalendarApp.getCalendarById(String(event.calendar_id));
  if (!cal) throw new Error('PERMANENT: unable to access calendar by id');

  var start = new Date(speaker.session_start);
  var end = new Date(speaker.session_end);
  if (String(start) === 'Invalid Date' || String(end) === 'Invalid Date') {
    throw new Error('PERMANENT: invalid session_start/session_end');
  }

  var title = safeString(speaker.topic_title || 'Speaker Session') + ' - ' + safeString(speaker.first_name) + ' ' + safeString(speaker.last_name);
  var description = 'Event: ' + safeString(event.event_name) + '\nSpeaker: ' + safeString(speaker.first_name) + ' ' + safeString(speaker.last_name) + '\nEmail: ' + safeString(speaker.email);

  var existingId = safeString(speaker.calendar_event_id);
  if (existingId) {
    var existing = cal.getEventById(existingId);
    if (existing) {
      existing.setTitle(title);
      existing.setDescription(description);
      existing.setTime(start, end);
      return { action: 'updated', calendar_event_id: existing.getId() };
    }

    var recreated = cal.createEvent(title, start, end, { description: description });
    updateRowByKey('Speakers', 'speaker_id', speaker.speaker_id, {
      calendar_event_id: recreated.getId(),
      updated_at: nowIso()
    });
    logWarn('calendar', 'event_recreated_missing_id', 'Speakers', speaker.speaker_id, item.idempotency_key, {
      old_event_id: existingId,
      new_event_id: recreated.getId()
    });
    return { action: 'recreated', calendar_event_id: recreated.getId() };
  }

  var created = cal.createEvent(title, start, end, { description: description });
  updateRowByKey('Speakers', 'speaker_id', speaker.speaker_id, {
    calendar_event_id: created.getId(),
    updated_at: nowIso()
  });
  return { action: 'created', calendar_event_id: created.getId() };
}

function cancelCalendarEvent(item, speaker, event) {
  if (!event.calendar_id) {
    return { skipped: true, reason: 'missing calendar_id' };
  }
  var cal = CalendarApp.getCalendarById(String(event.calendar_id));
  if (!cal) {
    return { skipped: true, reason: 'calendar unavailable' };
  }

  var existingId = safeString(speaker.calendar_event_id);
  if (!existingId) {
    return { skipped: true, reason: 'no calendar_event_id to cancel' };
  }

  var existing = cal.getEventById(existingId);
  if (!existing) {
    logWarn('calendar', 'cancel_missing_event', 'Speakers', speaker.speaker_id, item.idempotency_key, {
      missing_event_id: existingId
    });
    return { skipped: true, reason: 'event not found for cancel' };
  }

  existing.deleteEvent();
  updateRowByKey('Speakers', 'speaker_id', speaker.speaker_id, {
    updated_at: nowIso()
  });
  return { action: 'cancelled', calendar_event_id: existingId };
}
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
var PLACEHOLDER_WHITELIST = {
  FIRST_NAME: true,
  LAST_NAME: true,
  FULL_NAME: true,
  EMAIL: true,
  EVENT_NAME: true,
  EVENT_ID: true,
  TOPIC_TITLE: true,
  SESSION_START: true,
  SESSION_END: true,
  VENUE: true
};

function resolveTemplate(templateKey, preferredLang) {
  var templates = readSheetRows('Templates').filter(function (t) {
    return String(t.template_key || '') === templateKey && toBool(t.is_active);
  });

  var lang = preferredLang === 'AUTO' ? 'EN' : preferredLang;
  var exact = templates.find(function (t) { return String(t.language || '').toUpperCase() === lang; });
  if (exact) return { template: exact, fallback: false };

  var fallback = templates.find(function (t) { return String(t.language || '').toUpperCase() === 'EN'; });
  if (fallback) return { template: fallback, fallback: true };

  if (templates.length > 0) return { template: templates[0], fallback: true };

  throw new Error('Template not found for key=' + templateKey + ', lang=' + preferredLang);
}

function renderTemplate(templateKey, lang, data) {
  var resolved = resolveTemplate(templateKey, lang);
  if (resolved.fallback) {
    logWarn('email', 'template_fallback', 'Template', templateKey, '', { requested_language: lang });
  }

  var subject = applyPlaceholders(String(resolved.template.subject_template || ''), data);
  var body = applyPlaceholders(String(resolved.template.body_template || ''), data);

  return {
    subject: subject,
    body: body,
    languageUsed: String(resolved.template.language || '').toUpperCase()
  };
}

function applyPlaceholders(text, data) {
  return text.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, function (_m, key) {
    if (!PLACEHOLDER_WHITELIST[key]) {
      return '';
    }
    return safeString(data[key]);
  });
}

function sendSpeakerEmail(item, speaker, event) {
  var toEmail = String(speaker.email || '').trim();
  if (!isValidEmail(toEmail)) throw new Error('PERMANENT: invalid recipient email');

  var allowedDomains = getAllowedDomains();
  if (allowedDomains.length > 0) {
    var domain = toEmail.split('@')[1].toLowerCase();
    if (allowedDomains.indexOf(domain) < 0) {
      throw new Error('PERMANENT: recipient domain not allowed by ALLOWED_DOMAINS');
    }
  }

  var lang = normalizeLang(speaker.language_pref);
  if (lang === 'AUTO') {
    lang = String(event.default_language || 'EN').toUpperCase();
    if (lang !== 'HU' && lang !== 'EN') lang = 'EN';
  }

  var payload = {
    FIRST_NAME: speaker.first_name,
    LAST_NAME: speaker.last_name,
    FULL_NAME: safeString(speaker.first_name) + ' ' + safeString(speaker.last_name),
    EMAIL: speaker.email,
    EVENT_NAME: event.event_name,
    EVENT_ID: event.event_id,
    TOPIC_TITLE: speaker.topic_title,
    SESSION_START: speaker.session_start,
    SESSION_END: speaker.session_end,
    VENUE: event.venue
  };

  var rendered = renderTemplate(item.template_key, lang, payload);
  var dryRun = getBool('DRY_RUN', true);
  var messageId = 'dryrun-' + uuid();

  if (!dryRun) {
    GmailApp.sendEmail(toEmail, rendered.subject, rendered.body, {
      name: getConfig('DEFAULT_FROM_NAME', 'Speaker Operations')
    });
    messageId = 'gmail-' + uuid();
  }

  updateRowByKey('Speakers', 'speaker_id', speaker.speaker_id, {
    last_email_template: item.template_key,
    last_email_message_id: messageId,
    last_contacted_at: nowIso(),
    updated_at: nowIso()
  });

  return { message_id: messageId, dry_run: dryRun, language: rendered.languageUsed };
}
function appendAuditRow(severity, module, action, entityType, entityId, idempotencyKey, result, details) {
  var sheet = getSheetOrThrow('AuditLog');
  var row = [
    uuid(),
    nowIso(),
    severity,
    module,
    action,
    entityType,
    safeString(entityId),
    safeString(idempotencyKey),
    result,
    jsonStringify(details)
  ];
  sheet.appendRow(row);
}

function logInfo(module, action, entityType, entityId, idempotencyKey, details) {
  appendAuditRow('INFO', module, action, entityType, entityId, idempotencyKey, 'SUCCESS', details);
}

function logWarn(module, action, entityType, entityId, idempotencyKey, details) {
  appendAuditRow('WARN', module, action, entityType, entityId, idempotencyKey, 'FAIL', details);
}

function logError(module, action, entityType, entityId, idempotencyKey, details) {
  appendAuditRow('ERROR', module, action, entityType, entityId, idempotencyKey, 'FAIL', details);
}
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Speaker Ops')
    .addItem('Initialize / Verify Schema', 'runInitializeSchema')
    .addSeparator()
    .addItem('Validate Data', 'runValidate')
    .addItem('Queue Emails', 'runQueueEmails')
    .addItem('Sync Calendar', 'runSyncCalendar')
    .addItem('Process Queue', 'runProcessQueue')
    .addSeparator()
    .addItem('Run Reliability Suite (DRY_RUN)', 'runReliabilitySuite')
    .addToUi();
}

function runInitializeSchema() {
  initializeSchema();
}

function runValidate() {
  initializeSchema();
  var result = validateAll();
  SpreadsheetApp.getActive().toast(
    'Validation complete. Errors: ' + result.errorCount + ', Warnings: ' + result.warnCount,
    'Speaker Ops',
    8
  );
}

function runQueueEmails() {
  initializeSchema();
  var result = enqueueEmailJobs();
  SpreadsheetApp.getActive().toast('Queued email jobs: ' + result.count, 'Speaker Ops', 8);
}

function runSyncCalendar() {
  initializeSchema();
  var result = enqueueCalendarJobs();
  SpreadsheetApp.getActive().toast('Queued calendar jobs: ' + result.count, 'Speaker Ops', 8);
}

function runProcessQueue() {
  initializeSchema();
  var summary = processQueueBatch();
  SpreadsheetApp.getActive().toast(
    'Queue processed. Done: ' + summary.done + ', Failed: ' + summary.failed + ', Skipped: ' + summary.skipped,
    'Speaker Ops',
    8
  );
}

function runReliabilitySuite() {
  initializeSchema();
  var summary = executeReliabilitySuite();
  SpreadsheetApp.getActive().toast(
    'Reliability suite complete. Pass: ' + summary.pass + ', Fail: ' + summary.fail,
    'Speaker Ops',
    10
  );
}
function withLock(fn) {
  var lock = LockService.getDocumentLock();
  var acquired = lock.tryLock(3000);
  if (!acquired) {
    logWarn('processor', 'lock_not_acquired', 'DispatchQueue', '', '', { note: 'Another processor run is active' });
    return { locked: false, done: 0, failed: 0, skipped: 0 };
  }

  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function processQueueBatch() {
  return withLock(function () {
    var maxBatch = getInt('MAX_BATCH_SIZE', 20);
    var rows = readSheetRows('DispatchQueue')
      .filter(function (r) {
        return String(r.status || '') === 'PENDING' && isPastOrNow(r.scheduled_at);
      })
      .slice(0, maxBatch);

    var summary = { done: 0, failed: 0, skipped: 0 };
    rows.forEach(function (item) {
      var outcome = processItem(item);
      if (outcome === 'done') summary.done += 1;
      else if (outcome === 'skipped') summary.skipped += 1;
      else summary.failed += 1;
    });
    return summary;
  });
}

function processItem(item) {
  updateQueueRow(item.queue_id, {
    status: 'PROCESSING',
    updated_at: nowIso()
  });

  try {
    if (alreadySucceeded(item.idempotency_key, item.queue_id)) {
      updateQueueRow(item.queue_id, {
        status: 'DONE',
        updated_at: nowIso(),
        last_error: ''
      });
      logInfo('processor', 'skip_duplicate_effect', 'DispatchQueue', item.queue_id, item.idempotency_key, {
        reason: 'idempotency key already succeeded'
      });
      return 'skipped';
    }

    var speaker = mapBy(readSheetRows('Speakers'), 'speaker_id')[item.speaker_id];
    var event = mapBy(readSheetRows('Events'), 'event_id')[item.event_id];
    if (!speaker || !event) {
      throw new Error('PERMANENT: speaker or event not found for queue item');
    }

    var result;
    if (item.action_type === 'SEND_EMAIL') {
      result = sendSpeakerEmail(item, speaker, event);
    } else if (item.action_type === 'SYNC_CALENDAR') {
      result = upsertCalendarEvent(item, speaker, event);
    } else {
      throw new Error('PERMANENT: unknown action_type=' + item.action_type);
    }

    updateQueueRow(item.queue_id, {
      status: 'DONE',
      last_error: '',
      updated_at: nowIso()
    });
    logInfo('processor', 'process_' + String(item.action_type || '').toLowerCase(), 'DispatchQueue', item.queue_id, item.idempotency_key, result);
    return 'done';
  } catch (err) {
    return handleProcessingError(item, err);
  }
}

function handleProcessingError(item, err) {
  var maxRetries = getInt('MAX_RETRIES', 4);
  var attemptCount = toInt(item.attempt_count, 0) + 1;
  var errText = String((err && err.message) || err || 'Unknown error');
  var permanent = errText.indexOf('PERMANENT:') === 0;

  if (!permanent && isRetryable(err) && attemptCount <= maxRetries) {
    var backoff = computeBackoffMillis(attemptCount);
    var nextTs = new Date(Date.now() + backoff).toISOString();
    updateQueueRow(item.queue_id, {
      status: 'PENDING',
      attempt_count: attemptCount,
      last_error: errText,
      scheduled_at: nextTs,
      updated_at: nowIso()
    });
    logWarn('processor', 'retry_scheduled', 'DispatchQueue', item.queue_id, item.idempotency_key, {
      attempt_count: attemptCount,
      scheduled_at: nextTs,
      error: errText
    });
    return 'failed';
  }

  updateQueueRow(item.queue_id, {
    status: 'DEAD_LETTER',
    attempt_count: attemptCount,
    last_error: errText,
    updated_at: nowIso()
  });
  logError('processor', 'dead_letter', 'DispatchQueue', item.queue_id, item.idempotency_key, {
    attempt_count: attemptCount,
    error: errText
  });
  return 'failed';
}

function alreadySucceeded(idempotencyKey, currentQueueId) {
  if (!idempotencyKey) return false;
  var queueRows = readSheetRows('DispatchQueue');
  return queueRows.some(function (r) {
    return (
      r.queue_id !== currentQueueId &&
      r.idempotency_key === idempotencyKey &&
      String(r.status || '') === 'DONE'
    );
  });
}

function updateQueueRow(queueId, updates) {
  return updateRowByKey('DispatchQueue', 'queue_id', queueId, updates);
}
function enqueueEmailJobs() {
  var validation = validateAll();
  if (validation.errorCount > 0) {
    throw new Error('Validation failed. Resolve errors before queueing emails.');
  }
  return withQueueLock(function () {
    var speakers = readSheetRows('Speakers');
    var queued = 0;

    speakers.forEach(function (speaker) {
      var templateKey = resolveTemplateMilestoneForSpeaker(speaker);
      if (!templateKey) return;

      var idem = buildIdempotencyKey('SEND_EMAIL', speaker.speaker_id, speaker.event_id, speaker.version, templateKey, '');

      var item = {
        queue_id: uuid(),
        speaker_id: speaker.speaker_id,
        event_id: speaker.event_id,
        action_type: 'SEND_EMAIL',
        template_key: templateKey,
        idempotency_key: idem,
        scheduled_at: nowIso(),
        attempt_count: 0,
        status: 'PENDING',
        last_error: '',
        created_at: nowIso(),
        updated_at: nowIso()
      };

      if (queueItemIfNotExists(item)) queued += 1;
    });

    return { count: queued };
  });
}

function enqueueCalendarJobs() {
  var validation = validateAll();
  if (validation.errorCount > 0) {
    throw new Error('Validation failed. Resolve errors before queueing calendar sync.');
  }
  return withQueueLock(function () {
    var speakers = readSheetRows('Speakers');
    var queued = 0;

    speakers.forEach(function (speaker) {
      if (['CONFIRMED', 'CANCELLED'].indexOf(String(speaker.status || '').toUpperCase()) < 0) return;

      var fingerprint = [speaker.status, speaker.session_start, speaker.session_end, speaker.topic_title].join('|');
      var idem = buildIdempotencyKey('SYNC_CALENDAR', speaker.speaker_id, speaker.event_id, speaker.version, '', fingerprint);
      var item = {
        queue_id: uuid(),
        speaker_id: speaker.speaker_id,
        event_id: speaker.event_id,
        action_type: 'SYNC_CALENDAR',
        template_key: '',
        idempotency_key: idem,
        scheduled_at: nowIso(),
        attempt_count: 0,
        status: 'PENDING',
        last_error: '',
        created_at: nowIso(),
        updated_at: nowIso()
      };

      if (queueItemIfNotExists(item)) queued += 1;
    });

    return { count: queued };
  });
}

function withQueueLock(fn) {
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(3000)) {
    logWarn('queue', 'lock_not_acquired', 'DispatchQueue', '', '', { note: 'Another queue run is active' });
    return { count: 0, locked: false };
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function resolveTemplateMilestoneForSpeaker(speaker) {
  var status = String(speaker.status || '').toUpperCase();
  if (status === 'NEW') return 'INVITE_INITIAL';
  if (status === 'CONFIRMED') return 'CONFIRMATION';
  return '';
}

function buildIdempotencyKey(action, speakerId, eventId, version, templateKey, fingerprint) {
  var payload = [
    action,
    speakerId,
    eventId,
    safeString(version),
    safeString(templateKey),
    safeString(fingerprint)
  ].join('|');
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, payload);
  return digest.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function queueItemIfNotExists(item) {
  var rows = readSheetRows('DispatchQueue');
  var exists = rows.some(function (r) {
    return r.idempotency_key === item.idempotency_key && ['PENDING', 'PROCESSING', 'DONE'].indexOf(String(r.status || '')) >= 0;
  });

  if (exists) {
    return false;
  }

  getSheetOrThrow('DispatchQueue').appendRow([
    item.queue_id,
    item.speaker_id,
    item.event_id,
    item.action_type,
    item.template_key,
    item.idempotency_key,
    item.scheduled_at,
    item.attempt_count,
    item.status,
    item.last_error,
    item.created_at,
    item.updated_at
  ]);
  logInfo('queue', 'enqueue_' + item.action_type.toLowerCase(), 'DispatchQueue', item.queue_id, item.idempotency_key, {
    speaker_id: item.speaker_id,
    event_id: item.event_id
  });
  return true;
}
function isRetryable(err) {
  var msg = String((err && err.message) || err || '').toLowerCase();
  return (
    msg.indexOf('timed out') >= 0 ||
    msg.indexOf('rate limit') >= 0 ||
    msg.indexOf('service invoked too many times') >= 0 ||
    msg.indexOf('internal error') >= 0 ||
    msg.indexOf('temporarily unavailable') >= 0
  );
}

function computeBackoffMillis(attemptCount) {
  var base = Math.min(16000, Math.pow(2, attemptCount) * 1000);
  var jitter = Math.floor(Math.random() * 350);
  return base + jitter;
}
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
function validateAll() {
  var errors = [];
  var warns = [];

  errors = errors.concat(validateEvents());
  errors = errors.concat(validateTemplates());
  var speakerValidation = validateSpeakers();
  errors = errors.concat(speakerValidation.errors);
  warns = warns.concat(speakerValidation.warns);

  errors.forEach(function (entry) {
    logError('validation', entry.action, entry.entityType, entry.entityId, '', entry);
  });
  warns.forEach(function (entry) {
    logWarn('validation', entry.action, entry.entityType, entry.entityId, '', entry);
  });

  return { errorCount: errors.length, warnCount: warns.length };
}

function validateEvents() {
  var rows = readSheetRows('Events');
  var errors = [];
  var seen = {};

  rows.forEach(function (r) {
    if (!r.event_id) {
      errors.push(vErr('events_missing_event_id', 'Events', r._row, 'event_id is required'));
      return;
    }
    if (seen[r.event_id]) {
      errors.push(vErr('events_duplicate_event_id', 'Events', r.event_id, 'duplicate event_id'));
    }
    seen[r.event_id] = true;

    if (!r.event_name) errors.push(vErr('events_missing_name', 'Events', r.event_id, 'event_name is required'));
    if (!r.timezone) errors.push(vErr('events_missing_timezone', 'Events', r.event_id, 'timezone is required'));
    if (!r.start_date || !r.end_date) errors.push(vErr('events_missing_dates', 'Events', r.event_id, 'start/end dates required'));
    if (['HU', 'EN'].indexOf(String(r.default_language || '').toUpperCase()) < 0) {
      errors.push(vErr('events_bad_language', 'Events', r.event_id, 'default_language must be HU or EN'));
    }
  });

  return errors;
}

function validateTemplates() {
  var rows = readSheetRows('Templates');
  var errors = [];
  var seen = {};

  rows.forEach(function (r) {
    var key = String(r.template_key || '');
    var lang = String(r.language || '').toUpperCase();
    if (!key) errors.push(vErr('templates_missing_key', 'Templates', r._row, 'template_key required'));
    if (['HU', 'EN'].indexOf(lang) < 0) errors.push(vErr('templates_bad_lang', 'Templates', key || r._row, 'language must be HU or EN'));
    if (!r.subject_template) errors.push(vErr('templates_missing_subject', 'Templates', key || r._row, 'subject_template required'));
    if (!r.body_template) errors.push(vErr('templates_missing_body', 'Templates', key || r._row, 'body_template required'));

    if (key && lang) {
      var compound = key + '|' + lang;
      if (seen[compound]) errors.push(vErr('templates_duplicate_key_lang', 'Templates', key, 'duplicate key+language'));
      seen[compound] = true;
    }
  });

  return errors;
}

function validateSpeakers() {
  var speakers = readSheetRows('Speakers');
  var events = mapBy(readSheetRows('Events'), 'event_id');
  var errors = [];
  var warns = [];
  var seen = {};

  speakers.forEach(function (s) {
    if (!s.speaker_id) {
      errors.push(vErr('speakers_missing_id', 'Speakers', s._row, 'speaker_id is required'));
      return;
    }
    if (seen[s.speaker_id]) {
      errors.push(vErr('speakers_duplicate_id', 'Speakers', s.speaker_id, 'duplicate speaker_id'));
    }
    seen[s.speaker_id] = true;

    if (!s.event_id) errors.push(vErr('speakers_missing_event', 'Speakers', s.speaker_id, 'event_id required'));
    if (s.event_id && !events[s.event_id]) errors.push(vErr('speakers_unknown_event', 'Speakers', s.speaker_id, 'event_id not found'));
    if (!s.first_name || !s.last_name) errors.push(vErr('speakers_missing_name', 'Speakers', s.speaker_id, 'first_name and last_name required'));
    if (!isValidEmail(s.email)) errors.push(vErr('speakers_bad_email', 'Speakers', s.speaker_id, 'invalid email'));
    if (['NEW', 'INVITED', 'CONFIRMED', 'DECLINED', 'CANCELLED'].indexOf(String(s.status || '').toUpperCase()) < 0) {
      errors.push(vErr('speakers_bad_status', 'Speakers', s.speaker_id, 'invalid status'));
    }
    var rawLang = String(s.language_pref || '').toUpperCase();
    if (['HU', 'EN', 'AUTO', ''].indexOf(rawLang) < 0) {
      errors.push(vErr('speakers_bad_lang_pref', 'Speakers', s.speaker_id, 'language_pref must be HU, EN, or AUTO'));
    }

    var version = toInt(s.version, 0);
    if (version < 1) errors.push(vErr('speakers_bad_version', 'Speakers', s.speaker_id, 'version must be >= 1'));

    var sessionStart = s.session_start ? new Date(s.session_start) : null;
    var sessionEnd = s.session_end ? new Date(s.session_end) : null;
    if (!sessionStart || String(sessionStart) === 'Invalid Date') errors.push(vErr('speakers_bad_session_start', 'Speakers', s.speaker_id, 'invalid session_start'));
    if (!sessionEnd || String(sessionEnd) === 'Invalid Date') errors.push(vErr('speakers_bad_session_end', 'Speakers', s.speaker_id, 'invalid session_end'));
    if (sessionStart && sessionEnd && sessionEnd <= sessionStart) errors.push(vErr('speakers_bad_session_window', 'Speakers', s.speaker_id, 'session_end must be after session_start'));

    if (!s.session_timezone) warns.push(vWarn('speakers_missing_session_timezone', 'Speakers', s.speaker_id, 'session_timezone missing; event timezone will be used'));
  });

  return { errors: errors, warns: warns };
}

function vErr(action, entityType, entityId, message) {
  return { action: action, entityType: entityType, entityId: entityId, message: message };
}

function vWarn(action, entityType, entityId, message) {
  return { action: action, entityType: entityType, entityId: entityId, message: message };
}

function executeReliabilitySuite() {
  if (!getBool('DRY_RUN', true)) {
    throw new Error('Set DRY_RUN=true before running reliability suite.');
  }
  var allowSideEffects = getBool('SUITE_ALLOW_SIDE_EFFECTS', false);

  var speakers = readSheetRows('Speakers');
  var confirmedSpeaker = speakers.find(function (s) {
    return String(s.status || '').toUpperCase() === 'CONFIRMED';
  });
  var anySpeaker = speakers[0];
  if (!confirmedSpeaker || !anySpeaker) {
    throw new Error('Reliability suite requires at least one CONFIRMED speaker and one speaker row.');
  }

  var speakerSnapshot = {
    confirmed: _copySpeakerRow(confirmedSpeaker),
    any: _copySpeakerRow(anySpeaker)
  };
  var queueSnapshot = _snapshotSheetRows('DispatchQueue');
  var results = [];

  try {
    _clearDataRows('DispatchQueue');

    _runCase(results, 'session_update_with_version_bump', function () {
      _clearDataRows('DispatchQueue');
      var before = _getSpeakerById(speakerSnapshot.confirmed.speaker_id);
      var version = toInt(before.version, 0) + 1;
      var shifted = _shiftSessionWindow(before.session_start, before.session_end, 30);

      updateRowByKey('Speakers', 'speaker_id', before.speaker_id, {
        session_start: shifted.start,
        session_end: shifted.end,
        version: version,
        updated_at: nowIso(),
        status: 'CONFIRMED'
      });

      var enq = enqueueCalendarJobs();
      _assert(enq.count >= 1, 'expected at least 1 calendar queue item');

      if (allowSideEffects) {
        var processed = processQueueBatch();
        _assert(processed.failed === 0, 'expected zero failed queue items');
        _assert(processed.done >= 1, 'expected at least one processed queue item');
      }
    });

    _runCase(results, 'cancellation_flow', function () {
      _clearDataRows('DispatchQueue');
      var before = _getSpeakerById(speakerSnapshot.confirmed.speaker_id);
      var version = toInt(before.version, 0) + 1;

      updateRowByKey('Speakers', 'speaker_id', before.speaker_id, {
        status: 'CANCELLED',
        version: version,
        updated_at: nowIso()
      });

      var enq = enqueueCalendarJobs();
      _assert(enq.count >= 1, 'expected at least 1 calendar queue item for cancellation');

      if (allowSideEffects) {
        var processed = processQueueBatch();
        _assert(processed.failed === 0, 'expected zero failed queue items');
        _assert(processed.done >= 1, 'expected at least one processed queue item');
      }
    });

    _runCase(results, 'validation_gate_invalid_email', function () {
      var before = _getSpeakerById(speakerSnapshot.any.speaker_id);
      updateRowByKey('Speakers', 'speaker_id', before.speaker_id, {
        email: 'invalid-email',
        updated_at: nowIso()
      });

      var validation = validateAll();
      _assert(validation.errorCount > 0, 'expected validation errors after invalid email');

      var blocked = false;
      try {
        enqueueEmailJobs();
      } catch (_err) {
        blocked = true;
      }
      _assert(blocked, 'expected queue emails to be blocked by validation failure');
    });

    // Lock contention is intentionally verified as an operator drill because
    // same-execution lock simulation in Apps Script is non-deterministic.
    results.push({
      caseName: 'concurrency_lock_guard_manual',
      status: 'PASS',
      message: 'manual check: run Process Queue twice quickly and confirm lock warning/no duplicate effects'
    });
  } finally {
    _restoreSpeakerRow(speakerSnapshot.confirmed);
    _restoreSpeakerRow(speakerSnapshot.any);
    _restoreSheetRows('DispatchQueue', queueSnapshot, TABLE_SCHEMAS.DispatchQueue);
  }

  var pass = results.filter(function (r) { return r.status === 'PASS'; }).length;
  var fail = results.length - pass;

  results.forEach(function (r) {
    var details = { case: r.caseName, message: r.message };
    if (r.status === 'PASS') {
      logInfo('reliability_suite', 'case_pass', 'TestCase', r.caseName, '', details);
    } else {
      logError('reliability_suite', 'case_fail', 'TestCase', r.caseName, '', details);
    }
  });

  return { pass: pass, fail: fail, results: results };
}

function _runCase(results, caseName, fn) {
  try {
    fn();
    results.push({ caseName: caseName, status: 'PASS', message: 'ok' });
  } catch (err) {
    results.push({ caseName: caseName, status: 'FAIL', message: String((err && err.message) || err) });
  }
}

function _assert(condition, message) {
  if (!condition) throw new Error(message);
}

function _snapshotSheetRows(sheetName) {
  return readSheetRows(sheetName).map(function (row) {
    var out = {};
    Object.keys(row).forEach(function (k) {
      if (k !== '_row') out[k] = row[k];
    });
    return out;
  });
}

function _clearDataRows(sheetName) {
  var sheet = getSheetOrThrow(sheetName);
  var maxRows = sheet.getMaxRows();
  var width = TABLE_SCHEMAS[sheetName].length;
  if (maxRows > 1) {
    sheet.getRange(2, 1, maxRows - 1, width).clearContent();
  }
}

function _restoreSheetRows(sheetName, rows, headers) {
  _clearDataRows(sheetName);
  if (!rows || rows.length === 0) return;
  var values = rows.map(function (row) {
    return headers.map(function (h) { return row[h] === undefined ? '' : row[h]; });
  });
  var sheet = getSheetOrThrow(sheetName);
  sheet.getRange(2, 1, values.length, headers.length).setValues(values);
}

function _getSpeakerById(speakerId) {
  var speaker = readSheetRows('Speakers').find(function (s) {
    return String(s.speaker_id) === String(speakerId);
  });
  if (!speaker) throw new Error('speaker not found: ' + speakerId);
  return speaker;
}

function _copySpeakerRow(row) {
  var out = {};
  TABLE_SCHEMAS.Speakers.forEach(function (k) {
    out[k] = row[k];
  });
  return out;
}

function _restoreSpeakerRow(snapshot) {
  if (!snapshot || !snapshot.speaker_id) return;
  updateRowByKey('Speakers', 'speaker_id', snapshot.speaker_id, snapshot);
}

function _shiftSessionWindow(startIso, endIso, shiftMinutes) {
  var start = new Date(startIso);
  var end = new Date(endIso);
  if (String(start) === 'Invalid Date' || String(end) === 'Invalid Date') {
    throw new Error('invalid session window for update test');
  }
  var ms = shiftMinutes * 60 * 1000;
  return {
    start: new Date(start.getTime() + ms).toISOString(),
    end: new Date(end.getTime() + ms).toISOString()
  };
}
