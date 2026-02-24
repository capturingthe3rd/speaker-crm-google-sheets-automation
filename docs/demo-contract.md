# Demo Contract (Scope Lock)

## Objective
Ship a high-confidence demo that proves operational value and no-duplicate safety.

## In-Scope
- Sheet schema + menu-driven workflow.
- Validation, queueing, batch processor.
- HU/EN template rendering + fallback.
- Gmail send (or dry-run) + Calendar upsert/cancel.
- Structured audit logging.

## Out-of-Scope
- Custom web app UI.
- External integrations beyond Google Workspace.
- AI enrichment/scoring.
- Multi-stage approval workflows.

## Must-Pass Demo Checks
1. New speaker flow works end-to-end.
2. Re-run does not duplicate side-effects.
3. Session update edits existing event.
4. Cancellation removes existing event.
5. Operator runs everything from menu.
