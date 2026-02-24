# Demo Walkthrough (3-5 Minutes)

## Setup (before call)
- Load script files.
- Run `Initialize / Verify Schema` once.
- Import sample rows.
- Set `Events.calendar_id`.
- Keep `DRY_RUN=true` for first safety pass.

## Show Sequence
1. Open `Speakers` and `Events` tabs.
- Say: "This is the single ops model; no custom app needed."

2. Run `Speaker Ops -> Validate Data`.
- Expected: toast with 0 errors on clean fixture.
- Proof: `AuditLog` rows for validation run.

3. Run `Speaker Ops -> Queue Emails` and `Sync Calendar`.
- Expected: new `PENDING` rows in `DispatchQueue`.

4. Run `Speaker Ops -> Process Queue`.
- Expected: rows move to `DONE`.
- Proof: audit entries include action type + idempotency key.

5. Run `Process Queue` again immediately.
- Expected: no duplicate side-effects, no new `DONE` effects for same key.
- Say: "Rerun-safe by idempotency keys and lock."

6. Edit one confirmed speaker session time and increase `version` by 1.
- Run `Sync Calendar` + `Process Queue`.
- Expected: calendar action is `updated` (same record lifecycle, no duplicate invite).

7. Set one confirmed speaker to `CANCELLED`.
- Run `Sync Calendar` + `Process Queue`.
- Expected: action `cancelled`; no create action for canceled status.

8. Optional production toggle
- Set `DRY_RUN=false` and point out `ALLOWED_DOMAINS` guard.

## Close
- "This MVP is intentionally lean: reliable queue + audit + no duplicates."
- "Phase 2 adds reporting/approvals/integrations if needed."
