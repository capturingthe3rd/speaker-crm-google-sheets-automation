# Streamlined Execution Roadmap

## Phase A: Build Core (Today)
- Lock scope + acceptance checks.
- Scaffold repo + schema + config defaults.
- Implement validation, queueing, processor, idempotency, retries.
- Implement email/calendar side-effects + audit logging.

## Phase B: Demo Hardening (Next)
- Load sample data.
- Execute critical test path:
  - new speaker
  - rerun safety
  - update session
  - cancellation
  - lock/concurrency
- Fix any defects.

## Phase C: Demo Package (Final)
- Final operator flow script (3-5 min).
- Prepare screenshot/log evidence for no-duplicate proof.
- Deliver runbook + rollback docs.
