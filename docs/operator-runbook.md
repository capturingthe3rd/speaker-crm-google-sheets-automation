# Operator Runbook

## Daily Flow
1. Update rows in `Events`, `Speakers`, and `Templates`.
2. Run `Speaker Ops -> Validate Data`.
3. Fix any validation issues shown in `AuditLog`.
4. Run `Speaker Ops -> Queue Emails`.
5. Run `Speaker Ops -> Sync Calendar`.
6. Run `Speaker Ops -> Process Queue` (repeat until no `PENDING` rows remain).

## Recommended Controls
- Keep `DRY_RUN=true` for rehearsals.
- Use `ALLOWED_DOMAINS` in test mode to prevent accidental broad sends.
- Do not edit `DispatchQueue` statuses manually unless troubleshooting with admin.

## Troubleshooting
- If queue items fail with transient errors:
  - Re-run `Process Queue`; retries are automatic.
- If queue item reaches `DEAD_LETTER`:
  - Read `last_error` and `AuditLog.details_json`.
  - Correct source data.
  - Requeue by running Queue/Sync action again.
- If calendar event was deleted externally:
  - Re-run `Sync Calendar`; event is recreated once and ID is replaced.

## Status Meanings
- `PENDING`: waiting to process.
- `PROCESSING`: in-flight.
- `DONE`: successfully applied.
- `FAILED`: temporary failure, may retry.
- `DEAD_LETTER`: permanent or exhausted retries.
