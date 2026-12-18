import {
  AliasRecord,
  AppsScriptConfig,
  ArchivedRecord,
  BaseAccountInfo,
  BatchSummary,
  DashboardData,
  EmailMessage,
  LocalWorkspaceState,
  WebhookConfig,
  WebhookLogEntry,
} from '../types/mentisdrop';

export const BASE_EMAIL_DISPLAY = 'sh.hussain@gmail.com';
export const BASE_LOCAL = 'shhussain'; // 9 chars => 2^8 = 256 dot combinations
export const BASE_DOMAIN = 'gmail.com';
export const PARENT_LABEL = 'MentisDrop';
export const MAX_BATCH_SIZE = 50;
export const MAX_PATTERNS_PER_ACCOUNT = 2048;
export const EXPIRY_HOURS = 24;

export const TTL_PRESETS: { label: string; hours: number; description: string }[] = [
  { label: '1h', hours: 1, description: '1 hour' },
  { label: '24h', hours: 24, description: '24 hours' },
  { label: '72h', hours: 72, description: '3 days' },
  { label: '7d', hours: 168, description: '7 days' },
];

export const SHEET_HEADERS = [
  'Name',
  'Alias',
  'LabelName',
  'BatchId',
  'Status',
  'CreatedAt',
  'ExpiresAt',
  'EmailCount',
  'TrashedCount',
  'Notes',
] as const;

const STORAGE_KEY = 'mentisdrop_workspace_v2';
const CONFIG_KEY = 'mentisdrop_apps_script_config_v2';
const LOCAL_GATE_KEY = 'mentisdrop_local_gate_v1';

export const DEFAULT_WEBHOOK_CONFIG: WebhookConfig = {
  enabled: false,
  provider: 'slack',
  slackWebhookUrl: '',
  telegramBotToken: '',
  telegramChatId: '',
  alertOnRouted: true,
  alertOnBlocked: false,
};

export function normalizeGmailAccount(email: string): {
  displayEmail: string;
  normalizedLocal: string;
  capacity: number;
} {
  const clean = email.trim().toLowerCase();
  const parts = clean.split('@');
  if (parts.length !== 2 || parts[1] !== BASE_DOMAIN) {
    throw new Error(`Only @gmail.com accounts are supported in the base pool: ${email}`);
  }
  const local = parts[0].split('+')[0].replace(/\./g, '');
  if (local.length < 2) {
    throw new Error(`Gmail username too short for dot-trick generation: ${email}`);
  }
  return {
    displayEmail: clean,
    normalizedLocal: local,
    capacity: Math.pow(2, local.length - 1),
  };
}

export function generateDotPatternsForLocal(baseLocal: string): string[] {
  const gaps = baseLocal.length - 1;
  const theoretical = Math.pow(2, gaps);
  const limit = Math.min(theoretical, MAX_PATTERNS_PER_ACCOUNT);
  const patterns: string[] = [];

  for (let mask = 1; mask < limit; mask++) {
    patterns.push(buildDotAddressFromMask(baseLocal, mask));
  }
  patterns.push(buildDotAddressFromMask(baseLocal, 0));
  return patterns;
}

export function generateAllDotPatterns(): string[] {
  return generateDotPatternsForLocal(BASE_LOCAL);
}

function buildDotAddressFromMask(base: string, mask: number): string {
  let local = '';
  for (let i = 0; i < base.length; i++) {
    local += base.charAt(i);
    if (i < base.length - 1 && (mask & (1 << i))) {
      local += '.';
    }
  }
  return `${local}@${BASE_DOMAIN}`;
}

export function getPoolPatternsAndDetails(accounts: string[]): {
  accountDetails: BaseAccountInfo[];
  patterns: string[];
  totalCapacity: number;
} {
  const safeAccounts = accounts.length > 0 ? accounts : [BASE_EMAIL_DISPLAY];
  const accountDetails: BaseAccountInfo[] = [];
  const patterns: string[] = [];
  let totalCapacity = 0;

  for (const acc of safeAccounts) {
    const info = normalizeGmailAccount(acc);
    totalCapacity += info.capacity;
    accountDetails.push({
      email: info.displayEmail,
      normalizedLocal: info.normalizedLocal,
      capacity: info.capacity,
    });
    patterns.push(...generateDotPatternsForLocal(info.normalizedLocal));
  }

  return { accountDetails, patterns, totalCapacity };
}

export function sanitizeLabelSegment(name: string): string {
  return name.replace(/\//g, '-').replace(/\s+/g, ' ').trim();
}

export function allocateUniqueLabelName(baseName: string, existingLabels: Set<string>): string {
  const first = `${PARENT_LABEL}/${baseName}`;
  if (!existingLabels.has(first.toLowerCase())) {
    existingLabels.add(first.toLowerCase());
    return first;
  }
  let idx = 2;
  while (existingLabels.has(`${PARENT_LABEL}/${baseName} (${idx})`.toLowerCase())) {
    idx++;
  }
  const unique = `${PARENT_LABEL}/${baseName} (${idx})`;
  existingLabels.add(unique.toLowerCase());
  return unique;
}

export function buildPlusAlias(
  baseAccountEmail: string,
  personName: string,
  existingSet: Set<string>
): string {
  const baseLocal = baseAccountEmail.split('@')[0];
  let slug = personName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 24);
  if (!slug) slug = 'alias';

  const first = `${baseLocal}+${slug}@${BASE_DOMAIN}`;
  if (!existingSet.has(first)) return first;

  let suffix = 2;
  while (existingSet.has(`${baseLocal}+${slug}${suffix}@${BASE_DOMAIN}`)) {
    suffix++;
  }
  return `${baseLocal}+${slug}${suffix}@${BASE_DOMAIN}`;
}

function formatBatchId(date: Date, existingBatches: Set<string>): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const base =
    'B' +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    pad(date.getHours()) +
    pad(date.getMinutes());
  if (!existingBatches.has(base)) return base;
  let suffix = 2;
  while (existingBatches.has(`${base}-${suffix}`)) {
    suffix++;
  }
  return `${base}-${suffix}`;
}

export function formatRemainingWindow(expiresIso: string, nowMs: number = Date.now()): string {
  const diff = new Date(expiresIso).getTime() - nowMs;
  if (Number.isNaN(diff) || diff <= 0) return 'Expired';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) {
    return `${days}d ${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function extractOtpCodes(text: string): string[] {
  const matches: string[] = [];
  const pattern =
    /(?:code|otp|pin|passcode|verification|token)[^\d\n]{0,24}\b(\d{4,8})\b|\b(\d{4,8})\b[^\d\n]{0,24}(?:code|otp|verification|pin)/gi;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text || '')) !== null) {
    const code = m[1] || m[2];
    if (code && !matches.includes(code)) {
      matches.push(code);
    }
  }
  return matches;
}

export function sanitizeEmailHtml(html: string): string {
  return (html || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, 'blocked:');
}

function createInitialSeedState(): LocalWorkspaceState {
  const now = Date.now();
  const activeCreated = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const activeExpires = new Date(now + 22 * 60 * 60 * 1000).toISOString();
  const oldCreated = new Date(now - 30 * 60 * 60 * 1000).toISOString();
  const oldExpires = new Date(now - 6 * 60 * 60 * 1000).toISOString();
  const archivedCreated = new Date(now - 12 * 24 * 60 * 60 * 1000).toISOString();
  const archivedExpires = new Date(now - 11 * 24 * 60 * 60 * 1000).toISOString();
  const archivedAt = new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString();

  const patterns = generateAllDotPatterns();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dActive = new Date(now - 2 * 60 * 60 * 1000);
  const activeBatchId = `B${pad(dActive.getMonth() + 1)}${pad(dActive.getDate())}${pad(dActive.getHours())}${pad(dActive.getMinutes())}`;
  const dOld = new Date(now - 30 * 60 * 60 * 1000);
  const oldBatchId = `B${pad(dOld.getMonth() + 1)}${pad(dOld.getDate())}${pad(dOld.getHours())}${pad(dOld.getMinutes())}`;
  const dArch = new Date(now - 12 * 24 * 60 * 60 * 1000);
  const archBatchId = `B${pad(dArch.getMonth() + 1)}${pad(dArch.getDate())}${pad(dArch.getHours())}${pad(dArch.getMinutes())}`;

  const records: AliasRecord[] = [
    {
      name: 'Shahid Hussain',
      alias: patterns[0],
      labelName: 'MentisDrop/Shahid Hussain',
      batchId: activeBatchId,
      status: 'active',
      createdAt: activeCreated,
      expiresAt: activeExpires,
      emailCount: 2,
      trashedCount: 0,
      notes: 'Vendor Onboarding',
    },
    {
      name: 'Zahid Hussain',
      alias: patterns[1],
      labelName: 'MentisDrop/Zahid Hussain',
      batchId: activeBatchId,
      status: 'active',
      createdAt: activeCreated,
      expiresAt: activeExpires,
      emailCount: 1,
      trashedCount: 0,
      notes: 'Procurement RFQ',
    },
    {
      name: 'Ali Khan',
      alias: patterns[2],
      labelName: 'MentisDrop/Ali Khan',
      batchId: activeBatchId,
      status: 'active',
      createdAt: activeCreated,
      expiresAt: activeExpires,
      emailCount: 0,
      trashedCount: 0,
      notes: 'Summit Cohort A',
    },
    {
      name: 'Ayesha Tariq',
      alias: patterns[3],
      labelName: 'MentisDrop/Ayesha Tariq',
      batchId: activeBatchId,
      status: 'active',
      createdAt: activeCreated,
      expiresAt: activeExpires,
      emailCount: 1,
      trashedCount: 0,
      notes: 'Keynote Speaker',
    },
    {
      name: 'Bilal Ahmed',
      alias: patterns[4],
      labelName: 'MentisDrop/Bilal Ahmed',
      batchId: oldBatchId,
      status: 'expired',
      createdAt: oldCreated,
      expiresAt: oldExpires,
      emailCount: 1,
      trashedCount: 2,
      notes: 'Legacy Batch',
    },
  ];

  const archivedRecords: ArchivedRecord[] = [
    {
      name: 'Nadia Qureshi',
      alias: patterns[10],
      labelName: 'MentisDrop/Nadia Qureshi',
      batchId: archBatchId,
      status: 'expired',
      createdAt: archivedCreated,
      expiresAt: archivedExpires,
      emailCount: 2,
      trashedCount: 1,
      notes: 'Prior Cohort Intake',
      archivedAt,
    },
  ];

  const emails: EmailMessage[] = [
    {
      id: 'msg_seed_1',
      threadId: 'thr_seed_1',
      labelName: 'MentisDrop/Shahid Hussain',
      from: 'Vendor Onboarding <onboarding@partner-portal.pk>',
      to: patterns[0],
      subject: 'Account verification and compliance packet',
      date: new Date(now - 95 * 60 * 1000).toISOString(),
      snippet: 'Please find attached the signed vendor compliance schedule for Q4 review.',
      body: `Hello Shahid,\n\nPlease find the verification confirmation for your temporary submission address (${patterns[0]}).\n\nYour document reference is MNT-4482.\n\nRegards,\nPartner Onboarding Team`,
      htmlBody: `<div style="font-family:Arial,sans-serif;color:#0f172a;padding:12px;">
        <h3 style="margin:0 0 8px;">Vendor Compliance Confirmation</h3>
        <p style="margin:0 0 10px;">Hello <strong>Shahid</strong>, your submission address <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;">${patterns[0]}</code> has been verified.</p>
        <table style="border-collapse:collapse;width:100%;font-size:13px;border:1px solid #e2e8f0;">
          <tr style="background:#f8fafc;"><td style="padding:8px;border-bottom:1px solid #e2e8f0;"><strong>Reference ID</strong></td><td style="padding:8px;border-bottom:1px solid #e2e8f0;">MNT-4482</td></tr>
          <tr><td style="padding:8px;"><strong>Window Policy</strong></td><td style="padding:8px;">24-hour active intake</td></tr>
        </table>
      </div>`,
      attachments: [
        {
          index: 0,
          name: 'Compliance_Schedule_Q4.txt',
          contentType: 'text/plain',
          size: 1843,
          sampleContent: `MentisDrop Compliance Verification Packet\nRecipient: Shahid Hussain (${patterns[0]})\nReference: MNT-4482\nStatus: Verified\n`,
        },
      ],
      trashed: false,
      isUnread: false,
    },
    {
      id: 'msg_seed_2',
      threadId: 'thr_seed_2',
      labelName: 'MentisDrop/Shahid Hussain',
      from: 'Security Desk <noreply@auth-alerts.example.com>',
      to: patterns[0],
      subject: 'One-time access code: 749210',
      date: new Date(now - 35 * 60 * 1000).toISOString(),
      snippet: 'Use verification code 749210 within 10 minutes to complete your portal login.',
      body: `Verification Code: 749210\n\nUse this one-time passcode within 10 minutes to sign in.\nThis message was routed to MentisDrop/Shahid Hussain automatically.`,
      trashed: false,
      isUnread: true,
    },
    {
      id: 'msg_seed_3',
      threadId: 'thr_seed_3',
      labelName: 'MentisDrop/Zahid Hussain',
      from: 'Procurement Desk <rfq@supplychain.pk>',
      to: patterns[1],
      subject: 'RFQ #9182 Quotation Received',
      date: new Date(now - 65 * 60 * 1000).toISOString(),
      snippet: 'Thank you for submitting your quotation for the Islamabad regional office.',
      body: `Dear Zahid Hussain,\n\nWe confirm receipt of RFQ #9182 sent via ${patterns[1]}.\nOur procurement committee will issue a decision within 24 hours.`,
      attachments: [
        {
          index: 0,
          name: 'RFQ_9182_Summary.csv',
          contentType: 'text/csv',
          size: 482,
          sampleContent: `RFQ,Recipient,Alias,Status\n9182,Zahid Hussain,${patterns[1]},Received\n`,
        },
      ],
      trashed: false,
      isUnread: true,
    },
    {
      id: 'msg_seed_4',
      threadId: 'thr_seed_4',
      labelName: 'MentisDrop/Ayesha Tariq',
      from: 'Conference Secretariat <desk@techsummit.pk>',
      to: patterns[3],
      subject: 'Speaker Badge & Schedule Confirmation (OTP 382914)',
      date: new Date(now - 50 * 60 * 1000).toISOString(),
      snippet: 'Your speaker pass for Session 04 has been issued.',
      body: `Hi Ayesha,\n\nYour speaker credential has been registered against ${patterns[3]}.\nGate PIN: 382914. Doors open at 08:30 AM.`,
      trashed: false,
      isUnread: false,
    },
    {
      id: 'msg_seed_5',
      threadId: 'thr_seed_5',
      labelName: 'MentisDrop/Bilal Ahmed',
      from: 'Portal Notifications <alerts@directory.example.com>',
      to: patterns[4],
      subject: 'Initial registration receipt (pre-expiry)',
      date: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
      snippet: 'Registration confirmed prior to alias expiry window.',
      body: `Hello Bilal,\n\nThis email arrived inside your 24-hour active window and remains safely preserved in MentisDrop/Bilal Ahmed.`,
      trashed: false,
      isUnread: false,
    },
    {
      id: 'msg_seed_6',
      threadId: 'thr_seed_6',
      labelName: 'MentisDrop/Bilal Ahmed',
      from: 'Promotions <newsletter@directory.example.com>',
      to: patterns[4],
      subject: 'Weekly digest offer (blocked post-expiry)',
      date: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
      snippet: 'Moved straight to Trash because alias expired.',
      body: `Post-expiry marketing email intercepted by routeToNamedInboxes() and moved straight to Trash.`,
      trashed: true,
      isUnread: false,
    },
    {
      id: 'msg_seed_7',
      threadId: 'thr_seed_7',
      labelName: 'MentisDrop/Bilal Ahmed',
      from: 'Marketing Follow-up <sales@directory.example.com>',
      to: patterns[4],
      subject: 'Follow-up campaign (blocked post-expiry)',
      date: new Date(now - 1 * 60 * 60 * 1000).toISOString(),
      snippet: 'Moved straight to Trash because alias expired.',
      body: `Post-expiry follow-up intercepted by routeToNamedInboxes() and moved straight to Trash.`,
      trashed: true,
      isUnread: false,
    },
  ];

  return {
    records,
    archivedRecords,
    emails,
    baseAccounts: [BASE_EMAIL_DISPLAY],
    webhookConfig: { ...DEFAULT_WEBHOOK_CONFIG },
    webhookLogs: [],
  };
}

export function loadLocalState(): LocalWorkspaceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createInitialSeedState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<LocalWorkspaceState>;
    return {
      records: Array.isArray(parsed.records) ? parsed.records : [],
      archivedRecords: Array.isArray(parsed.archivedRecords) ? parsed.archivedRecords : [],
      emails: Array.isArray(parsed.emails) ? parsed.emails : [],
      baseAccounts:
        Array.isArray(parsed.baseAccounts) && parsed.baseAccounts.length > 0
          ? parsed.baseAccounts
          : [BASE_EMAIL_DISPLAY],
      webhookConfig: parsed.webhookConfig
        ? { ...DEFAULT_WEBHOOK_CONFIG, ...parsed.webhookConfig }
        : { ...DEFAULT_WEBHOOK_CONFIG },
      webhookLogs: Array.isArray(parsed.webhookLogs) ? parsed.webhookLogs : [],
    };
  } catch {
    return createInitialSeedState();
  }
}

export function saveLocalState(state: LocalWorkspaceState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function resetDemoState(): LocalWorkspaceState {
  const seed = createInitialSeedState();
  saveLocalState(seed);
  return seed;
}

export function computeDashboardData(state: LocalWorkspaceState): DashboardData {
  const nowMs = Date.now();
  const pool = getPoolPatternsAndDetails(state.baseAccounts);
  const allDotSet = new Set(pool.patterns);
  const batchMap = new Map<string, BatchSummary>();

  const unreadByLabel = new Map<string, number>();
  for (const mail of state.emails) {
    if (!mail.trashed && mail.isUnread) {
      unreadByLabel.set(mail.labelName, (unreadByLabel.get(mail.labelName) || 0) + 1);
    }
  }

  let activeAliases = 0;
  let totalReceived = 0;
  let totalBlocked = 0;
  let dotPoolUsed = 0;

  for (const arch of state.archivedRecords || []) {
    totalReceived += arch.emailCount || 0;
    totalBlocked += arch.trashedCount || 0;
  }

  const normalizedRecords = state.records.map((row) => {
    const expiresMs = new Date(row.expiresAt).getTime();
    const status =
      row.status === 'active' && !Number.isNaN(expiresMs) && nowMs > expiresMs
        ? ('expired' as const)
        : row.status;
    const unreadCount = unreadByLabel.get(row.labelName) || 0;

    if (status === 'active') activeAliases++;
    if (allDotSet.has(row.alias.toLowerCase())) dotPoolUsed++;

    totalReceived += row.emailCount;
    totalBlocked += row.trashedCount;

    const existingBatch = batchMap.get(row.batchId);
    if (!existingBatch) {
      batchMap.set(row.batchId, {
        batchId: row.batchId,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        totalAliases: 1,
        activeCount: status === 'active' ? 1 : 0,
        unreadCount,
        notes: row.notes,
      });
    } else {
      existingBatch.totalAliases++;
      existingBatch.unreadCount = (existingBatch.unreadCount || 0) + unreadCount;
      if (status === 'active') {
        existingBatch.activeCount++;
        if (new Date(row.expiresAt).getTime() > new Date(existingBatch.expiresAt).getTime()) {
          existingBatch.expiresAt = row.expiresAt;
        }
      }
    }

    return { ...row, status, unreadCount };
  });

  const batches = Array.from(batchMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const activeBatches = batches.filter((b) => b.activeCount > 0).length;

  return {
    summary: {
      activeAliases,
      activeBatches,
      totalReceived,
      totalBlocked,
      archivedCount: (state.archivedRecords || []).length,
      dotPoolUsed,
      dotPoolTotal: pool.totalCapacity,
    },
    baseAccounts: pool.accountDetails,
    webhookConfig: state.webhookConfig,
    webhookLogs: state.webhookLogs || [],
    batches,
    records: [...normalizedRecords].reverse(),
  };
}

export function createLocalBatch(
  namesInput: string,
  usePlusFallback: boolean,
  batchNotes = '',
  ttlHours = EXPIRY_HOURS
): { batchId: string; count: number; records: AliasRecord[]; state: LocalWorkspaceState } {
  const entries = namesInput
    .split(/\r?\n/)
    .map((rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed) return null;
      const pipeIdx = trimmed.indexOf('|');
      const name =
        pipeIdx !== -1
          ? sanitizeLabelSegment(trimmed.slice(0, pipeIdx))
          : sanitizeLabelSegment(trimmed);
      const notes = pipeIdx !== -1 ? trimmed.slice(pipeIdx + 1).trim() : batchNotes.trim();
      return name ? { name, notes } : null;
    })
    .filter((v): v is { name: string; notes: string } => v !== null);

  if (entries.length === 0) {
    throw new Error('Enter at least one name (up to 50 names, one per line).');
  }
  if (entries.length > MAX_BATCH_SIZE) {
    throw new Error(`Maximum ${MAX_BATCH_SIZE} names allowed per batch. Received ${entries.length}.`);
  }

  const validTtlHours = Math.max(1, Number(ttlHours) || EXPIRY_HOURS);
  const current = loadLocalState();
  const existingAliases = new Set(current.records.map((r) => r.alias.toLowerCase()));
  const existingLabels = new Set(current.records.map((r) => r.labelName.toLowerCase()));
  const existingBatches = new Set(current.records.map((r) => r.batchId));

  const pool = getPoolPatternsAndDetails(current.baseAccounts);
  const availableDots = pool.patterns.filter((dot) => !existingAliases.has(dot));

  if (entries.length > availableDots.length && !usePlusFallback) {
    throw new Error(
      `Only ${availableDots.length} dot-trick aliases remain in the account pool. Add another Gmail account to the pool, enable "+ Addressing Fallback", or run cleanup.`
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + validTtlHours * 60 * 60 * 1000);
  const createdIso = now.toISOString();
  const expiresIso = expiresAt.toISOString();
  const batchId = formatBatchId(now, existingBatches);

  let dotCursor = 0;
  const createdRecords: AliasRecord[] = entries.map((entry) => {
    const alias =
      dotCursor < availableDots.length
        ? availableDots[dotCursor++]
        : buildPlusAlias(current.baseAccounts[0] || BASE_EMAIL_DISPLAY, entry.name, existingAliases);

    existingAliases.add(alias.toLowerCase());
    const labelName = allocateUniqueLabelName(entry.name, existingLabels);

    return {
      name: entry.name,
      alias,
      labelName,
      batchId,
      status: 'active',
      createdAt: createdIso,
      expiresAt: expiresIso,
      emailCount: 0,
      trashedCount: 0,
      unreadCount: 0,
      notes: entry.notes,
    };
  });

  const nextState: LocalWorkspaceState = {
    ...current,
    records: [...current.records, ...createdRecords],
  };
  saveLocalState(nextState);

  return { batchId, count: createdRecords.length, records: createdRecords, state: nextState };
}

export function expireLocalAlias(alias: string): LocalWorkspaceState {
  const target = alias.trim().toLowerCase();
  const current = loadLocalState();
  const nowIso = new Date().toISOString();
  const nextRecords = current.records.map((r) =>
    r.alias.toLowerCase() === target
      ? { ...r, status: 'expired' as const, expiresAt: nowIso }
      : r
  );
  const nextState: LocalWorkspaceState = { ...current, records: nextRecords };
  saveLocalState(nextState);
  return nextState;
}

export function expireLocalBatch(batchId: string): { expiredCount: number; state: LocalWorkspaceState } {
  const current = loadLocalState();
  const nowIso = new Date().toISOString();
  let expiredCount = 0;
  const nextRecords = current.records.map((r) => {
    if (r.batchId === batchId && r.status === 'active') {
      expiredCount++;
      return { ...r, status: 'expired' as const, expiresAt: nowIso };
    }
    return r;
  });
  const nextState: LocalWorkspaceState = { ...current, records: nextRecords };
  saveLocalState(nextState);
  return { expiredCount, state: nextState };
}

export function extendLocalWindow(
  targetType: 'alias' | 'batch',
  targetValue: string,
  hours = 24
): { updatedCount: number; state: LocalWorkspaceState } {
  const current = loadLocalState();
  const nowMs = Date.now();
  const addMs = hours * 60 * 60 * 1000;
  let updatedCount = 0;

  const nextRecords = current.records.map((r) => {
    const match =
      targetType === 'batch'
        ? r.batchId === targetValue
        : r.alias.toLowerCase() === targetValue.toLowerCase();
    if (!match) return r;
    updatedCount++;
    const existingExp = new Date(r.expiresAt).getTime();
    const baseMs = !Number.isNaN(existingExp) && existingExp > nowMs ? existingExp : nowMs;
    return {
      ...r,
      status: 'active' as const,
      expiresAt: new Date(baseMs + addMs).toISOString(),
    };
  });

  const nextState: LocalWorkspaceState = { ...current, records: nextRecords };
  saveLocalState(nextState);
  return { updatedCount, state: nextState };
}

export function markLocalLabelRead(labelName: string): LocalWorkspaceState {
  const current = loadLocalState();
  let changed = false;
  const nextEmails = current.emails.map((m) => {
    if (m.labelName === labelName && m.isUnread) {
      changed = true;
      return { ...m, isUnread: false };
    }
    return m;
  });
  if (!changed) return current;
  const nextState: LocalWorkspaceState = { ...current, emails: nextEmails };
  saveLocalState(nextState);
  return nextState;
}

export function saveLocalBaseAccounts(accounts: string[]): LocalWorkspaceState {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const acc of accounts) {
    const info = normalizeGmailAccount(acc);
    if (!seen.has(info.normalizedLocal)) {
      seen.add(info.normalizedLocal);
      cleaned.push(info.displayEmail);
    }
  }
  if (cleaned.length === 0) {
    throw new Error('At least one @gmail.com base account is required.');
  }
  const current = loadLocalState();
  const nextState: LocalWorkspaceState = { ...current, baseAccounts: cleaned };
  saveLocalState(nextState);
  return nextState;
}

export function saveLocalWebhookConfig(cfg: WebhookConfig): LocalWorkspaceState {
  const current = loadLocalState();
  const nextState: LocalWorkspaceState = { ...current, webhookConfig: cfg };
  saveLocalState(nextState);
  return nextState;
}

export function appendLocalWebhookLog(
  current: LocalWorkspaceState,
  entry: WebhookLogEntry
): LocalWorkspaceState {
  const nextLogs = [entry, ...(current.webhookLogs || [])].slice(0, 40);
  const nextState: LocalWorkspaceState = { ...current, webhookLogs: nextLogs };
  saveLocalState(nextState);
  return nextState;
}

export function validateLocalWebhookTarget(cfg: WebhookConfig): { ok: boolean; error: string } {
  if (!cfg.enabled) {
    return { ok: false, error: 'Webhook alerts are disabled.' };
  }
  if (cfg.provider === 'slack') {
    if (!cfg.slackWebhookUrl.trim()) {
      return { ok: false, error: 'Slack Incoming Webhook URL is missing.' };
    }
    return { ok: true, error: '' };
  }
  if (!cfg.telegramBotToken.trim() || !cfg.telegramChatId.trim()) {
    return { ok: false, error: 'Telegram Bot Token and Chat ID are required.' };
  }
  return { ok: true, error: '' };
}

export function testLocalWebhookAlert(cfg: WebhookConfig): LocalWorkspaceState {
  const current = saveLocalWebhookConfig(cfg);
  const check = validateLocalWebhookTarget(cfg);
  const entry: WebhookLogEntry = {
    id: `wh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    provider: cfg.provider,
    event: 'test',
    alias: BASE_EMAIL_DISPLAY,
    payloadText: `MentisDrop | Test Alert: Webhook connection verified for ${BASE_EMAIL_DISPLAY}.`,
    status: check.ok ? 'sent' : 'failed',
    httpCode: check.ok ? 200 : 0,
    error: check.error,
    retries: 0,
  };
  return appendLocalWebhookLog(current, entry);
}

export function retryLocalFailedWebhooks(): {
  retried: number;
  succeeded: number;
  state: LocalWorkspaceState;
} {
  const current = loadLocalState();
  const check = validateLocalWebhookTarget(current.webhookConfig);
  let retried = 0;
  let succeeded = 0;

  const nextLogs = (current.webhookLogs || []).map((log) => {
    if (log.status !== 'failed') return log;
    retried++;
    if (check.ok) {
      succeeded++;
      return {
        ...log,
        status: 'sent' as const,
        httpCode: 200,
        error: '',
        retries: (log.retries || 0) + 1,
        timestamp: new Date().toISOString(),
      };
    }
    return {
      ...log,
      error: check.error,
      retries: (log.retries || 0) + 1,
      timestamp: new Date().toISOString(),
    };
  });

  const nextState: LocalWorkspaceState = { ...current, webhookLogs: nextLogs };
  saveLocalState(nextState);
  return { retried, succeeded, state: nextState };
}

export function replyLocalEmail(params: {
  threadId?: string;
  labelName: string;
  alias: string;
  to: string;
  subject: string;
  body: string;
}): LocalWorkspaceState {
  const current = loadLocalState();
  const replyMsg: EmailMessage = {
    id: `msg_reply_${Date.now()}`,
    threadId: params.threadId,
    labelName: params.labelName,
    from: params.alias,
    to: params.to,
    subject: params.subject,
    date: new Date().toISOString(),
    snippet: params.body.replace(/\s+/g, ' ').trim().slice(0, 140),
    body: params.body.trim(),
    trashed: false,
    isUnread: false,
    isOutboundReply: true,
  };
  const nextState: LocalWorkspaceState = {
    ...current,
    emails: [replyMsg, ...current.emails],
  };
  saveLocalState(nextState);
  return nextState;
}

export function simulateIncomingEmail(params: {
  toAddress: string;
  from: string;
  subject: string;
  body: string;
}): {
  outcome: 'routed' | 'trashed' | 'unmatched';
  record?: AliasRecord;
  webhookDispatched?: string;
  state: LocalWorkspaceState;
} {
  const current = loadLocalState();
  const nowMs = Date.now();
  const exactTo = params.toAddress.trim().toLowerCase();

  const matchIndex = current.records.findIndex((r) => r.alias.toLowerCase() === exactTo);
  if (matchIndex === -1) {
    return { outcome: 'unmatched', state: current };
  }

  const target = current.records[matchIndex];
  const expiresMs = new Date(target.expiresAt).getTime();
  const isActive =
    target.status === 'active' && (Number.isNaN(expiresMs) || nowMs <= expiresMs);

  const outcome: 'routed' | 'trashed' = isActive ? 'routed' : 'trashed';
  const matchedRecord: AliasRecord = isActive
    ? { ...target, emailCount: target.emailCount + 1 }
    : { ...target, status: 'expired', trashedCount: target.trashedCount + 1 };

  const nextRecords = current.records.map((r, idx) =>
    idx === matchIndex ? matchedRecord : r
  );

  const newEmail: EmailMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    threadId: `thr_${Date.now()}`,
    labelName: matchedRecord.labelName,
    from: params.from.trim() || 'External Sender <sender@example.com>',
    to: exactTo,
    subject: params.subject.trim() || '(No Subject)',
    date: new Date(nowMs).toISOString(),
    snippet: params.body.replace(/\s+/g, ' ').trim().slice(0, 140),
    body: params.body.trim(),
    trashed: outcome === 'trashed',
    isUnread: outcome === 'routed',
  };

  let webhookDispatched: string | undefined;
  let nextWebhookLogs = current.webhookLogs || [];
  if (current.webhookConfig.enabled) {
    const shouldAlert =
      (outcome === 'routed' && current.webhookConfig.alertOnRouted) ||
      (outcome === 'trashed' && current.webhookConfig.alertOnBlocked);
    if (shouldAlert) {
      webhookDispatched = current.webhookConfig.provider;
      const otps = extractOtpCodes(`${newEmail.subject}\n${newEmail.body}`);
      const payloadLines = [
        outcome === 'routed'
          ? 'MentisDrop | New Email Archived'
          : 'MentisDrop | Post-Expiry Email Blocked',
        `Recipient: ${matchedRecord.name} (${matchedRecord.alias})`,
        `From: ${newEmail.from}`,
        `Subject: ${newEmail.subject}`,
      ];
      if (otps[0]) payloadLines.push(`Detected OTP: ${otps[0]}`);
      const check = validateLocalWebhookTarget(current.webhookConfig);
      const logEntry: WebhookLogEntry = {
        id: `wh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date(nowMs).toISOString(),
        provider: current.webhookConfig.provider,
        event: outcome === 'routed' ? 'routed' : 'blocked',
        alias: matchedRecord.alias,
        payloadText: payloadLines.join('\n'),
        status: check.ok ? 'sent' : 'failed',
        httpCode: check.ok ? 200 : 0,
        error: check.error,
        retries: 0,
      };
      nextWebhookLogs = [logEntry, ...nextWebhookLogs].slice(0, 40);
    }
  }

  const nextState: LocalWorkspaceState = {
    ...current,
    records: nextRecords,
    emails: [newEmail, ...current.emails],
    webhookLogs: nextWebhookLogs,
  };
  saveLocalState(nextState);

  return { outcome, record: matchedRecord, webhookDispatched, state: nextState };
}

export function cleanupLocalExpiredRecords(daysOld = 7): {
  removedRows: number;
  archivedRows: number;
  state: LocalWorkspaceState;
} {
  const current = loadLocalState();
  const cutoffMs = Date.now() - daysOld * 24 * 60 * 60 * 1000;
  const archivedAt = new Date().toISOString();

  let archivedRows = 0;
  const keptRecords: AliasRecord[] = [];
  const newlyArchived: ArchivedRecord[] = [];
  const activeLabels = new Set<string>();

  for (const r of current.records) {
    const expiresMs = new Date(r.expiresAt).getTime();
    const isOldExpired =
      r.status === 'expired' && !Number.isNaN(expiresMs) && expiresMs < cutoffMs;
    if (isOldExpired) {
      archivedRows++;
      newlyArchived.push({ ...r, archivedAt });
    } else {
      keptRecords.push(r);
      activeLabels.add(r.labelName);
    }
  }

  const keptEmails = current.emails.filter((m) => activeLabels.has(m.labelName));
  const nextState: LocalWorkspaceState = {
    ...current,
    records: keptRecords,
    archivedRecords: [...newlyArchived, ...(current.archivedRecords || [])],
    emails: keptEmails,
  };
  saveLocalState(nextState);

  return { removedRows: archivedRows, archivedRows, state: nextState };
}

export function downloadLocalAttachment(email: EmailMessage, attIndex: number): string {
  const att = email.attachments?.[attIndex];
  if (!att) {
    throw new Error('Attachment not found.');
  }
  const fallbackBody = `MentisDrop Attachment Snapshot\nFile: ${att.name}\nType: ${att.contentType}\nFrom: ${email.from}\nTo: ${email.to}\nSubject: ${email.subject}\n`;
  const content = att.sampleContent || fallbackBody;
  const blob = new Blob([content], { type: att.contentType || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = att.name;
  anchor.click();
  URL.revokeObjectURL(url);
  return att.name;
}

export function downloadBase64Attachment(data: {
  name: string;
  contentType: string;
  base64: string;
}): void {
  const byteChars = atob(data.base64);
  const byteNums = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNums[i] = byteChars.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNums);
  const blob = new Blob([byteArray], { type: data.contentType || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = data.name;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function exportRecordsToCsv(records: AliasRecord[], filenamePrefix: string): void {
  const rows = [
    SHEET_HEADERS.join(','),
    ...records.map((r) =>
      [
        r.name,
        r.alias,
        r.labelName,
        r.batchId,
        r.status,
        r.createdAt,
        r.expiresAt,
        r.emailCount,
        r.trashedCount,
        r.notes || '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    ),
  ].join('\n');

  const blob = new Blob([rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `mentisdrop-${filenamePrefix}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

/* ============================================================================
 * LOCAL OPERATOR LOGIN GATE & APPS SCRIPT CONNECTOR
 * ============================================================================ */

export interface LocalGateState {
  enabled: boolean;
  passcode: string;
  unlocked: boolean;
}

export function loadLocalGateState(): LocalGateState {
  try {
    const raw = localStorage.getItem(LOCAL_GATE_KEY);
    if (!raw) return { enabled: false, passcode: '', unlocked: true };
    const parsed = JSON.parse(raw) as Partial<LocalGateState>;
    return {
      enabled: Boolean(parsed.enabled && parsed.passcode),
      passcode: parsed.passcode || '',
      unlocked: parsed.enabled ? Boolean(parsed.unlocked) : true,
    };
  } catch {
    return { enabled: false, passcode: '', unlocked: true };
  }
}

export function saveLocalGateState(next: LocalGateState): void {
  localStorage.setItem(LOCAL_GATE_KEY, JSON.stringify(next));
}

export function loadAppsScriptConfig(): AppsScriptConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { enabled: false, webAppUrl: '', apiKey: '', sessionToken: '' };
    const parsed = JSON.parse(raw) as AppsScriptConfig;
    return {
      enabled: Boolean(parsed.enabled && parsed.webAppUrl),
      webAppUrl: parsed.webAppUrl || '',
      apiKey: parsed.apiKey || '',
      sessionToken: parsed.sessionToken || '',
    };
  } catch {
    return { enabled: false, webAppUrl: '', apiKey: '', sessionToken: '' };
  }
}

export function saveAppsScriptConfig(cfg: AppsScriptConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
}

export async function remoteAppsScriptGet<T>(
  cfg: AppsScriptConfig,
  action: 'dashboard' | 'emails' | 'health' | 'authStatus' | 'archive' | 'attachment',
  params: Record<string, string> = {}
): Promise<T> {
  const url = new URL(cfg.webAppUrl);
  url.searchParams.set('action', action);
  if (cfg.apiKey) url.searchParams.set('apiKey', cfg.apiKey);
  if (cfg.sessionToken) url.searchParams.set('sessionToken', cfg.sessionToken);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url.toString());
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || 'Apps Script GET request failed.');
  }
  return json.data as T;
}

export async function remoteAppsScriptPost<T>(
  cfg: AppsScriptConfig,
  payload: Record<string, unknown>
): Promise<T> {
  const res = await fetch(cfg.webAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      ...payload,
      apiKey: cfg.apiKey || undefined,
      sessionToken: cfg.sessionToken || undefined,
    }),
  });
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || 'Apps Script POST request failed.');
  }
  return json.data as T;
}
