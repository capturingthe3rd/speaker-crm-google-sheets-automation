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
