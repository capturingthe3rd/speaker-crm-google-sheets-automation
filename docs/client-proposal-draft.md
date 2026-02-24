# Proposal: Speaker Operations Automation MVP (Google Sheets + Apps Script)

## Prepared for
[Client Name]

## Prepared by
[Your Name]

## Project Goal
Deliver a reliable, easy-to-operate automation system for managing speaker coordination in Google Workspace (Google Sheets + Apps Script + Gmail + Calendar), with multilingual HU/EN support and strong duplicate-prevention controls.

## Executive Summary
This proposal delivers a lean MVP focused on operational reliability and immediate business value. The solution replaces manual speaker admin loops with a controlled workflow: validation, queueing, processing, and auditing.

The MVP is intentionally scoped to ship quickly and safely:
- No custom web app UI
- No external CRM integrations
- No AI enrichment in phase 1

This keeps implementation fast, predictable, and maintainable for non-technical operators.

## Workflow (Visual)
```mermaid
flowchart TD
  A["Update Speakers/Events/Templates in Sheet"] --> B["Validate Data"]
  B -->|"Valid"| C["Queue Jobs"]
  B -->|"Invalid"| D["Fix Data Using AuditLog Errors"]
  D --> A

  C --> E["Process Queue (Lock + Batch)"]
  E --> F{"Already processed\n(idempotency key)?"}
  F -->|"Yes"| G["Skip duplicate effect"]
  F -->|"No"| H{"Action type"}
  H -->|"Email"| I["Render HU/EN Template + Send"]
  H -->|"Calendar"| J["Create/Update/Cancel Event"]
  I --> K["AuditLog"]
  J --> K
  G --> K
```

## Scope (Phase 1 MVP)
### Included
- Google Sheet schema and operating tabs:
  - Events, Speakers, Templates, DispatchQueue, AuditLog, Config
- Menu-driven commands for operators:
  - Validate Data
  - Queue Emails
  - Sync Calendar
  - Process Queue
- Templated email automation (HU/EN + fallback)
- Calendar create/update/cancel sync
- Idempotent processing (rerun-safe, no duplicate effects)
- Locking + retries + dead-letter handling
- Structured audit logging for every action
- Setup, runbook, test checklist, rollback docs

### Excluded (MVP)
- Custom frontend/web app
- External CRM/API integrations
- AI scoring/enrichment
- Multi-stage approval workflows

## Deliverables
1. Working Google Apps Script automation attached to client Sheet
2. Configured tabs and validated schema
3. Reliable queue processor with idempotency and retries
4. Operator documentation and rollback SOP
5. Demo walkthrough and test evidence

## Acceptance Criteria
1. Re-running processing does not duplicate emails/events.
2. Updating session details updates existing calendar event.
3. Cancelling a speaker cancels existing event (no new create).
4. Non-technical user can run flow from Sheet menu only.
5. AuditLog captures all key actions and outcomes.

## Implementation Plan
### Stage 1: Setup + Configuration
- Initialize schema and config
- Load templates/sample data
- Verify account permissions and calendar linkage

### Stage 2: Reliability Validation
- Execute deterministic test matrix:
  - new speaker flow
  - rerun safety
  - update flow
  - cancellation flow
  - concurrency lock behavior

### Stage 3: Handoff + Go-Live
- Final walkthrough
- Operator training notes
- Safe rollout sequence (`DRY_RUN=true` -> controlled live run)

## Timeline
- Demo-ready MVP: 48 hours
- Hardening + handoff: within 7 days total from kickoff

## Budget
- Fixed fee: **$850**

## Assumptions
- Client provides Google Sheet and Calendar access.
- Client confirms template copy/content for HU/EN.
- Volume target is moderate (approx. 60 speakers/event).

## Risk Controls
- Idempotency keys prevent duplicates
- Document lock prevents concurrent processing races
- Retry/backoff for transient failures
- Dead-letter with explicit error visibility
- DRY_RUN + ALLOWED_DOMAINS safety controls

## Out-of-Scope Expansion (Optional Phase 2)
- Dashboard/reporting layer
- Approval gates for bulk sends
- External integrations (CRM, ticketing, webhook monitoring)
- Cloud logging and alerts

## Proposal Closing
This MVP is designed to deliver immediate operational lift with low risk and high maintainability. It proves reliability first, then leaves a clear path for iterative expansion as your event operations scale.

---

## Short Message Version (Paste in Upwork Chat)
Hi [Client Name],

I can deliver a reliable Google Sheets + Apps Script MVP for your speaker operations with HU/EN templates, Calendar sync, and rerun-safe processing (no duplicate invites/sends).

What I will ship:
- Sheet-based workflow (no complex UI)
- Validation, queueing, and batch processing
- Email + calendar automation with idempotency controls
- Audit log for traceability
- Setup/runbook/rollback documentation

Timeline:
- Working demo in 48 hours
- Full hardening + handoff in 7 days

Fixed price: $850

If this works for you, I can start immediately and share the first working demo fast.
