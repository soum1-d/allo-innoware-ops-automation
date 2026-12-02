# Technology Stack

## Primary Operating Layer
- **Google Sheets** (`Asia/Kolkata`, explicit `yyyy-mm-dd` formatting) — Primary UI, KPI formulas, conditional formatting, data validation, and operational ledger.
- **Google Apps Script (V8 Runtime)** — Recurrence engine, `onEdit` single-point completion handler, `MailApp`/`GmailApp` alert & escalation dispatcher, `doGet` 1-click email acknowledgement endpoint, `doPost` WhatsApp/Make/n8n webhook receiver, and in-sheet `Test_Runner` custom menu.

## Local Tooling & Verification
- **Antigravity Plugins:** `gsheets` CLI (live spreadsheet provisioning, schema writes, batch formatting, formula & state verification), `gmail` CLI (Phase 4+ alert email verification), `coderabbit` (code quality review).
- **Version Control:** Git repository in `/Users/soumendudas/Documents/allo_ai` tracking Conductor specs, Apps Script source (`apps_script/`), and automated unit tests (Node.js/pure-JS logic tests for recurrence/SLA math before deploying to Apps Script).

## Configuration Defaults (Phase 1)
- **Working Days:** `MON,TUE,WED,THU,FRI` + configurable Holidays list (`Config_&_SLA!F2:G`).
- **Test Email Routing:** `soumendudas757+manager@gmail.com`, `soumendudas757+leadership@gmail.com`, `soumendudas757+empA@gmail.com` .. `+empD@gmail.com` (all deliver directly to `soumendudas757@gmail.com`).
