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
