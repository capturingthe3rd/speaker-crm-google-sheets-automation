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
