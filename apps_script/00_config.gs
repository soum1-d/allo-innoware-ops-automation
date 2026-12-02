/**
 * @fileoverview Core configuration, sheet metadata, date helpers, and audit
 * logging for the Allo Innoware Recurring Ops & Escalation System.
 */

const SHEET_NAMES = {
  EMPLOYEE_HUB: 'Employee_Action_Hub',
  MANAGER_DASHBOARD: 'Manager_Dashboard',
  TASK_MASTER: 'Task_Master',
  CYCLE_LOG: 'Cycle_Tracker_&_Log',
  CONFIG: 'Config_&_SLA',
  RUN_LOG: 'Automation_Run_Log',
  TEST_REPORT: 'Test_Verification_Report',
};

const HUB_DATA_START_ROW = 6;
const MGR_QUEUE_START_ROW = 13;

const WEEKDAY_INDEX = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

/**
 * Normalizes a spreadsheet cell value into a 'YYYY-MM-DD' string.
 * Handles both native JS Date objects (from Google Sheets) and strings.
 * @param {*} value
 * @param {string=} timezone
 * @return {string}
 */
function normalizeYmd(value, timezone) {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) {
      return match[1];
    }
    return trimmed;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const tz = timezone || 'Asia/Kolkata';
    if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
      return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
    }
    const istMs = value.getTime() + 330 * 60 * 1000;
    return new Date(istMs).toISOString().slice(0, 10);
  }
  return String(value).trim();
}

/**
 * Normalizes a spreadsheet cell value into a 'YYYY-MM-DD HH:MM' string.
 * @param {*} value
 * @param {string=} timezone
 * @return {string}
 */
function normalizeTimestamp(value, timezone) {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim().slice(0, 16);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const tz = timezone || 'Asia/Kolkata';
    if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
      return Utilities.formatDate(value, tz, 'yyyy-MM-dd HH:mm');
    }
    const istMs = value.getTime() + 330 * 60 * 1000;
    const iso = new Date(istMs).toISOString();
    return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
  }
  return String(value).trim();
}

/**
 * Normalizes a cutoff time cell into 'HH:MM' 24h format.
 * Handles Google Sheets 1899-12-30 time serial Date objects safely.
 * @param {*} value
 * @param {string=} timezone
 * @return {string}
 */
function normalizeTimeHm(value, timezone) {
  if (value === null || value === undefined || value === '') {
    return '17:00';
  }
  if (typeof value === 'string') {
    const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
    if (match) {
      return `${match[1].padStart(2, '0')}:${match[2]}`;
    }
    return '17:00';
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    if (value.getFullYear() < 1950) {
      const hh = String(value.getHours()).padStart(2, '0');
      const mm = String(value.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    }
    const tz = timezone || 'Asia/Kolkata';
    if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
      return Utilities.formatDate(value, tz, 'HH:mm');
    }
    const istMs = value.getTime() + 330 * 60 * 1000;
    return new Date(istMs).toISOString().slice(11, 16);
  }
  return '17:00';
}

/**
 * Converts boolean-like cell values ('TRUE', true, 1) to boolean.
 * @param {*} value
 * @return {boolean}
 */
function toBool(value) {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value.trim().toUpperCase() === 'TRUE';
  }
  return Boolean(value);
}

/**
 * Parses comma-separated weekday codes (e.g. 'MON,TUE,WED,THU,FRI') into
 * a Set of JS day indices (0=SUN .. 6=SAT).
 * @param {string} csv
 * @return {!Set<number>}
 */
function parseWorkingDays(csv) {
  const days = new Set();
  const tokens = String(csv || 'MON,TUE,WED,THU,FRI')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length > 0);
  for (const token of tokens) {
    if (Object.prototype.hasOwnProperty.call(WEEKDAY_INDEX, token)) {
      days.add(WEEKDAY_INDEX[token]);
    }
  }
  if (days.size === 0) {
    [1, 2, 3, 4, 5].forEach((d) => days.add(d));
  }
  return days;
}

/**
 * Parses Config_&_SLA 2D values into a typed configuration object.
 * @param {!Array<!Array<*>>} values
 * @return {!Object}
 */
function loadConfigFromValues(values) {
  const kv = {};
  const holidays = new Set();

  for (let i = 1; i < values.length; i += 1) {
    const row = values[i];
    const key = String(row[0] || '').trim();
    if (key) {
      kv[key] = row[1];
    }
    const holidayRaw = row[5];
    const holidayActive = toBool(row[7]);
    if (holidayRaw && holidayActive) {
      const ymd = normalizeYmd(holidayRaw, String(kv.TIMEZONE || 'Asia/Kolkata'));
      if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
        holidays.add(ymd);
      }
    }
  }

  return {
    workingDays: parseWorkingDays(kv.WORKING_DAYS),
    holidays,
    timezone: String(kv.TIMEZONE || 'Asia/Kolkata').trim(),
    defaultCutoffTime: normalizeTimeHm(kv.DEFAULT_CUTOFF_TIME, kv.TIMEZONE),
    managerAlertGraceMins: Number(kv.MANAGER_ALERT_GRACE_MINS || 30),
    managerAckSlaHours: Number(kv.MANAGER_ACK_SLA_HOURS || 4),
    leadershipEscDailyHours: Number(kv.LEADERSHIP_ESC_DAILY_HOURS || 17),
    leadershipEscPortalHours: Number(kv.LEADERSHIP_ESC_PORTAL_HOURS || 24),
    defaultManagerEmail: String(kv.DEFAULT_MANAGER_EMAIL || '').trim(),
    defaultLeadershipEmail: String(kv.DEFAULT_LEADERSHIP_EMAIL || '').trim(),
    webAppUrl: String(kv.WEB_APP_URL || '').trim(),
    webhookSecret: String(kv.WEBHOOK_SECRET || '').trim(),
    testModeDryRun: toBool(kv.TEST_MODE_DRY_RUN),
    dailyProofMinLen: Number(kv.DAILY_PROOF_MIN_LEN || 12),
    aiValidationEnabled: toBool(kv.AI_VALIDATION_ENABLED),
  };
}

/**
 * Parses Task_Master rows into structured task objects keyed by Task_ID.
 * @param {!Array<!Array<*>>} values
 * @param {string=} timezone
 * @return {!Object<string, !Object>}
 */
function parseTasksFromValues(values, timezone) {
  const tasksById = {};
  for (let i = 1; i < values.length; i += 1) {
    const row = values[i];
    const taskId = String(row[0] || '').trim();
    if (!taskId) {
      continue;
    }
    tasksById[taskId] = {
      rowIndex: i + 1,
      taskId,
      taskName: String(row[1] || '').trim(),
      assignedTo: String(row[2] || '').trim(),
      assigneeEmail: String(row[3] || '').trim(),
      frequencyLabel: String(row[4] || '').trim(),
      cycleDays: Number(row[5] || 1),
      anchorMode: String(row[6] || 'FIXED_DUE_DATE').trim(),
      expectedCompletion: String(row[7] || '').trim(),
      proofType: String(row[8] || 'TICKET_ID').trim(),
      proofRegex: String(row[9] || '').trim(),
      cutoffTime: normalizeTimeHm(row[10], timezone),
      managerEmail: String(row[11] || '').trim(),
      leadershipEmail: String(row[12] || '').trim(),
      active: toBool(row[13]),
    };
  }
  return tasksById;
}

/**
 * Parses Cycle_Tracker_&_Log 2D rows into structured cycle records.
 * @param {!Array<!Array<*>>} values
 * @param {string=} timezone
 * @return {!Array<!Object>}
 */
function parseCyclesFromValues(values, timezone) {
  const cycles = [];
  for (let i = 1; i < values.length; i += 1) {
    const row = values[i];
    const cycleId = String(row[0] || '').trim();
    if (!cycleId) {
      continue;
    }
    cycles.push({
      rowIndex: i + 1,
      cycleId,
      taskId: String(row[1] || '').trim(),
      taskName: String(row[2] || '').trim(),
      assignedTo: String(row[3] || '').trim(),
      assigneeEmail: String(row[4] || '').trim(),
      frequencyDays: Number(row[5] || 1),
      cycleNumber: Number(row[6] || 1),
      dueDate: normalizeYmd(row[7], timezone),
      cutoffTimestamp: normalizeTimestamp(row[8], timezone),
      cycleStatus: String(row[9] || 'PENDING').trim(),
      proofType: String(row[10] || 'TICKET_ID').trim(),
      ticketIdOrProof: String(row[11] || '').trim(),
      completionChannel: String(row[12] || '').trim(),
      completedBy: String(row[13] || '').trim(),
      completedAt: normalizeTimestamp(row[14], timezone),
      slaOutcome: String(row[15] || 'PENDING').trim(),
      managerAlertSentAt: normalizeTimestamp(row[16], timezone),
      ackToken: String(row[17] || '').trim(),
      managerAckStatus: String(row[18] || 'NOT_REQUIRED').trim(),
      managerAckBy: String(row[19] || '').trim(),
      managerAckAt: normalizeTimestamp(row[20], timezone),
      managerNotes: String(row[21] || '').trim(),
      leadershipEscalatedAt: normalizeTimestamp(row[22], timezone),
      nextCycleGenerated: toBool(row[23]),
    });
  }
  return cycles;
}

/**
 * Serializes a cycle object back into a 24-column Cycle_Tracker_&_Log row.
 * @param {!Object} cycle
 * @return {!Array<*>}
 */
function serializeCycleRow(cycle) {
  return [
    cycle.cycleId,
    cycle.taskId,
    cycle.taskName,
    cycle.assignedTo,
    cycle.assigneeEmail,
    cycle.frequencyDays,
    cycle.cycleNumber,
    cycle.dueDate,
    cycle.cutoffTimestamp,
    cycle.cycleStatus,
    cycle.proofType,
    cycle.ticketIdOrProof || '',
    cycle.completionChannel || '',
    cycle.completedBy || '',
    cycle.completedAt || '',
    cycle.slaOutcome || 'PENDING',
    cycle.managerAlertSentAt || '',
    cycle.ackToken || '',
    cycle.managerAckStatus || 'NOT_REQUIRED',
    cycle.managerAckBy || '',
    cycle.managerAckAt || '',
    cycle.managerNotes || '',
    cycle.leadershipEscalatedAt || '',
    Boolean(cycle.nextCycleGenerated),
  ];
}

/**
 * Returns current date ('YYYY-MM-DD') and timestamp ('YYYY-MM-DD HH:MM') in
 * the configured timezone.
 * @param {string=} timezone
 * @return {{todayYmd: string, nowTs: string}}
 */
function getNowParts(timezone) {
  const now = new Date();
  const tz = timezone || 'Asia/Kolkata';
  return {
    todayYmd: normalizeYmd(now, tz),
    nowTs: normalizeTimestamp(now, tz),
  };
}

/**
 * Appends an audit entry into Automation_Run_Log when running inside Sheets.
 * @param {!GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {!Object} entry
 */
function appendRunLog(ss, entry) {
  const sheet = ss.getSheetByName(SHEET_NAMES.RUN_LOG);
  if (!sheet) {
    return;
  }
  const ts = entry.timestamp || getNowParts('Asia/Kolkata').nowTs;
  const runId = entry.runId || `RUN-${ts.replace(/[-:\s]/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
  sheet.appendRow([
    runId,
    ts,
    entry.triggerSource || 'MANUAL',
    entry.actionType || 'EXECUTION',
    Number(entry.cyclesCreated || 0),
    Number(entry.alertsSent || 0),
    Number(entry.escalationsSent || 0),
    Number(entry.duplicatesBlocked || 0),
    entry.status || 'SUCCESS',
    entry.details || '',
  ]);
}
