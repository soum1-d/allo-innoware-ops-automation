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
