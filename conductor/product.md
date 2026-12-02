# Product Definition: Allo Innoware Recurring Operations & Escalation System

## Overview
A Google Sheets-first, automated recurring operational task tracking, employee pending reporting, manager alert, and leadership escalation system built for Allo Innoware's Founder's Office / AI Operations team (3–4 team members).

## Business Problem
Operational tasks repeat across varying cadences (Daily on working days, every 7 days, every 15 days, every 30 days) and require different completion proofs:
- **Portal Tasks:** Updating/creating a ticket in an internal/external portal (proof = Ticket ID).
- **Daily Operational Tasks:** Sharing a daily operations update in a WhatsApp group (proof = low-friction WhatsApp update confirmation + optional webhook/AI validation).

Employees need one single place to see what is due and submit proof once—without duplicate data entry or manual next-due-date math. Managers need unified visibility and 1-click/in-sheet review acknowledgement, and Leadership needs automated escalation when items remain unresolved or unacknowledged beyond SLA.

## Target Users & Personas
1. **Employees (Employee A–D):** Open `Employee_Action_Hub` only, view pending/due/overdue items, enter proof (`Ticket ID` or Daily update proof), tick `Mark_Done`.
2. **Operations Manager:** Monitors `Manager_Dashboard`, receives same-day email alerts for missed cutoffs, acknowledges alerts (1-click email link or dashboard checkbox), tracks whether tasks were subsequently resolved.
3. **Leadership (Founder's Office):** Receives automated escalation emails only when SLA or manager review windows breach—never spammed by duplicate alerts.

## Success Criteria (Tests 1–8)
- Automated recurring cycle progression (7/15/30-day & working-day Daily logic).
- True single-point completion (update once in `Employee_Action_Hub`; zero duplication).
- Practical Daily WhatsApp completion capture (native Sheet 1-click proof + ready-to-wire `doPost` webhook).
- Same-day manager email alerts for missed deadlines.
- Bidirectional manager acknowledgement + subsequent resolution tracking.
- Automated leadership escalation on unresolved or unacknowledged breaches.
- Documented, mathematically sound SLA timing design.
- Strict idempotency (`LockService`, unique `Cycle_ID`, timestamp gates) preventing duplicate cycles, logs, or emails.
