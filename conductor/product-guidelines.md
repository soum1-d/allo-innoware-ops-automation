# Product Guidelines

## Operational & UX Principles
1. **Single-Point Employee UX:** Employees must operate from one tab (`Employee_Action_Hub`) only. Never force employees to edit `Task_Master` or `Cycle_Tracker_&_Log`.
2. **Zero Formula Row-Shift Bugs:** Never place editable input columns directly alongside dynamic `FILTER()`/`QUERY()` spills. Materialize active queue rows via Apps Script keyed by `Cycle_ID`.
3. **Zero Hardcoded Parameters:** All cutoffs, working days (`MON–FRI`), holidays, grace windows, and recipient emails live in `Config_&_SLA`.
4. **Idempotency First:** Every automation script must be safe to execute repeatedly without duplicating cycles, completion records, or emails.
5. **Auditability & Transparency:** Every script run, alert, escalation, acknowledgement, and completion stamps immutable timestamps and actors into `Cycle_Tracker_&_Log` and `Automation_Run_Log`.

## Visual & Spreadsheet Standards
- Consistent `yyyy-mm-dd` date format and `yyyy-mm-dd hh:mm` timestamp format in `Asia/Kolkata` timezone.
- Color-coded visual hierarchy:
  - Dark Navy headers (`#1E293B`) with white bold text.
  - Editable employee/manager input cells highlighted in soft sky/cream (`#EEF6FF`) so users know instantly where to type.
  - System/locked columns styled in subtle slate (`#F8FAFC`).
  - Conditional formatting status pills for `COMPLETED` (green), `DUE_TODAY` (amber), `OVERDUE` (red), `PENDING` (neutral blue/gray), `ACKNOWLEDGED` (teal/green).
