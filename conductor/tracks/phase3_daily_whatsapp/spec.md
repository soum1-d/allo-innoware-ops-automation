# Phase 3 Specification: Daily Task / WhatsApp Tracking & `doPost` Webhook

## Gravitas Policy Record
```json
{
  "planning": "compact",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "none",
  "reason_codes": ["webhook-endpoint", "ai-ops-validation", "tdd-required"]
}
```

## Objective
Solve Test 3 and the Daily-task completion requirement with a practical dual-layer workflow for tasks that lack a portal Ticket ID (e.g., sharing a daily operations update in WhatsApp):
1. **Sheet-Native 1-Click Proof (Zero External Infra):** Employee A pastes a brief update summary/timestamp in `Employee_Action_Hub` and ticks `Mark_Done`.
2. **Automated WhatsApp Webhook (`doPost`):** Production-ready Apps Script Web App endpoint accepting payloads from WhatsApp Business API / Make.com / n8n, verifying `WEBHOOK_SECRET`, matching Employee A's open `WHATSAPP_UPDATE` cycle, optionally validating update substance via AI (`OPENAI_API_KEY` in `PropertiesService` with deterministic fallback), closing the cycle idempotently, and generating the next working-day cycle.

## Deliverables
- `apps_script/05_whatsapp_webhook.gs` — `parseWebhookPayload`, `resolveDailyTaskAndCycle`, `assessDailyUpdateWithAI`, `processWhatsAppWebhookEvent`, `doPost(e)`, `simulateDailyWhatsAppWebhook`.
- Updated `apps_script/04_entry_points.gs` — Adds `3. Test 3: Simulate Daily WhatsApp Webhook` to `Allo Ops System` menu.
- Updated `apps_script/dist/AlloOpsSystem.gs` — Rebuilt ES2019-compliant bundle including `05_whatsapp_webhook.gs`.
- `tests/phase3_whatsapp.test.js` — TDD test suite verifying authentication, sender/task matching, AI-enabled & deterministic fallback validation, `WHATSAPP_WEBHOOK` channel logging, working-day recurrence, and duplicate webhook retry blocking.

## Acceptance Criteria
1. Unauthorized webhook requests (wrong or missing `WEBHOOK_SECRET`) are rejected cleanly (`status: 'UNAUTHORIZED'`) with zero state changes.
2. Valid webhook payloads match the open `WHATSAPP_UPDATE` cycle by email or assignee name, format `[WA:<messageId>] <messageText>`, close the cycle (`Completion_Channel = 'WHATSAPP_WEBHOOK'`), and spawn the next working-day cycle.
3. Webhook retries with the same `messageId` or against an already-completed daily cycle are blocked idempotently (`status: 'DUPLICATE_BLOCKED'`).
4. Optional AI validation (`AI_VALIDATION_ENABLED = true`) checks update quality when a mock/live AI fetcher succeeds and gracefully falls back to deterministic length/content validation if unconfigured or unreachable.
5. `AlloOpsSystem.gs` remains 100% ES2019-safe and passes all Phase 2 + Phase 3 tests.
