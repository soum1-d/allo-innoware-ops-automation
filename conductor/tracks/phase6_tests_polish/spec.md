# Phase 6 Specification: Automated Tests 1–8 Runner & Recruiter Polish

## Gravitas Policy Record
```json
{
  "planning": "compact",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "none",
  "reason_codes": ["verification-suite", "final-polish", "tdd-required"]
}
```

## Objective
Provide a one-click in-sheet verification runner covering all 8 assignment test cases (`Tests 1–8`), a dedicated `Test_Verification_Report` sheet tab, clean baseline formatting, and a complete `README.md` + submission walkthrough for `hr.ops.allo@gmail.com`.

## Deliverables
- `apps_script/08_test_runner.gs` — `executeAssignmentVerificationSuite`, `buildTestReportRows`, `runAllAssignmentTests` (writes `Test_Verification_Report` + logs to `Automation_Run_Log`).
- Updated `apps_script/00_config.gs` & `04_entry_points.gs` — Adds `SHEET_NAMES.TEST_REPORT` and menu items `6. Run Full Tests 1–8 Verification Suite` + `7. Reset Demo Baseline`.
- Updated `apps_script/dist/AlloOpsSystem.gs` — Final ES2019-safe single-paste bundle.
- `tests/phase6_test_runner.test.js` — TDD test suite verifying all 8 test cases pass on healthy config and fail explicitly on invalid config.
- Live Google Sheet `Test_Verification_Report` tab formatted cleanly via `gsheets`.
- `README.md` & `docs/SUBMISSION_GUIDE.md` — Recruiter-ready architecture guide, Web App deployment checklist, and submission email template.

## Acceptance Criteria
1. `executeAssignmentVerificationSuite` programmatically verifies Tests 1–8 (`8/8 PASS`) using live `Task_Master` and `Config_&_SLA` rules without leaving stray test cycles in `Cycle_Tracker_&_Log`.
2. Adversarial test confirms the verification suite reports `FAIL` if a core invariant breaks (no hardcoded PASS).
3. Combined Node test suite (`tests/*.test.js`) passes 100% after final edits, and `AlloOpsSystem.gs` compiles cleanly in ES2019 single-scope V8.
4. Live Google Sheet has all 8 tabs formatted and error-free (`ERRORS: []`).
