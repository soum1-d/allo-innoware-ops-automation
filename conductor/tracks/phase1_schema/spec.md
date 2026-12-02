# Phase 1 Specification: Data Architecture & Live Google Sheet Schema

## Gravitas Policy Record
```json
{
  "planning": "compact",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "none",
  "reason_codes": ["greenfield-scaffold", "schema-and-sheet-creation"]
}
```

## Objective
Design, create, seed, format, and verify the relational 7-tab Google Sheet (`Allo Innoware — Recurring Ops & Escalation System`) that serves as the single source of truth and primary operating interface for Employees, Managers, Leadership, and Google Apps Script automation.

## Sheet Tabs & Responsibilities
1. `Employee_Action_Hub` — Single-point employee operating view (materialized actionable cycles + inline proof/completion columns + live status/KPI header).
2. `Manager_Dashboard` — Unified manager visibility (KPI formulas, per-employee scorecard formulas, active alert/acknowledgement queue).
3. `Task_Master` — Master definitions of all recurring tasks (4 assignment core tasks + 1 edge-case demonstration task).
4. `Cycle_Tracker_&_Log` — Immutable operational ledger (1 row per task cycle; tracks due dates, status, completion proof, alert/escalation idempotency timestamps, and manager acknowledgement).
5. `Config_&_SLA` — Zero-hardcoding parameter table (`MON–FRI`, `Asia/Kolkata`, cutoffs, SLA hours, email routing, holiday calendar).
6. `Automation_Run_Log` — Execution audit log for idempotency verification.
7. `README_&_SLA_Design` — Executive summary, SLA reasoning (Test 7), and operating instructions inside the Sheet.

## Acceptance Criteria
- Spreadsheet created in Google Drive under connected account (`dassoumendu987@gmail.com`) with `Asia/Kolkata` timezone.
- All 7 tabs exist with exact headers, frozen header rows, proper column widths, data validations, conditional formatting, and working non-error (`#ERROR!`/`#REF!`/`#NAME?`) Google Sheets formulas.
- `Task_Master` contains all 4 Minimum Scenario tasks (`Daily Operations Update`, `Portal Task A`, `Portal Task B`, `Portal Task C`) plus 1 edge-case demo task (`TSK-005`).
- `Cycle_Tracker_&_Log`, `Employee_Action_Hub`, and `Manager_Dashboard` are seeded with clean initial active cycles so the sheet is immediately usable and ready for Phase 2 Apps Script automation.
- Every tab and formula result is read back and verified via `gsheets readonly`.
