# Deployment & Submission Guide (Allo Innoware)

## 1. Final Apps Script Deployment (2 Minutes)
1. Open the Google Sheet: https://docs.google.com/spreadsheets/d/1ISAtsTg6yZR8Q4yTLeY4dW-gatb1KYvsrDto91bkntc/edit
2. Go to **Extensions → Apps Script** (`Allo Innoware Ops Automation`).
3. Open `Code.gs`, paste the entire contents of `apps_script/dist/AlloOpsSystem.gs` (`Cmd+A`, `Cmd+V`), and save (`Cmd+S`).
4. *(For 1-Click Email Ack + WhatsApp Webhook)* Click **Deploy → New deployment**:
   - Type: **Web app**
   - Execute as: **Me (`dassoumendu987@gmail.com`)**
   - Who has access: **Anyone** (required so the manager email Ack link and external WhatsApp webhook can hit `doGet` / `doPost` using token/secret verification).
   - Copy the generated Web App URL (`https://script.google.com/macros/s/.../exec`) and paste it into **`Config_&_SLA!B11` (`WEB_APP_URL`)**.
5. Reload the Google Sheet tab so the full **`Allo Ops System`** menu loads.
6. Run **`Allo Ops System → Setup: Install Automatic Triggers`** once so `handleSheetEdit` (`onEdit`), `runDailyCycleSync` (`09:00 IST`), and `runSlaMonitor` (`every 30 mins`) are active. *(Re-approve permissions if Google asks for `MailApp` / external URL scopes added in Phases 3–4.)*

## 2. Quick Pre-Submission Verification Flow
1. Click **`Allo Ops System → 6. Run Full Tests 1–8 Verification Suite`** → inspect **`Test_Verification_Report`** (`8/8 PASS` green badges).
2. *(Optional live email proof)* Click **`4. Test 4: Simulate Same-Day Manager Alert`** and **`5. Test 6: Simulate Leadership Escalation`**, then open your Gmail (`soumendudas757@gmail.com`) to verify both grouped HTML emails arrived (and click the **Acknowledge Review** button in the Manager Alert email to watch `Manager_Dashboard` update!).
3. Click **`Allo Ops System → 7. Reset Demo Baseline (Clean Slate)`** (and re-run **`6. Run Full Tests 1–8 Verification Suite`**) so the evaluator opens a crisp, clean workbook with `8/8 PASS` visible in `Test_Verification_Report`.
4. Click **Share** (top-right of Google Sheet) → add **`hr.ops.allo@gmail.com`** as **Editor** (as requested in the assignment).

---

## 3. Ready-to-Send Submission Email Draft

**To:** `hr.ops.allo@gmail.com`  
**Subject:** AI Operations / Founder's Office Assignment Submission — Recurring Task & Escalation System — `<Your Name>`

Hello Allo Innoware Team,

Please find my completed working prototype for the **Recurring Task Tracking, Pending Reports & Escalation Automation** assignment:

- **Google Sheet (Editor access enabled):** https://docs.google.com/spreadsheets/d/1ISAtsTg6yZR8Q4yTLeY4dW-gatb1KYvsrDto91bkntc/edit
- **Apps Script Web App / Codebase:** Embedded directly inside the Sheet (**Extensions → Apps Script**), with modular source & 22 automated unit tests in the attached repository/portfolio.

### Quick Walkthrough for Evaluation
1. **Single-Point Employee Operating View (`Employee_Action_Hub`):** Employees see all pending/due/overdue items in one view, enter their Ticket ID or Daily WhatsApp summary in Column `K`, and tick `Mark_Done` (Column `M`). The `onEdit` trigger validates proof, logs completion, closes the cycle, and automatically spawns the next recurring cycle (working-day aware for Daily; drift-free due-date anchored for 7/15/30-day tasks).
2. **Daily WhatsApp Task Capture (Test 3):** Dual-layer design—a zero-infra 1-click summary proof inside the Sheet plus a production `doPost(e)` WhatsApp webhook (with `WEBHOOK_SECRET` auth, `messageId` deduplication, and optional AI quality validation). Demo via **`Allo Ops System → 3. Test 3: Simulate Daily WhatsApp Webhook`**.
3. **Manager Visibility, Alerts & Acknowledgement (Tests 4, 5 & 7):**
   - `Manager_Dashboard` shows per-employee workload KPIs and active breaches.
   - Same-day Manager Alerts fire at `17:30 IST` (`17:00` cutoff + `30m` grace), grouped into 1 email per manager, with both a **1-click email Acknowledge link (`doGet`)** and an **in-sheet `Manager_Ack` checkbox**. `Subsequent_Resolution` tracks whether the underlying task is completed afterward.
4. **Leadership Escalation & Idempotency (Tests 6 & 8):** Escalates automatically when either Manager Ack SLA (`4 working hours`) or Resolution SLA (`10:00` next working day for Daily; `24 working hours` for Portal tasks) breaches. `LockService`, unique cycle keys, and `Manager_Alert_Sent_At` / `Leadership_Escalated_At` timestamps prevent duplicate cycles or emails.
5. **1-Click Automated Verification:** Run **`Allo Ops System → 6. Run Full Tests 1–8 Verification Suite`** inside the Sheet to populate `Test_Verification_Report` (`8/8 PASS`), or trigger Tests 3, 4, and 6 directly from the menu.

*(Attach your resume/portfolio and add your contact details below.)*

Best regards,  
`<Your Name>`  
`<Phone Number> | <LinkedIn / Portfolio Link>`
