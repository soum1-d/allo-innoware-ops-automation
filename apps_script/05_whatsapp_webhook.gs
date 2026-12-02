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
