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
