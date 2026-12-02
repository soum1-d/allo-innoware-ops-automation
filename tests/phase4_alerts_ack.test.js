'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPhase4Context() {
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

test('Test 7: Timestamp and business-hour SLA math respects work hours, weekends, and holidays', () => {
  const ctx = loadPhase4Context();
  const cfg = makeConfig(ctx);

  assert.equal(ctx.addMinutesToTs('2026-12-02 17:00', 30), '2026-12-02 17:30');
  assert.equal(ctx.addMinutesToTs('2026-12-02 23:45', 30), '2026-12-03 00:15');

  // 4 working hours from 17:30 Wed -> 0.5h Wed + 3.5h Thu morning = 12:30 Thu
  assert.equal(ctx.addWorkingHoursToTs('2026-12-02 17:30', 4, cfg), '2026-12-03 12:30');
  // Friday 17:30 + 4 working hours -> skips Sat/Sun -> Monday 12:30
  assert.equal(ctx.addWorkingHoursToTs('2026-12-04 17:30', 4, cfg), '2026-12-07 12:30');
  // Dec 24 17:30 + 4 working hours -> skips Dec 25 holiday + Sat/Sun -> Mon Dec 28 12:30
  assert.equal(ctx.addWorkingHoursToTs('2026-12-24 17:30', 4, cfg), '2026-12-28 12:30');
});

test('Test 4 & Test 8: Same-day manager alert respects grace window, groups per manager, and blocks duplicates', () => {
  const ctx = loadPhase4Context();
  const cfg = makeConfig(ctx);
  const tasksById = {
    'TSK-001': { taskId: 'TSK-001', managerEmail: 'soumendudas757+manager@gmail.com' },
    'TSK-002': { taskId: 'TSK-002', managerEmail: 'soumendudas757+manager@gmail.com' },
    'TSK-003': { taskId: 'TSK-003', managerEmail: 'soumendudas757+manager@gmail.com' },
  };
  const cycles = [
    {
      cycleId: 'CYC-TSK001-20261202-02',
      taskId: 'TSK-001',
      taskName: 'Daily Operations Update',
      assignedTo: 'Employee A',
      dueDate: '2026-12-02',
      cutoffTimestamp: '2026-12-02 17:00',
      cycleStatus: 'DUE_TODAY',
      slaOutcome: 'PENDING',
      managerAlertSentAt: '',
      ackToken: '',
      managerAckStatus: 'NOT_REQUIRED',
    },
    {
      cycleId: 'CYC-TSK002-20261202-01',
      taskId: 'TSK-002',
      taskName: 'Portal Task A',
      assignedTo: 'Employee B',
      dueDate: '2026-12-02',
      cutoffTimestamp: '2026-12-02 17:00',
      cycleStatus: 'DUE_TODAY',
      slaOutcome: 'PENDING',
      managerAlertSentAt: '',
      ackToken: '',
      managerAckStatus: 'NOT_REQUIRED',
    },
    {
      cycleId: 'CYC-TSK003-20261207-01',
      taskId: 'TSK-003',
      taskName: 'Portal Task B',
      assignedTo: 'Employee C',
      dueDate: '2026-12-07',
      cutoffTimestamp: '2026-12-07 17:00',
      cycleStatus: 'PENDING',
      slaOutcome: 'PENDING',
      managerAlertSentAt: '',
      ackToken: '',
      managerAckStatus: 'NOT_REQUIRED',
    },
  ];

  // Inside grace window (17:15 < 17:30) -> zero alerts
  const early = ctx.prepareManagerAlerts(cycles, tasksById, '2026-12-02 17:15', cfg);
  assert.equal(early.alertedCycles.length, 0);
  assert.equal(early.emailBatches.length, 0);

  // Past grace window (17:35 >= 17:30) -> 2 breached cycles grouped into 1 email
  const due = ctx.prepareManagerAlerts(cycles, tasksById, '2026-12-02 17:35', cfg);
  assert.equal(due.alertedCycles.length, 2);
  assert.equal(due.emailBatches.length, 1);
  assert.equal(due.emailBatches[0].to, 'soumendudas757+manager@gmail.com');
  assert.equal(due.emailBatches[0].cycles.length, 2);
  assert.equal(due.alertedCycles[0].managerAlertSentAt, '2026-12-02 17:35');
  assert.equal(due.alertedCycles[0].managerAckStatus, 'AWAITING_ACK');
  assert.equal(due.alertedCycles[0].slaOutcome, 'BREACHED_OPEN');
  assert.match(due.emailBatches[0].htmlBody, /action=ack/);
  assert.match(due.emailBatches[0].htmlBody, /Employee A/);
  assert.match(due.emailBatches[0].htmlBody, /Employee B/);

  // Re-running on updated cycles -> zero duplicate alerts sent
  const rerun = ctx.prepareManagerAlerts(due.updatedCycles, tasksById, '2026-12-02 18:05', cfg);
  assert.equal(rerun.alertedCycles.length, 0);
  assert.equal(rerun.emailBatches.length, 0);
  assert.equal(rerun.duplicatesBlocked, 2);
});

test('Test 5: Email doGet Ack validates token, records manager Ack idempotently, and checks subsequent resolution', () => {
  const ctx = loadPhase4Context();
  const baseCycle = {
    cycleId: 'CYC-TSK005-20261201-01',
    taskId: 'TSK-005',
    taskName: 'Weekly Vendor Audit',
    assignedTo: 'Employee B',
    dueDate: '2026-12-01',
    cycleStatus: 'OVERDUE',
    managerAlertSentAt: '2026-12-01 18:30',
    ackToken: 'ACK-TSK005-01',
    managerAckStatus: 'AWAITING_ACK',
    managerAckBy: '',
    managerAckAt: '',
    completedAt: '',
  };

  // Tampered token rejected
  const bad = ctx.processEmailAckRequest(baseCycle, 'WRONG-TOKEN', 'mgr@allo.test', '2026-12-02 09:00');
  assert.equal(bad.ok, false);
  assert.equal(bad.status, 'INVALID_TOKEN');

  // Valid token acknowledges and reports underlying task still open
  const ok = ctx.processEmailAckRequest(baseCycle, 'ACK-TSK005-01', 'soumendudas757+manager@gmail.com', '2026-12-02 09:05');
  assert.equal(ok.ok, true);
  assert.equal(ok.status, 'ACKNOWLEDGED');
  assert.equal(ok.updatedCycle.managerAckAt, '2026-12-02 09:05');
  assert.equal(ok.underlyingTaskCompleted, false);

  // Repeat click is idempotent and sees subsequent completion once Employee B finishes
  const completedAfterAck = Object.assign({}, ok.updatedCycle, {
    cycleStatus: 'COMPLETED',
    completedAt: '2026-12-02 10:15',
    ticketIdOrProof: 'TKT-9901',
  });
  const repeat = ctx.processEmailAckRequest(completedAfterAck, 'ACK-TSK005-01', 'soumendudas757+manager@gmail.com', '2026-12-02 11:00');
  assert.equal(repeat.ok, true);
  assert.equal(repeat.status, 'ALREADY_ACKNOWLEDGED');
  assert.equal(repeat.updatedCycle.managerAckAt, '2026-12-02 09:05');
  assert.equal(repeat.underlyingTaskCompleted, true);
});
