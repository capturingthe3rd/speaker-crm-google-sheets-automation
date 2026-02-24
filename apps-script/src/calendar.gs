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
