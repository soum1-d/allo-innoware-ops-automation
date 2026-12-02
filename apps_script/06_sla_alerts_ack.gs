/**
 * @fileoverview SLA timing calculations, same-day manager alert email builder
 * and dispatcher, 1-click doGet acknowledgement endpoint, and Test 4 simulator.
 */

const WORK_START_MIN = 9 * 60;
const WORK_END_MIN = 18 * 60;

/**
 * Escapes HTML special characters for safe email & Web App rendering.
 * @param {*} str
 * @return {string}
 */
function escapeHtml(str) {
  return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
}

/**
 * Parses 'YYYY-MM-DD HH:MM' into a UTC Date object for pure arithmetic.
 * @param {string} ts
 * @return {!Date}
 */
function parseTsUtc(ts) {
  const parts = String(ts || '').trim().split(/[-:\s]/).map((n) => Number(n));
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3] || 0, parts[4] || 0));
}

/**
 * Formats a UTC Date object back to 'YYYY-MM-DD HH:MM'.
 * @param {!Date} utcDate
 * @return {string}
 */
function formatUtcTs(utcDate) {
  const iso = utcDate.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

/**
 * Adds elapsed minutes to a 'YYYY-MM-DD HH:MM' timestamp.
 * @param {string} ts
 * @param {number} minutes
 * @return {string}
 */
function addMinutesToTs(ts, minutes) {
  const dt = parseTsUtc(ts);
  dt.setUTCMinutes(dt.getUTCMinutes() + Number(minutes || 0));
  return formatUtcTs(dt);
}

/**
 * Adds business/working hours (09:00-18:00 on config.workingDays excluding
 * config.holidays) to a 'YYYY-MM-DD HH:MM' timestamp.
 * @param {string} ts
 * @param {number} hours
 * @param {!Object} config
 * @return {string}
 */
function addWorkingHoursToTs(ts, hours, config) {
  let remainingMins = Math.round(Number(hours || 0) * 60);
  if (remainingMins <= 0) {
    return ts;
  }

  let dateYmd = String(ts).slice(0, 10);
  const timeParts = String(ts).slice(11, 16).split(':');
  let minsOfDay = Number(timeParts[0] || 0) * 60 + Number(timeParts[1] || 0);
  const workingDays = config.workingDays;
  const holidays = config.holidays;

  for (let guard = 0; guard < 400 && remainingMins > 0; guard += 1) {
    if (!isWorkingDay(dateYmd, workingDays, holidays) || minsOfDay >= WORK_END_MIN) {
      dateYmd = nextWorkingDayAfter(dateYmd, workingDays, holidays);
      minsOfDay = WORK_START_MIN;
      continue;
    }
    if (minsOfDay < WORK_START_MIN) {
      minsOfDay = WORK_START_MIN;
    }

    const availToday = WORK_END_MIN - minsOfDay;
    if (remainingMins <= availToday) {
      minsOfDay += remainingMins;
      remainingMins = 0;
      break;
    }
    remainingMins -= availToday;
    dateYmd = nextWorkingDayAfter(dateYmd, workingDays, holidays);
    minsOfDay = WORK_START_MIN;
  }

  const hh = String(Math.floor(minsOfDay / 60)).padStart(2, '0');
  const mm = String(minsOfDay % 60).padStart(2, '0');
  return `${dateYmd} ${hh}:${mm}`;
}

/**
 * Generates an acknowledgement token for a breached cycle.
 * @param {string} cycleId
 * @return {string}
 */
function generateAckToken(cycleId) {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `ACK-${String(cycleId).replace(/[^A-Za-z0-9]/g, '')}-${rand}`;
}

/**
 * Builds grouped HTML and plain-text same-day alert email for one manager.
 * @param {string} managerEmail
 * @param {!Array<!Object>} cycles
 * @param {!Object} config
 * @param {string=} sheetUrl
 * @return {{to: string, subject: string, body: string, htmlBody: string, cycles: !Array<!Object>}}
 */
function buildManagerAlertEmail(managerEmail, cycles, config, sheetUrl) {
  const subject = `[Allo Ops Alert] ${cycles.length} Pending/Overdue Task(s) Past Cutoff`;
  const targetSheetUrl = sheetUrl || '';
  const hasWebApp = Boolean(config && config.webAppUrl);

  const plainLines = [
    `Allo Innoware Operations Alert (${cycles.length} task(s) past cutoff):`,
    '',
  ];
  const htmlRows = [];

  for (const c of cycles) {
    const ackUrl = hasWebApp
      ? `${config.webAppUrl}?action=ack&cycleId=${encodeURIComponent(c.cycleId)}&token=${encodeURIComponent(c.ackToken)}&by=${encodeURIComponent(managerEmail)}`
      : '';
    plainLines.push(
        `- ${c.assignedTo} | ${c.taskName} (${c.taskId}) | Due: ${c.cutoffTimestamp} | Cycle: ${c.cycleId}` +
        (ackUrl ? `\n  Acknowledge: ${ackUrl}` : ''),
    );

    const actionCell = ackUrl
      ? `<a href="${escapeHtml(ackUrl)}" style="display:inline-block;padding:6px 12px;background:#0F172A;color:#FFFFFF;text-decoration:none;border-radius:4px;font-weight:bold;">Acknowledge Review</a>`
      : 'Tick Manager_Ack in Sheet';

    htmlRows.push(
        `<tr>` +
        `<td style="padding:8px;border:1px solid #CBD5E1;">${escapeHtml(c.assignedTo)}</td>` +
        `<td style="padding:8px;border:1px solid #CBD5E1;">${escapeHtml(c.taskName)} (${escapeHtml(c.taskId)})</td>` +
        `<td style="padding:8px;border:1px solid #CBD5E1;">${escapeHtml(c.cutoffTimestamp)}</td>` +
        `<td style="padding:8px;border:1px solid #CBD5E1;">${escapeHtml(c.cycleStatus)}</td>` +
        `<td style="padding:8px;border:1px solid #CBD5E1;">${actionCell}</td>` +
        `</tr>`,
    );
  }

  plainLines.push('');
  plainLines.push('Action required: Review/acknowledge within 4 working hours via the 1-click link or Manager_Dashboard.');
  if (targetSheetUrl) {
    plainLines.push(`Google Sheet: ${targetSheetUrl}`);
  }

  const htmlBody = [
    '<div style="font-family:Arial,sans-serif;color:#0F172A;max-width:720px;">',
    '<h2 style="margin:0 0 8px;color:#0F172A;">Allo Innoware — Same-Day Manager Pending Alert</h2>',
    `<p style="margin:0 0 12px;">The following recurring operational task(s) passed their cutoff + ${config.managerAlertGraceMins || 30}m grace window and require review within <strong>${config.managerAckSlaHours || 4} working hours</strong>:</p>`,
    '<table style="border-collapse:collapse;width:100%;font-size:13px;">',
    '<thead><tr style="background:#1E293B;color:#FFFFFF;">',
    '<th style="padding:8px;text-align:left;">Employee</th>',
    '<th style="padding:8px;text-align:left;">Task</th>',
    '<th style="padding:8px;text-align:left;">Cutoff (IST)</th>',
    '<th style="padding:8px;text-align:left;">Status</th>',
    '<th style="padding:8px;text-align:left;">Manager Action</th>',
    '</tr></thead>',
    `<tbody>${htmlRows.join('')}</tbody>`,
    '</table>',
    targetSheetUrl
      ? `<p style="margin-top:14px;"><a href="${escapeHtml(targetSheetUrl)}">Open Manager_Dashboard in Google Sheets</a></p>`
      : '',
    '</div>',
  ].join('');

  return {
    to: managerEmail,
    subject,
    body: plainLines.join('\n'),
    htmlBody,
    cycles,
  };
}

/**
 * Pure selector that finds cycles needing a same-day manager alert at nowTs,
 * updates their state idempotently, and groups email payloads per manager.
 * @param {!Array<!Object>} cycles
 * @param {!Object<string, !Object>} tasksById
 * @param {string} nowTs
 * @param {!Object} config
 * @param {string=} sheetUrl
 * @return {!Object}
 */
function prepareManagerAlerts(cycles, tasksById, nowTs, config, sheetUrl) {
  const graceMins = Number(config.managerAlertGraceMins || 30);
  const updatedCycles = cycles.map((c) => Object.assign({}, c));
  const alertedCycles = [];
  let duplicatesBlocked = 0;
  const grouped = {};

  for (let i = 0; i < updatedCycles.length; i += 1) {
    const cycle = updatedCycles[i];
    if (cycle.cycleStatus === 'COMPLETED' || cycle.cycleStatus === 'SKIPPED') {
      continue;
    }
    if (!cycle.cutoffTimestamp) {
      continue;
    }
    const alertAt = addMinutesToTs(cycle.cutoffTimestamp, graceMins);
    if (nowTs < alertAt) {
      continue;
    }
    if (cycle.managerAlertSentAt) {
      duplicatesBlocked += 1;
      continue;
    }

    const task = tasksById[cycle.taskId] || {};
    const managerEmail = task.managerEmail || config.defaultManagerEmail;
    if (!managerEmail) {
      continue;
    }

    const token = cycle.ackToken || generateAckToken(cycle.cycleId);
    cycle.managerAlertSentAt = nowTs;
    cycle.ackToken = token;
    if (cycle.managerAckStatus !== 'ACKNOWLEDGED') {
      cycle.managerAckStatus = 'AWAITING_ACK';
    }
    cycle.slaOutcome = 'BREACHED_OPEN';

    alertedCycles.push(cycle);
    if (!grouped[managerEmail]) {
      grouped[managerEmail] = [];
    }
    grouped[managerEmail].push(cycle);
  }

  const emailBatches = Object.keys(grouped).map((mgrEmail) =>
    buildManagerAlertEmail(mgrEmail, grouped[mgrEmail], config, sheetUrl),
  );

  return {
    updatedCycles,
    alertedCycles,
    emailBatches,
    duplicatesBlocked,
  };
}

/**
 * Pure Web App doGet acknowledgement handler validating cycleId + token,
 * recording manager Ack idempotently, and reporting subsequent task status.
 * @param {?Object} cycleRow
 * @param {string} token
 * @param {string} actorEmail
 * @param {string} nowTs
 * @return {!Object}
 */
function processEmailAckRequest(cycleRow, token, actorEmail, nowTs) {
  if (!cycleRow) {
    return { ok: false, status: 'NOT_FOUND', reason: 'Cycle not found.', updatedCycle: null };
  }
  const cleanToken = String(token || '').trim();
  if (!cleanToken || cleanToken !== String(cycleRow.ackToken || '').trim()) {
    return {
      ok: false,
      status: 'INVALID_TOKEN',
      reason: 'Invalid or expired acknowledgement token.',
      updatedCycle: null,
    };
  }

  const underlyingTaskCompleted = cycleRow.cycleStatus === 'COMPLETED';
  if (cycleRow.managerAckStatus === 'ACKNOWLEDGED') {
    return {
      ok: true,
      status: 'ALREADY_ACKNOWLEDGED',
      updatedCycle: cycleRow,
      underlyingTaskCompleted,
      reason: `Already acknowledged by ${cycleRow.managerAckBy} at ${cycleRow.managerAckAt}.`,
    };
  }

  const updatedCycle = Object.assign({}, cycleRow, {
    managerAckStatus: 'ACKNOWLEDGED',
    managerAckBy: actorEmail || 'Manager (Email Link)',
    managerAckAt: nowTs,
  });

  return {
    ok: true,
    status: 'ACKNOWLEDGED',
    updatedCycle,
    underlyingTaskCompleted,
    reason: `Acknowledged at ${nowTs}.`,
  };
}

/**
 * Renders HTML page returned by doGet(e) when manager clicks 1-click Ack link.
 * @param {!Object} ackResult
 * @return {string}
 */
function renderAckHtmlResponse(ackResult) {
  if (!ackResult.ok) {
    return [
      '<html><body style="font-family:Arial,sans-serif;padding:32px;background:#FEF2F2;color:#991B1B;">',
      `<h2>Acknowledgement Rejected (${escapeHtml(ackResult.status)})</h2>`,
      `<p>${escapeHtml(ackResult.reason)}</p>`,
      '</body></html>',
    ].join('');
  }
  const c = ackResult.updatedCycle;
  const resolutionBadge = ackResult.underlyingTaskCompleted
    ? `<span style="color:#166534;font-weight:bold;">✓ Underlying task COMPLETED at ${escapeHtml(c.completedAt)} (${escapeHtml(c.ticketIdOrProof)})</span>`
    : '<span style="color:#92400E;font-weight:bold;">⏳ Underlying task STILL PENDING — follow up with assignee</span>';

  return [
    '<html><body style="font-family:Arial,sans-serif;padding:32px;background:#F8FAFC;color:#0F172A;">',
    '<div style="max-width:560px;background:#FFFFFF;padding:24px;border-radius:8px;border:1px solid #CBD5E1;">',
    `<h2 style="margin-top:0;">Manager Review Recorded (${escapeHtml(ackResult.status)})</h2>`,
    `<p><strong>Cycle ID:</strong> ${escapeHtml(c.cycleId)}</p>`,
    `<p><strong>Task:</strong> ${escapeHtml(c.taskName)} (${escapeHtml(c.assignedTo)})</p>`,
    `<p><strong>Acknowledged By:</strong> ${escapeHtml(c.managerAckBy)} at ${escapeHtml(c.managerAckAt)}</p>`,
    `<p><strong>Subsequent Task Status:</strong> ${resolutionBadge}</p>`,
    '</div></body></html>',
  ].join('');
}

/**
 * Dispatches prepared email batches via MailApp unless TEST_MODE_DRY_RUN is TRUE.
 * @param {!Array<!Object>} emailBatches
 * @param {!Object} config
 * @return {number}
 */
function dispatchEmailBatches(emailBatches, config) {
  let sentCount = 0;
  for (const batch of emailBatches) {
    if (!config.testModeDryRun) {
      MailApp.sendEmail({
        to: batch.to,
        subject: batch.subject,
        body: batch.body,
        htmlBody: batch.htmlBody,
      });
    }
    sentCount += 1;
  }
  return sentCount;
}

/**
 * Web App GET entrypoint for 1-click Manager Email Acknowledgement (Test 5).
 * @param {!GoogleAppsScript.Events.DoGet} e
 * @return {!GoogleAppsScript.HTML.HtmlOutput}
 */
function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.action !== 'ack') {
    return HtmlService.createHtmlOutput(
        '<h3>Allo Innoware Ops Automation Endpoint</h3><p>Active and ready for ack &amp; webhook requests.</p>',
    );
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { nowTs } = getNowParts(state.config.timezone);
    const idx = state.cycles.findIndex((c) => c.cycleId === String(params.cycleId || '').trim());
    const cycleRow = idx >= 0 ? state.cycles[idx] : null;
    const actor = String(params.by || state.config.defaultManagerEmail || 'Manager (Email)');
    const res = processEmailAckRequest(cycleRow, params.token, actor, nowTs);

    if (res.ok && res.status === 'ACKNOWLEDGED') {
      const updated = state.cycles.slice();
      updated[idx] = res.updatedCycle;
      persistCyclesAndSyncViews(ss, updated, state.tasksById);
      appendRunLog(ss, {
        timestamp: nowTs,
        triggerSource: 'WEB_APP_ACK',
        actionType: 'MANAGER_ACK_EMAIL',
        status: 'SUCCESS',
        details: `${res.updatedCycle.cycleId} acknowledged via 1-click email link by ${actor}.`,
      });
    }
    return HtmlService.createHtmlOutput(renderAckHtmlResponse(res));
  } finally {
    lock.releaseLock();
  }
}

/**
 * Periodic SLA monitor triggered every 30 minutes (or manually): recomputes
 * statuses, dispatches same-day manager alerts, and checks leadership escalation.
 */
function runSlaMonitor() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { todayYmd, nowTs } = getNowParts(state.config.timezone);
    const recomputed = recomputeCycleStatuses(state.cycles, todayYmd);

    const alertPlan = prepareManagerAlerts(
        recomputed,
        state.tasksById,
        nowTs,
        state.config,
        ss.getUrl(),
    );
    const alertsSent = dispatchEmailBatches(alertPlan.emailBatches, state.config);

    const escPlan = prepareLeadershipEscalations(
        alertPlan.updatedCycles,
        state.tasksById,
        nowTs,
        state.config,
        ss.getUrl(),
    );
    const escalationsSent = dispatchEmailBatches(escPlan.emailBatches, state.config);

    const totalDuplicatesBlocked = alertPlan.duplicatesBlocked + escPlan.duplicatesBlocked;
    persistCyclesAndSyncViews(ss, escPlan.updatedCycles, state.tasksById);

    appendRunLog(ss, {
      timestamp: nowTs,
      triggerSource: 'TIME_TRIGGER',
      actionType: 'SLA_AND_ESCALATION_MONITOR',
      alertsSent,
      escalationsSent,
      duplicatesBlocked: totalDuplicatesBlocked,
      status: 'SUCCESS',
      details: `Alerts: ${alertPlan.alertedCycles.length} (${alertsSent} email), Escalations: ${escPlan.escalatedCycles.length} (${escalationsSent} email), Blocked: ${totalDuplicatesBlocked}.`,
    });
    return {
      alerted: alertPlan.alertedCycles.length,
      alertsSent,
      escalated: escPlan.escalatedCycles.length,
      escalationsSent,
      duplicatesBlocked: totalDuplicatesBlocked,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Menu simulator for Test 4: evaluates open tasks as if current time is
 * 17:35 IST on today's date (past 17:00 cutoff + 30m grace) and dispatches a
 * real same-day manager alert email without waiting until evening.
 */
function simulateSameDayManagerAlert() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = loadWorkbookState(ss);
    const { todayYmd } = getNowParts(state.config.timezone);
    const simulatedPostCutoffTs = `${todayYmd} 17:35`;
    const recomputed = recomputeCycleStatuses(state.cycles, todayYmd);
    const alertPlan = prepareManagerAlerts(
        recomputed,
        state.tasksById,
        simulatedPostCutoffTs,
        state.config,
        ss.getUrl(),
    );
    const emailsSent = dispatchEmailBatches(alertPlan.emailBatches, state.config);
    persistCyclesAndSyncViews(ss, alertPlan.updatedCycles, state.tasksById);

    appendRunLog(ss, {
      timestamp: getNowParts(state.config.timezone).nowTs,
      triggerSource: 'TEST_RUNNER',
      actionType: 'SIMULATE_SAME_DAY_MANAGER_ALERT',
      alertsSent: emailsSent,
      duplicatesBlocked: alertPlan.duplicatesBlocked,
      status: 'SUCCESS',
      details: `Simulated @ ${simulatedPostCutoffTs}: ${alertPlan.alertedCycles.length} newly alerted, ${emailsSent} email(s), ${alertPlan.duplicatesBlocked} duplicate(s) blocked.`,
    });
    ss.toast(
        `Alerted ${alertPlan.alertedCycles.length} cycle(s), sent ${emailsSent} email(s), blocked ${alertPlan.duplicatesBlocked} duplicate(s).`,
        'Test 4: Same-Day Manager Alert',
        6,
    );
  } finally {
    lock.releaseLock();
  }
}
