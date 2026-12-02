'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadAppsScriptContext(includeEntryPoints = false) {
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
  });
  const dir = path.join(__dirname, '..', 'apps_script');
  const files = [
    '00_config.gs',
    '01_recurrence.gs',
    '02_completion_engine.gs',
    '03_sync_views.gs',
  ];
  if (includeEntryPoints) {
    files.push('04_entry_points.gs');
  }
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const code = fs.readFileSync(fullPath, 'utf8');
    vm.runInContext(code, ctx, { filename: fullPath });
  }
  return ctx;
}

function makeSampleConfig(ctx) {
  return {
    workingDays: ctx.parseWorkingDays('MON,TUE,WED,THU,FRI'),
    holidays: new Set(['2026-12-25', '2027-01-01', '2027-01-26']),
    timezone: 'Asia/Kolkata',
    defaultCutoffTime: '17:00',
    dailyProofMinLen: 12,
  };
}

function makeTasks() {
  return {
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
      active: true,
    },
    'TSK-005': {
      taskId: 'TSK-005',
      taskName: 'Weekly Vendor Audit (Completion-Anchored)',
      assignedTo: 'Employee B',
      assigneeEmail: 'soumendudas757+empB@gmail.com',
      frequencyLabel: 'Every 7 days',
      cycleDays: 7,
      anchorMode: 'COMPLETION_DATE',
      proofType: 'TICKET_ID',
      proofRegex: '^[A-Za-z0-9][A-Za-z0-9_-]{3,}$',
      cutoffTime: '18:00',
      active: true,
    },
  };
}

test('Config parser loads working days, active holidays only, and numeric limits', () => {
  const ctx = loadAppsScriptContext();
  const rows = [
    ['Key', 'Value', 'Unit', 'Desc', '', 'Holiday_Date', 'Holiday_Name', 'Active'],
    ['WORKING_DAYS', 'MON,TUE,WED,THU,FRI', '', '', '', '2026-12-25', 'Christmas Day', true],
    ['TIMEZONE', 'Asia/Kolkata', '', '', '', '2026-12-26', 'Inactive Holiday', false],
    ['DEFAULT_CUTOFF_TIME', '17:00', '', '', '', '2027-01-01', 'New Year Day', 'TRUE'],
    ['DAILY_PROOF_MIN_LEN', '12', '', '', '', '', '', ''],
  ];
  const cfg = ctx.loadConfigFromValues(rows);
  assert.equal(cfg.timezone, 'Asia/Kolkata');
  assert.equal(cfg.dailyProofMinLen, 12);
  assert.equal(cfg.workingDays.has(1), true);
  assert.equal(cfg.workingDays.has(6), false);
  assert.equal(cfg.holidays.has('2026-12-25'), true);
  assert.equal(cfg.holidays.has('2026-12-26'), false);
  assert.equal(cfg.holidays.has('2027-01-01'), true);
});

test('Task & Cycle parsers round-trip sheet rows including Date objects safely', () => {
  const ctx = loadAppsScriptContext();
  const taskRows = [
    ['Task_ID', 'Task_Name', 'Assigned_To', 'Assignee_Email', 'Frequency_Label', 'Cycle_Days', 'Anchor_Mode', 'Expected', 'Proof_Type', 'Proof_Regex', 'Cutoff', 'Mgr', 'Lead', 'Active'],
    ['TSK-002', 'Portal Task A', 'Employee B', 'b@test', 'Every 7 days', 7, 'FIXED_DUE_DATE', 'Update ticket', 'TICKET_ID', '^[A-Z0-9-]+$', '17:00', 'm@test', 'l@test', true],
  ];
  const parsedTasks = ctx.parseTasksFromValues(taskRows, 'Asia/Kolkata');
  assert.equal(parsedTasks['TSK-002'].cycleDays, 7);
  assert.equal(parsedTasks['TSK-002'].cutoffTime, '17:00');
  assert.equal(parsedTasks['TSK-002'].active, true);

  const cycleRows = [
    ['Cycle_ID', 'Task_ID', 'Task_Name', 'Assigned_To', 'Assignee_Email', 'Frequency_Days', 'Cycle_Number', 'Due_Date', 'Cutoff_Timestamp', 'Cycle_Status', 'Proof_Type', 'Proof', 'Channel', 'By', 'At', 'Outcome', 'Alert', 'Token', 'AckStatus', 'AckBy', 'AckAt', 'Notes', 'Esc', 'NextGen'],
    ['CYC-TSK002-20261202-01', 'TSK-002', 'Portal Task A', 'Employee B', 'b@test', 7, 1, new Date('2026-12-02T00:00:00+05:30'), '2026-12-02 17:00', 'DUE_TODAY', 'TICKET_ID', '', '', '', '', 'PENDING', '', '', 'NOT_REQUIRED', '', '', '', '', false],
  ];
  const parsedCycles = ctx.parseCyclesFromValues(cycleRows, 'Asia/Kolkata');
  assert.equal(parsedCycles.length, 1);
  assert.equal(parsedCycles[0].dueDate, '2026-12-02');
  const serialized = ctx.serializeCycleRow(parsedCycles[0]);
  assert.equal(serialized.length, 24);
  assert.equal(serialized[0], 'CYC-TSK002-20261202-01');
  assert.equal(serialized[23], false);
});

test('Test 1a: Daily recurrence skips weekends and configured holidays', () => {
  const ctx = loadAppsScriptContext();
  const cfg = makeSampleConfig(ctx);
  const dailyTask = makeTasks()['TSK-001'];

  assert.equal(
    ctx.computeNextDueDate(dailyTask, { dueDate: '2026-12-02' }, '2026-12-02', cfg, []),
    '2026-12-03',
  );
  assert.equal(
    ctx.computeNextDueDate(dailyTask, { dueDate: '2026-12-04' }, '2026-12-04', cfg, []),
    '2026-12-07',
  );
  assert.equal(
    ctx.computeNextDueDate(dailyTask, { dueDate: '2026-12-24' }, '2026-12-24', cfg, []),
    '2026-12-28',
  );
  assert.equal(
    ctx.computeNextDueDate(dailyTask, { dueDate: '2026-12-04' }, '2026-12-07', cfg, []),
    '2026-12-07',
  );
});

test('Test 1b: 7/15/30-day FIXED_DUE_DATE prevents drift and snaps weekend landings to Monday', () => {
  const ctx = loadAppsScriptContext();
  const cfg = makeSampleConfig(ctx);
  const tasks = makeTasks();

  assert.equal(
    ctx.computeNextDueDate(tasks['TSK-002'], { dueDate: '2026-12-02' }, '2026-12-04', cfg, []),
    '2026-12-09',
  );
  assert.equal(
    ctx.computeNextDueDate(tasks['TSK-003'], { dueDate: '2026-12-04' }, '2026-12-04', cfg, []),
    '2026-12-21',
  );
  assert.equal(
    ctx.computeNextDueDate(tasks['TSK-004'], { dueDate: '2026-12-15' }, '2026-12-15', cfg, []),
    '2027-01-14',
  );
  assert.equal(
    ctx.computeNextDueDate(tasks['TSK-005'], { dueDate: '2026-12-01' }, '2026-12-03', cfg, []),
    '2026-12-10',
  );
});

test('Proof validation enforces Ticket ID format and Daily WhatsApp summary rules', () => {
  const ctx = loadAppsScriptContext();
  const cfg = makeSampleConfig(ctx);
  const tasks = makeTasks();

  assert.equal(ctx.validateProof(tasks['TSK-002'], '', cfg).valid, false);
  assert.equal(ctx.validateProof(tasks['TSK-002'], 'ab', cfg).valid, false);
  assert.equal(ctx.validateProof(tasks['TSK-002'], 'bad ticket!', cfg).valid, false);
  assert.equal(ctx.validateProof(tasks['TSK-002'], 'TKT-1042', cfg).valid, true);

  assert.equal(ctx.validateProof(tasks['TSK-001'], 'done', cfg).valid, false);
  assert.equal(ctx.validateProof(tasks['TSK-001'], 'aaaaaaaaaaaa', cfg).valid, false);
  assert.equal(
    ctx.validateProof(tasks['TSK-001'], 'WA 16:40: Dispatched 18 orders, 0 delays', cfg).valid,
    true,
  );
});

test('Test 2 & Test 8: Single-point completion closes cycle, marks ON_TIME/LATE, creates next cycle once, and blocks duplicates', () => {
  const ctx = loadAppsScriptContext();
  const cfg = makeSampleConfig(ctx);
  const tasks = makeTasks();
  const cycleRow = {
    cycleId: 'CYC-TSK002-20261202-01',
    taskId: 'TSK-002',
    taskName: 'Portal Task A',
    assignedTo: 'Employee B',
    assigneeEmail: 'soumendudas757+empB@gmail.com',
    frequencyDays: 7,
    cycleNumber: 1,
    dueDate: '2026-12-02',
    cutoffTimestamp: '2026-12-02 17:00',
    cycleStatus: 'DUE_TODAY',
    proofType: 'TICKET_ID',
    ticketIdOrProof: '',
    nextCycleGenerated: false,
  };

  const badRes = ctx.processSinglePointCompletion({
    task: tasks['TSK-002'],
    cycleRow,
    allCycles: [cycleRow],
    proofText: 'x',
    notes: '',
    actorEmail: 'empB@allo.test',
    nowTs: '2026-12-02 16:15',
    todayYmd: '2026-12-02',
    channel: 'SHEET_HUB',
    config: cfg,
  });
  assert.equal(badRes.status, 'VALIDATION_FAILED');
  assert.equal(badRes.newCycle, null);

  const okRes = ctx.processSinglePointCompletion({
    task: tasks['TSK-002'],
    cycleRow,
    allCycles: [cycleRow],
    proofText: 'TKT-2091',
    notes: 'Updated portal status',
    actorEmail: 'empB@allo.test',
    nowTs: '2026-12-02 16:15',
    todayYmd: '2026-12-02',
    channel: 'SHEET_HUB',
    config: cfg,
  });
  assert.equal(okRes.status, 'COMPLETED');
  assert.equal(okRes.updatedCycle.slaOutcome, 'ON_TIME');
  assert.equal(okRes.updatedCycle.nextCycleGenerated, true);
  assert.equal(okRes.newCycle.cycleId, 'CYC-TSK002-20261209-02');
  assert.equal(okRes.newCycle.dueDate, '2026-12-09');
  assert.equal(okRes.newCycle.cycleStatus, 'PENDING');

  // Late completion check
  const lateRes = ctx.processSinglePointCompletion({
    task: tasks['TSK-002'],
    cycleRow,
    allCycles: [cycleRow],
    proofText: 'TKT-2099',
    notes: '',
    actorEmail: 'empB@allo.test',
    nowTs: '2026-12-02 18:10',
    todayYmd: '2026-12-02',
    channel: 'SHEET_HUB',
    config: cfg,
  });
  assert.equal(lateRes.updatedCycle.slaOutcome, 'LATE');

  const dupRes = ctx.processSinglePointCompletion({
    task: tasks['TSK-002'],
    cycleRow: okRes.updatedCycle,
    allCycles: [okRes.updatedCycle, okRes.newCycle],
    proofText: 'TKT-2091',
    notes: '',
    actorEmail: 'empB@allo.test',
    nowTs: '2026-12-02 16:20',
    todayYmd: '2026-12-02',
    channel: 'SHEET_HUB',
    config: cfg,
  });
  assert.equal(dupRes.status, 'DUPLICATE_BLOCKED');
  assert.equal(dupRes.duplicateBlocked, true);
  assert.equal(dupRes.newCycle, null);
});

test('Test 8: generateMissingOpenCycles is idempotent across repeated executions', () => {
  const ctx = loadAppsScriptContext();
  const cfg = makeSampleConfig(ctx);
  const tasks = Object.values(makeTasks());

  const firstRun = ctx.generateMissingOpenCycles(tasks, [], '2026-12-02', cfg);
  assert.equal(firstRun.createdCycles.length, 5);
  assert.equal(firstRun.duplicatesBlocked, 0);

  const secondRun = ctx.generateMissingOpenCycles(tasks, firstRun.createdCycles, '2026-12-02', cfg);
  assert.equal(secondRun.createdCycles.length, 0);
  assert.equal(secondRun.duplicatesBlocked, 5);
});

test('Sync views sort actionable rows, preserve drafts, and track Manager Ack idempotently', () => {
  const ctx = loadAppsScriptContext();
  const tasks = makeTasks();
  const cycles = [
    {
      cycleId: 'CYC-TSK003-20261207-01',
      taskId: 'TSK-003',
      taskName: 'Portal Task B',
      assignedTo: 'Employee C',
      frequencyDays: 15,
      dueDate: '2026-12-07',
      cycleStatus: 'PENDING',
      managerAckStatus: 'NOT_REQUIRED',
    },
    {
      cycleId: 'CYC-TSK005-20261201-01',
      taskId: 'TSK-005',
      taskName: 'Weekly Vendor Audit',
      assignedTo: 'Employee B',
      frequencyDays: 7,
      dueDate: '2026-12-01',
      cycleStatus: 'PENDING',
      managerAlertSentAt: '2026-12-01 18:30',
      managerAckStatus: 'AWAITING_ACK',
    },
    {
      cycleId: 'CYC-TSK001-20261201-01',
      taskId: 'TSK-001',
      taskName: 'Daily Operations Update',
      assignedTo: 'Employee A',
      frequencyDays: 1,
      dueDate: '2026-12-01',
      cycleStatus: 'COMPLETED',
      managerAckStatus: 'NOT_REQUIRED',
    },
  ];
  const recomputed = ctx.recomputeCycleStatuses(cycles, '2026-12-02');
  assert.equal(recomputed.find((c) => c.cycleId === 'CYC-TSK005-20261201-01').cycleStatus, 'OVERDUE');
  assert.equal(recomputed.find((c) => c.cycleId === 'CYC-TSK001-20261201-01').cycleStatus, 'COMPLETED');

  const existingDrafts = new Map([
    ['CYC-TSK003-20261207-01', { proofDraft: 'TKT-DRAFT', notesDraft: 'Waiting portal signoff' }],
  ]);
  const hubRows = ctx.buildEmployeeActionHubRows(recomputed, tasks, existingDrafts);
  assert.equal(hubRows.length, 2);
  assert.equal(hubRows[0][0], 'CYC-TSK005-20261201-01');
  assert.equal(hubRows[1][0], 'CYC-TSK003-20261207-01');
  assert.equal(hubRows[1][10], 'TKT-DRAFT');
  assert.equal(hubRows[1][11], 'Waiting portal signoff');

  const mgrRows = ctx.buildManagerQueueRows(recomputed);
  assert.equal(mgrRows.length, 1);
  assert.equal(mgrRows[0][0], 'CYC-TSK005-20261201-01');

  const ack1 = ctx.processManagerAckInSheet(recomputed[1], 'mgr@allo.test', '2026-12-02 09:15', 'Following up with Emp B');
  assert.equal(ack1.changed, true);
  assert.equal(ack1.updatedCycle.managerAckStatus, 'ACKNOWLEDGED');
  const ack2 = ctx.processManagerAckInSheet(ack1.updatedCycle, 'mgr@allo.test', '2026-12-02 09:20', 'Dup');
  assert.equal(ack2.changed, false);
});

test('Apps Script bundle compiles cleanly in a single V8 global scope with zero module syntax errors', () => {
  const ctx = loadAppsScriptContext(true);
  assert.equal(typeof ctx.onOpen, 'function');
  assert.equal(typeof ctx.handleSheetEdit, 'function');
  assert.equal(typeof ctx.runDailyCycleSync, 'function');
  const distPath = path.join(__dirname, '..', 'apps_script', 'dist', 'AlloOpsSystem.gs');
  assert.equal(fs.existsSync(distPath), true);
  const distCode = fs.readFileSync(distPath, 'utf8');
  assert.equal(/\bvar\s+/.test(distCode), false);
  assert.equal(/\?\?|\?\.|\.\s*replaceAll\s*\(/.test(distCode), false);
  const bundleCtx = vm.createContext({ console, Date, Math, RegExp, Set, Map, Array, Object, String, Number, Boolean, JSON });
  vm.runInContext(distCode, bundleCtx, { filename: distPath });
  assert.equal(typeof bundleCtx.handleSheetEdit, 'function');
});
