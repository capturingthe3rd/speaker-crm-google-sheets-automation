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
