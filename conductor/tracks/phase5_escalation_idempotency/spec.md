# Phase 5 Specification: Leadership Escalation & Idempotency Guardrails

## Gravitas Policy Record
```json
{
  "planning": "compact",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "none",
  "reason_codes": ["escalation-engine", "idempotency-guardrails", "tdd-required"]
}
```

## Objective
Implement Leadership Escalation (Test 6), complete Escalation Timing SLA logic (Test 7), and verify end-to-end idempotency across repeated monitor executions (Test 8).

## Escalation Triggers
An open (`cycleStatus !== 'COMPLETED' && cycleStatus !== 'SKIPPED'`) cycle escalates to `Leadership_Email` if `leadershipEscalatedAt` is empty AND either:
1. **`UNRESOLVED_PAST_SLA`**:
   - Daily tasks (`cycleDays === 1`): unresolved by `10:00` on the next working day after `dueDate` (or `cutoffTimestamp + LEADERSHIP_ESC_DAILY_HOURS` snapped to working day `10:00`).
   - Portal tasks (`cycleDays > 1`): unresolved after `LEADERSHIP_ESC_PORTAL_HOURS` (`24` working hours) past `cutoffTimestamp`.
2. **`MANAGER_ACK_SLA_BREACHED`**:
   - `managerAlertSentAt` is present, `managerAckStatus !== 'ACKNOWLEDGED'`, and `nowTs >= addWorkingHoursToTs(managerAlertSentAt, managerAckSlaHours, config)` (`4` working hours).

## Deliverables
- `apps_script/07_leadership_escalation.gs` — `computeDailyEscalationDeadline`, `computePortalEscalationDeadline`, `evaluateEscalationTrigger`, `buildLeadershipEscalationEmail`, `prepareLeadershipEscalations`, `simulateLeadershipEscalation`.
- Updated `apps_script/06_sla_alerts_ack.gs` — Unifies `runSlaMonitor()` to evaluate both Manager Alerts and Leadership Escalations under one `LockService` transaction.
- Updated `apps_script/04_entry_points.gs` — Adds `5. Test 6: Simulate Leadership Escalation` to `Allo Ops System` menu.
- Updated `apps_script/dist/AlloOpsSystem.gs` — Rebuilt ES2019-safe bundle.
- `tests/phase5_escalation.test.js` — TDD test suite verifying Daily next-working-day escalation, Portal 24-working-hour escalation, Manager Ack SLA breach escalation, acknowledged-task non-escalation before Resolution SLA, grouped leadership emails, and strict `Leadership_Escalated_At` idempotency.

## Acceptance Criteria
1. Escalates cleanly on either `UNRESOLVED_PAST_SLA` or `MANAGER_ACK_SLA_BREACHED` (and tags both reasons if both fired).
2. Does NOT escalate prematurely if Manager acknowledged within 4 working hours and Portal task is still inside its 24-working-hour resolution window.
3. Groups escalated cycles per `Leadership_Email` into one summary email per run and stamps `Leadership_Escalated_At` + `SLA_Outcome = ESCALATED`.
4. Repeated runs of `runSlaMonitor` / `prepareLeadershipEscalations` produce zero duplicate alerts and zero duplicate escalation emails (`duplicatesBlocked` counted).
5. All tests across Phases 2–5 pass 100% with ES2019 syntax compatibility.
