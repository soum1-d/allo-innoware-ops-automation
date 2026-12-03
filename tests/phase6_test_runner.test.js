'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPhase6Context(includeEntryPoints = false, extraGlobals = {}) {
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
    encodeURIComponent,
  }, extraGlobals));
  const dir = path.join(__dirname, '..', 'apps_script');
  const files = [
    '00_config.gs',
    '01_recurrence.gs',
    '02_completion_engine.gs',
    '03_sync_views.gs',
    '05_whatsapp_webhook.gs',
    '06_sla_alerts_ack.gs',
    '07_leadership_escalation.gs',
    '08_test_runner.gs',
  ];
  if (includeEntryPoints) {
    files.splice(4, 0, '04_entry_points.gs');
  }
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const code = fs.readFileSync(fullPath, 'utf8');
    vm.runInContext(code, ctx, { filename: fullPath });
  }
  return ctx;
}

function makeHealthyTasksAndConfig(ctx) {
  const config = {
    workingDays: ctx.parseWorkingDays('MON,TUE,WED,THU,FRI'),
    holidays: new Set(['2026-12-25', '2027-01-01', '2027-01-26']),
    timezone: 'Asia/Kolkata',
    defaultCutoffTime: '17:00',
    managerAlertGraceMins: 30,
    managerAckSlaHours: 4,
    leadershipEscDailyHours: 17,
    leadershipEscPortalHours: 24,
    defaultManagerEmail: 'soumendudas757+manager@gmail.com',
    defaultLeadershipEmail: 'soumendudas757+leadership@gmail.com',
    webAppUrl: 'https://script.google.com/macros/s/DEMO/exec',
    webhookSecret: 'ALLO-OPS-2026',
    dailyProofMinLen: 12,
    aiValidationEnabled: false,
    testModeDryRun: false,
  };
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
      managerEmail: config.defaultManagerEmail,
      leadershipEmail: config.defaultLeadershipEmail,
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
      managerEmail: config.defaultManagerEmail,
      leadershipEmail: config.defaultLeadershipEmail,
      active: true,
    },
    'TSK-003': {
      taskId: 'TSK-003',
      taskName: 'Portal Task B',
      assignedTo: 'Employee C',
      assigneeEmail: 'soumendudas757+empC@gmail.com',
      frequencyLabel: 'Every 15 days',
      cycleDays: 15,
      anchorMode: 'FIXED_DUE_DATE',
      proofType: 'TICKET_ID',
      proofRegex: '^[A-Za-z0-9][A-Za-z0-9_-]{3,}$',
      cutoffTime: '17:00',
      managerEmail: config.defaultManagerEmail,
      leadershipEmail: config.defaultLeadershipEmail,
      active: true,
    },
    'TSK-004': {
      taskId: 'TSK-004',
      taskName: 'Portal Task C',
      assignedTo: 'Employee D',
      assigneeEmail: 'soumendudas757+empD@gmail.com',
      frequencyLabel: 'Every 30 days',
      cycleDays: 30,
      anchorMode: 'FIXED_DUE_DATE',
      proofType: 'TICKET_ID',
      proofRegex: '^[A-Za-z0-9][A-Za-z0-9_-]{3,}$',
      cutoffTime: '17:00',
      managerEmail: config.defaultManagerEmail,
      leadershipEmail: config.defaultLeadershipEmail,
      active: true,
    },
  };
  return { config, tasksById };
}

test('Tests 1–8 runner passes all 8 checks on healthy configuration and formats report rows', () => {
  const ctx = loadPhase6Context();
  const { config, tasksById } = makeHealthyTasksAndConfig(ctx);

  const report = ctx.executeAssignmentVerificationSuite(tasksById, config, '2026-12-02 06:30');
  assert.equal(report.total, 8);
  assert.equal(report.passed, 8);
  assert.equal(report.failed, 0);
  assert.equal(report.results.length, 8);
  for (let i = 0; i < 8; i += 1) {
    assert.equal(report.results[i].status, 'PASS');
  }

  const rows = ctx.buildTestReportRows(report, '2026-12-02 06:30');
  assert.equal(rows.length, 8);
  assert.equal(rows[0][0], 'Test 1');
  assert.equal(rows[0][2], 'PASS');
  assert.equal(rows[7][0], 'Test 8');
});

test('Tests 1–8 runner reports FAIL when required task definitions are missing', () => {
  const ctx = loadPhase6Context();
  const { config } = makeHealthyTasksAndConfig(ctx);
  const brokenTasks = {}; // Missing TSK-001 and TSK-002

  const report = ctx.executeAssignmentVerificationSuite(brokenTasks, config, '2026-12-02 06:30');
  assert.equal(report.total, 8);
  assert.ok(report.failed >= 2);
  assert.equal(report.results[0].status, 'FAIL');
  assert.equal(report.results[2].status, 'FAIL');
});

test('Selective trigger cleanup stops timed SLA/daily alerts while preserving onEdit handleSheetEdit', () => {
  const deleted = [];
  const fakeTriggers = [
    { getHandlerFunction: () => 'handleSheetEdit' },
    { getHandlerFunction: () => 'runDailyCycleSync' },
    { getHandlerFunction: () => 'runSlaMonitor' },
    { getHandlerFunction: () => 'unrelatedCustomTrigger' },
  ];
  const logged = [];
  const toasts = [];
  const ctx = loadPhase6Context(true, {
    ScriptApp: {
      getProjectTriggers: () => fakeTriggers,
      deleteTrigger: (t) => deleted.push(t.getHandlerFunction()),
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: () => ({ appendRow: (r) => logged.push(r) }),
        toast: (msg) => toasts.push(msg),
      }),
    },
  });

  const removed = ctx.removeManagedTriggersByName(['runSlaMonitor', 'runDailyCycleSync']);
  assert.equal(removed, 2);
  assert.deepEqual(deleted.sort(), ['runDailyCycleSync', 'runSlaMonitor']);
  assert.equal(deleted.includes('handleSheetEdit'), false);
  assert.equal(deleted.includes('unrelatedCustomTrigger'), false);

  deleted.length = 0;
  ctx.pauseBackgroundSlaMonitor();
  assert.deepEqual(deleted.sort(), ['runDailyCycleSync', 'runSlaMonitor']);
  assert.equal(logged.length, 1);
  assert.equal(logged[0][3], 'PAUSE_BACKGROUND_MONITORS');
  assert.equal(toasts.length, 1);
});
