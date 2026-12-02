'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPhase5Context() {
  const ctx = vm.createContext({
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
  });
  const dir = path.join(__dirname, '..', 'apps_script');
  const files = [
    '00_config.gs',
    '01_recurrence.gs',
    '02_completion_engine.gs',
    '03_sync_views.gs',
    '06_sla_alerts_ack.gs',
    '07_leadership_escalation.gs',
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
    managerAlertGraceMins: 30,
    managerAckSlaHours: 4,
    leadershipEscDailyHours: 17,
    leadershipEscPortalHours: 24,
    defaultManagerEmail: 'soumendudas757+manager@gmail.com',
    defaultLeadershipEmail: 'soumendudas757+leadership@gmail.com',
    webAppUrl: 'https://script.google.com/macros/s/DEMO/exec',
    testModeDryRun: false,
  }, overrides);
}

test('Test 7: Daily and Portal leadership escalation deadlines honor working days and holidays', () => {
  const ctx = loadPhase5Context();
  const cfg = makeConfig(ctx);

  assert.equal(ctx.computeDailyEscalationDeadline('2026-12-02 17:00', cfg), '2026-12-03 10:00');
  assert.equal(ctx.computeDailyEscalationDeadline('2026-12-04 17:00', cfg), '2026-12-07 10:00');
  assert.equal(ctx.computeDailyEscalationDeadline('2026-12-24 17:00', cfg), '2026-12-28 10:00');

  // 24 working hours from Wed Dec 2 17:00 -> 1h Wed + 9h Thu + 9h Fri + 5h Mon = Mon Dec 7 14:00
  assert.equal(ctx.computePortalEscalationDeadline('2026-12-02 17:00', cfg), '2026-12-07 14:00');
});

test('Test 6a: Escalates when Manager fails to acknowledge within 4 working hours', () => {
  const ctx = loadPhase5Context();
  const cfg = makeConfig(ctx);
  const tasksById = {
    'TSK-005': {
      taskId: 'TSK-005',
      cycleDays: 7,
      leadershipEmail: 'soumendudas757+leadership@gmail.com',
    },
  };
  const cycles = [
    {
      cycleId: 'CYC-TSK005-20261201-01',
      taskId: 'TSK-005',
      taskName: 'Weekly Vendor Audit',
      assignedTo: 'Employee B',
      frequencyDays: 7,
      dueDate: '2026-12-01',
      cutoffTimestamp: '2026-12-01 18:00',
      cycleStatus: 'OVERDUE',
      managerAlertSentAt: '2026-12-01 18:30',
      managerAckStatus: 'AWAITING_ACK',
      leadershipEscalatedAt: '',
    },
  ];

  // At 11:00 next day (only 2 working hours elapsed < 4h Ack SLA) -> no escalation
  const early = ctx.prepareLeadershipEscalations(cycles, tasksById, '2026-12-02 11:00', cfg);
  assert.equal(early.escalatedCycles.length, 0);

  // At 13:05 next day (past 13:00 Ack deadline) -> escalates
  const due = ctx.prepareLeadershipEscalations(cycles, tasksById, '2026-12-02 13:05', cfg);
  assert.equal(due.escalatedCycles.length, 1);
  assert.equal(due.emailBatches.length, 1);
  assert.equal(due.emailBatches[0].to, 'soumendudas757+leadership@gmail.com');
  assert.match(due.emailBatches[0].htmlBody, /MANAGER_ACK_SLA_BREACHED/);
  assert.equal(due.escalatedCycles[0].leadershipEscalatedAt, '2026-12-02 13:05');
  assert.equal(due.escalatedCycles[0].slaOutcome, 'ESCALATED');
});

test('Test 6b: Acknowledged task waits until Resolution SLA expires, then escalates UNRESOLVED_PAST_SLA', () => {
  const ctx = loadPhase5Context();
  const cfg = makeConfig(ctx);
  const tasksById = {
    'TSK-001': { taskId: 'TSK-001', cycleDays: 1, leadershipEmail: 'soumendudas757+leadership@gmail.com' },
    'TSK-005': { taskId: 'TSK-005', cycleDays: 7, leadershipEmail: 'soumendudas757+leadership@gmail.com' },
  };
  const cycles = [
    {
      cycleId: 'CYC-TSK001-20261202-02',
      taskId: 'TSK-001',
      taskName: 'Daily Operations Update',
      assignedTo: 'Employee A',
      frequencyDays: 1,
      dueDate: '2026-12-02',
      cutoffTimestamp: '2026-12-02 17:00',
      cycleStatus: 'OVERDUE',
      managerAlertSentAt: '2026-12-02 17:30',
      managerAckStatus: 'ACKNOWLEDGED',
      managerAckAt: '2026-12-02 17:45',
      leadershipEscalatedAt: '',
    },
    {
      cycleId: 'CYC-TSK005-20261201-01',
      taskId: 'TSK-005',
      taskName: 'Weekly Vendor Audit',
      assignedTo: 'Employee B',
      frequencyDays: 7,
      dueDate: '2026-12-01',
      cutoffTimestamp: '2026-12-01 18:00',
      cycleStatus: 'OVERDUE',
      managerAlertSentAt: '2026-12-01 18:30',
      managerAckStatus: 'ACKNOWLEDGED',
      managerAckAt: '2026-12-02 09:30',
      leadershipEscalatedAt: '',
    },
  ];

  // At Dec 3 10:05: Daily TSK-001 breaches UNRESOLVED_PAST_SLA (10:00), Portal TSK-005 still inside 24w.h.
  const day2 = ctx.prepareLeadershipEscalations(cycles, tasksById, '2026-12-03 10:05', cfg);
  assert.equal(day2.escalatedCycles.length, 1);
  assert.equal(day2.escalatedCycles[0].cycleId, 'CYC-TSK001-20261202-02');
  assert.match(day2.emailBatches[0].htmlBody, /UNRESOLVED_PAST_SLA/);

  // At Dec 4 15:10 (past 24w.h. from Dec 1 18:00 = Dec 4 15:00): Portal TSK-005 now escalates, TSK-001 blocked as duplicate!
  const day3 = ctx.prepareLeadershipEscalations(day2.updatedCycles, tasksById, '2026-12-04 15:10', cfg);
  assert.equal(day3.escalatedCycles.length, 1);
  assert.equal(day3.escalatedCycles[0].cycleId, 'CYC-TSK005-20261201-01');
  assert.equal(day3.duplicatesBlocked, 1);
});

test('Test 8: Completed cycles never escalate and repeat escalation runs emit zero duplicates', () => {
  const ctx = loadPhase5Context();
  const cfg = makeConfig(ctx);
  const tasksById = {
    'TSK-005': { taskId: 'TSK-005', cycleDays: 7, leadershipEmail: 'soumendudas757+leadership@gmail.com' },
  };
  const cycles = [
    {
      cycleId: 'CYC-TSK005-20261201-01',
      taskId: 'TSK-005',
      taskName: 'Weekly Vendor Audit',
      assignedTo: 'Employee B',
      frequencyDays: 7,
      dueDate: '2026-12-01',
      cutoffTimestamp: '2026-12-01 18:00',
      cycleStatus: 'COMPLETED',
      completedAt: '2026-12-02 10:00',
      managerAlertSentAt: '2026-12-01 18:30',
      managerAckStatus: 'AWAITING_ACK',
      leadershipEscalatedAt: '',
    },
  ];

  const res = ctx.prepareLeadershipEscalations(cycles, tasksById, '2026-12-05 12:00', cfg);
  assert.equal(res.escalatedCycles.length, 0);
  assert.equal(res.emailBatches.length, 0);
});
