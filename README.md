# Allo Innoware — Recurring Ops Tracking, Pending Reports & Escalation System

A Google Sheets + Google Apps Script (V8) operational automation prototype covering the full lifecycle:
`Task Due → Employee Single-Point Action → Completion & Next Cycle Generation → Pending Detection → Same-Day Manager Alert → Manager Acknowledgement → Leadership Escalation`.

- **Live Google Sheet:** https://docs.google.com/spreadsheets/d/1ISAtsTg6yZR8Q4yTLeY4dW-gatb1KYvsrDto91bkntc/edit
- **Timezone:** `Asia/Kolkata` (IST, `+05:30`) · **Workweek:** `MON–FRI` + configurable Holidays in `Config_&_SLA`

---

## 1. Workbook Architecture (8 Tabs)

| Tab | Purpose | Primary Users |
| :--- | :--- | :--- |
| **`Employee_Action_Hub`** | **Single-point operating view.** Shows actionable tasks (`OVERDUE`, `DUE_TODAY`, `PENDING`), live proof validation feedback, editable Ticket ID/Daily Proof inputs, and `Mark_Done` checkbox. | Employees (`A`–`D`) |
| **`Manager_Dashboard`** | Live operational KPIs, per-employee workload scorecard, and active breach queue with inline `Manager_Ack` checkboxes + `Subsequent_Resolution` tracking. | Operations Manager |
| **`Task_Master`** | Recurring task definitions (`TSK-001`..`TSK-005`), frequency (`1/7/15/30` days), anchor mode, regex validation rules, cutoffs, and live cycle pointers. | Ops Admin |
| **`Cycle_Tracker_&_Log`** | Immutable cycle-by-cycle ledger (`Cycle_ID`, completion proof/actor/timestamp, SLA outcome, alert/escalation idempotency timestamps, ack state). | Automation / Audit |
| **`Config_&_SLA`** | Zero-hardcoding parameter panel (`WORKING_DAYS`, holidays, cutoffs, SLA windows, recipient emails, Web App URL, dry-run & AI flags). | Ops Admin |
| **`Automation_Run_Log`** | Execution audit log tracking cycles created, alerts/escalations sent, and duplicate actions blocked. | Ops Admin / Reviewer |
| **`README_&_SLA_Design`** | In-workbook architecture summary and SLA timing brief. | Reviewer |
| **`Test_Verification_Report`** | Formatted test ledger populated by the in-sheet `Allo Ops System → 6. Run Full Tests 1–8 Verification Suite` runner. | Reviewer |

---

## 2. Key Engineering & AI-Ops Decisions

### A. Why `Employee_Action_Hub` Avoids `FILTER()` / `QUERY()` for Editable Tables
Placing editable input columns (`Ticket_ID_or_Proof`, `Mark_Done`) beside dynamic `FILTER()`/`QUERY()` formulas creates **row-shift corruption**: when row 1 completes and disappears, remaining rows shift up while manual inputs stay behind on the wrong task. Instead, `03_sync_views.gs` materializes actionable rows keyed by `Cycle_ID`, preserves unsaved employee drafts across refreshes, and uses `INDEX/MATCH` formulas only for read-only live status columns.

### B. Three Recurrence Anchor Modes (`01_recurrence.gs` — Test 1)
- **`WORKING_DAY_DAILY` (`TSK-001` Daily Operations Update):** Skips weekends (`SAT`/`SUN`) and configured holidays (`2026-12-25`, `2027-01-01`, `2027-01-26`). Late closure on a subsequent working day schedules today's working day if missing instead of skipping a day.
- **`FIXED_DUE_DATE` (`TSK-002` 7d, `TSK-003` 15d, `TSK-004` 30d):** Anchors to `Previous Due Date + Cycle Days` to eliminate schedule drift, snapping weekend/holiday landings forward to the next working day.
- **`COMPLETION_DATE` (`TSK-005` bonus demo):** Anchors to `Completion Date + Cycle Days` (snapped to working day).

### C. Dual-Layer Daily WhatsApp Completion (`05_whatsapp_webhook.gs` — Test 3)
1. **Layer 1 (Zero-Infra Sheet Proof):** Employee A shares the update in WhatsApp, pastes a short summary/timestamp once in `Employee_Action_Hub` Col `K`, and ticks `Mark_Done`. Validated against `DAILY_PROOF_MIN_LEN` (`12` chars) and spam checks.
2. **Layer 2 (Zero-Touch Production Webhook `doPost`):** Ready for WhatsApp Business API / Make / n8n. Authenticates `WEBHOOK_SECRET`, deduplicates retries by `[WA:<messageId>]`, optionally evaluates update substance via OpenAI (`AI_VALIDATION_ENABLED`, falling back cleanly to deterministic validation on outage), closes the open Daily cycle, and spawns tomorrow's working-day cycle.

### D. SLA Timing & Escalation Design (`06_sla_alerts_ack.gs`, `07_leadership_escalation.gs` — Tests 4–7)
- **Cutoff:** `17:00` IST (`Task_Master.Cutoff_Time`).
- **Same-Day Manager Alert (`17:30` IST):** Fires after a **30-minute grace window**, grouped into **one HTML digest email per manager** (with a 1-click **`Acknowledge Review`** Web App `doGet` link).
- **Manager Ack SLA (`4 working hours`):** Counts `09:00–18:00` on `MON–FRI` skipping holidays (`17:30` alert → `12:30` next working day deadline). Both email link clicks and in-sheet `Manager_Dashboard` checkboxes record `Manager_Ack_At`, while `Subsequent_Resolution` tracks whether the underlying task was completed afterward.
- **Leadership Escalation:** Fires once (grouped per recipient) if an open cycle hits **either**:
  - **`MANAGER_ACK_SLA_BREACHED`:** Manager failed to acknowledge within `4` working hours.
  - **`UNRESOLVED_PAST_SLA`:** Daily task unresolved by **`10:00` next working day** (`17h` post-cutoff snapped to working day), or 7/15/30-day Portal task unresolved after **`24 working hours`**.

### E. Strict Idempotency (`Test 8`)
All state transitions execute under `LockService.getScriptLock()` with four explicit guards:
1. `Next_Cycle_Generated = TRUE` + `(Task_ID, Due_Date)` uniqueness prevents duplicate cycles.
2. `[WA:<messageId>]` marker check prevents webhook retries from closing newly spawned future cycles.
3. `Manager_Alert_Sent_At` prevents duplicate manager alert emails.
4. `Leadership_Escalated_At` prevents duplicate leadership escalation emails.

---

## 3. Repository Structure & Automated Unit Tests

```text
apps_script/
  00_config.gs                 # Config/holiday/task/cycle parsers & run logger
  01_recurrence.gs             # Working-day calendar math & cycle generation
  02_completion_engine.gs      # Proof validation, single-point completion & ack
  03_sync_views.gs             # Draft-preserving Employee Hub & Manager Queue builders
  04_entry_points.gs           # Menu, idempotent triggers, installable onEdit
  05_whatsapp_webhook.gs       # doPost webhook, AI validator + fallback, Test 3 simulator
  06_sla_alerts_ack.gs         # Business-hour SLA math, Manager alerts, doGet Ack endpoint
  07_leadership_escalation.gs  # Daily/Portal escalation SLAs & Test 6 simulator
  08_test_runner.gs            # In-sheet Tests 1–8 suite & clean baseline reset
  dist/AlloOpsSystem.gs        # Single-paste Apps Script V8 (ES2019-safe) bundle
tests/
  phase2_engine.test.js        # Recurrence, completion, sync & ES2019 syntax tests
  phase3_whatsapp.test.js      # Webhook auth, matching, messageId dedup & AI fallback
  phase4_alerts_ack.test.js    # Business-hour SLA, manager digest & doGet Ack tests
  phase5_escalation.test.js    # Leadership escalation triggers & idempotency tests
  phase6_test_runner.test.js   # Tests 1–8 verification suite & negative assertions
```

Run the full local unit test suite anytime with:
```bash
node scripts/build_bundle.js && node --test tests/*.test.js
```
