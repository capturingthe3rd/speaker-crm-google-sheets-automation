# Workflow Diagram (Simple View)

```mermaid
flowchart TD
  A["Operator updates Sheets\n(Events, Speakers, Templates)"] --> B["Validate Data"]
  B -->|"Valid"| C["Queue Emails + Sync Calendar"]
  B -->|"Invalid"| Z["AuditLog shows clear errors\nOperator fixes data"]
  Z --> A

  C --> D["DispatchQueue (PENDING jobs)"]
  D --> E["Process Queue"]
  E --> F{"Lock acquired?"}
  F -->|"No"| G["Stop safely\n(no race condition)"]
  F -->|"Yes"| H{"Job already done\n(same idempotency key)?"}

  H -->|"Yes"| I["Skip duplicate effect"]
  H -->|"No"| J{"Action type"}
  J -->|"SEND_EMAIL"| K["Render HU/EN template\nSend (or DRY_RUN)"]
  J -->|"SYNC_CALENDAR"| L["Create/Update/Cancel calendar event"]

  K --> M["Update speaker metadata\n(last_email_*)"]
  L --> N["Update speaker metadata\n(calendar_event_id)"]

  M --> O["Mark queue item DONE"]
  N --> O
  I --> O

  O --> P["Append AuditLog row\n(success/warn/error)"]

  E --> Q{"Error?"}
  Q -->|"Retryable"| R["Backoff + retry\n(status=PENDING)"]
  Q -->|"Permanent or max retries"| S["DEAD_LETTER\nwith reason"]
  R --> P
  S --> P
```

## Why this workflow exists

This design is built to prevent expensive operational mistakes while keeping daily use simple.

- One source of truth: everything starts in one Google Sheet.
- Safety first: data is validated before any email/calendar action.
- No duplicates: idempotency keys stop repeated sends/invites on rerun.
- No race conditions: lock prevents two processors from acting at once.
- Recoverable errors: retryable failures back off automatically.
- Clear accountability: every action is written to `AuditLog`.

## Easy way to explain it on a call

"We update rows, validate, queue actions, then process safely. If it already happened, it won’t happen again. If something fails, it retries or lands in dead-letter with a clear reason. Every step is logged."
