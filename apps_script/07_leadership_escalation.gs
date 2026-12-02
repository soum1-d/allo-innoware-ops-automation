/**
 * @fileoverview Leadership escalation SLA evaluation, grouped executive email
 * builder, strict escalation idempotency, and Test 6 menu simulator.
 */

/**
 * Computes leadership escalation deadline for Daily tasks (e.g., 17h post-17:00
 * cutoff -> 10:00 next working day, skipping weekends and holidays).
 * @param {string} cutoffTimestamp
 * @param {!Object} config
 * @return {string}
 */
function computeDailyEscalationDeadline(cutoffTimestamp, config) {
  const hours = Number(config.leadershipEscDailyHours || 17);
  const rawTs = addMinutesToTs(cutoffTimestamp, hours * 60);
  const rawDate = rawTs.slice(0, 10);
  const rawTime = rawTs.slice(11, 16);
  const workingDate = snapToNextWorkingDay(
      rawDate,
      config.workingDays,
      config.holidays,
  );
  return `${workingDate} ${rawTime}`;
}

/**
 * Computes leadership escalation deadline for 7/15/30-day Portal tasks using
 * working hours (default 24 working hours inside 09:00-18:00 Mon-Fri).
 * @param {string} cutoffTimestamp
 * @param {!Object} config
 * @return {string}
 */
function computePortalEscalationDeadline(cutoffTimestamp, config) {
  const hours = Number(config.leadershipEscPortalHours || 24);
  return addWorkingHoursToTs(cutoffTimestamp, hours, config);
}

/**
 * Determines whether an open cycle triggers Leadership Escalation at nowTs
 * due to either UNRESOLVED_PAST_SLA or MANAGER_ACK_SLA_BREACHED.
 * @param {!Object} cycle
 * @param {!Object} task
 * @param {string} nowTs
 * @param {!Object} config
 * @return {{shouldEscalate: boolean, reasons: !Array<string>, resolutionDeadline: string, ackDeadline: string}}
 */
function evaluateEscalationTrigger(cycle, task, nowTs, config) {
  const reasons = [];
  const cycleDays = Number((task && task.cycleDays) || cycle.frequencyDays || 7);

  let resolutionDeadline = '';
  if (cycle.cutoffTimestamp) {
    resolutionDeadline = cycleDays === 1
      ? computeDailyEscalationDeadline(cycle.cutoffTimestamp, config)
      : computePortalEscalationDeadline(cycle.cutoffTimestamp, config);
    if (nowTs >= resolutionDeadline) {
      reasons.push('UNRESOLVED_PAST_SLA');
    }
  }

  let ackDeadline = '';
  if (cycle.managerAlertSentAt && cycle.managerAckStatus !== 'ACKNOWLEDGED') {
    ackDeadline = addWorkingHoursToTs(
        cycle.managerAlertSentAt,
        Number(config.managerAckSlaHours || 4),
        config,
    );
    if (nowTs >= ackDeadline) {
      reasons.push('MANAGER_ACK_SLA_BREACHED');
    }
  }

  return {
    shouldEscalate: reasons.length > 0,
    reasons,
    resolutionDeadline,
    ackDeadline,
  };
}

/**
 * Builds grouped HTML and plain-text leadership escalation email.
 * @param {string} leadershipEmail
 * @param {!Array<!Object>} items
 * @param {string=} sheetUrl
 * @return {{to: string, subject: string, body: string, htmlBody: string, items: !Array<!Object>}}
 */
function buildLeadershipEscalationEmail(leadershipEmail, items, sheetUrl) {
  const subject = `[Allo Ops ESCALATION] ${items.length} Unresolved / Unacknowledged Breach(es)`;
  const targetSheetUrl = sheetUrl || '';
  const plainLines = [
    `Allo Innoware Leadership Escalation (${items.length} item(s)):`,
    '',
  ];
  const htmlRows = [];

  for (const item of items) {
    const c = item.cycle;
    const reasonText = item.reasons.join(' + ');
    plainLines.push(
        `- ${c.assignedTo} | ${c.taskName} (${c.taskId}) | Due: ${c.cutoffTimestamp} | ` +
        `Mgr Ack: ${c.managerAckStatus} | Trigger: ${reasonText} | Cycle: ${c.cycleId}`,
    );

    htmlRows.push(
        '<tr>' +
        `<td style="padding:8px;border:1px solid #FECACA;">${escapeHtml(c.assignedTo)}</td>` +
        `<td style="padding:8px;border:1px solid #FECACA;">${escapeHtml(c.taskName)} (${escapeHtml(c.taskId)})</td>` +
        `<td style="padding:8px;border:1px solid #FECACA;">${escapeHtml(c.cutoffTimestamp)}</td>` +
        `<td style="padding:8px;border:1px solid #FECACA;">${escapeHtml(c.managerAckStatus)}${c.managerAlertSentAt ? ' (Alerted ' + escapeHtml(c.managerAlertSentAt) + ')' : ''}</td>` +
        `<td style="padding:8px;border:1px solid #FECACA;color:#991B1B;font-weight:bold;">${escapeHtml(reasonText)}</td>` +
        '</tr>',
    );
  }

  if (targetSheetUrl) {
    plainLines.push('');
    plainLines.push(`Manager Dashboard: ${targetSheetUrl}`);
  }

  const htmlBody = [
    '<div style="font-family:Arial,sans-serif;color:#0F172A;max-width:760px;">',
    '<h2 style="margin:0 0 8px;color:#991B1B;">Allo Innoware — Leadership Escalation Notice</h2>',
    '<p style="margin:0 0 12px;">The following operational task(s) crossed SLA escalation thresholds (either unresolved past resolution SLA or unacknowledged past manager review SLA):</p>',
    '<table style="border-collapse:collapse;width:100%;font-size:13px;">',
    '<thead><tr style="background:#991B1B;color:#FFFFFF;">',
    '<th style="padding:8px;text-align:left;">Employee</th>',
    '<th style="padding:8px;text-align:left;">Task</th>',
    '<th style="padding:8px;text-align:left;">Original Cutoff</th>',
    '<th style="padding:8px;text-align:left;">Manager Review</th>',
    '<th style="padding:8px;text-align:left;">Escalation Trigger</th>',
    '</tr></thead>',
    `<tbody>${htmlRows.join('')}</tbody>`,
    '</table>',
    targetSheetUrl
      ? `<p style="margin-top:14px;"><a href="${escapeHtml(targetSheetUrl)}">Inspect Live Status in Manager_Dashboard</a></p>`
      : '',
    '</div>',
  ].join('');

  return {
    to: leadershipEmail,
    subject,
    body: plainLines.join('\n'),
    htmlBody,
    items,
  };
}

/**
 * Pure selector evaluating all open cycles for leadership escalation at nowTs,
 * enforcing Leadership_Escalated_At idempotency and grouping per recipient.
 * @param {!Array<!Object>} cycles
 * @param {!Object<string, !Object>} tasksById
 * @param {string} nowTs
 * @param {!Object} config
 * @param {string=} sheetUrl
 * @return {!Object}
 */
function prepareLeadershipEscalations(cycles, tasksById, nowTs, config, sheetUrl) {
  const updatedCycles = cycles.map((c) => Object.assign({}, c));
  const escalatedCycles = [];
  let duplicatesBlocked = 0;
  const grouped = {};

  for (let i = 0; i < updatedCycles.length; i += 1) {
    const cycle = updatedCycles[i];
    if (cycle.cycleStatus === 'COMPLETED' || cycle.cycleStatus === 'SKIPPED') {
      continue;
    }
    if (cycle.leadershipEscalatedAt) {
      duplicatesBlocked += 1;
      continue;
    }

    const task = tasksById[cycle.taskId] || {};
    const evalRes = evaluateEscalationTrigger(cycle, task, nowTs, config);
    if (!evalRes.shouldEscalate) {
      continue;
    }

    const leadershipEmail = task.leadershipEmail || config.defaultLeadershipEmail;
    if (!leadershipEmail) {
      continue;
    }

    const reasonTag = evalRes.reasons.join(' + ');
    cycle.leadershipEscalatedAt = nowTs;
    cycle.slaOutcome = 'ESCALATED';
    cycle.managerNotes = cycle.managerNotes
      ? `${cycle.managerNotes} | Escalated: ${reasonTag}`
      : `Escalated: ${reasonTag}`;

    escalatedCycles.push(cycle);
    if (!grouped[leadershipEmail]) {
      grouped[leadershipEmail] = [];
    }
    grouped[leadershipEmail].push({ cycle, reasons: evalRes.reasons });
  }

  const emailBatches = Object.keys(grouped).map((email) =>
    buildLeadershipEscalationEmail(email, grouped[email], sheetUrl),
  );

  return {
    updatedCycles,
    escalatedCycles,
    emailBatches,
    duplicatesBlocked,
  };
}

/**
 * Menu simulator for Test 6: evaluates open cycles at a simulated +30h future
 * timestamp (past Manager Ack SLA & past Resolution SLA) to demonstrate live
 * leadership escalation and email dispatch.
 */
function simulateLeadershipEscalation() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { todayYmd, nowTs } = getNowParts(state.config.timezone);
    const simulatedFutureYmd = snapToNextWorkingDay(
        addDaysYmd(todayYmd, 3),
        state.config.workingDays,
        state.config.holidays,
    );
    const simulatedFutureTs = `${simulatedFutureYmd} 15:30`;

    const recomputed = recomputeCycleStatuses(state.cycles, todayYmd);
    const escPlan = prepareLeadershipEscalations(
        recomputed,
        state.tasksById,
        simulatedFutureTs,
        state.config,
        ss.getUrl(),
    );
    const emailsSent = dispatchEmailBatches(escPlan.emailBatches, state.config);
    persistCyclesAndSyncViews(ss, escPlan.updatedCycles, state.tasksById);

    appendRunLog(ss, {
      timestamp: nowTs,
      triggerSource: 'TEST_RUNNER',
      actionType: 'SIMULATE_LEADERSHIP_ESCALATION',
      escalationsSent: emailsSent,
      duplicatesBlocked: escPlan.duplicatesBlocked,
      status: 'SUCCESS',
      details: `Simulated @ ${simulatedFutureTs}: ${escPlan.escalatedCycles.length} escalated, ${emailsSent} email(s), ${escPlan.duplicatesBlocked} duplicate(s) blocked.`,
    });
    ss.toast(
        `Escalated ${escPlan.escalatedCycles.length} cycle(s), sent ${emailsSent} email(s), blocked ${escPlan.duplicatesBlocked} duplicate(s).`,
        'Test 6: Leadership Escalation',
        6,
    );
  } finally {
    lock.releaseLock();
  }
}
