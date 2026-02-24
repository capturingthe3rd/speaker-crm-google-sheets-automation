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
