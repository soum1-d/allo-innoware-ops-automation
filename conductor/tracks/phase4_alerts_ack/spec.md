# Phase 4 Specification: SLA Timing, Same-Day Manager Alerts & Acknowledgement

## Gravitas Policy Record
```json
{
  "planning": "compact",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "none",
  "reason_codes": ["sla-engine", "email-dispatch", "webapp-doget-ack", "tdd-required"]
}
```

## Objective
Implement Tests 4, 5, and 7 (Manager Alert & Acknowledgement portion):
- Business-hour SLA calculator (`09:00–18:00` on `MON–FRI` skipping holidays).
- Same-day Manager Alert engine firing after `Cutoff_Time + MANAGER_ALERT_GRACE_MINS (30m)`, grouped cleanly into one digest email per manager, guarded by `Manager_Alert_Sent_At` for zero duplicate emails.
- Bidirectional Manager Acknowledgement via both 1-click Web App `doGet(e)` link (token-verified) and in-sheet `Manager_Dashboard` checkbox, plus subsequent underlying task resolution visibility.

## Deliverables
- `apps_script/06_sla_alerts_ack.gs` — SLA timestamp math, alert eligibility selector, manager digest email builder/dispatcher, token-verified `processEmailAckRequest` & `doGet(e)`, and `simulateSameDayManagerAlert`.
- Updated `apps_script/04_entry_points.gs` — Adds `4. Test 4: Simulate Same-Day Manager Alert` menu item and periodic `runSlaMonitor` trigger.
- Updated `apps_script/dist/AlloOpsSystem.gs` — Rebuilt ES2019-safe bundle.
- `tests/phase4_alerts_ack.test.js` — TDD unit tests covering business-hour math, same-day alert trigger timing, manager email grouping, `Manager_Alert_Sent_At` deduplication, `doGet` token auth/idempotency, and subsequent task resolution tracking.

## Acceptance Criteria
1. Tasks incomplete after `Cutoff + Grace (17:30)` trigger a same-day manager alert grouped per manager, stamping `Manager_Alert_Sent_At`, `Ack_Token`, `Manager_Ack_Status = AWAITING_ACK`, and `SLA_Outcome = BREACHED_OPEN`.
2. Re-running alert evaluation on the same breached cycle sends zero duplicate emails (`duplicatesBlocked` incremented).
3. `doGet` acknowledgement validates `cycleId` + `ackToken`, rejects tampered tokens, records `Manager_Ack_At` / `Manager_Ack_By` idempotently, and displays current underlying task completion status.
4. Business-hour SLA helper accurately spans overnight and weekend/holiday boundaries.
5. Combined test suite (`phase2`, `phase3`, `phase4`) passes 100% with ES2019 validation.
