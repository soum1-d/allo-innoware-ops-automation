# Phase 2 Specification: Recurrence Engine & Single-Point Completion

## Gravitas Policy Record
```json
{
  "planning": "compact",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "none",
  "reason_codes": ["core-engine", "tdd-required", "apps-script-v8"]
}
```

## Objective
Implement and TDD-verify the core recurring cycle progression engine and single-point completion handler in Google Apps Script (`apps_script/`), supporting working-day Daily logic (`MON–FRI` + holidays), drift-free 7/15/30-day fixed-due recurrence, completion-anchored recurrence, strict proof validation, materialized view synchronization, and lock-safe idempotency.

## Deliverables
- `apps_script/00_config.gs` — Sheet constants, IST date/time helpers, `Config_&_SLA` & `Task_Master` parsers, `Automation_Run_Log` writer.
- `apps_script/01_recurrence.gs` — Working-day/holiday calendar checks, `computeNextDueDate`, `buildNextCycleRow`, `generateMissingOpenCycles`.
- `apps_script/02_completion_engine.gs` — `validateProof`, `processSinglePointCompletion`, `processManagerAckInSheet` with duplicate-cycle/completion prevention.
- `apps_script/03_sync_views.gs` — `recomputeCycleStatuses`, `buildEmployeeActionHubRows` (draft-preserving), `buildManagerQueueRows`.
- `apps_script/04_entry_points.gs` — `onOpen` custom menu, idempotent `installTriggers`, `handleSheetEdit` (`LockService`-guarded installable `onEdit`), `refreshAllViews`.
- `apps_script/dist/AlloOpsSystem.gs` — Clean single-file Apps Script bundle for 1-paste deployment in Google Sheets (`Extensions -> Apps Script`).
- `tests/phase2_engine.test.js` — Comprehensive Node.js (`node --test`) unit & integration test suite covering Tests 1, 2, 3 (proof validation), and 8 (idempotency).

## Acceptance Criteria
1. TDD Red/Green verified: unit tests written first and confirmed failing before implementation, then passing 100% after implementation.
2. Daily tasks (`TSK-001`) skip `SAT`/`SUN` and configured holidays (`2026-12-25`, `2027-01-01`, `2027-01-26`), and late completion on a subsequent working day does not skip that day's own daily cycle.
3. 7/15/30-day `FIXED_DUE_DATE` tasks (`TSK-002`..`TSK-004`) advance from `Previous Due Date + Cycle Days` (snapped to working day) to avoid schedule drift; `COMPLETION_DATE` (`TSK-005`) anchors to `Completed Date + Cycle Days`.
4. Single-point completion rejects missing/short proofs (resetting `Mark_Done` to `FALSE`), updates `Cycle_Tracker_&_Log`, creates the next cycle, and refreshes `Employee_Action_Hub` while preserving unsaved drafts on other rows.
5. Re-running completion or cycle generation on the same cycle never creates duplicate cycles or duplicate completion records.
6. Code passes Google JS / Apps Script V8 compatibility checks (zero `import`/`export` syntax inside `.gs` runtime path, zero `var`, trailing commas, strict `===`).
