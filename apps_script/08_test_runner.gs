/**
 * @fileoverview In-sheet verification suite covering all 8 assignment test
 * scenarios (Tests 1-8) against live Task_Master and Config_&_SLA rules.
 */

/**
 * Asserts a boolean condition with a clear diagnostic message.
 * @param {boolean} condition
 * @param {string} message
 */
function assertTrue(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed.');
  }
}

/**
 * Executes a single test callback and returns a structured result record.
 * @param {string} testId
 * @param {string} title
 * @param {function(): string} fn
 * @return {{testId: string, title: string, status: string, details: string}}
 */
function runSingleTest(testId, title, fn) {
  try {
    const details = fn();
    return { testId, title, status: 'PASS', details };
  } catch (err) {
    return { testId, title, status: 'FAIL', details: err.message };
  }
}

/**
 * Executes all 8 assignment test cases against the configured tasks and SLA
 * parameters without mutating live operational sheets.
 * @param {!Object<string, !Object>} tasksById
 * @param {!Object} config
 * @param {string} nowTs
 * @return {!Object}
 */
function executeAssignmentVerificationSuite(tasksById, config, nowTs) {
  const results = [];

  results.push(runSingleTest('Test 1', 'Recurring Cycle Logic (Daily / 7d / 15d / 30d)', () => {
    const tDaily = tasksById['TSK-001'];
    const t7 = tasksById['TSK-002'];
    const t15 = tasksById['TSK-003'];
    const t30 = tasksById['TSK-004'];
    assertTrue(Boolean(tDaily && t7 && t15 && t30), 'Missing core tasks TSK-001..TSK-004 in Task_Master.');

    const nextFriDaily = computeNextDueDate(tDaily, { dueDate: '2026-12-04' }, '2026-12-04', config, []);
    assertTrue(nextFriDaily === '2026-12-07', `Expected Friday Daily to skip weekend -> 2026-12-07, got ${nextFriDaily}`);

    const next7 = computeNextDueDate(t7, { dueDate: '2026-12-02' }, '2026-12-03', config, []);
    assertTrue(next7 === '2026-12-09', `Expected 7-day drift-free next due 2026-12-09, got ${next7}`);

    const next15 = computeNextDueDate(t15, { dueDate: '2026-12-04' }, '2026-12-04', config, []);
    assertTrue(next15 === '2026-12-21', `Expected 15-day Saturday landing to snap -> 2026-12-21, got ${next15}`);

    const next30 = computeNextDueDate(t30, { dueDate: '2026-12-15' }, '2026-12-15', config, []);
    assertTrue(next30 === '2027-01-14', `Expected 30-day next due 2027-01-14, got ${next30}`);

    return `Daily Fri->${nextFriDaily}; 7d->${next7}; 15d Sat-snap->${next15}; 30d->${next30}`;
  }));

  results.push(runSingleTest('Test 2', 'Single-Point Completion & Validation', () => {
    const t7 = tasksById['TSK-002'];
    assertTrue(Boolean(t7), 'Missing TSK-002.');
    const openCycle = buildNewCycleRecord(t7, '2026-12-02', 1, '2026-12-02', config);

    const rejected = processSinglePointCompletion({
      task: t7,
      cycleRow: openCycle,
      allCycles: [openCycle],
      proofText: 'x',
      notes: '',
      actorEmail: 'empB@allo.test',
      nowTs: '2026-12-02 15:00',
      todayYmd: '2026-12-02',
      channel: 'SHEET_HUB',
      config,
    });
    assertTrue(rejected.status === 'VALIDATION_FAILED', 'Invalid Ticket ID was not rejected.');

    const ok = processSinglePointCompletion({
      task: t7,
      cycleRow: openCycle,
      allCycles: [openCycle],
      proofText: 'TKT-7701',
      notes: 'Single-point test',
      actorEmail: 'empB@allo.test',
      nowTs: '2026-12-02 15:05',
      todayYmd: '2026-12-02',
      channel: 'SHEET_HUB',
      config,
    });
    assertTrue(ok.status === 'COMPLETED' && ok.newCycle !== null, 'Valid completion failed to close/spawn cycle.');
    return `Rejected bad Ticket ID; closed ${openCycle.cycleId} (ON_TIME, TKT-7701) & spawned ${ok.newCycle.cycleId}`;
  }));

  results.push(runSingleTest('Test 3', 'Daily Task WhatsApp Tracking (Sheet + Webhook)', () => {
    const tDaily = tasksById['TSK-001'];
    assertTrue(Boolean(tDaily), 'Missing TSK-001.');
    const openDaily = buildNewCycleRecord(tDaily, '2026-12-02', 1, '2026-12-02', config);

    const badDaily = validateProof(tDaily, 'ok', config);
    assertTrue(!badDaily.valid, 'Short Daily proof should fail validation.');

    const wh = processWhatsAppWebhookEvent({
      payload: {
        secret: config.webhookSecret,
        sender: tDaily.assignedTo,
        senderEmail: tDaily.assigneeEmail,
        groupName: 'Allo Daily Ops',
        messageId: 'wamid-verify-03',
        messageText: '#DailyOps 20 orders shipped, 0 pending blockers',
      },
      tasksById,
      cycles: [openDaily],
      nowTs: '2026-12-02 16:30',
      todayYmd: '2026-12-02',
      config,
    });
    assertTrue(wh.status === 'COMPLETED' && wh.updatedCycle.completionChannel === 'WHATSAPP_WEBHOOK', 'Webhook completion failed.');
    assertTrue(wh.newCycle && wh.newCycle.dueDate === '2026-12-03', 'Next working-day cycle not spawned.');
    return `Short proof rejected; webhook closed ${openDaily.cycleId} & spawned ${wh.newCycle.cycleId}`;
  }));

  results.push(runSingleTest('Test 4', 'Same-Day Manager Alert Dispatch', () => {
    const t7 = tasksById['TSK-002'];
    assertTrue(Boolean(t7), 'Missing TSK-002.');
    const breached = buildNewCycleRecord(t7, '2026-12-02', 1, '2026-12-02', config);

    const insideGrace = prepareManagerAlerts([breached], tasksById, '2026-12-02 17:15', config, '');
    assertTrue(insideGrace.alertedCycles.length === 0, 'Alert fired prematurely inside 30m grace window.');

    const pastGrace = prepareManagerAlerts([breached], tasksById, '2026-12-02 17:35', config, '');
    assertTrue(pastGrace.alertedCycles.length === 1 && pastGrace.emailBatches.length === 1, 'Same-day manager alert failed past cutoff+grace.');
    return `Suppressed at 17:15 (grace); dispatched grouped alert to ${pastGrace.emailBatches[0].to} at 17:35`;
  }));

  results.push(runSingleTest('Test 5', 'Manager Acknowledgement & Subsequent Resolution', () => {
    const t7 = tasksById['TSK-002'];
    assertTrue(Boolean(t7), 'Missing TSK-002.');
    const alerted = Object.assign(buildNewCycleRecord(t7, '2026-12-02', 1, '2026-12-02', config), {
      cycleStatus: 'OVERDUE',
      managerAlertSentAt: '2026-12-02 17:35',
      ackToken: 'ACK-VERIFY-05',
      managerAckStatus: 'AWAITING_ACK',
    });

    const badAck = processEmailAckRequest(alerted, 'BAD-TOKEN', 'mgr@allo.test', '2026-12-02 18:00');
    assertTrue(!badAck.ok && badAck.status === 'INVALID_TOKEN', 'Tampered ack token was accepted.');

    const goodAck = processEmailAckRequest(alerted, 'ACK-VERIFY-05', config.defaultManagerEmail, '2026-12-02 18:05');
    assertTrue(goodAck.ok && goodAck.status === 'ACKNOWLEDGED' && !goodAck.underlyingTaskCompleted, 'Valid Ack failed.');

    const resolvedAfter = Object.assign({}, goodAck.updatedCycle, {
      cycleStatus: 'COMPLETED',
      completedAt: '2026-12-03 09:30',
      ticketIdOrProof: 'TKT-8821',
    });
    const recheck = processEmailAckRequest(resolvedAfter, 'ACK-VERIFY-05', config.defaultManagerEmail, '2026-12-03 09:45');
    assertTrue(recheck.status === 'ALREADY_ACKNOWLEDGED' && recheck.underlyingTaskCompleted, 'Subsequent completion detection failed.');
    return 'Token validated; Ack timestamped; detected subsequent task completion after Ack';
  }));

  results.push(runSingleTest('Test 6', 'Leadership Escalation (Ack Breach & Unresolved SLA)', () => {
    const t7 = tasksById['TSK-002'];
    assertTrue(Boolean(t7), 'Missing TSK-002.');
    const unacked = Object.assign(buildNewCycleRecord(t7, '2026-12-01', 1, '2026-12-02', config), {
      cycleStatus: 'OVERDUE',
      managerAlertSentAt: '2026-12-01 18:30',
      managerAckStatus: 'AWAITING_ACK',
    });

    const esc = prepareLeadershipEscalations([unacked], tasksById, '2026-12-02 13:05', config, '');
    assertTrue(esc.escalatedCycles.length === 1 && esc.emailBatches.length === 1, 'Expected leadership escalation on unacked breach.');
    assertTrue(esc.escalatedCycles[0].slaOutcome === 'ESCALATED', 'SLA_Outcome not updated to ESCALATED.');
    return `Escalated ${unacked.cycleId} to ${esc.emailBatches[0].to} (${esc.escalatedCycles[0].managerNotes})`;
  }));

  results.push(runSingleTest('Test 7', 'Business-Hour SLA Timing Logic', () => {
    const ackDeadline = addWorkingHoursToTs('2026-12-04 17:30', config.managerAckSlaHours, config);
    assertTrue(ackDeadline === '2026-12-07 12:30', `Expected Fri 17:30 + 4w.h. -> Mon 12:30, got ${ackDeadline}`);

    const dailyEsc = computeDailyEscalationDeadline('2026-12-24 17:00', config);
    assertTrue(dailyEsc === '2026-12-28 10:00', `Expected Dec 24 Daily esc (skipping Christmas + weekend) -> 2026-12-28 10:00, got ${dailyEsc}`);

    const portalEsc = computePortalEscalationDeadline('2026-12-02 17:00', config);
    assertTrue(portalEsc === '2026-12-07 14:00', `Expected Portal 24w.h. deadline 2026-12-07 14:00, got ${portalEsc}`);
    return `Ack SLA Fri->${ackDeadline}; Daily Holiday-skip->${dailyEsc}; Portal 24w.h.->${portalEsc}`;
  }));

  results.push(runSingleTest('Test 8', 'Idempotency (No Duplicate Cycles, Completions, or Alerts)', () => {
    const taskList = Object.keys(tasksById).map((k) => tasksById[k]);
    const g1 = generateMissingOpenCycles(taskList, [], '2026-12-02', config);
    const g2 = generateMissingOpenCycles(taskList, g1.createdCycles, '2026-12-02', config);
    assertTrue(g2.createdCycles.length === 0 && g2.duplicatesBlocked === taskList.filter((t) => t.active).length, 'Duplicate open cycles created.');

    const alerted = prepareManagerAlerts(g1.createdCycles, tasksById, '2026-12-02 17:35', config, '');
    const alertedAgain = prepareManagerAlerts(alerted.updatedCycles, tasksById, '2026-12-02 18:05', config, '');
    assertTrue(alertedAgain.emailBatches.length === 0 && alertedAgain.duplicatesBlocked === alerted.alertedCycles.length, 'Duplicate manager alerts emitted.');

    const esc1 = prepareLeadershipEscalations(alerted.updatedCycles, tasksById, '2026-12-10 15:00', config, '');
    const esc2 = prepareLeadershipEscalations(esc1.updatedCycles, tasksById, '2026-12-10 16:00', config, '');
    assertTrue(esc2.emailBatches.length === 0 && esc2.duplicatesBlocked === esc1.escalatedCycles.length, 'Duplicate leadership escalations emitted.');

    return `Blocked ${g2.duplicatesBlocked} dup cycles, ${alertedAgain.duplicatesBlocked} dup alerts, ${esc2.duplicatesBlocked} dup escalations`;
  }));

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.length - passed;
  return {
    total: results.length,
    passed,
    failed,
    executedAt: nowTs || '',
    results,
  };
}

/**
 * Formats verification suite results into 2D rows for Test_Verification_Report.
 * @param {!Object} report
 * @param {string} verifiedAt
 * @return {!Array<!Array<string>>}
 */
function buildTestReportRows(report, verifiedAt) {
  return report.results.map((r) => [
    r.testId,
    r.title,
    r.status,
    r.details,
    verifiedAt,
  ]);
}

/**
 * Menu Action: Runs Tests 1-8 against live Task_Master & Config_&_SLA, writes
 * results into Test_Verification_Report, and logs summary to Automation_Run_Log.
 */
function runAllAssignmentTests() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { nowTs } = getNowParts(state.config.timezone);
    const report = executeAssignmentVerificationSuite(state.tasksById, state.config, nowTs);
    const rows = buildTestReportRows(report, nowTs);

    let reportSheet = ss.getSheetByName(SHEET_NAMES.TEST_REPORT);
    if (!reportSheet) {
      reportSheet = ss.insertSheet(SHEET_NAMES.TEST_REPORT);
    }
    const lastRow = reportSheet.getLastRow();
    if (lastRow >= 4) {
      reportSheet.getRange(4, 1, Math.max(20, lastRow - 3), 5).clearContent();
    }
    reportSheet.getRange(4, 1, rows.length, 5).setValues(rows);

    appendRunLog(ss, {
      timestamp: nowTs,
      triggerSource: 'TEST_RUNNER',
      actionType: 'FULL_SUITE_TESTS_1_TO_8',
      status: report.failed === 0 ? 'SUCCESS' : 'FAIL',
      details: `Executed 8 assignment tests: ${report.passed}/${report.total} PASSED, ${report.failed} FAILED.`,
    });
    ss.toast(
        `${report.passed}/${report.total} assignment tests PASSED. See Test_Verification_Report.`,
        'Tests 1–8 Verification',
        6,
    );
  } finally {
    lock.releaseLock();
  }
}

/**
 * Menu Action: Resets Cycle_Tracker_&_Log back to the clean 6-row baseline
 * showcase state before sharing the workbook for recruiter evaluation.
 */
function resetDemoBaseline() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { todayYmd, nowTs } = getNowParts(state.config.timezone);
    const t1 = state.tasksById['TSK-001'];
    const t2 = state.tasksById['TSK-002'];
    const t3 = state.tasksById['TSK-003'];
    const t4 = state.tasksById['TSK-004'];
    const t5 = state.tasksById['TSK-005'];

    const prevDay = addDaysYmd(todayYmd, -1);
    const plus5 = addDaysYmd(todayYmd, 5);
    const plus13 = addDaysYmd(todayYmd, 13);

    const baseline = [];
    if (t1) {
      baseline.push(Object.assign(buildNewCycleRecord(t1, prevDay, 1, todayYmd, state.config), {
        cycleStatus: 'COMPLETED',
        ticketIdOrProof: '[WA:demo-001] Dispatched 18 orders, 0 pending tickets, inventory synced.',
        completionChannel: 'WHATSAPP_WEBHOOK',
        completedBy: 'Employee A',
        completedAt: `${prevDay} 16:42`,
        slaOutcome: 'ON_TIME',
        nextCycleGenerated: true,
      }));
      baseline.push(buildNewCycleRecord(t1, todayYmd, 2, todayYmd, state.config));
    }
    if (t2) {
      baseline.push(buildNewCycleRecord(t2, todayYmd, 1, todayYmd, state.config));
    }
    if (t3) {
      baseline.push(buildNewCycleRecord(t3, plus5, 1, todayYmd, state.config));
    }
    if (t4) {
      baseline.push(buildNewCycleRecord(t4, plus13, 1, todayYmd, state.config));
    }
    if (t5) {
      baseline.push(Object.assign(buildNewCycleRecord(t5, prevDay, 1, todayYmd, state.config), {
        cycleStatus: 'OVERDUE',
        slaOutcome: 'BREACHED_OPEN',
        managerAlertSentAt: `${prevDay} 18:30`,
        ackToken: 'ACK-TSK005-01',
        managerAckStatus: 'AWAITING_ACK',
      }));
    }

    const pausedCount = typeof removeManagedTriggersByName === 'function'
      ? removeManagedTriggersByName(['runSlaMonitor', 'runDailyCycleSync'])
      : 0;
    persistCyclesAndSyncViews(ss, baseline, state.tasksById);
    appendRunLog(ss, {
      timestamp: nowTs,
      triggerSource: 'MANUAL_MENU',
      actionType: 'RESET_DEMO_BASELINE',
      cyclesCreated: baseline.length,
      status: 'SUCCESS',
      details: `Restored clean baseline demo cycles and paused ${pausedCount} timed SLA/daily trigger(s); onEdit kept active.`,
    });
    ss.toast(
        `Demo baseline restored & ${pausedCount} timed alert trigger(s) paused (onEdit active).`,
        'Allo Ops',
        6,
    );
  } finally {
    lock.releaseLock();
  }
}
