/**
 * @fileoverview Google Sheets triggers, menu actions, and Spreadsheet I/O
 * wrappers connecting the pure core engine to the live workbook.
 */

/**
 * Adds the custom Allo Ops System menu when the spreadsheet opens.
 */
function onOpen() {
  SpreadsheetApp.getUi()
      .createMenu('Allo Ops System')
      .addItem('1. Refresh Statuses & Views', 'refreshAllViews')
      .addItem('2. Generate Missing Active Cycles', 'runGenerateMissingCycles')
      .addItem('3. Test 3: Simulate Daily WhatsApp Webhook', 'simulateDailyWhatsAppWebhook')
      .addItem('4. Test 4: Simulate Same-Day Manager Alert', 'simulateSameDayManagerAlert')
      .addItem('5. Test 6: Simulate Leadership Escalation', 'simulateLeadershipEscalation')
      .addItem('6. Run Full Tests 1–8 Verification Suite', 'runAllAssignmentTests')
      .addSeparator()
      .addItem('7. Reset Demo Baseline (Clean Slate)', 'resetDemoBaseline')
      .addItem('Setup: Install Automatic Triggers', 'installTriggers')
      .addItem('Setup: Pause Background SLA Monitor', 'pauseBackgroundSlaMonitor')
      .addToUi();
}

/**
 * Deletes installed project triggers matching any handler name in handlerNames.
 * @param {!Array<string>} handlerNames
 * @return {number}
 */
function removeManagedTriggersByName(handlerNames) {
  const targetSet = new Set(handlerNames);
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;

  for (const trig of triggers) {
    if (targetSet.has(trig.getHandlerFunction())) {
      ScriptApp.deleteTrigger(trig);
      removed += 1;
    }
  }
  return removed;
}

/**
 * Installs an installable onEdit trigger and daily 09:00 AM sync trigger
 * idempotently (removes duplicate handlers for the same function first).
 */
function installTriggers() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  removeManagedTriggersByName(['handleSheetEdit', 'runDailyCycleSync', 'runSlaMonitor']);

  ScriptApp.newTrigger('handleSheetEdit')
      .forSpreadsheet(ss)
      .onEdit()
      .create();

  ScriptApp.newTrigger('runDailyCycleSync')
      .timeBased()
      .everyDays(1)
      .atHour(9)
      .inTimezone('Asia/Kolkata')
      .create();

  ScriptApp.newTrigger('runSlaMonitor')
      .timeBased()
      .everyMinutes(30)
      .create();

  appendRunLog(ss, {
    triggerSource: 'MANUAL_MENU',
    actionType: 'INSTALL_TRIGGERS',
    status: 'SUCCESS',
    details: 'Installed handleSheetEdit (onEdit), runDailyCycleSync (09:00 IST), and runSlaMonitor (30m).',
  });
  ss.toast('Triggers installed: onEdit, 09:00 IST sync, and 30m SLA monitor.', 'Allo Ops', 5);
}

/**
 * Stops timed background alert/sync triggers while keeping handleSheetEdit
 * (onEdit) active so manual Sheet testing continues to work without spam.
 */
function pauseBackgroundSlaMonitor() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const removed = removeManagedTriggersByName(['runSlaMonitor', 'runDailyCycleSync']);
  appendRunLog(ss, {
    triggerSource: 'MANUAL_MENU',
    actionType: 'PAUSE_BACKGROUND_MONITORS',
    status: 'SUCCESS',
    details: `Removed ${removed} timed trigger(s) (runSlaMonitor/runDailyCycleSync); handleSheetEdit kept active.`,
  });
  ss.toast(
      `Paused ${removed} background SLA/daily trigger(s); onEdit completion remains active.`,
      'Background Alerts Paused',
      6,
  );
}

/**
 * Loads Config, Task_Master, and Cycle_Tracker_&_Log snapshots together.
 * @param {!GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @return {!Object}
 */
function loadWorkbookState(ss) {
  const configSheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  const taskSheet = ss.getSheetByName(SHEET_NAMES.TASK_MASTER);
  const cycleSheet = ss.getSheetByName(SHEET_NAMES.CYCLE_LOG);

  const configValues = configSheet.getDataRange().getValues();
  const config = loadConfigFromValues(configValues);

  const taskRange = taskSheet.getDataRange();
  const taskValues = taskRange.getValues();
  const taskDisplay = taskRange.getDisplayValues();
  for (let i = 1; i < taskValues.length; i += 1) {
    if (taskDisplay[i] && taskDisplay[i][10]) {
      taskValues[i][10] = taskDisplay[i][10];
    }
  }
  const tasksById = parseTasksFromValues(taskValues, config.timezone);

  const cycleValues = cycleSheet.getDataRange().getValues();
  const cycles = parseCyclesFromValues(cycleValues, config.timezone);

  return { ss, config, tasksById, cycles, cycleSheet };
}

/**
 * Writes updated cycle rows back to Cycle_Tracker_&_Log and refreshes views.
 * @param {!GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {!Array<!Object>} cycles
 * @param {!Object<string, !Object>} tasksById
 */
function persistCyclesAndSyncViews(ss, cycles, tasksById) {
  const cycleSheet = ss.getSheetByName(SHEET_NAMES.CYCLE_LOG);
  const existingRows = Math.max(0, cycleSheet.getLastRow() - 1);
  if (existingRows > 0) {
    cycleSheet.getRange(2, 1, existingRows, 24).clearContent();
  }
  if (cycles.length > 0) {
    const serialized = cycles.map((c) => serializeCycleRow(c));
    cycleSheet.getRange(2, 1, serialized.length, 24).setValues(serialized);
  }
  syncEmployeeHubSheet(ss, cycles, tasksById);
  syncManagerDashboardSheet(ss, cycles);
}

/**
 * Materializes Employee_Action_Hub rows while keeping unsaved proof drafts.
 * @param {!GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {!Array<!Object>} cycles
 * @param {!Object<string, !Object>} tasksById
 */
function syncEmployeeHubSheet(ss, cycles, tasksById) {
  const hubSheet = ss.getSheetByName(SHEET_NAMES.EMPLOYEE_HUB);
  const lastRow = hubSheet.getLastRow();
  const existingDrafts = new Map();

  if (lastRow >= HUB_DATA_START_ROW) {
    const currentData = hubSheet
        .getRange(HUB_DATA_START_ROW, 1, lastRow - HUB_DATA_START_ROW + 1, 13)
        .getValues();
    for (const row of currentData) {
      const cid = String(row[0] || '').trim();
      if (cid) {
        existingDrafts.set(cid, {
          proofDraft: String(row[10] || '').trim(),
          notesDraft: String(row[11] || '').trim(),
        });
      }
    }
    hubSheet
        .getRange(HUB_DATA_START_ROW, 1, Math.max(45, lastRow - HUB_DATA_START_ROW + 1), 14)
        .clearContent();
  }

  const rows = buildEmployeeActionHubRows(cycles, tasksById, existingDrafts);
  if (rows.length > 0) {
    hubSheet.getRange(HUB_DATA_START_ROW, 1, rows.length, 14).setValues(rows);
  }
}

/**
 * Materializes Manager_Dashboard active breach & acknowledgement queue.
 * @param {!GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {!Array<!Object>} cycles
 */
function syncManagerDashboardSheet(ss, cycles) {
  const mgrSheet = ss.getSheetByName(SHEET_NAMES.MANAGER_DASHBOARD);
  const lastRow = mgrSheet.getLastRow();
  if (lastRow >= MGR_QUEUE_START_ROW) {
    mgrSheet
        .getRange(MGR_QUEUE_START_ROW, 1, Math.max(38, lastRow - MGR_QUEUE_START_ROW + 1), 14)
        .clearContent();
  }
  const rows = buildManagerQueueRows(cycles);
  if (rows.length > 0) {
    mgrSheet.getRange(MGR_QUEUE_START_ROW, 1, rows.length, 14).setValues(rows);
  }
}

/**
 * Menu / daily trigger: recomputes DUE_TODAY/OVERDUE statuses and syncs views.
 */
function refreshAllViews() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { todayYmd } = getNowParts(state.config.timezone);
    const updatedCycles = recomputeCycleStatuses(state.cycles, todayYmd);
    persistCyclesAndSyncViews(ss, updatedCycles, state.tasksById);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Daily 09:00 AM sync: ensures active tasks have open cycles and refreshes views.
 */
function runDailyCycleSync() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { todayYmd, nowTs } = getNowParts(state.config.timezone);
    const activeTasks = Object.values(state.tasksById);
    const gen = generateMissingOpenCycles(
        activeTasks,
        state.cycles,
        todayYmd,
        state.config,
    );
    const combined = recomputeCycleStatuses(
        state.cycles.concat(gen.createdCycles),
        todayYmd,
    );
    persistCyclesAndSyncViews(ss, combined, state.tasksById);
    appendRunLog(ss, {
      timestamp: nowTs,
      triggerSource: 'TIME_TRIGGER',
      actionType: 'DAILY_CYCLE_SYNC',
      cyclesCreated: gen.createdCycles.length,
      duplicatesBlocked: gen.duplicatesBlocked,
      status: 'SUCCESS',
      details: 'Recomputed statuses and checked missing open cycles.',
    });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Menu action wrapper for manual cycle generation test.
 */
function runGenerateMissingCycles() {
  runDailyCycleSync();
  SpreadsheetApp.getActiveSpreadsheet().toast(
      'Cycle sync completed. Check Automation_Run_Log for counts.',
      'Allo Ops',
      5,
  );
}

/**
 * Installable onEdit trigger handler for single-point completion (Employee Hub)
 * and inline manager acknowledgement (Manager Dashboard).
 * @param {!GoogleAppsScript.Events.SheetsOnEdit} e
 */
function handleSheetEdit(e) {
  if (!e || !e.range) {
    return;
  }
  const sheet = e.range.getSheet();
  const sheetName = sheet.getName();
  const row = e.range.getRow();
  const col = e.range.getColumn();

  if (sheetName === SHEET_NAMES.EMPLOYEE_HUB && row >= HUB_DATA_START_ROW && col === 13) {
    if (e.range.getValue() !== true) {
      return;
    }
    handleEmployeeMarkDoneEdit(sheet, row);
    return;
  }

  if (sheetName === SHEET_NAMES.MANAGER_DASHBOARD && row >= MGR_QUEUE_START_ROW && col === 9) {
    if (e.range.getValue() !== true) {
      return;
    }
    handleManagerAckEdit(sheet, row);
  }
}

/**
 * Processes an Employee_Action_Hub Mark_Done checkbox edit under ScriptLock.
 * @param {!GoogleAppsScript.Spreadsheet.Sheet} hubSheet
 * @param {number} row
 */
function handleEmployeeMarkDoneEdit(hubSheet, row) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = hubSheet.getParent();
    const rowVals = hubSheet.getRange(row, 1, 1, 13).getValues()[0];
    const cycleId = String(rowVals[0] || '').trim();
    const proofText = String(rowVals[10] || '').trim();
    const notes = String(rowVals[11] || '').trim();
    if (!cycleId) {
      hubSheet.getRange(row, 13).setValue(false);
      return;
    }

    const state = loadWorkbookState(ss);
    const { todayYmd, nowTs } = getNowParts(state.config.timezone);
    const actorEmail = Session.getActiveUser().getEmail() || '';
    const idx = state.cycles.findIndex((c) => c.cycleId === cycleId);
    const cycleRow = idx >= 0 ? state.cycles[idx] : null;
    const task = cycleRow ? state.tasksById[cycleRow.taskId] : null;

    const result = processSinglePointCompletion({
      task,
      cycleRow,
      allCycles: state.cycles,
      proofText,
      notes,
      actorEmail,
      nowTs,
      todayYmd,
      channel: 'SHEET_HUB',
      config: state.config,
    });

    if (result.status === 'VALIDATION_FAILED' || result.status === 'NOT_FOUND') {
      hubSheet.getRange(row, 13).setValue(false);
      ss.toast(result.reason, 'Validation Required', 6);
      appendRunLog(ss, {
        timestamp: nowTs,
        triggerSource: 'ON_EDIT',
        actionType: 'COMPLETION_REJECTED',
        status: 'REJECTED',
        details: `${cycleId}: ${result.reason}`,
      });
      return;
    }

    if (result.status === 'DUPLICATE_BLOCKED') {
      hubSheet.getRange(row, 13).setValue(false);
      persistCyclesAndSyncViews(ss, state.cycles, state.tasksById);
      appendRunLog(ss, {
        timestamp: nowTs,
        triggerSource: 'ON_EDIT',
        actionType: 'COMPLETION_DUPLICATE_BLOCKED',
        duplicatesBlocked: 1,
        status: 'SKIPPED',
        details: result.reason,
      });
      ss.toast(result.reason, 'Duplicate Prevented', 5);
      return;
    }

    const updatedCycles = state.cycles.slice();
    updatedCycles[idx] = result.updatedCycle;
    if (result.newCycle) {
      updatedCycles.push(result.newCycle);
    }

    // Clear draft from completed row before syncing so it does not linger.
    hubSheet.getRange(row, 11, 1, 3).setValues([['', '', false]]);
    persistCyclesAndSyncViews(
        ss,
        recomputeCycleStatuses(updatedCycles, todayYmd),
        state.tasksById,
    );

    appendRunLog(ss, {
      timestamp: nowTs,
      triggerSource: 'ON_EDIT',
      actionType: 'SINGLE_POINT_COMPLETION',
      cyclesCreated: result.newCycle ? 1 : 0,
      duplicatesBlocked: result.duplicateBlocked ? 1 : 0,
      status: 'SUCCESS',
      details: `${cycleId} -> ${result.reason}`,
    });
    ss.toast(result.reason, 'Task Completed', 6);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Processes an in-sheet Manager_Dashboard acknowledgement checkbox edit.
 * @param {!GoogleAppsScript.Spreadsheet.Sheet} mgrSheet
 * @param {number} row
 */
function handleManagerAckEdit(mgrSheet, row) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = mgrSheet.getParent();
    const rowVals = mgrSheet.getRange(row, 1, 1, 12).getValues()[0];
    const cycleId = String(rowVals[0] || '').trim();
    const notes = String(rowVals[11] || '').trim();
    if (!cycleId) {
      mgrSheet.getRange(row, 9).setValue(false);
      return;
    }

    const state = loadWorkbookState(ss);
    const { nowTs } = getNowParts(state.config.timezone);
    const actorEmail = Session.getActiveUser().getEmail() || state.config.defaultManagerEmail;
    const idx = state.cycles.findIndex((c) => c.cycleId === cycleId);
    if (idx < 0) {
      mgrSheet.getRange(row, 9).setValue(false);
      return;
    }

    const ackRes = processManagerAckInSheet(state.cycles[idx], actorEmail, nowTs, notes);
    if (!ackRes.changed) {
      ss.toast(`Cycle ${cycleId} already acknowledged.`, 'Already Acknowledged', 4);
      return;
    }

    const updatedCycles = state.cycles.slice();
    updatedCycles[idx] = ackRes.updatedCycle;
    persistCyclesAndSyncViews(ss, updatedCycles, state.tasksById);

    appendRunLog(ss, {
      timestamp: nowTs,
      triggerSource: 'ON_EDIT',
      actionType: 'MANAGER_ACK_IN_SHEET',
      status: 'SUCCESS',
      details: `Manager acknowledged ${cycleId} (${actorEmail}).`,
    });
    ss.toast(`Acknowledged ${cycleId} at ${nowTs}.`, 'Manager Ack Recorded', 5);
  } finally {
    lock.releaseLock();
  }
}
