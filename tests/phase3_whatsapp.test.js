'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPhase3Context(extraGlobals = {}) {
  const ctx = vm.createContext(Object.assign({
    console,
    Date,
    Math,
    RegExp,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
  }, extraGlobals));
  const dir = path.join(__dirname, '..', 'apps_script');
  const files = [
    '00_config.gs',
    '01_recurrence.gs',
    '02_completion_engine.gs',
    '03_sync_views.gs',
    '05_whatsapp_webhook.gs',
  ];
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const code = fs.readFileSync(fullPath, 'utf8');
    vm.runInContext(code, ctx, { filename: fullPath });
  }
  return ctx;
}

function makeConfig(ctx, overrides = {}) {
  return Object.assign({
    workingDays: ctx.parseWorkingDays('MON,TUE,WED,THU,FRI'),
    holidays: new Set(['2026-12-25', '2027-01-01', '2027-01-26']),
    timezone: 'Asia/Kolkata',
    defaultCutoffTime: '17:00',
    webhookSecret: 'ALLO-OPS-2026',
    dailyProofMinLen: 12,
    aiValidationEnabled: false,
  }, overrides);
}

function makeTasksAndCycles() {
  const tasksById = {
    'TSK-001': {
      taskId: 'TSK-001',
      taskName: 'Daily Operations Update',
      assignedTo: 'Employee A',
      assigneeEmail: 'soumendudas757+empA@gmail.com',
      frequencyLabel: 'Daily',
      cycleDays: 1,
      anchorMode: 'WORKING_DAY_DAILY',
      proofType: 'WHATSAPP_UPDATE',
      proofRegex: '^.{12,}$',
      cutoffTime: '17:00',
      active: true,
    },
    'TSK-002': {
      taskId: 'TSK-002',
      taskName: 'Portal Task A',
      assignedTo: 'Employee B',
      assigneeEmail: 'soumendudas757+empB@gmail.com',
      frequencyLabel: 'Every 7 days',
      cycleDays: 7,
      anchorMode: 'FIXED_DUE_DATE',
      proofType: 'TICKET_ID',
      proofRegex: '^[A-Za-z0-9][A-Za-z0-9_-]{3,}$',
      cutoffTime: '17:00',
      active: true,
    },
  };
  const cycles = [
    {
      cycleId: 'CYC-TSK001-20261202-02',
      taskId: 'TSK-001',
      taskName: 'Daily Operations Update',
      assignedTo: 'Employee A',
      assigneeEmail: 'soumendudas757+empA@gmail.com',
      frequencyDays: 1,
      cycleNumber: 2,
      dueDate: '2026-12-02',
      cutoffTimestamp: '2026-12-02 17:00',
      cycleStatus: 'DUE_TODAY',
      proofType: 'WHATSAPP_UPDATE',
      ticketIdOrProof: '',
      nextCycleGenerated: false,
    },
  ];
  return { tasksById, cycles };
}

test('parseWebhookPayload safely parses valid JSON and rejects malformed bodies', () => {
  const ctx = loadPhase3Context();
  const bad = ctx.parseWebhookPayload({ postData: { contents: '{not-json' } });
  assert.equal(bad.ok, false);

  const ok = ctx.parseWebhookPayload({
    postData: { contents: JSON.stringify({ secret: 'ALLO-OPS-2026', sender: 'Employee A' }) },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.payload.sender, 'Employee A');
});

test('Webhook rejects invalid or missing secret without modifying cycles', () => {
  const ctx = loadPhase3Context();
  const cfg = makeConfig(ctx);
  const { tasksById, cycles } = makeTasksAndCycles();

  const res = ctx.processWhatsAppWebhookEvent({
    payload: {
      secret: 'WRONG-SECRET',
      senderEmail: 'soumendudas757+empA@gmail.com',
      messageId: 'wamid-001',
      messageText: '#DailyOps 18 orders shipped',
    },
    tasksById,
    cycles,
    nowTs: '2026-12-02 16:30',
    todayYmd: '2026-12-02',
    config: cfg,
  });
  assert.equal(res.status, 'UNAUTHORIZED');
  assert.equal(res.ok, false);
  assert.equal(res.newCycle, null);
});

test('Test 3 & Test 8: Valid Daily WhatsApp webhook completes open cycle, spawns next working day, and blocks messageId retries', () => {
  const ctx = loadPhase3Context();
  const cfg = makeConfig(ctx);
  const { tasksById, cycles } = makeTasksAndCycles();

  const payload = {
    secret: 'ALLO-OPS-2026',
    sender: 'Employee A',
    senderEmail: 'soumendudas757+empA@gmail.com',
    groupName: 'Allo Daily Ops',
    messageId: 'wamid-20261202-001',
    messageText: '#DailyOps Shipped 18 orders, 0 pending tickets, inventory reconciled',
  };

  const first = ctx.processWhatsAppWebhookEvent({
    payload,
    tasksById,
    cycles,
    nowTs: '2026-12-02 16:30',
    todayYmd: '2026-12-02',
    config: cfg,
  });
  assert.equal(first.status, 'COMPLETED');
  assert.equal(first.ok, true);
  assert.equal(first.updatedCycle.completionChannel, 'WHATSAPP_WEBHOOK');
  assert.equal(first.updatedCycle.slaOutcome, 'ON_TIME');
  assert.match(first.updatedCycle.ticketIdOrProof, /^\[WA:wamid-20261202-001\]/);
  assert.equal(first.newCycle.cycleId, 'CYC-TSK001-20261203-03');
  assert.equal(first.newCycle.dueDate, '2026-12-03');

  // Webhook retry with identical messageId must NOT touch tomorrow's newly opened cycle!
  const allAfterFirst = [first.updatedCycle, first.newCycle];
  const retry = ctx.processWhatsAppWebhookEvent({
    payload,
    tasksById,
    cycles: allAfterFirst,
    nowTs: '2026-12-02 16:31',
    todayYmd: '2026-12-02',
    config: cfg,
  });
  assert.equal(retry.status, 'DUPLICATE_BLOCKED');
  assert.equal(retry.duplicateBlocked, true);
  assert.equal(retry.newCycle, null);
  assert.equal(allAfterFirst[1].cycleStatus, 'PENDING');
});

test('AI validation rejects fluff updates when enabled and falls back gracefully if AI fails', () => {
  const ctxWithRejectingAI = loadPhase3Context({
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => (k === 'OPENAI_API_KEY' ? 'sk-test' : '') }),
    },
    UrlFetchApp: {
      fetch: () => ({
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ valid: false, reason: 'Greeting only; missing operational update.' }) } }],
        }),
      }),
    },
  });
  const cfgAI = makeConfig(ctxWithRejectingAI, { aiValidationEnabled: true });
  const { tasksById, cycles } = makeTasksAndCycles();

  const rejected = ctxWithRejectingAI.processWhatsAppWebhookEvent({
    payload: {
      secret: 'ALLO-OPS-2026',
      sender: 'Employee A',
      messageId: 'wamid-fluff-1',
      messageText: 'Good morning everyone have a nice day!',
    },
    tasksById,
    cycles,
    nowTs: '2026-12-02 10:00',
    todayYmd: '2026-12-02',
    config: cfgAI,
  });
  assert.equal(rejected.status, 'VALIDATION_FAILED');
  assert.match(rejected.reason, /Greeting only/);

  // Simulate AI network outage -> should gracefully fall back to deterministic validation
  const ctxWithBrokenAI = loadPhase3Context({
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => (k === 'OPENAI_API_KEY' ? 'sk-test' : '') }),
    },
    UrlFetchApp: {
      fetch: () => {
        throw new Error('Network timeout');
      },
    },
  });
  const cfgBroken = makeConfig(ctxWithBrokenAI, { aiValidationEnabled: true });
  const fallbackOk = ctxWithBrokenAI.processWhatsAppWebhookEvent({
    payload: {
      secret: 'ALLO-OPS-2026',
      sender: 'Employee A',
      messageId: 'wamid-fallback-1',
      messageText: '#DailyOps 22 orders fulfilled, 0 delays, all SLAs green',
    },
    tasksById,
    cycles,
    nowTs: '2026-12-02 16:40',
    todayYmd: '2026-12-02',
    config: cfgBroken,
  });
  assert.equal(fallbackOk.status, 'COMPLETED');
  assert.equal(fallbackOk.aiFallbackUsed, true);
});
