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
