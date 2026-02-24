# Speaker Automation MVP (Google Sheets + Apps Script)

Lean, rerun-safe automation for speaker operations using Google Workspace.

## Portfolio Note
This repository is a portfolio-safe demo implementation. Local automation artifacts,
auth/session files, and machine-specific paths are intentionally excluded.

## What This MVP Does
- Tracks speakers/events in Google Sheets.
- Validates data before any side-effect.
- Queues email and calendar jobs with idempotency keys.
- Processes jobs in batches with locking + retry/backoff.
- Sends multilingual (HU/EN) templated emails.
- Upserts/cancels Google Calendar events without duplicates.
- Writes structured audit logs for every processed action.

## MVP Boundary (Locked)
Included:
- Single Sheet operating model.
- Menu-driven operations.
- Deterministic queue processing.
- Basic operator docs + rollback steps.

Excluded:
- Custom web UI.
- External CRM integration.
- AI scoring/enrichment.
- Complex approvals.

## Demo Acceptance Criteria (Locked)
1. Re-running processor does not duplicate emails/events.
2. Updating speaker session updates existing calendar event.
3. Cancelling a speaker cancels existing event and does not create a new one.
4. Non-technical operator can run workflow from menu only.
5. Every queue action has a corresponding AuditLog entry.

## Assumptions
- Sheet has one row per speaker per event.
- `speaker_id` and `event_id` are stable unique identifiers.
- Event calendar is identified by `Events.calendar_id`.
- Operators use menu commands and not direct code edits.

## Known Limitations
- Retry backoff is bounded by Apps Script execution constraints.
- No automatic trigger provisioning in this MVP (manual run from menu by default).
- No external monitoring export (phase-2 item).

## Repo Layout
- `apps-script/`: Apps Script project files.
- `docs/`: setup, runbook, tests, rollback.
- `samples/`: sample CSV data and templates.

## Architecture Visual
- Workflow diagram: `docs/workflow-diagram.md`

## Fast Start
See `docs/setup.md`.
