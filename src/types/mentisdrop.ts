export type AliasStatus = 'active' | 'expired';

export interface AliasRecord {
  name: string;
  alias: string;
  labelName: string;
  batchId: string;
  status: AliasStatus;
  createdAt: string;
  expiresAt: string;
  emailCount: number;
  trashedCount: number;
  unreadCount?: number;
  notes: string;
}

export interface ArchivedRecord extends AliasRecord {
  archivedAt: string;
}

export interface BatchSummary {
  batchId: string;
  createdAt: string;
  expiresAt: string;
  totalAliases: number;
  activeCount: number;
  unreadCount?: number;
  notes?: string;
}

export interface EmailAttachment {
  index?: number;
  name: string;
  contentType: string;
  size: number;
  sampleContent?: string;
}

export interface EmailMessage {
  id: string;
  threadId?: string;
  labelName: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  body: string;
  htmlBody?: string;
  attachments?: EmailAttachment[];
  trashed: boolean;
  isUnread?: boolean;
  isOutboundReply?: boolean;
}

export interface BaseAccountInfo {
  email: string;
  normalizedLocal: string;
  capacity: number;
}

export interface WebhookConfig {
  enabled: boolean;
  provider: 'slack' | 'telegram';
  slackWebhookUrl: string;
  telegramBotToken: string;
  telegramChatId: string;
  alertOnRouted: boolean;
  alertOnBlocked: boolean;
}

export interface WebhookLogEntry {
  id: string;
  timestamp: string;
  provider: 'slack' | 'telegram';
  event: string;
  alias: string;
  payloadText: string;
  status: 'sent' | 'failed';
  httpCode: number;
  error: string;
  retries: number;
}

export interface DashboardSummary {
  activeAliases: number;
  activeBatches: number;
  totalReceived: number;
  totalBlocked: number;
  archivedCount: number;
  dotPoolUsed: number;
  dotPoolTotal: number;
}

export interface DashboardData {
  summary: DashboardSummary;
  baseAccounts: BaseAccountInfo[];
  webhookConfig: WebhookConfig;
  webhookLogs: WebhookLogEntry[];
  batches: BatchSummary[];
  records: AliasRecord[];
}

export interface LocalWorkspaceState {
  records: AliasRecord[];
  archivedRecords: ArchivedRecord[];
  emails: EmailMessage[];
  baseAccounts: string[];
  webhookConfig: WebhookConfig;
  webhookLogs: WebhookLogEntry[];
}

export interface AppsScriptConfig {
  enabled: boolean;
  webAppUrl: string;
  apiKey: string;
  sessionToken?: string;
}
