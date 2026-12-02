// ============================================================================
// Allo Innoware — Recurring Ops & Escalation System (Google Apps Script V8)
// Auto-generated single-paste bundle from apps_script/*.gs
// ============================================================================
// --- BEGIN 00_config.gs ---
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
// --- END 00_config.gs ---

// --- BEGIN 01_recurrence.gs ---
/**
 * @fileoverview Working-day calendar math and recurring cycle generation engine.
 */

/**
 * Parses a 'YYYY-MM-DD' string into a UTC midnight Date object for pure calendar
 * arithmetic without local DST or timezone drift.
 * @param {string} ymd
 * @return {!Date}
 */
function parseYmdUtc(ymd) {
  const parts = String(ymd).split('-').map((n) => Number(n));
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

/**
 * Formats a UTC midnight Date object back into 'YYYY-MM-DD'.
 * @param {!Date} utcDate
 * @return {string}
 */
function formatUtcDateYmd(utcDate) {
  return utcDate.toISOString().slice(0, 10);
}

/**
 * Adds N calendar days to a 'YYYY-MM-DD' string.
 * @param {string} ymd
 * @param {number} days
 * @return {string}
 */
function addDaysYmd(ymd, days) {
  const dt = parseYmdUtc(ymd);
  dt.setUTCDate(dt.getUTCDate() + Number(days));
  return formatUtcDateYmd(dt);
}

/**
 * Checks whether a given 'YYYY-MM-DD' date is a working day (weekday in
 * config.workingDays and not in active config.holidays).
 * @param {string} ymd
 * @param {!Set<number>} workingDays
 * @param {!Set<string>} holidays
 * @return {boolean}
 */
function isWorkingDay(ymd, workingDays, holidays) {
  const dayOfWeek = parseYmdUtc(ymd).getUTCDay();
  if (!workingDays.has(dayOfWeek)) {
    return false;
  }
  if (holidays && holidays.has(ymd)) {
    return false;
  }
  return true;
}

/**
 * Returns ymd if it is a working day, otherwise advances forward until the
 * next valid working day. Guarded at 60 days to avoid infinite loops.
 * @param {string} ymd
 * @param {!Set<number>} workingDays
 * @param {!Set<string>} holidays
 * @return {string}
 */
function snapToNextWorkingDay(ymd, workingDays, holidays) {
  let cursor = ymd;
  for (let i = 0; i < 60; i += 1) {
    if (isWorkingDay(cursor, workingDays, holidays)) {
      return cursor;
    }
    cursor = addDaysYmd(cursor, 1);
  }
  return cursor;
}

/**
 * Returns the next working day strictly after the given date.
 * @param {string} ymd
 * @param {!Set<number>} workingDays
 * @param {!Set<string>} holidays
 * @return {string}
 */
function nextWorkingDayAfter(ymd, workingDays, holidays) {
  return snapToNextWorkingDay(addDaysYmd(ymd, 1), workingDays, holidays);
}

/**
 * Computes the next due date for a recurring task based on its Anchor_Mode:
 * - WORKING_DAY_DAILY: next working day after dueDate, or today if completing a
 *   prior day's backlog on a working day that does not yet have a cycle.
 * - FIXED_DUE_DATE: anchors to previous dueDate + cycleDays (snapped forward to
 *   next working day if it lands on a weekend/holiday) to prevent schedule drift.
 * - COMPLETION_DATE: anchors to completedYmd + cycleDays (snapped forward).
 * @param {!Object} task
 * @param {!Object} currentCycle
 * @param {string} completedYmd
 * @param {!Object} config
 * @param {!Array<!Object>=} existingCycles
 * @return {string}
 */
function computeNextDueDate(task, currentCycle, completedYmd, config, existingCycles) {
  const workingDays = config.workingDays;
  const holidays = config.holidays;
  const mode = task.anchorMode || 'FIXED_DUE_DATE';
  const cycleDays = Number(task.cycleDays || 1);
  const cycles = existingCycles || [];

  if (mode === 'WORKING_DAY_DAILY') {
    if (completedYmd > currentCycle.dueDate) {
      const candidateToday = snapToNextWorkingDay(completedYmd, workingDays, holidays);
      const alreadyHasCandidate = cycles.some(
          (c) => c.taskId === task.taskId && c.dueDate === candidateToday,
      );
      if (!alreadyHasCandidate) {
        return candidateToday;
      }
      return nextWorkingDayAfter(candidateToday, workingDays, holidays);
    }
    return nextWorkingDayAfter(currentCycle.dueDate, workingDays, holidays);
  }

  if (mode === 'COMPLETION_DATE') {
    return snapToNextWorkingDay(
        addDaysYmd(completedYmd, cycleDays),
        workingDays,
        holidays,
    );
  }

  // FIXED_DUE_DATE: advance in exact cycleDays increments from previous dueDate.
  let rawNext = addDaysYmd(currentCycle.dueDate, cycleDays);
  while (rawNext <= completedYmd) {
    rawNext = addDaysYmd(rawNext, cycleDays);
  }
  return snapToNextWorkingDay(rawNext, workingDays, holidays);
}

/**
 * Computes initial cycle status for a due date relative to todayYmd.
 * @param {string} dueDate
 * @param {string} todayYmd
 * @return {string}
 */
function statusForDueDate(dueDate, todayYmd) {
  if (dueDate < todayYmd) {
    return 'OVERDUE';
  }
  if (dueDate === todayYmd) {
    return 'DUE_TODAY';
  }
  return 'PENDING';
}

/**
 * Generates deterministic Cycle_ID like 'CYC-TSK002-20261209-02'.
 * @param {string} taskId
 * @param {string} dueDate
 * @param {number} cycleNumber
 * @return {string}
 */
function buildCycleId(taskId, dueDate, cycleNumber) {
  const compactTask = String(taskId).replace(/[^A-Za-z0-9]/g, '');
  const compactDate = String(dueDate).replace(/-/g, '');
  const seq = String(cycleNumber).padStart(2, '0');
  return `CYC-${compactTask}-${compactDate}-${seq}`;
}

/**
 * Builds a complete Cycle_Tracker_&_Log record object for a newly spawned cycle.
 * @param {!Object} task
 * @param {string} dueDate
 * @param {number} cycleNumber
 * @param {string} todayYmd
 * @param {!Object} config
 * @return {!Object}
 */
function buildNewCycleRecord(task, dueDate, cycleNumber, todayYmd, config) {
  const cutoffTime = task.cutoffTime || config.defaultCutoffTime || '17:00';
  return {
    cycleId: buildCycleId(task.taskId, dueDate, cycleNumber),
    taskId: task.taskId,
    taskName: task.taskName,
    assignedTo: task.assignedTo,
    assigneeEmail: task.assigneeEmail,
    frequencyDays: Number(task.cycleDays || 1),
    cycleNumber,
    dueDate,
    cutoffTimestamp: `${dueDate} ${cutoffTime}`,
    cycleStatus: statusForDueDate(dueDate, todayYmd),
    proofType: task.proofType,
    ticketIdOrProof: '',
    completionChannel: '',
    completedBy: '',
    completedAt: '',
    slaOutcome: 'PENDING',
    managerAlertSentAt: '',
    ackToken: '',
    managerAckStatus: 'NOT_REQUIRED',
    managerAckBy: '',
    managerAckAt: '',
    managerNotes: '',
    leadershipEscalatedAt: '',
    nextCycleGenerated: false,
  };
}

/**
 * Ensures every active task in Task_Master has at least one open cycle.
 * Strictly idempotent: checks for existing open cycles and (taskId, dueDate)
 * collisions before creating any row.
 * @param {!Array<!Object>} tasks
 * @param {!Array<!Object>} existingCycles
 * @param {string} todayYmd
 * @param {!Object} config
 * @return {{createdCycles: !Array<!Object>, duplicatesBlocked: number}}
 */
function generateMissingOpenCycles(tasks, existingCycles, todayYmd, config) {
  const createdCycles = [];
  let duplicatesBlocked = 0;
  const allKnown = existingCycles.slice();

  for (const task of tasks) {
    if (!task.active) {
      continue;
    }
    const hasOpen = allKnown.some(
        (c) => c.taskId === task.taskId &&
            c.cycleStatus !== 'COMPLETED' &&
            c.cycleStatus !== 'SKIPPED',
    );
    if (hasOpen) {
      duplicatesBlocked += 1;
      continue;
    }

    const taskCycles = allKnown.filter((c) => c.taskId === task.taskId);
    const maxNum = taskCycles.reduce(
        (max, c) => Math.max(max, Number(c.cycleNumber || 0)),
        0,
    );
    const nextNum = maxNum + 1;

    const candidateDue = snapToNextWorkingDay(
        todayYmd,
        config.workingDays,
        config.holidays,
    );
    const exactExists = allKnown.some(
        (c) => c.taskId === task.taskId && c.dueDate === candidateDue,
    );
    if (exactExists) {
      duplicatesBlocked += 1;
      continue;
    }

    const newCycle = buildNewCycleRecord(task, candidateDue, nextNum, todayYmd, config);
    createdCycles.push(newCycle);
    allKnown.push(newCycle);
  }

  return { createdCycles, duplicatesBlocked };
}
// --- END 01_recurrence.gs ---

// --- BEGIN 02_completion_engine.gs ---
/**
 * @fileoverview Proof validation, single-point completion transitions, and
 * manager acknowledgement state transitions with strict idempotency.
 */

/**
 * Validates employee completion proof against task rules.
 * @param {!Object} task
 * @param {string} proofText
 * @param {!Object} config
 * @return {{valid: boolean, reason: string}}
 */
function validateProof(task, proofText, config) {
  const trimmed = String(proofText || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      reason: task.proofType === 'WHATSAPP_UPDATE'
        ? 'Daily WhatsApp update summary/proof is required.'
        : 'Portal Ticket ID is required.',
    };
  }

  if (task.proofType === 'TICKET_ID') {
    const patternStr = task.proofRegex || '^[A-Za-z0-9][A-Za-z0-9_-]{3,}$';
    const regex = new RegExp(patternStr);
    if (!regex.test(trimmed)) {
      return {
        valid: false,
        reason: 'Invalid Ticket ID format (min 4 alphanumeric/dash/underscore chars, no spaces).',
      };
    }
    return { valid: true, reason: 'OK' };
  }

  // WHATSAPP_UPDATE validation
  const minLen = Number(config.dailyProofMinLen || 12);
  if (trimmed.length < minLen) {
    return {
      valid: false,
      reason: `Daily proof must be at least ${minLen} characters summarizing your WhatsApp update.`,
    };
  }
  if (/^(.)\1+$/.test(trimmed)) {
    return {
      valid: false,
      reason: 'Daily proof cannot be repetitive placeholder characters.',
    };
  }
  return { valid: true, reason: 'OK' };
}

/**
 * Executes single-point completion for one cycle atomically in memory and
 * prepares the next recurring cycle if not already generated.
 * @param {!Object} params
 * @return {!Object}
 */
function processSinglePointCompletion(params) {
  const task = params.task;
  const cycleRow = params.cycleRow;
  const allCycles = params.allCycles || [];
  const proofText = String(params.proofText || '').trim();
  const notes = String(params.notes || '').trim();
  const actorEmail = String(params.actorEmail || '').trim();
  const nowTs = params.nowTs;
  const todayYmd = params.todayYmd;
  const channel = params.channel || 'SHEET_HUB';
  const config = params.config;

  if (!task || !cycleRow) {
    return {
      status: 'NOT_FOUND',
      valid: false,
      duplicateBlocked: false,
      newCycle: null,
      reason: 'Task or cycle record could not be located.',
    };
  }

  if (cycleRow.cycleStatus === 'COMPLETED' || cycleRow.nextCycleGenerated) {
    return {
      status: 'DUPLICATE_BLOCKED',
      valid: true,
      duplicateBlocked: true,
      updatedCycle: cycleRow,
      newCycle: null,
      reason: `Cycle ${cycleRow.cycleId} was already completed; duplicate prevented.`,
    };
  }

  const check = validateProof(task, proofText, config);
  if (!check.valid) {
    return {
      status: 'VALIDATION_FAILED',
      valid: false,
      duplicateBlocked: false,
      newCycle: null,
      reason: check.reason,
    };
  }

  const slaOutcome = nowTs <= cycleRow.cutoffTimestamp ? 'ON_TIME' : 'LATE';
  const updatedCycle = Object.assign({}, cycleRow, {
    cycleStatus: 'COMPLETED',
    ticketIdOrProof: proofText,
    completionChannel: channel,
    completedBy: actorEmail || task.assignedTo,
    completedAt: nowTs,
    slaOutcome,
    managerNotes: notes
      ? (cycleRow.managerNotes ? `${cycleRow.managerNotes} | Note: ${notes}` : notes)
      : cycleRow.managerNotes,
    nextCycleGenerated: true,
  });

  if (!task.active) {
    return {
      status: 'COMPLETED',
      valid: true,
      duplicateBlocked: false,
      updatedCycle,
      newCycle: null,
      reason: 'Cycle completed (task inactive; no next cycle generated).',
    };
  }

  const nextDueYmd = computeNextDueDate(
      task,
      cycleRow,
      todayYmd,
      config,
      allCycles,
  );
  const nextCycleNum = Number(cycleRow.cycleNumber || 1) + 1;
  const nextCycleId = buildCycleId(task.taskId, nextDueYmd, nextCycleNum);

  const collision = allCycles.some(
      (c) => c.cycleId === nextCycleId ||
          (c.taskId === task.taskId &&
              c.dueDate === nextDueYmd &&
              c.cycleStatus !== 'SKIPPED'),
  );

  if (collision) {
    return {
      status: 'COMPLETED',
      valid: true,
      duplicateBlocked: true,
      updatedCycle,
      newCycle: null,
      reason: 'Cycle completed; next cycle already existed so duplicate was blocked.',
    };
  }

  const newCycle = buildNewCycleRecord(
      task,
      nextDueYmd,
      nextCycleNum,
      todayYmd,
      config,
  );

  return {
    status: 'COMPLETED',
    valid: true,
    duplicateBlocked: false,
    updatedCycle,
    newCycle,
    reason: `Completed (${slaOutcome}); scheduled next cycle ${newCycle.cycleId}.`,
  };
}

/**
 * Records manager acknowledgement for an alerted/overdue cycle.
 * Idempotent if already acknowledged.
 * @param {!Object} cycleRow
 * @param {string} actorEmail
 * @param {string} nowTs
 * @param {string=} notes
 * @return {{changed: boolean, updatedCycle: !Object}}
 */
function processManagerAckInSheet(cycleRow, actorEmail, nowTs, notes) {
  if (!cycleRow) {
    return { changed: false, updatedCycle: null };
  }
  if (cycleRow.managerAckStatus === 'ACKNOWLEDGED') {
    return { changed: false, updatedCycle: cycleRow };
  }
  const updatedCycle = Object.assign({}, cycleRow, {
    managerAckStatus: 'ACKNOWLEDGED',
    managerAckBy: actorEmail || 'Manager (In-Sheet)',
    managerAckAt: nowTs,
    managerNotes: notes ? String(notes).trim() : cycleRow.managerNotes,
  });
  return { changed: true, updatedCycle };
}
// --- END 02_completion_engine.gs ---

// --- BEGIN 03_sync_views.gs ---
/**
 * @fileoverview Synchronizes Cycle_Tracker_&_Log statuses and materializes
 * Employee_Action_Hub and Manager_Dashboard rows keyed by Cycle_ID.
 */

const STATUS_PRIORITY = {
  OVERDUE: 0,
  DUE_TODAY: 1,
  PENDING: 2,
  COMPLETED: 3,
  SKIPPED: 4,
};

/**
 * Returns sort priority for a cycle status without ES2020 nullish coalescing
 * so Google Apps Script's ES2019 parser compiles cleanly.
 * @param {string} status
 * @return {number}
 */
function statusPriority(status) {
  return Object.prototype.hasOwnProperty.call(STATUS_PRIORITY, status)
    ? STATUS_PRIORITY[status]
    : 9;
}

/**
 * Recomputes Cycle_Status for all non-terminal cycles based on todayYmd.
 * Leaves COMPLETED and SKIPPED rows untouched.
 * @param {!Array<!Object>} cycles
 * @param {string} todayYmd
 * @return {!Array<!Object>}
 */
function recomputeCycleStatuses(cycles, todayYmd) {
  return cycles.map((cycle) => {
    if (cycle.cycleStatus === 'COMPLETED' || cycle.cycleStatus === 'SKIPPED') {
      return cycle;
    }
    const nextStatus = statusForDueDate(cycle.dueDate, todayYmd);
    if (nextStatus === cycle.cycleStatus) {
      return cycle;
    }
    return Object.assign({}, cycle, { cycleStatus: nextStatus });
  });
}

/**
 * Builds human-friendly proof prompt text for Employee_Action_Hub Col J.
 * @param {!Object} task
 * @return {string}
 */
function buildProofGuide(task) {
  if (task && task.proofType === 'WHATSAPP_UPDATE') {
    return 'Post in WhatsApp group & paste update summary/timestamp';
  }
  return `Enter Portal Ticket ID (for ${task ? task.taskId : 'task'})`;
}

/**
 * Materializes Employee_Action_Hub rows sorted by urgency (OVERDUE -> DUE_TODAY
 * -> PENDING) while preserving unsaved employee drafts keyed by Cycle_ID.
 * @param {!Array<!Object>} cycles
 * @param {!Object<string, !Object>} tasksById
 * @param {!Map<string, {proofDraft: string, notesDraft: string}>=} existingDrafts
 * @return {!Array<!Array<*>>}
 */
function buildEmployeeActionHubRows(cycles, tasksById, existingDrafts) {
  const drafts = existingDrafts || new Map();
  const actionable = cycles
      .filter((c) => c.cycleStatus !== 'COMPLETED' && c.cycleStatus !== 'SKIPPED')
      .slice()
      .sort((a, b) => {
        const pDiff = statusPriority(a.cycleStatus) -
            statusPriority(b.cycleStatus);
        if (pDiff !== 0) {
          return pDiff;
        }
        if (a.dueDate !== b.dueDate) {
          return a.dueDate < b.dueDate ? -1 : 1;
        }
        return a.taskId < b.taskId ? -1 : 1;
      });

  return actionable.map((cycle, idx) => {
    const rowNum = HUB_DATA_START_ROW + idx;
    const task = tasksById[cycle.taskId] || {};
    const draft = drafts.get(cycle.cycleId) || { proofDraft: '', notesDraft: '' };
    const cutoff = cycle.cutoffTimestamp ? cycle.cutoffTimestamp.slice(11, 16) : (task.cutoffTime || '17:00');
    const freqLabel = task.frequencyLabel ||
        (cycle.frequencyDays === 1 ? 'Daily' : `Every ${cycle.frequencyDays} days`);

    return [
      cycle.cycleId,
      cycle.taskId,
      cycle.taskName,
      cycle.assignedTo,
      freqLabel,
      cycle.dueDate,
      cutoff,
      `=IF(A${rowNum}="","",IFERROR(INDEX('${SHEET_NAMES.CYCLE_LOG}'!$J$2:$J,MATCH(A${rowNum},'${SHEET_NAMES.CYCLE_LOG}'!$A$2:$A,0)),""))`,
      `=IF(OR(F${rowNum}="",H${rowNum}="COMPLETED"),0,MAX(0,TODAY()-F${rowNum}))`,
      buildProofGuide(task),
      draft.proofDraft || '',
      draft.notesDraft || '',
      false,
      `=IF(A${rowNum}="","",IF(M${rowNum}=TRUE,"✓ Marked Done — ready for cycle close",IF(LEN(TRIM(K${rowNum}))=0,"⏳ Awaiting "&IF(REGEXMATCH(J${rowNum},"Ticket"),"Ticket ID","WhatsApp Summary"),IF(AND(REGEXMATCH(J${rowNum},"Ticket"),LEN(TRIM(K${rowNum}))<4),"⚠ Ticket ID too short (min 4 chars)",IF(AND(REGEXMATCH(J${rowNum},"WhatsApp"),LEN(TRIM(K${rowNum}))<'${SHEET_NAMES.CONFIG}'!$B$14),"⚠ Daily proof too short (min "&'${SHEET_NAMES.CONFIG}'!$B$14&" chars)","✓ Proof valid — tick Mark_Done [Col M]")))))`,
    ];
  });
}

/**
 * Materializes Manager_Dashboard active breach & acknowledgement queue rows.
 * Keeps alerted/escalated items even after subsequent completion so the manager
 * can see resolution proof alongside acknowledgement history (Test 5).
 * @param {!Array<!Object>} cycles
 * @return {!Array<!Array<*>>}
 */
function buildManagerQueueRows(cycles) {
  const relevant = cycles
      .filter((c) =>
        c.cycleStatus === 'OVERDUE' ||
        c.cycleStatus === 'DUE_TODAY' ||
        Boolean(c.managerAlertSentAt) ||
        Boolean(c.leadershipEscalatedAt) ||
        c.managerAckStatus !== 'NOT_REQUIRED')
      .slice()
      .sort((a, b) => {
        const pDiff = statusPriority(a.cycleStatus) -
            statusPriority(b.cycleStatus);
        if (pDiff !== 0) {
          return pDiff;
        }
        return a.dueDate < b.dueDate ? -1 : 1;
      });

  return relevant.map((cycle, idx) => {
    const rowNum = MGR_QUEUE_START_ROW + idx;
    const isAcked = cycle.managerAckStatus === 'ACKNOWLEDGED';
    return [
      cycle.cycleId,
      cycle.taskId,
      cycle.taskName,
      cycle.assignedTo,
      cycle.dueDate,
      `=IF(A${rowNum}="","",IFERROR(INDEX('${SHEET_NAMES.CYCLE_LOG}'!$J$2:$J,MATCH(A${rowNum},'${SHEET_NAMES.CYCLE_LOG}'!$A$2:$A,0)),""))`,
      `=IF(OR(E${rowNum}="",F${rowNum}="COMPLETED"),0,MAX(0,TODAY()-E${rowNum}))`,
      `=IF(A${rowNum}="","",IFERROR(INDEX('${SHEET_NAMES.CYCLE_LOG}'!$Q$2:$Q,MATCH(A${rowNum},'${SHEET_NAMES.CYCLE_LOG}'!$A$2:$A,0)),""))`,
      isAcked,
      cycle.managerAckBy || '',
      cycle.managerAckAt || '',
      cycle.managerNotes || '',
      `=IF(A${rowNum}="","",IF(F${rowNum}="COMPLETED","✓ Resolved ("&IFERROR(INDEX('${SHEET_NAMES.CYCLE_LOG}'!$O$2:$O,MATCH(A${rowNum},'${SHEET_NAMES.CYCLE_LOG}'!$A$2:$A,0)),"")&")","⏳ Still Open"))`,
      `=IF(A${rowNum}="","",IF(LEN(TRIM(IFERROR(INDEX('${SHEET_NAMES.CYCLE_LOG}'!$W$2:$W,MATCH(A${rowNum},'${SHEET_NAMES.CYCLE_LOG}'!$A$2:$A,0)),"")))>0,"🚨 ESCALATED","Not Escalated"))`,
    ];
  });
}
// --- END 03_sync_views.gs ---

// --- BEGIN 04_entry_points.gs ---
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
      .addSeparator()
      .addItem('Setup: Install Automatic Triggers', 'installTriggers')
      .addToUi();
}

/**
 * Installs an installable onEdit trigger and daily 09:00 AM sync trigger
 * idempotently (removes duplicate handlers for the same function first).
 */
function installTriggers() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const triggers = ScriptApp.getProjectTriggers();
  const managedFns = new Set(['handleSheetEdit', 'runDailyCycleSync']);

  for (const trig of triggers) {
    if (managedFns.has(trig.getHandlerFunction())) {
      ScriptApp.deleteTrigger(trig);
    }
  }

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

  appendRunLog(ss, {
    triggerSource: 'MANUAL_MENU',
    actionType: 'INSTALL_TRIGGERS',
    status: 'SUCCESS',
    details: 'Installed handleSheetEdit (onEdit) and runDailyCycleSync (09:00 IST).',
  });
  ss.toast('Triggers installed: handleSheetEdit & daily 09:00 IST sync.', 'Allo Ops', 5);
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
// --- END 04_entry_points.gs ---

// --- BEGIN 05_whatsapp_webhook.gs ---
/**
 * @fileoverview Daily WhatsApp task webhook (doPost), optional AI update quality
 * validation with deterministic fallback, and in-sheet Test 3 simulator.
 */

/**
 * Parses JSON POST body from Google Apps Script doPost event safely.
 * @param {!Object} e
 * @return {{ok: boolean, payload: ?Object, reason: string}}
 */
function parseWebhookPayload(e) {
  if (!e || !e.postData || !e.postData.contents) {
    return { ok: false, payload: null, reason: 'Missing POST request body.' };
  }
  try {
    const parsed = JSON.parse(e.postData.contents);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, payload: null, reason: 'Webhook payload must be a JSON object.' };
    }
    return { ok: true, payload: parsed, reason: 'OK' };
  } catch (err) {
    return { ok: false, payload: null, reason: `Invalid JSON body: ${err.message}` };
  }
}

/**
 * Resolves the target WHATSAPP_UPDATE task and its earliest open cycle.
 * @param {!Object<string, !Object>} tasksById
 * @param {!Array<!Object>} cycles
 * @param {!Object} payload
 * @return {{task: ?Object, cycleIndex: number, cycleRow: ?Object}}
 */
function resolveDailyTaskAndCycle(tasksById, cycles, payload) {
  const tasks = Object.keys(tasksById).map((k) => tasksById[k]);
  const senderEmail = String(payload.senderEmail || '').trim().toLowerCase();
  const senderName = String(payload.sender || '').trim().toLowerCase();
  const requestedTaskId = String(payload.taskId || '').trim();

  const task = tasks.find((t) => {
    if (!t.active || t.proofType !== 'WHATSAPP_UPDATE') {
      return false;
    }
    if (requestedTaskId && t.taskId === requestedTaskId) {
      return true;
    }
    if (senderEmail && t.assigneeEmail.toLowerCase() === senderEmail) {
      return true;
    }
    if (senderName && t.assignedTo.toLowerCase() === senderName) {
      return true;
    }
    return false;
  }) || null;

  if (!task) {
    return { task: null, cycleIndex: -1, cycleRow: null };
  }

  let bestIndex = -1;
  for (let i = 0; i < cycles.length; i += 1) {
    const c = cycles[i];
    if (c.taskId !== task.taskId) {
      continue;
    }
    if (c.cycleStatus === 'COMPLETED' || c.cycleStatus === 'SKIPPED') {
      continue;
    }
    if (bestIndex < 0 || c.dueDate < cycles[bestIndex].dueDate) {
      bestIndex = i;
    }
  }

  return {
    task,
    cycleIndex: bestIndex,
    cycleRow: bestIndex >= 0 ? cycles[bestIndex] : null,
  };
}

/**
 * Optionally evaluates a Daily WhatsApp update via OpenAI Chat Completions
 * when AI_VALIDATION_ENABLED is TRUE and OPENAI_API_KEY is stored in Script
 * Properties. Always falls back gracefully if unconfigured or unreachable.
 * @param {string} messageText
 * @param {!Object} task
 * @param {!Object} config
 * @return {{usedAI: boolean, fallbackUsed: boolean, valid: boolean, reason: string}}
 */
function assessDailyUpdateWithAI(messageText, task, config) {
  if (!config || !config.aiValidationEnabled) {
    return { usedAI: false, fallbackUsed: false, valid: true, reason: 'AI disabled' };
  }
  if (typeof PropertiesService === 'undefined' || typeof UrlFetchApp === 'undefined') {
    return { usedAI: false, fallbackUsed: true, valid: true, reason: 'AI services unavailable' };
  }

  const apiKey = PropertiesService.getScriptProperties().getProperty('OPENAI_API_KEY');
  if (!apiKey) {
    return { usedAI: false, fallbackUsed: true, valid: true, reason: 'OPENAI_API_KEY not set' };
  }

  try {
    const response = UrlFetchApp.fetch('https://api.openai.com/v1/chat/completions', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: `Bearer ${apiKey}` },
      muteHttpExceptions: true,
      payload: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'Validate if the WhatsApp message is a genuine operational status update rather than empty chatter/greeting. Reply strictly in JSON: {"valid": boolean, "reason": string}.',
          },
          {
            role: 'user',
            content: `Task: ${task.taskName}. Message: ${messageText}`,
          },
        ],
      }),
    });
    if (response.getResponseCode() !== 200) {
      return { usedAI: false, fallbackUsed: true, valid: true, reason: 'AI HTTP non-200 fallback' };
    }
    const outer = JSON.parse(response.getContentText());
    const content = outer &&
        outer.choices &&
        outer.choices[0] &&
        outer.choices[0].message &&
        outer.choices[0].message.content;
    const verdict = JSON.parse(content);
    return {
      usedAI: true,
      fallbackUsed: false,
      valid: Boolean(verdict.valid),
      reason: String(verdict.reason || 'AI check complete'),
    };
  } catch (err) {
    return {
      usedAI: false,
      fallbackUsed: true,
      valid: true,
      reason: `AI fallback: ${err.message}`,
    };
  }
}

/**
 * Pure handler for an incoming Daily WhatsApp webhook event.
 * Enforces secret auth, messageId idempotency, optional AI validation, and
 * single-point cycle completion + working-day recurrence.
 * @param {!Object} params
 * @return {!Object}
 */
function processWhatsAppWebhookEvent(params) {
  const payload = params.payload || {};
  const tasksById = params.tasksById || {};
  const cycles = params.cycles || [];
  const nowTs = params.nowTs;
  const todayYmd = params.todayYmd;
  const config = params.config || {};

  if (config.webhookSecret && String(payload.secret || '').trim() !== config.webhookSecret) {
    return {
      ok: false,
      status: 'UNAUTHORIZED',
      duplicateBlocked: false,
      aiFallbackUsed: false,
      newCycle: null,
      reason: 'Invalid or missing webhook secret.',
    };
  }

  const messageId = String(payload.messageId || '').trim();
  const messageText = String(payload.messageText || '').trim();
  if (messageId) {
    const marker = `[WA:${messageId}]`;
    const alreadyRecorded = cycles.some(
        (c) => String(c.ticketIdOrProof || '').indexOf(marker) !== -1,
    );
    if (alreadyRecorded) {
      return {
        ok: true,
        status: 'DUPLICATE_BLOCKED',
        duplicateBlocked: true,
        aiFallbackUsed: false,
        newCycle: null,
        reason: `Webhook message ${messageId} already processed; duplicate blocked.`,
      };
    }
  }

  const resolved = resolveDailyTaskAndCycle(tasksById, cycles, payload);
  if (!resolved.task) {
    return {
      ok: false,
      status: 'TASK_NOT_FOUND',
      duplicateBlocked: false,
      aiFallbackUsed: false,
      newCycle: null,
      reason: 'No active Daily WhatsApp task matched sender.',
    };
  }
  if (!resolved.cycleRow) {
    return {
      ok: false,
      status: 'NO_OPEN_CYCLE',
      duplicateBlocked: false,
      aiFallbackUsed: false,
      newCycle: null,
      reason: `No open cycle found for ${resolved.task.taskId}.`,
    };
  }

  const aiCheck = assessDailyUpdateWithAI(messageText, resolved.task, config);
  if (!aiCheck.valid) {
    return {
      ok: false,
      status: 'VALIDATION_FAILED',
      duplicateBlocked: false,
      aiFallbackUsed: aiCheck.fallbackUsed,
      newCycle: null,
      reason: aiCheck.reason,
    };
  }

  const formattedProof = messageId ? `[WA:${messageId}] ${messageText}` : messageText;
  const groupTag = payload.groupName ? `Group: ${payload.groupName}` : 'WhatsApp Webhook';
  const completionResult = processSinglePointCompletion({
    task: resolved.task,
    cycleRow: resolved.cycleRow,
    allCycles: cycles,
    proofText: formattedProof,
    notes: groupTag,
    actorEmail: payload.senderEmail || resolved.task.assignedTo,
    nowTs,
    todayYmd,
    channel: 'WHATSAPP_WEBHOOK',
    config,
  });

  return Object.assign({}, completionResult, {
    ok: completionResult.status === 'COMPLETED' || completionResult.status === 'DUPLICATE_BLOCKED',
    cycleIndex: resolved.cycleIndex,
    aiFallbackUsed: aiCheck.fallbackUsed,
  });
}

/**
 * Apps Script Web App POST entrypoint for WhatsApp Business API / Make / n8n.
 * @param {!GoogleAppsScript.Events.DoPost} e
 * @return {!GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  const parsed = parseWebhookPayload(e);
  if (!parsed.ok) {
    return ContentService
        .createTextOutput(JSON.stringify({ ok: false, status: 'BAD_REQUEST', reason: parsed.reason }))
        .setMimeType(ContentService.MimeType.JSON);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { todayYmd, nowTs } = getNowParts(state.config.timezone);

    const res = processWhatsAppWebhookEvent({
      payload: parsed.payload,
      tasksById: state.tasksById,
      cycles: state.cycles,
      nowTs,
      todayYmd,
      config: state.config,
    });

    if (res.status === 'COMPLETED') {
      const updatedCycles = state.cycles.slice();
      updatedCycles[res.cycleIndex] = res.updatedCycle;
      if (res.newCycle) {
        updatedCycles.push(res.newCycle);
      }
      persistCyclesAndSyncViews(
          ss,
          recomputeCycleStatuses(updatedCycles, todayYmd),
          state.tasksById,
      );
      appendRunLog(ss, {
        timestamp: nowTs,
        triggerSource: 'WHATSAPP_WEBHOOK',
        actionType: 'DAILY_WHATSAPP_COMPLETION',
        cyclesCreated: res.newCycle ? 1 : 0,
        duplicatesBlocked: res.duplicateBlocked ? 1 : 0,
        status: 'SUCCESS',
        details: `${res.updatedCycle.cycleId} -> ${res.reason}`,
      });
    } else {
      appendRunLog(ss, {
        timestamp: nowTs,
        triggerSource: 'WHATSAPP_WEBHOOK',
        actionType: `WEBHOOK_${res.status}`,
        duplicatesBlocked: res.duplicateBlocked ? 1 : 0,
        status: res.duplicateBlocked ? 'SKIPPED' : 'REJECTED',
        details: res.reason,
      });
    }

    return ContentService
        .createTextOutput(JSON.stringify({
          ok: res.ok,
          status: res.status,
          reason: res.reason,
          completedCycleId: res.updatedCycle ? res.updatedCycle.cycleId : null,
          nextCycleId: res.newCycle ? res.newCycle.cycleId : null,
        }))
        .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Custom menu action: simulates an incoming WhatsApp webhook from Employee A
 * so evaluators can demonstrate Test 3 in one click without external setup.
 */
function simulateDailyWhatsAppWebhook() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { todayYmd, nowTs } = getNowParts(state.config.timezone);
    const simMessageId = `sim-${nowTs.replace(/[-:\s]/g, '')}`;
    const payload = {
      secret: state.config.webhookSecret,
      sender: 'Employee A',
      senderEmail: 'soumendudas757+empA@gmail.com',
      groupName: 'Allo Daily Ops',
      messageId: simMessageId,
      messageText: `#DailyOps ${todayYmd}: 18 orders dispatched, 0 blockers, portal queues synced.`,
    };

    const res = processWhatsAppWebhookEvent({
      payload,
      tasksById: state.tasksById,
      cycles: state.cycles,
      nowTs,
      todayYmd,
      config: state.config,
    });

    if (res.status === 'COMPLETED') {
      const updatedCycles = state.cycles.slice();
      updatedCycles[res.cycleIndex] = res.updatedCycle;
      if (res.newCycle) {
        updatedCycles.push(res.newCycle);
      }
      persistCyclesAndSyncViews(
          ss,
          recomputeCycleStatuses(updatedCycles, todayYmd),
          state.tasksById,
      );
      appendRunLog(ss, {
        timestamp: nowTs,
        triggerSource: 'TEST_RUNNER',
        actionType: 'SIMULATE_WHATSAPP_WEBHOOK',
        cyclesCreated: res.newCycle ? 1 : 0,
        status: 'SUCCESS',
        details: `${res.updatedCycle.cycleId} completed via simulated WhatsApp webhook.`,
      });
      ss.toast(res.reason, 'Test 3: WhatsApp Webhook Simulated', 6);
    } else {
      ss.toast(res.reason, 'WhatsApp Simulation Notice', 6);
    }
  } finally {
    lock.releaseLock();
  }
}
// --- END 05_whatsapp_webhook.gs ---
