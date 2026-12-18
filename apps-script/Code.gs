/**
 * MentisDrop | by MENTISERA
 * Temporary named email aliases. Zero inbox clutter.
 *
 * 100% Google Stack Backend (Google Apps Script + Google Sheets + GmailApp)
 * Default Base Account: sh.hussain@gmail.com (normalized "shhussain", 9 chars = 256 dot combinations)
 * Multi-Account Pool: Supports adding additional @gmail.com base accounts via Script Properties / UI
 *
 * Sheet Schema (Sheet1, Row 1):
 * Name | Alias | LabelName | BatchId | Status | CreatedAt | ExpiresAt | EmailCount | TrashedCount | Notes
 *
 * Website: www.mentisera.pk | Contact: hello@mentisera.pk
 */

var MENTISDROP_CONFIG = {
  DEFAULT_BASE_ACCOUNT: 'sh.hussain@gmail.com',
  BASE_DOMAIN: 'gmail.com',
  SHEET_NAME: 'Sheet1',
  ARCHIVE_SHEET_NAME: 'Archive',
  PARENT_LABEL: 'MentisDrop',
  EXPIRY_HOURS: 24,
  MAX_BATCH_SIZE: 50,
  MAX_PATTERNS_PER_ACCOUNT: 2048,
  INBOX_SCAN_PAGE_SIZE: 100,
  PROCESSED_IDS_PROP: 'MENTISDROP_PROCESSED_MSG_IDS',
  BASE_ACCOUNTS_PROP: 'MENTISDROP_BASE_ACCOUNTS',
  WEBHOOK_LOGS_PROP: 'MENTISDROP_WEBHOOK_LOGS',
  MAX_PROCESSED_CACHE: 1500,
  MAX_WEBHOOK_LOGS: 40,
  API_KEY_PROP: 'MENTISDROP_API_KEY',
  OPERATOR_PASSCODE_PROP: 'MENTISDROP_OPERATOR_PASSCODE',
  ALLOWED_EMAILS_PROP: 'MENTISDROP_ALLOWED_EMAILS',
  WEBHOOK_CONFIG_PROP: 'MENTISDROP_WEBHOOK_CONFIG',
  SESSION_TTL_SECONDS: 43200 // 12 hours
};

var SHEET_HEADERS = [
  'Name',
  'Alias',
  'LabelName',
  'BatchId',
  'Status',
  'CreatedAt',
  'ExpiresAt',
  'EmailCount',
  'TrashedCount',
  'Notes'
];

/* ============================================================================
 * 1. WEB APP ENTRY POINTS & OPERATOR LOGIN GATE
 * ============================================================================ */

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  var action = params.action || '';

  if (!action) {
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('MentisDrop | by MENTISERA')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  try {
    verifyOptionalApiKey_(params.apiKey || '');

    if (action === 'health') {
      return jsonResponse_({ ok: true, service: 'MentisDrop', version: '2.0.0' });
    }
    if (action === 'authStatus') {
      return jsonResponse_({ ok: true, data: getAuthStatus(params.sessionToken || '') });
    }

    requireOperatorSession_(params.sessionToken || '');

    if (action === 'dashboard') {
      return jsonResponse_({ ok: true, data: getDashboardData() });
    }
    if (action === 'emails') {
      return jsonResponse_({ ok: true, data: getEmailsForAlias(params.label || '') });
    }
    if (action === 'attachment') {
      return jsonResponse_({ ok: true, data: getAttachmentData(params.messageId || '', Number(params.index) || 0) });
    }
    if (action === 'archive') {
      return jsonResponse_({ ok: true, data: getArchivedRecords() });
    }
    return jsonResponse_({ ok: false, error: 'Unknown GET action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    verifyOptionalApiKey_(payload.apiKey || '');

    var action = payload.action || '';
    if (action === 'login') {
      return jsonResponse_({ ok: true, data: loginOperator(payload.passcode || '') });
    }
    if (action === 'logout') {
      return jsonResponse_({ ok: true, data: logoutOperator(payload.sessionToken || '') });
    }

    requireOperatorSession_(payload.sessionToken || '');

    if (action === 'createBatch') {
      return jsonResponse_({
        ok: true,
        data: createAliasBatch(
          payload.names || '',
          Boolean(payload.usePlusFallback),
          payload.batchNotes || '',
          Number(payload.ttlHours) || 24
        )
      });
    }
    if (action === 'expireAlias') {
      return jsonResponse_({ ok: true, data: expireAliasNow(payload.alias || '') });
    }
    if (action === 'expireBatch') {
      return jsonResponse_({ ok: true, data: expireBatchNow(payload.batchId || '') });
    }
    if (action === 'extendWindow') {
      return jsonResponse_({
        ok: true,
        data: extendWindow(payload.targetType || 'alias', payload.targetValue || '', Number(payload.hours) || 24)
      });
    }
    if (action === 'markLabelRead') {
      return jsonResponse_({ ok: true, data: markLabelRead(payload.labelName || '') });
    }
    if (action === 'replyEmail') {
      return jsonResponse_({ ok: true, data: replyToEmail(payload) });
    }
    if (action === 'saveBaseAccounts') {
      return jsonResponse_({ ok: true, data: saveBaseAccounts(payload.accounts || []) });
    }
    if (action === 'saveWebhookConfig') {
      return jsonResponse_({ ok: true, data: saveWebhookConfig(payload.config || {}) });
    }
    if (action === 'testWebhookAlert') {
      return jsonResponse_({ ok: true, data: testWebhookAlert() });
    }
    if (action === 'retryWebhooks') {
      return jsonResponse_({ ok: true, data: retryFailedWebhooks() });
    }
    if (action === 'runRouter') {
      return jsonResponse_({ ok: true, data: routeToNamedInboxes() });
    }
    if (action === 'cleanup') {
      var days = Number(payload.daysOld) || 7;
      var removeLabels = payload.removeEmptyLabels !== false;
      return jsonResponse_({ ok: true, data: cleanupExpiredRecords(days, removeLabels) });
    }

    return jsonResponse_({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function verifyOptionalApiKey_(providedKey) {
  var expected = PropertiesService.getScriptProperties().getProperty(MENTISDROP_CONFIG.API_KEY_PROP);
  if (expected && expected !== providedKey) {
    throw new Error('Unauthorized API request.');
  }
}

function getAuthStatus(sessionToken) {
  var props = PropertiesService.getScriptProperties();
  var allowedEmailsRaw = props.getProperty(MENTISDROP_CONFIG.ALLOWED_EMAILS_PROP) || '';
  var requiredPasscode = props.getProperty(MENTISDROP_CONFIG.OPERATOR_PASSCODE_PROP) || '';
  var activeEmail = '';
  try {
    activeEmail = Session.getActiveUser().getEmail() || '';
  } catch (ignore) {}

  if (allowedEmailsRaw) {
    var allowed = allowedEmailsRaw.split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
    if (allowed.length > 0 && activeEmail && allowed.indexOf(activeEmail.toLowerCase()) === -1) {
      return { required: true, authenticated: false, operatorEmail: activeEmail, reason: 'Email not allowlisted' };
    }
  }

  if (!requiredPasscode) {
    return { required: false, authenticated: true, operatorEmail: activeEmail || 'operator' };
  }

  var valid = false;
  if (sessionToken) {
    var cached = CacheService.getScriptCache().get('MDSESS_' + sessionToken);
    valid = cached === '1';
  }
  return { required: true, authenticated: valid, operatorEmail: activeEmail || 'operator' };
}

function loginOperator(passcode) {
  var props = PropertiesService.getScriptProperties();
  var expected = props.getProperty(MENTISDROP_CONFIG.OPERATOR_PASSCODE_PROP) || '';
  if (expected && String(passcode || '') !== expected) {
    throw new Error('Invalid operator passcode.');
  }
  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('MDSESS_' + token, '1', MENTISDROP_CONFIG.SESSION_TTL_SECONDS);
  return {
    authenticated: true,
    sessionToken: token,
    expiresAt: new Date(Date.now() + MENTISDROP_CONFIG.SESSION_TTL_SECONDS * 1000).toISOString()
  };
}

function logoutOperator(sessionToken) {
  if (sessionToken) {
    CacheService.getScriptCache().remove('MDSESS_' + sessionToken);
  }
  return { authenticated: false };
}

function requireOperatorSession_(sessionToken) {
  var status = getAuthStatus(sessionToken);
  if (status.required && !status.authenticated) {
    throw new Error(status.reason || 'Operator authentication required.');
  }
}

/* ============================================================================
 * 2. GOOGLE SHEET SETUP & NORMALIZATION
 * ============================================================================ */

function setupSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(MENTISDROP_CONFIG.SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(MENTISDROP_CONFIG.SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setFontWeight('bold');
  } else {
    var lastCol = Math.max(sheet.getLastColumn(), SHEET_HEADERS.length);
    var firstRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var headerMismatch = false;
    for (var i = 0; i < SHEET_HEADERS.length; i++) {
      if (String(firstRow[i] || '').trim() !== SHEET_HEADERS[i]) {
        headerMismatch = true;
        break;
      }
    }
    if (headerMismatch) {
      sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setFontWeight('bold');
    }
  }
  return sheet;
}

function readAllRows_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return [];
  }
  var numCols = Math.max(sheet.getLastColumn(), SHEET_HEADERS.length);
  var raw = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  // Normalize every row to exactly 10 columns
  return raw.map(function (r) {
    var normalized = [];
    for (var c = 0; c < SHEET_HEADERS.length; c++) {
      normalized.push(c < r.length ? r[c] : '');
    }
    return normalized;
  });
}

/* ============================================================================
 * 3. MULTI-GMAIL ACCOUNT POOL & DOT-TRICK GENERATOR
 * ============================================================================ */

function normalizeGmailAccount_(email) {
  var clean = String(email || '').trim().toLowerCase();
  var parts = clean.split('@');
  if (parts.length !== 2 || parts[1] !== MENTISDROP_CONFIG.BASE_DOMAIN) {
    throw new Error('Only @gmail.com accounts are supported in the base pool: ' + email);
  }
  var local = parts[0].split('+')[0].replace(/\./g, '');
  if (local.length < 2) {
    throw new Error('Gmail local part too short for dot-trick generation: ' + email);
  }
  return {
    displayEmail: clean,
    normalizedLocal: local
  };
}

function getBaseAccounts() {
  var raw = PropertiesService.getScriptProperties().getProperty(MENTISDROP_CONFIG.BASE_ACCOUNTS_PROP);
  if (!raw) {
    return [MENTISDROP_CONFIG.DEFAULT_BASE_ACCOUNT];
  }
  try {
    var parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch (ignore) {}
  return [MENTISDROP_CONFIG.DEFAULT_BASE_ACCOUNT];
}

function saveBaseAccounts(accounts) {
  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error('At least one @gmail.com base account is required.');
  }
  var seen = {};
  var cleaned = [];
  for (var i = 0; i < accounts.length; i++) {
    var parsed = normalizeGmailAccount_(accounts[i]);
    if (!seen[parsed.normalizedLocal]) {
      seen[parsed.normalizedLocal] = true;
      cleaned.push(parsed.displayEmail);
    }
  }
  PropertiesService.getScriptProperties().setProperty(
    MENTISDROP_CONFIG.BASE_ACCOUNTS_PROP,
    JSON.stringify(cleaned)
  );
  return { baseAccounts: cleaned };
}

/**
 * Generates up to MAX_PATTERNS_PER_ACCOUNT unique dot-trick addresses for a normalized Gmail local part.
 * For 9-char "shhussain", generates all 2^8 = 256 combinations deterministically.
 */
function generateDotPatternsForLocal_(baseLocal) {
  var gaps = baseLocal.length - 1;
  var theoretical = Math.pow(2, gaps);
  var limit = Math.min(theoretical, MENTISDROP_CONFIG.MAX_PATTERNS_PER_ACCOUNT);
  var patterns = [];

  for (var mask = 1; mask < limit; mask++) {
    patterns.push(buildDotAddressFromMask_(baseLocal, mask));
  }
  patterns.push(buildDotAddressFromMask_(baseLocal, 0));
  return patterns;
}

function buildDotAddressFromMask_(base, mask) {
  var local = '';
  for (var i = 0; i < base.length; i++) {
    local += base.charAt(i);
    if (i < base.length - 1 && (mask & (1 << i))) {
      local += '.';
    }
  }
  return local + '@' + MENTISDROP_CONFIG.BASE_DOMAIN;
}

function getPoolPatternsAndCapacity_() {
  var accounts = getBaseAccounts();
  var allPatterns = [];
  var totalCapacity = 0;
  var accountDetails = [];

  for (var a = 0; a < accounts.length; a++) {
    var info = normalizeGmailAccount_(accounts[a]);
    var theoretical = Math.pow(2, info.normalizedLocal.length - 1);
    totalCapacity += theoretical;
    var patterns = generateDotPatternsForLocal_(info.normalizedLocal);
    for (var p = 0; p < patterns.length; p++) {
      allPatterns.push(patterns[p]);
    }
    accountDetails.push({
      email: info.displayEmail,
      normalizedLocal: info.normalizedLocal,
      capacity: theoretical
    });
  }

  return {
    accounts: accounts,
    accountDetails: accountDetails,
    patterns: allPatterns,
    totalCapacity: totalCapacity
  };
}

function buildPlusAlias_(baseAccountEmail, personName, existingAliasesMap) {
  var baseLocal = baseAccountEmail.split('@')[0];
  var slug = String(personName || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .substring(0, 24);
  if (!slug) slug = 'alias';

  var candidate = baseLocal + '+' + slug + '@' + MENTISDROP_CONFIG.BASE_DOMAIN;
  if (!existingAliasesMap[candidate]) return candidate;

  var suffix = 2;
  while (existingAliasesMap[baseLocal + '+' + slug + suffix + '@' + MENTISDROP_CONFIG.BASE_DOMAIN]) {
    suffix++;
  }
  return baseLocal + '+' + slug + suffix + '@' + MENTISDROP_CONFIG.BASE_DOMAIN;
}

function sanitizeLabelSegment_(name) {
  return String(name || '')
    .replace(/\//g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Disambiguates duplicate recipient names so two people named "Ali Khan"
 * receive separate nested labels: MentisDrop/Ali Khan and MentisDrop/Ali Khan (2).
 */
function allocateUniqueLabelName_(baseName, existingLabelsMap) {
  var candidate = MENTISDROP_CONFIG.PARENT_LABEL + '/' + baseName;
  if (!existingLabelsMap[candidate.toLowerCase()]) {
    existingLabelsMap[candidate.toLowerCase()] = true;
    return candidate;
  }
  var idx = 2;
  while (existingLabelsMap[(MENTISDROP_CONFIG.PARENT_LABEL + '/' + baseName + ' (' + idx + ')').toLowerCase()]) {
    idx++;
  }
  var unique = MENTISDROP_CONFIG.PARENT_LABEL + '/' + baseName + ' (' + idx + ')';
  existingLabelsMap[unique.toLowerCase()] = true;
  return unique;
}

function ensureNestedLabelsForNames_(labelNames) {
  var existingLabels = GmailApp.getUserLabels();
  var labelMap = {};
  for (var i = 0; i < existingLabels.length; i++) {
    labelMap[existingLabels[i].getName()] = existingLabels[i];
  }
  if (!labelMap[MENTISDROP_CONFIG.PARENT_LABEL]) {
    labelMap[MENTISDROP_CONFIG.PARENT_LABEL] = GmailApp.createLabel(MENTISDROP_CONFIG.PARENT_LABEL);
  }
  for (var j = 0; j < labelNames.length; j++) {
    if (!labelMap[labelNames[j]]) {
      labelMap[labelNames[j]] = GmailApp.createLabel(labelNames[j]);
    }
  }
  return labelMap;
}

/* ============================================================================
 * 4. BATCH CREATION (DISAMBIGUATION + NOTES + MULTI-ACCOUNT POOL)
 * ============================================================================ */

function createAliasBatch(namesInput, usePlusFallback, batchNotes, ttlHours) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    var sheet = setupSheet();
    var validTtlHours = Number(ttlHours) > 0 ? Number(ttlHours) : MENTISDROP_CONFIG.EXPIRY_HOURS;
    var rawLines = Array.isArray(namesInput)
      ? namesInput
      : String(namesInput || '').split(/\r?\n/);

    var entries = [];
    for (var i = 0; i < rawLines.length; i++) {
      var rawLine = String(rawLines[i] || '').trim();
      if (!rawLine) continue;
      // Optional per-line mail-merge note syntax: "Shahid Hussain | VIP Delegate"
      var pipeIdx = rawLine.indexOf('|');
      var personName = pipeIdx !== -1 ? sanitizeLabelSegment_(rawLine.substring(0, pipeIdx)) : sanitizeLabelSegment_(rawLine);
      var lineNote = pipeIdx !== -1 ? rawLine.substring(pipeIdx + 1).trim() : String(batchNotes || '').trim();
      if (personName) {
        entries.push({ name: personName, notes: lineNote });
      }
    }

    if (entries.length === 0) {
      throw new Error('Enter at least one name (up to 50 names, one per line).');
    }
    if (entries.length > MENTISDROP_CONFIG.MAX_BATCH_SIZE) {
      throw new Error('Maximum 50 names allowed per batch. Received ' + entries.length + '.');
    }

    var existingRows = readAllRows_(sheet);
    var existingAliasesMap = {};
    var existingLabelsMap = {};
    var existingBatchIds = {};

    for (var r = 0; r < existingRows.length; r++) {
      var rowAlias = String(existingRows[r][1] || '').trim().toLowerCase();
      var rowLabel = String(existingRows[r][2] || '').trim().toLowerCase();
      var rowBatch = String(existingRows[r][3] || '').trim();
      if (rowAlias) existingAliasesMap[rowAlias] = true;
      if (rowLabel) existingLabelsMap[rowLabel] = true;
      if (rowBatch) existingBatchIds[rowBatch] = true;
    }

    var pool = getPoolPatternsAndCapacity_();
    var availableDots = [];
    for (var k = 0; k < pool.patterns.length; k++) {
      if (!existingAliasesMap[pool.patterns[k]]) {
        availableDots.push(pool.patterns[k]);
      }
    }

    if (entries.length > availableDots.length && !usePlusFallback) {
      throw new Error(
        'Only ' + availableDots.length + ' dot-trick aliases remain available in the account pool. ' +
        'Add another Gmail account to the pool, enable "+ Addressing Fallback", or run cleanupExpiredRecords().'
      );
    }

    var now = new Date();
    var expiresAt = new Date(now.getTime() + validTtlHours * 60 * 60 * 1000);
    var createdIso = now.toISOString();
    var expiresIso = expiresAt.toISOString();

    var tz = Session.getScriptTimeZone() || 'UTC';
    var baseBatchId = 'B' + Utilities.formatDate(now, tz, 'MMddHHmm');
    var batchId = baseBatchId;
    var batchSuffix = 2;
    while (existingBatchIds[batchId]) {
      batchId = baseBatchId + '-' + batchSuffix;
      batchSuffix++;
    }

    var rowsToWrite = [];
    var labelNamesToCreate = [];
    var createdRecords = [];
    var dotCursor = 0;

    for (var n = 0; n < entries.length; n++) {
      var item = entries[n];
      var assignedAlias = dotCursor < availableDots.length
        ? availableDots[dotCursor++]
        : buildPlusAlias_(pool.accounts[0], item.name, existingAliasesMap);

      existingAliasesMap[assignedAlias.toLowerCase()] = true;
      var labelName = allocateUniqueLabelName_(item.name, existingLabelsMap);
      labelNamesToCreate.push(labelName);

      rowsToWrite.push([
        item.name,
        assignedAlias,
        labelName,
        batchId,
        'active',
        createdIso,
        expiresIso,
        0,
        0,
        item.notes
      ]);

      createdRecords.push({
        name: item.name,
        alias: assignedAlias,
        labelName: labelName,
        batchId: batchId,
        status: 'active',
        createdAt: createdIso,
        expiresAt: expiresIso,
        emailCount: 0,
        trashedCount: 0,
        notes: item.notes
      });
    }

    ensureNestedLabelsForNames_(labelNamesToCreate);
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToWrite.length, SHEET_HEADERS.length).setValues(rowsToWrite);

    return {
      batchId: batchId,
      createdAt: createdIso,
      expiresAt: expiresIso,
      count: createdRecords.length,
      records: createdRecords
    };
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 5. SCHEDULED ROUTER (RUN EVERY 5 MINUTES VIA TIME-DRIVEN TRIGGER)
 * ============================================================================ */

function routeToNamedInboxes() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    return { skipped: true, reason: 'Router already running' };
  }

  try {
    var sheet = setupSheet();
    var rows = readAllRows_(sheet);
    if (rows.length === 0) {
      return { processedMessages: 0, routed: 0, trashed: 0, autoExpired: 0 };
    }

    var nowMs = Date.now();
    var sheetDirty = false;
    var autoExpired = 0;

    var aliasMap = {};
    for (var i = 0; i < rows.length; i++) {
      var status = String(rows[i][4] || '').trim().toLowerCase();
      var expiresMs = new Date(rows[i][6]).getTime();

      if (status === 'active' && !isNaN(expiresMs) && nowMs > expiresMs) {
        rows[i][4] = 'expired';
        status = 'expired';
        sheetDirty = true;
        autoExpired++;
      }

      var exactAlias = String(rows[i][1] || '').trim().toLowerCase();
      if (exactAlias) {
        aliasMap[exactAlias] = {
          rowIndex: i,
          name: String(rows[i][0] || ''),
          alias: exactAlias,
          labelName: String(rows[i][2] || ''),
          status: status,
          expiresMs: expiresMs
        };
      }
    }

    var props = PropertiesService.getScriptProperties();
    var rawProcessed = props.getProperty(MENTISDROP_CONFIG.PROCESSED_IDS_PROP);
    var processedList = rawProcessed ? JSON.parse(rawProcessed) : [];
    var processedSet = {};
    for (var p = 0; p < processedList.length; p++) {
      processedSet[processedList[p]] = true;
    }

    var userLabels = GmailApp.getUserLabels();
    var labelCache = {};
    for (var l = 0; l < userLabels.length; l++) {
      labelCache[userLabels[l].getName()] = userLabels[l];
    }

    var routedCount = 0;
    var trashedCount = 0;
    var processedMessages = 0;
    var alertQueue = [];
    var start = 0;
    var pageSize = MENTISDROP_CONFIG.INBOX_SCAN_PAGE_SIZE;

    while (true) {
      var threads = GmailApp.search('in:inbox', start, pageSize);
      if (!threads || threads.length === 0) break;

      for (var t = 0; t < threads.length; t++) {
        var thread = threads[t];
        var messages = thread.getMessages();
        var shouldArchiveThread = false;
        var matchedActiveLabel = null;

        for (var m = 0; m < messages.length; m++) {
          var msg = messages[m];
          var msgId = msg.getId();
          if (processedSet[msgId]) continue;

          var record = findMatchingAliasForMessage_(msg, aliasMap);
          if (!record) continue;

          processedMessages++;
          processedSet[msgId] = true;
          processedList.push(msgId);

          var msgTimeMs = msg.getDate().getTime();
          var isWithinWindow =
            record.status === 'active' &&
            (isNaN(record.expiresMs) || msgTimeMs <= record.expiresMs);

          if (isWithinWindow) {
            if (!labelCache[record.labelName]) {
              labelCache[record.labelName] = GmailApp.createLabel(record.labelName);
            }
            matchedActiveLabel = labelCache[record.labelName];
            shouldArchiveThread = true;
            rows[record.rowIndex][7] = (Number(rows[record.rowIndex][7]) || 0) + 1;
            routedCount++;
            sheetDirty = true;
            alertQueue.push({
              event: 'routed',
              name: record.name,
              alias: record.alias,
              from: msg.getFrom(),
              subject: msg.getSubject() || '(No Subject)',
              otp: extractFirstOtp_(msg.getSubject() + '\n' + (msg.getPlainBody() || ''))
            });
          } else {
            msg.moveToTrash();
            rows[record.rowIndex][8] = (Number(rows[record.rowIndex][8]) || 0) + 1;
            trashedCount++;
            sheetDirty = true;
            alertQueue.push({
              event: 'blocked',
              name: record.name,
              alias: record.alias,
              from: msg.getFrom(),
              subject: msg.getSubject() || '(No Subject)',
              otp: ''
            });
          }
        }

        if (shouldArchiveThread && matchedActiveLabel) {
          thread.addLabel(matchedActiveLabel);
          thread.moveToArchive();
        }
      }

      if (threads.length < pageSize) break;
      start += pageSize;
    }

    if (processedList.length > MENTISDROP_CONFIG.MAX_PROCESSED_CACHE) {
      processedList = processedList.slice(processedList.length - MENTISDROP_CONFIG.MAX_PROCESSED_CACHE);
    }
    props.setProperty(MENTISDROP_CONFIG.PROCESSED_IDS_PROP, JSON.stringify(processedList));

    if (sheetDirty) {
      sheet.getRange(2, 1, rows.length, SHEET_HEADERS.length).setValues(rows);
    }

    if (alertQueue.length > 0) {
      dispatchWebhookAlerts_(alertQueue);
    }

    return {
      processedMessages: processedMessages,
      routed: routedCount,
      trashed: trashedCount,
      autoExpired: autoExpired
    };
  } finally {
    lock.releaseLock();
  }
}

function getWebhookConfig() {
  var raw = PropertiesService.getScriptProperties().getProperty(MENTISDROP_CONFIG.WEBHOOK_CONFIG_PROP);
  var defaults = {
    enabled: false,
    provider: 'slack',
    slackWebhookUrl: '',
    telegramBotToken: '',
    telegramChatId: '',
    alertOnRouted: true,
    alertOnBlocked: false
  };
  if (!raw) return defaults;
  try {
    var parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled),
      provider: parsed.provider === 'telegram' ? 'telegram' : 'slack',
      slackWebhookUrl: String(parsed.slackWebhookUrl || ''),
      telegramBotToken: String(parsed.telegramBotToken || ''),
      telegramChatId: String(parsed.telegramChatId || ''),
      alertOnRouted: parsed.alertOnRouted !== false,
      alertOnBlocked: Boolean(parsed.alertOnBlocked)
    };
  } catch (ignore) {
    return defaults;
  }
}

function saveWebhookConfig(cfg) {
  var clean = {
    enabled: Boolean(cfg.enabled),
    provider: cfg.provider === 'telegram' ? 'telegram' : 'slack',
    slackWebhookUrl: String(cfg.slackWebhookUrl || '').trim(),
    telegramBotToken: String(cfg.telegramBotToken || '').trim(),
    telegramChatId: String(cfg.telegramChatId || '').trim(),
    alertOnRouted: cfg.alertOnRouted !== false,
    alertOnBlocked: Boolean(cfg.alertOnBlocked)
  };
  PropertiesService.getScriptProperties().setProperty(
    MENTISDROP_CONFIG.WEBHOOK_CONFIG_PROP,
    JSON.stringify(clean)
  );
  return clean;
}

function getWebhookLogs() {
  var raw = PropertiesService.getScriptProperties().getProperty(MENTISDROP_CONFIG.WEBHOOK_LOGS_PROP);
  if (!raw) return [];
  try {
    var parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (ignore) {
    return [];
  }
}

function appendWebhookLog_(entry) {
  var logs = getWebhookLogs();
  logs.unshift(entry);
  if (logs.length > MENTISDROP_CONFIG.MAX_WEBHOOK_LOGS) {
    logs = logs.slice(0, MENTISDROP_CONFIG.MAX_WEBHOOK_LOGS);
  }
  PropertiesService.getScriptProperties().setProperty(
    MENTISDROP_CONFIG.WEBHOOK_LOGS_PROP,
    JSON.stringify(logs)
  );
  return logs;
}

function testWebhookAlert() {
  var cfg = getWebhookConfig();
  if (!cfg.enabled) {
    throw new Error('Enable webhook alerts before sending a test notification.');
  }
  var messageText = 'MentisDrop | Test Alert: Webhook connection verified for sh.hussain@gmail.com.';
  var result = sendSingleWebhookMessage_(cfg, messageText);
  appendWebhookLog_({
    id: Utilities.getUuid(),
    timestamp: new Date().toISOString(),
    provider: cfg.provider,
    event: 'test',
    alias: 'sh.hussain@gmail.com',
    payloadText: messageText,
    status: result.ok ? 'sent' : 'failed',
    httpCode: result.httpCode,
    error: result.error || '',
    retries: 0
  });
  if (!result.ok) {
    throw new Error(result.error || ('Webhook returned HTTP ' + result.httpCode));
  }
  return { sent: true, provider: cfg.provider, httpCode: result.httpCode };
}

function extractFirstOtp_(text) {
  var m = /(?:code|otp|pin|passcode|verification|token)[^\d\n]{0,24}\b(\d{4,8})\b|\b(\d{4,8})\b[^\d\n]{0,24}(?:code|otp|verification|pin)/i.exec(String(text || ''));
  return m ? (m[1] || m[2] || '') : '';
}

function dispatchWebhookAlerts_(alertQueue) {
  var cfg = getWebhookConfig();
  if (!cfg.enabled) return;

  for (var i = 0; i < alertQueue.length; i++) {
    var item = alertQueue[i];
    if (item.event === 'routed' && !cfg.alertOnRouted) continue;
    if (item.event === 'blocked' && !cfg.alertOnBlocked) continue;

    var prefix = item.event === 'routed' ? 'MentisDrop | New Email Archived' : 'MentisDrop | Post-Expiry Email Blocked';
    var lines = [
      prefix,
      'Recipient: ' + item.name + ' (' + item.alias + ')',
      'From: ' + item.from,
      'Subject: ' + item.subject
    ];
    if (item.otp) {
      lines.push('Detected OTP: ' + item.otp);
    }
    var payloadText = lines.join('\n');
    var res = sendSingleWebhookMessage_(cfg, payloadText);
    appendWebhookLog_({
      id: Utilities.getUuid(),
      timestamp: new Date().toISOString(),
      provider: cfg.provider,
      event: item.event,
      alias: item.alias,
      payloadText: payloadText,
      status: res.ok ? 'sent' : 'failed',
      httpCode: res.httpCode,
      error: res.error || '',
      retries: 0
    });
  }
}

function retryFailedWebhooks() {
  var cfg = getWebhookConfig();
  var logs = getWebhookLogs();
  var retried = 0;
  var succeeded = 0;

  for (var i = 0; i < logs.length; i++) {
    if (logs[i].status === 'failed' && logs[i].payloadText) {
      retried++;
      var res = sendSingleWebhookMessage_(cfg, logs[i].payloadText);
      logs[i].retries = (Number(logs[i].retries) || 0) + 1;
      logs[i].timestamp = new Date().toISOString();
      logs[i].httpCode = res.httpCode;
      logs[i].error = res.error || '';
      if (res.ok) {
        logs[i].status = 'sent';
        succeeded++;
      }
    }
  }

  PropertiesService.getScriptProperties().setProperty(
    MENTISDROP_CONFIG.WEBHOOK_LOGS_PROP,
    JSON.stringify(logs)
  );
  return { retried: retried, succeeded: succeeded, logs: logs };
}

function sendSingleWebhookMessage_(cfg, messageText) {
  try {
    var resp;
    if (cfg.provider === 'telegram') {
      if (!cfg.telegramBotToken || !cfg.telegramChatId) {
        return { ok: false, httpCode: 0, error: 'Telegram Bot Token and Chat ID are required.' };
      }
      var tgUrl = 'https://api.telegram.org/bot' + encodeURIComponent(cfg.telegramBotToken) + '/sendMessage';
      resp = UrlFetchApp.fetch(tgUrl, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          chat_id: cfg.telegramChatId,
          text: messageText
        }),
        muteHttpExceptions: true
      });
    } else {
      if (!cfg.slackWebhookUrl) {
        return { ok: false, httpCode: 0, error: 'Slack Incoming Webhook URL is required.' };
      }
      resp = UrlFetchApp.fetch(cfg.slackWebhookUrl, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ text: messageText }),
        muteHttpExceptions: true
      });
    }
    var code = resp.getResponseCode();
    var ok = code >= 200 && code < 300;
    return {
      ok: ok,
      httpCode: code,
      error: ok ? '' : ('HTTP ' + code + ': ' + String(resp.getContentText() || '').substring(0, 120))
    };
  } catch (err) {
    return { ok: false, httpCode: 0, error: err.message || String(err) };
  }
}

function findMatchingAliasForMessage_(msg, aliasMap) {
  var headerFields = [
    msg.getTo(),
    msg.getHeader('Delivered-To'),
    msg.getHeader('X-Original-To'),
    msg.getCc()
  ];

  var emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  for (var h = 0; h < headerFields.length; h++) {
    var raw = headerFields[h];
    if (!raw) continue;
    var matches = String(raw).match(emailRegex);
    if (!matches) continue;
    for (var k = 0; k < matches.length; k++) {
      var candidate = matches[k].trim().toLowerCase();
      if (aliasMap[candidate]) return aliasMap[candidate];
    }
  }
  return null;
}

/* ============================================================================
 * 6. DASHBOARD DATA, RICH EMAIL READER, REPLY-FROM-ALIAS & WINDOW CONTROLS
 * ============================================================================ */

function getDashboardData() {
  var sheet = setupSheet();
  var rows = readAllRows_(sheet);
  var nowMs = Date.now();
  var sheetDirty = false;

  var records = [];
  var batchMap = {};
  var activeAliases = 0;
  var totalReceived = 0;
  var totalBlocked = 0;
  var dotAliasesInUse = 0;

  var pool = getPoolPatternsAndCapacity_();
  var dotSet = {};
  for (var p = 0; p < pool.patterns.length; p++) {
    dotSet[pool.patterns[p]] = true;
  }

  // Load unread counts per MentisDrop/* Gmail label in memory once
  var userLabels = GmailApp.getUserLabels();
  var unreadByLabel = {};
  for (var ul = 0; ul < userLabels.length; ul++) {
    var lName = userLabels[ul].getName();
    if (lName.indexOf(MENTISDROP_CONFIG.PARENT_LABEL + '/') === 0) {
      unreadByLabel[lName] = userLabels[ul].getUnreadCount();
    }
  }

  for (var i = 0; i < rows.length; i++) {
    var name = String(rows[i][0] || '');
    var alias = String(rows[i][1] || '');
    var labelName = String(rows[i][2] || '');
    var batchId = String(rows[i][3] || '');
    var status = String(rows[i][4] || 'active').toLowerCase();
    var createdAt = rows[i][5] ? new Date(rows[i][5]).toISOString() : '';
    var expiresAt = rows[i][6] ? new Date(rows[i][6]).toISOString() : '';
    var emailCount = Number(rows[i][7]) || 0;
    var trashedCount = Number(rows[i][8]) || 0;
    var notes = String(rows[i][9] || '');
    var unreadCount = unreadByLabel[labelName] || 0;

    var expiresMs = expiresAt ? new Date(expiresAt).getTime() : 0;
    if (status === 'active' && expiresMs && nowMs > expiresMs) {
      status = 'expired';
      rows[i][4] = 'expired';
      sheetDirty = true;
    }

    if (status === 'active') activeAliases++;
    if (dotSet[alias.toLowerCase()]) dotAliasesInUse++;

    totalReceived += emailCount;
    totalBlocked += trashedCount;

    if (!batchMap[batchId]) {
      batchMap[batchId] = {
        batchId: batchId,
        createdAt: createdAt,
        expiresAt: expiresAt,
        totalAliases: 0,
        activeCount: 0,
        unreadCount: 0,
        notes: notes
      };
    }
    batchMap[batchId].totalAliases++;
    batchMap[batchId].unreadCount += unreadCount;
    if (status === 'active') {
      batchMap[batchId].activeCount++;
      if (!batchMap[batchId].expiresAt || expiresMs > new Date(batchMap[batchId].expiresAt).getTime()) {
        batchMap[batchId].expiresAt = expiresAt;
      }
    }

    records.push({
      name: name,
      alias: alias,
      labelName: labelName,
      batchId: batchId,
      status: status,
      createdAt: createdAt,
      expiresAt: expiresAt,
      emailCount: emailCount,
      trashedCount: trashedCount,
      unreadCount: unreadCount,
      notes: notes
    });
  }

  if (sheetDirty && rows.length > 0) {
    sheet.getRange(2, 1, rows.length, SHEET_HEADERS.length).setValues(rows);
  }

  var batches = [];
  var activeBatches = 0;
  for (var bId in batchMap) {
    if (Object.prototype.hasOwnProperty.call(batchMap, bId)) {
      var b = batchMap[bId];
      if (b.activeCount > 0) activeBatches++;
      batches.push(b);
    }
  }

  batches.sort(function (a, b) {
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  records.reverse();

  var archiveSummary = getArchiveSummary_();

  return {
    summary: {
      activeAliases: activeAliases,
      activeBatches: activeBatches,
      totalReceived: totalReceived + archiveSummary.archivedReceived,
      totalBlocked: totalBlocked + archiveSummary.archivedBlocked,
      archivedCount: archiveSummary.archivedRows,
      dotPoolUsed: dotAliasesInUse,
      dotPoolTotal: pool.totalCapacity
    },
    baseAccounts: pool.accountDetails,
    webhookConfig: getWebhookConfig(),
    webhookLogs: getWebhookLogs(),
    batches: batches,
    records: records
  };
}

function getEmailsForAlias(labelName) {
  if (!labelName || String(labelName).indexOf(MENTISDROP_CONFIG.PARENT_LABEL + '/') !== 0) {
    throw new Error('Invalid MentisDrop label name.');
  }

  var label = GmailApp.getUserLabelByName(labelName);
  if (!label) return [];

  var threads = label.getThreads(0, 50);
  var emails = [];

  for (var t = 0; t < threads.length; t++) {
    var thread = threads[t];
    var threadId = thread.getId();
    var messages = thread.getMessages();

    for (var m = 0; m < messages.length; m++) {
      var msg = messages[m];
      if (msg.isInTrash()) continue;
      var plainBody = msg.getPlainBody() || '';
      var htmlBody = msg.getBody() || '';
      var rawAttachments = msg.getAttachments({ includeInlineImages: false, includeAttachments: true }) || [];
      var attachments = rawAttachments.map(function (att, attIdx) {
        return {
          index: attIdx,
          name: att.getName(),
          contentType: att.getContentType(),
          size: att.getSize()
        };
      });

      emails.push({
        id: msg.getId(),
        threadId: threadId,
        from: msg.getFrom(),
        to: msg.getTo(),
        subject: msg.getSubject() || '(No Subject)',
        date: msg.getDate().toISOString(),
        snippet: plainBody.replace(/\s+/g, ' ').trim().substring(0, 140),
        body: plainBody,
        htmlBody: htmlBody,
        isUnread: msg.isUnread(),
        attachments: attachments
      });
    }
  }

  if (threads.length > 0) {
    GmailApp.markThreadsRead(threads);
  }

  emails.sort(function (a, b) {
    return new Date(b.date).getTime() - new Date(a.date).getTime();
  });
  return emails;
}

function markLabelRead(labelName) {
  var label = GmailApp.getUserLabelByName(labelName);
  if (!label) return { marked: 0 };
  var threads = label.getThreads(0, 50);
  if (threads.length > 0) {
    GmailApp.markThreadsRead(threads);
  }
  return { marked: threads.length };
}

function getAttachmentData(messageId, attachmentIndex) {
  var msg = GmailApp.getMessageById(String(messageId || ''));
  if (!msg) throw new Error('Message not found.');
  var attachments = msg.getAttachments({ includeInlineImages: false, includeAttachments: true }) || [];
  var idx = Number(attachmentIndex) || 0;
  if (idx < 0 || idx >= attachments.length) {
    throw new Error('Attachment index out of range.');
  }
  var att = attachments[idx];
  return {
    name: att.getName(),
    contentType: att.getContentType(),
    base64: Utilities.base64Encode(att.getBytes())
  };
}

/**
 * Replies to an incoming message using the assigned MentisDrop alias.
 * Uses GmailApp "Send mail as" (`from: alias`) if configured in Gmail settings,
 * otherwise sends with `replyTo: alias`.
 */
function replyToEmail(params) {
  var alias = String(params.alias || '').trim();
  var to = String(params.to || '').trim();
  var subject = String(params.subject || 'Re: MentisDrop Inquiry').trim();
  var body = String(params.body || '').trim();
  var threadId = String(params.threadId || '').trim();

  if (!alias || !to || !body) {
    throw new Error('Recipient, alias, and reply body are required.');
  }

  var gmailAliases = GmailApp.getAliases() || [];
  var lowerAliases = gmailAliases.map(function (a) { return String(a).toLowerCase(); });
  var hasSendAsAlias = lowerAliases.indexOf(alias.toLowerCase()) !== -1;

  var options = { replyTo: alias };
  if (hasSendAsAlias) {
    options.from = alias;
  }

  if (threadId) {
    try {
      var thread = GmailApp.getThreadById(threadId);
      if (thread) {
        thread.reply(body, options);
        return {
          sent: true,
          usedSendAsAlias: hasSendAsAlias,
          warning: hasSendAsAlias ? '' : 'Sent with Reply-To set to ' + alias + '. Add this dot alias under Gmail Send Mail As to send directly from it.'
        };
      }
    } catch (ignore) {}
  }

  GmailApp.sendEmail(to, subject, body, options);
  return {
    sent: true,
    usedSendAsAlias: hasSendAsAlias,
    warning: hasSendAsAlias ? '' : 'Sent with Reply-To set to ' + alias + '. Add this dot alias under Gmail Send Mail As to send directly from it.'
  };
}

function expireAliasNow(alias) {
  var target = String(alias || '').trim().toLowerCase();
  if (!target) throw new Error('Alias is required.');

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    var sheet = setupSheet();
    var rows = readAllRows_(sheet);
    var nowIso = new Date().toISOString();
    var updated = false;

    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][1] || '').trim().toLowerCase() === target) {
        rows[i][4] = 'expired';
        rows[i][6] = nowIso;
        updated = true;
        break;
      }
    }

    if (!updated) throw new Error('Alias not found: ' + alias);
    sheet.getRange(2, 1, rows.length, SHEET_HEADERS.length).setValues(rows);
    return { alias: target, status: 'expired', expiresAt: nowIso };
  } finally {
    lock.releaseLock();
  }
}

function expireBatchNow(batchId) {
  var target = String(batchId || '').trim();
  if (!target) throw new Error('BatchId is required.');

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    var sheet = setupSheet();
    var rows = readAllRows_(sheet);
    var nowIso = new Date().toISOString();
    var count = 0;

    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][3] || '').trim() === target && String(rows[i][4] || '').toLowerCase() === 'active') {
        rows[i][4] = 'expired';
        rows[i][6] = nowIso;
        count++;
      }
    }

    if (count > 0) {
      sheet.getRange(2, 1, rows.length, SHEET_HEADERS.length).setValues(rows);
    }
    return { batchId: target, expiredCount: count };
  } finally {
    lock.releaseLock();
  }
}

function extendWindow(targetType, targetValue, hours) {
  var addHours = Number(hours) || 24;
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    var sheet = setupSheet();
    var rows = readAllRows_(sheet);
    var nowMs = Date.now();
    var addMs = addHours * 60 * 60 * 1000;
    var updatedCount = 0;

    for (var i = 0; i < rows.length; i++) {
      var match = targetType === 'batch'
        ? String(rows[i][3] || '').trim() === String(targetValue || '').trim()
        : String(rows[i][1] || '').trim().toLowerCase() === String(targetValue || '').trim().toLowerCase();

      if (match) {
        var existingExp = new Date(rows[i][6]).getTime();
        var baseMs = (!isNaN(existingExp) && existingExp > nowMs) ? existingExp : nowMs;
        rows[i][4] = 'active';
        rows[i][6] = new Date(baseMs + addMs).toISOString();
        updatedCount++;
      }
    }

    if (updatedCount > 0) {
      sheet.getRange(2, 1, rows.length, SHEET_HEADERS.length).setValues(rows);
    }
    return { updatedCount: updatedCount, hoursAdded: addHours };
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 7. CLEANUP UTILITY & TRIGGER INSTALLER
 * ============================================================================ */

function ensureArchiveSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var archiveSheet = ss.getSheetByName(MENTISDROP_CONFIG.ARCHIVE_SHEET_NAME);
  var archiveHeaders = SHEET_HEADERS.concat(['ArchivedAt']);
  if (!archiveSheet) {
    archiveSheet = ss.insertSheet(MENTISDROP_CONFIG.ARCHIVE_SHEET_NAME);
    archiveSheet.getRange(1, 1, 1, archiveHeaders.length).setValues([archiveHeaders]);
    archiveSheet.setFrozenRows(1);
    archiveSheet.getRange(1, 1, 1, archiveHeaders.length).setFontWeight('bold');
  }
  return archiveSheet;
}

function getArchiveSummary_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var archiveSheet = ss.getSheetByName(MENTISDROP_CONFIG.ARCHIVE_SHEET_NAME);
  if (!archiveSheet || archiveSheet.getLastRow() <= 1) {
    return { archivedRows: 0, archivedReceived: 0, archivedBlocked: 0 };
  }
  var rows = archiveSheet.getRange(2, 1, archiveSheet.getLastRow() - 1, SHEET_HEADERS.length + 1).getValues();
  var received = 0;
  var blocked = 0;
  for (var i = 0; i < rows.length; i++) {
    received += Number(rows[i][7]) || 0;
    blocked += Number(rows[i][8]) || 0;
  }
  return {
    archivedRows: rows.length,
    archivedReceived: received,
    archivedBlocked: blocked
  };
}

function getArchivedRecords() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var archiveSheet = ss.getSheetByName(MENTISDROP_CONFIG.ARCHIVE_SHEET_NAME);
  if (!archiveSheet || archiveSheet.getLastRow() <= 1) return [];
  var rows = archiveSheet.getRange(2, 1, archiveSheet.getLastRow() - 1, SHEET_HEADERS.length + 1).getValues();
  return rows.map(function (r) {
    return {
      name: String(r[0] || ''),
      alias: String(r[1] || ''),
      labelName: String(r[2] || ''),
      batchId: String(r[3] || ''),
      status: String(r[4] || 'expired'),
      createdAt: r[5] ? new Date(r[5]).toISOString() : '',
      expiresAt: r[6] ? new Date(r[6]).toISOString() : '',
      emailCount: Number(r[7]) || 0,
      trashedCount: Number(r[8]) || 0,
      notes: String(r[9] || ''),
      archivedAt: r[10] ? new Date(r[10]).toISOString() : ''
    };
  }).reverse();
}

function cleanupExpiredRecords(daysOld, removeEmptyLabels) {
  var days = (typeof daysOld === 'number' && daysOld >= 0) ? daysOld : 7;
  var shouldRemoveLabels = removeEmptyLabels !== false;

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);

  try {
    var sheet = setupSheet();
    var rows = readAllRows_(sheet);
    if (rows.length === 0) return { removedRows: 0, archivedRows: 0, removedLabels: 0 };

    var cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;
    var archivedIso = new Date().toISOString();
    var keptRows = [];
    var rowsToArchive = [];
    var activeLabelSet = {};
    var candidateLabelsToDelete = {};

    for (var i = 0; i < rows.length; i++) {
      var status = String(rows[i][4] || '').trim().toLowerCase();
      var expiresMs = new Date(rows[i][6]).getTime();
      var labelName = String(rows[i][2] || '').trim();

      var isOldExpired = status === 'expired' && !isNaN(expiresMs) && expiresMs < cutoffMs;
      if (isOldExpired) {
        rowsToArchive.push(rows[i].concat([archivedIso]));
        if (labelName) candidateLabelsToDelete[labelName] = true;
      } else {
        keptRows.push(rows[i]);
        if (labelName) activeLabelSet[labelName] = true;
      }
    }

    if (rowsToArchive.length > 0) {
      var archiveSheet = ensureArchiveSheet_();
      var archiveStart = archiveSheet.getLastRow() + 1;
      archiveSheet.getRange(archiveStart, 1, rowsToArchive.length, SHEET_HEADERS.length + 1).setValues(rowsToArchive);

      var lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        sheet.getRange(2, 1, lastRow - 1, SHEET_HEADERS.length).clearContent();
      }
      if (keptRows.length > 0) {
        sheet.getRange(2, 1, keptRows.length, SHEET_HEADERS.length).setValues(keptRows);
      }
    }

    var removedLabels = 0;
    if (shouldRemoveLabels) {
      for (var lbl in candidateLabelsToDelete) {
        if (Object.prototype.hasOwnProperty.call(candidateLabelsToDelete, lbl) && !activeLabelSet[lbl]) {
          var gmailLabel = GmailApp.getUserLabelByName(lbl);
          if (gmailLabel && gmailLabel.getThreads(0, 1).length === 0) {
            gmailLabel.deleteLabel();
            removedLabels++;
          }
        }
      }
    }

    return {
      removedRows: rowsToArchive.length,
      archivedRows: rowsToArchive.length,
      removedLabels: removedLabels,
      remainingRows: keptRows.length
    };
  } finally {
    lock.releaseLock();
  }
}

function installTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    var fn = triggers[i].getHandlerFunction();
    if (fn === 'routeToNamedInboxes' || fn === 'cleanupExpiredRecords') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger('routeToNamedInboxes')
    .timeBased()
    .everyMinutes(5)
    .create();

  ScriptApp.newTrigger('cleanupExpiredRecords')
    .timeBased()
    .everyDays(1)
    .atHour(3)
    .create();
}
