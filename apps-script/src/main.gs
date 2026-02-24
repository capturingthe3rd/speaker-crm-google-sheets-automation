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
