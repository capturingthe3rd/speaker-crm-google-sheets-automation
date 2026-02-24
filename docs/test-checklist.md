# Test Checklist (Deterministic)

## Preconditions
- `DRY_RUN=true` for first pass.
- Sample rows loaded for one event.

## Cases
1. New speaker
- Expected: validation pass, email queue created, calendar queue created, processor logs success.

2. Rerun processor
- Expected: no duplicate side-effects; already successful idempotency keys are skipped.

3. Update session time
- Increment `version`, adjust `session_start`/`session_end`.
- Expected: calendar event updates existing event ID.

4. Cancel speaker
- Set `status=CANCELLED`.
- Expected: calendar event cancelled; no new calendar create.

5. Invalid email
- Set malformed email.
- Expected: validation error in `AuditLog`; no queue item generated for that speaker.

6. Missing HU template
- Set speaker language to HU and deactivate HU template.
- Expected: fallback to EN template and log warning.

7. Simulated transient error
- Temporarily force a retryable error (test stub/manual condition).
- Expected: retry with backoff then success or `DEAD_LETTER` if retries exhausted.

8. Concurrent processor invocation
- Trigger two runs quickly.
- Expected: one run acquires lock; second exits with lock warning.
