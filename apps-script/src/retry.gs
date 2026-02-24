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
