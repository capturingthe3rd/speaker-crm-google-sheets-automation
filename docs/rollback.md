# Rollback

## Immediate Safe Disable
1. Set `DRY_RUN=true` in `Config`.
2. Stop running `Process Queue` from menu.
3. If time-based triggers were added, disable them in Apps Script Triggers.

## Revert Script Version
1. Open Apps Script -> Deployments / Versions.
2. Select last known-good version.
3. Redeploy web app/execution deployment if used.
4. Re-run `Validate Data` and a dry-run queue process.

## Data Recovery Notes
- `AuditLog` is append-only and should not be deleted.
- `DispatchQueue` can be replayed by setting failed rows back to `PENDING` only after root-cause is fixed.
- Avoid deleting `calendar_event_id`/`last_email_message_id` unless intentional re-issue is approved.
