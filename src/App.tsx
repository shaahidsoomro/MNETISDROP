import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  Copy,
  Download,
  FileText,
  Inbox,
  Lock,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  AliasRecord,
  AppsScriptConfig,
  ArchivedRecord,
  DashboardData,
  EmailMessage,
  LocalWorkspaceState,
  WebhookConfig,
} from './types/mentisdrop';
import {
  cleanupLocalExpiredRecords,
  computeDashboardData,
  createLocalBatch,
  downloadBase64Attachment,
  downloadLocalAttachment,
  expireLocalAlias,
  expireLocalBatch,
  exportRecordsToCsv,
  extendLocalWindow,
  formatRemainingWindow,
  formatShortDate,
  loadAppsScriptConfig,
  loadLocalGateState,
  loadLocalState,
  LocalGateState,
  markLocalLabelRead,
  remoteAppsScriptGet,
  remoteAppsScriptPost,
  replyLocalEmail,
  resetDemoState,
  retryLocalFailedWebhooks,
  saveAppsScriptConfig,
  saveLocalBaseAccounts,
  saveLocalGateState,
  saveLocalWebhookConfig,
  simulateIncomingEmail,
  testLocalWebhookAlert,
} from './lib/mentisdrop';
import { BatchCreatorPanel } from './components/BatchCreatorPanel';
import { EmailReaderDrawer } from './components/EmailReaderDrawer';
import { RouterTestModal } from './components/RouterTestModal';
import { AppsScriptSyncModal } from './components/AppsScriptSyncModal';
import { AppsScriptCodeView } from './components/AppsScriptCodeView';
import { DeploymentChecklistView } from './components/DeploymentChecklistView';
import { BaseAccountsModal } from './components/BaseAccountsModal';
import { WebhookAlertsModal } from './components/WebhookAlertsModal';
import { OperatorGateModal, OperatorGateScreen } from './components/OperatorGateModal';
import { MailMergeModal } from './components/MailMergeModal';
import { ArchiveModal } from './components/ArchiveModal';

type NavView = 'dashboard' | 'create' | 'code' | 'deploy';
type StatusFilter = 'all' | 'active' | 'expired';

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [localState, setLocalState] = useState<LocalWorkspaceState>(() => loadLocalState());
  const [gasConfig, setGasConfig] = useState<AppsScriptConfig>(() => loadAppsScriptConfig());
  const [localGate, setLocalGate] = useState<LocalGateState>(() => loadLocalGateState());
  const [remoteAuthRequired, setRemoteAuthRequired] = useState(false);

  const [remoteData, setRemoteData] = useState<DashboardData | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [autoPollEnabled, setAutoPollEnabled] = useState(true);
  const [lastPolledAt, setLastPolledAt] = useState<string>(() => new Date().toISOString());

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittingBatch, setSubmittingBatch] = useState(false);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);

  // Drawer & Modals
  const [readerRecord, setReaderRecord] = useState<AliasRecord | null>(null);
  const [readerEmails, setReaderEmails] = useState<EmailMessage[]>([]);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);

  const [routerModalOpen, setRouterModalOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [poolModalOpen, setPoolModalOpen] = useState(false);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [gateModalOpen, setGateModalOpen] = useState(false);
  const [mailMergeModalOpen, setMailMergeModalOpen] = useState(false);

  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiveRecords, setArchiveRecords] = useState<ArchivedRecord[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const showToast = (message: string, isError = false) => {
    setToast({ message, isError });
  };

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshRemoteDashboard = useCallback(
    async (cfg: AppsScriptConfig, silent = false) => {
      if (!cfg.enabled || !cfg.webAppUrl) return;
      if (!silent) setLoadingRemote(true);
      try {
        const auth = await remoteAppsScriptGet<{ required: boolean; authenticated: boolean }>(
          cfg,
          'authStatus'
        );
        if (auth.required && !auth.authenticated) {
          setRemoteAuthRequired(true);
          return;
        }
        setRemoteAuthRequired(false);
        const data = await remoteAppsScriptGet<DashboardData>(cfg, 'dashboard');
        setRemoteData(data);
        setLastPolledAt(new Date().toISOString());
      } catch (err) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : 'Failed to reach Apps Script endpoint.',
            true
          );
        }
      } finally {
        if (!silent) setLoadingRemote(false);
      }
    },
    []
  );

  useEffect(() => {
    if (gasConfig.enabled && gasConfig.webAppUrl) {
      refreshRemoteDashboard(gasConfig);
    } else {
      setRemoteAuthRequired(false);
    }
  }, [gasConfig.enabled, gasConfig.webAppUrl, gasConfig.sessionToken, refreshRemoteDashboard]);

  // 30-second Auto-Poll
  useEffect(() => {
    if (!autoPollEnabled) return;
    const anyModalOpen =
      Boolean(readerRecord) ||
      routerModalOpen ||
      syncModalOpen ||
      poolModalOpen ||
      webhookModalOpen ||
      gateModalOpen ||
      mailMergeModalOpen ||
      archiveModalOpen;
    if (anyModalOpen) return;

    const timer = setInterval(() => {
      if (gasConfig.enabled && gasConfig.webAppUrl && !remoteAuthRequired) {
        refreshRemoteDashboard(gasConfig, true);
      } else if (!gasConfig.enabled && (!localGate.enabled || localGate.unlocked)) {
        setLocalState(loadLocalState());
        setLastPolledAt(new Date().toISOString());
      }
    }, 30000);

    return () => clearInterval(timer);
  }, [
    autoPollEnabled,
    gasConfig,
    remoteAuthRequired,
    localGate.enabled,
    localGate.unlocked,
    readerRecord,
    routerModalOpen,
    syncModalOpen,
    poolModalOpen,
    webhookModalOpen,
    gateModalOpen,
    mailMergeModalOpen,
    archiveModalOpen,
    refreshRemoteDashboard,
  ]);

  const dashboard: DashboardData = useMemo(() => {
    if (gasConfig.enabled && remoteData) {
      return remoteData;
    }
    return computeDashboardData(localState);
  }, [gasConfig.enabled, remoteData, localState, nowMs]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dashboard.records.filter((row) => {
      const remaining = formatRemainingWindow(row.expiresAt, nowMs);
      const effectiveStatus =
        row.status === 'active' && remaining !== 'Expired' ? 'active' : 'expired';
      if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
      if (batchFilter !== 'all' && row.batchId !== batchFilter) return false;
      if (q) {
        const hit =
          row.name.toLowerCase().includes(q) ||
          row.alias.toLowerCase().includes(q) ||
          row.batchId.toLowerCase().includes(q) ||
          (row.notes || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [dashboard.records, statusFilter, batchFilter, searchQuery, nowMs]);

  const selectedBatchSummary = useMemo(() => {
    if (batchFilter !== 'all') {
      return dashboard.batches.find((b) => b.batchId === batchFilter) || null;
    }
    return dashboard.batches[0] || null;
  }, [dashboard.batches, batchFilter]);

  const handleUnlockGate = async (passcode: string) => {
    if (gasConfig.enabled && remoteAuthRequired) {
      const res = await remoteAppsScriptPost<{ sessionToken: string }>(gasConfig, {
        action: 'login',
        passcode,
      });
      const updatedCfg: AppsScriptConfig = { ...gasConfig, sessionToken: res.sessionToken };
      saveAppsScriptConfig(updatedCfg);
      setGasConfig(updatedCfg);
      setRemoteAuthRequired(false);
    } else {
      if (passcode !== localGate.passcode) {
        throw new Error('Invalid operator passcode.');
      }
      const nextGate = { ...localGate, unlocked: true };
      saveLocalGateState(nextGate);
      setLocalGate(nextGate);
    }
  };

  if (gasConfig.enabled && remoteAuthRequired) {
    return (
      <OperatorGateScreen
        mode="remote"
        onUnlock={handleUnlockGate}
        onSwitchToLocal={() => {
          const next = { ...gasConfig, enabled: false };
          saveAppsScriptConfig(next);
          setGasConfig(next);
          setRemoteAuthRequired(false);
        }}
      />
    );
  }

  if (!gasConfig.enabled && localGate.enabled && !localGate.unlocked) {
    return <OperatorGateScreen mode="local" onUnlock={handleUnlockGate} />;
  }

  const handleCreateBatch = async (
    namesInput: string,
    usePlusFallback: boolean,
    batchNotes: string,
    ttlHours: number
  ) => {
    setSubmittingBatch(true);
    try {
      if (gasConfig.enabled) {
        const res = await remoteAppsScriptPost<{ batchId: string; count: number }>(gasConfig, {
          action: 'createBatch',
          names: namesInput,
          usePlusFallback,
          batchNotes,
          ttlHours,
        });
        await refreshRemoteDashboard(gasConfig);
        setBatchFilter(res.batchId);
        setActiveView('dashboard');
        showToast(`Created live batch ${res.batchId} (${res.count} aliases, ${ttlHours}h window).`);
      } else {
        const res = createLocalBatch(namesInput, usePlusFallback, batchNotes, ttlHours);
        setLocalState(res.state);
        setBatchFilter(res.batchId);
        setActiveView('dashboard');
        showToast(`Created batch ${res.batchId} (${res.count} aliases, ${ttlHours}h window).`);
      }
    } finally {
      setSubmittingBatch(false);
    }
  };

  const handleCopyAlias = async (alias: string) => {
    await navigator.clipboard.writeText(alias);
    showToast(`Copied ${alias}`);
  };

  const handleCopyOtp = async (code: string) => {
    await navigator.clipboard.writeText(code);
    showToast(`Copied OTP ${code}`);
  };

  const handleCopyBatchAll = async () => {
    if (filteredRecords.length === 0) {
      showToast('No aliases in the current view to copy.', true);
      return;
    }
    const text = filteredRecords.map((r) => `${r.name}\t${r.alias}`).join('\n');
    await navigator.clipboard.writeText(text);
    showToast(`Copied ${filteredRecords.length} aliases to clipboard.`);
  };

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) {
      showToast('No records in the current view to export.', true);
      return;
    }
    exportRecordsToCsv(filteredRecords, batchFilter !== 'all' ? batchFilter : 'all-batches');
    showToast(`Exported ${filteredRecords.length} records to CSV.`);
  };

  const handleOpenInbox = async (record: AliasRecord) => {
    setReaderRecord(record);
    setReaderError(null);

    if (gasConfig.enabled) {
      setReaderLoading(true);
      try {
        const remoteEmails = await remoteAppsScriptGet<
          Omit<EmailMessage, 'labelName' | 'trashed'>[]
        >(gasConfig, 'emails', { label: record.labelName });
        setReaderEmails(
          remoteEmails.map((m) => ({
            ...m,
            labelName: record.labelName,
            trashed: false,
          }))
        );
        await refreshRemoteDashboard(gasConfig, true);
      } catch (err) {
        setReaderError(err instanceof Error ? err.message : 'Failed to load label emails.');
      } finally {
        setReaderLoading(false);
      }
    } else {
      const matching = localState.emails
        .filter((m) => m.labelName === record.labelName)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setReaderEmails(matching);
      const next = markLocalLabelRead(record.labelName);
      setLocalState(next);
    }
  };

  const handleDownloadAttachment = async (mail: EmailMessage, attachmentIndex: number) => {
    try {
      if (gasConfig.enabled) {
        const data = await remoteAppsScriptGet<{
          name: string;
          contentType: string;
          base64: string;
        }>(gasConfig, 'attachment', {
          messageId: mail.id,
          index: String(attachmentIndex),
        });
        downloadBase64Attachment(data);
        showToast(`Downloaded ${data.name}`);
      } else {
        const filename = downloadLocalAttachment(mail, attachmentIndex);
        showToast(`Downloaded ${filename}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Attachment download failed.', true);
    }
  };

  const handleExpireNow = async (alias: string) => {
    if (gasConfig.enabled) {
      try {
        await remoteAppsScriptPost(gasConfig, { action: 'expireAlias', alias });
        await refreshRemoteDashboard(gasConfig);
        if (readerRecord && readerRecord.alias === alias) {
          setReaderRecord({
            ...readerRecord,
            status: 'expired',
            expiresAt: new Date().toISOString(),
          });
        }
        showToast(`Expired ${alias}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to expire alias.', true);
      }
    } else {
      const next = expireLocalAlias(alias);
      setLocalState(next);
      if (readerRecord && readerRecord.alias === alias) {
        setReaderRecord({
          ...readerRecord,
          status: 'expired',
          expiresAt: new Date().toISOString(),
        });
      }
      showToast(`Expired ${alias}`);
    }
  };

  const handleExtendWindow = async (targetType: 'alias' | 'batch', targetValue: string) => {
    if (gasConfig.enabled) {
      try {
        await remoteAppsScriptPost(gasConfig, {
          action: 'extendWindow',
          targetType,
          targetValue,
          hours: 24,
        });
        await refreshRemoteDashboard(gasConfig);
        if (targetType === 'alias' && readerRecord && readerRecord.alias === targetValue) {
          const updated = remoteData?.records.find((r) => r.alias === targetValue);
          if (updated) setReaderRecord(updated);
        }
        showToast(`Extended ${targetValue} by 24 hours.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Extend failed.', true);
      }
    } else {
      const res = extendLocalWindow(targetType, targetValue, 24);
      setLocalState(res.state);
      if (targetType === 'alias' && readerRecord && readerRecord.alias === targetValue) {
        const updated = res.state.records.find((r) => r.alias === targetValue);
        if (updated) setReaderRecord(updated);
      }
      showToast(`Extended ${targetValue} by 24 hours.`);
    }
  };

  const handleExpireBatch = async (batchId: string) => {
    if (gasConfig.enabled) {
      try {
        const res = await remoteAppsScriptPost<{ expiredCount: number }>(gasConfig, {
          action: 'expireBatch',
          batchId,
        });
        await refreshRemoteDashboard(gasConfig);
        showToast(`Expired ${res.expiredCount} aliases in batch ${batchId}.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to expire batch.', true);
      }
    } else {
      const res = expireLocalBatch(batchId);
      setLocalState(res.state);
      showToast(`Expired ${res.expiredCount} aliases in batch ${batchId}.`);
    }
  };

  const handleReplyEmail = async (payload: {
    threadId?: string;
    labelName: string;
    alias: string;
    to: string;
    subject: string;
    body: string;
  }) => {
    if (gasConfig.enabled) {
      const res = await remoteAppsScriptPost<{ sent: boolean; warning?: string }>(gasConfig, {
        action: 'replyEmail',
        ...payload,
      });
      if (readerRecord) await handleOpenInbox(readerRecord);
      showToast(res.warning || `Reply sent from ${payload.alias}.`);
    } else {
      const next = replyLocalEmail(payload);
      setLocalState(next);
      const matching = next.emails
        .filter((m) => m.labelName === payload.labelName)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setReaderEmails(matching);
      showToast(`Reply recorded from ${payload.alias}.`);
    }
  };

  const handleSaveBaseAccounts = async (accounts: string[]) => {
    if (gasConfig.enabled) {
      await remoteAppsScriptPost(gasConfig, { action: 'saveBaseAccounts', accounts });
      await refreshRemoteDashboard(gasConfig);
      showToast(`Saved ${accounts.length} Gmail account(s) to pool.`);
    } else {
      const next = saveLocalBaseAccounts(accounts);
      setLocalState(next);
      showToast(`Saved ${next.baseAccounts.length} Gmail account(s) to pool.`);
    }
  };

  const handleSaveWebhookConfig = async (cfg: WebhookConfig) => {
    if (gasConfig.enabled) {
      await remoteAppsScriptPost(gasConfig, { action: 'saveWebhookConfig', config: cfg });
      await refreshRemoteDashboard(gasConfig);
      showToast('Webhook alert settings saved.');
    } else {
      const next = saveLocalWebhookConfig(cfg);
      setLocalState(next);
      showToast('Webhook alert settings saved locally.');
    }
  };

  const handleTestWebhook = async (cfg: WebhookConfig) => {
    if (gasConfig.enabled) {
      await remoteAppsScriptPost(gasConfig, { action: 'saveWebhookConfig', config: cfg });
      const res = await remoteAppsScriptPost<{ provider: string }>(gasConfig, {
        action: 'testWebhookAlert',
      });
      await refreshRemoteDashboard(gasConfig, true);
      showToast(`Sent live test alert via ${res.provider}.`);
    } else {
      const next = testLocalWebhookAlert(cfg);
      setLocalState(next);
      showToast(`Recorded ${cfg.provider} test delivery log entry.`);
    }
  };

  const handleRetryWebhooks = async () => {
    if (gasConfig.enabled) {
      const res = await remoteAppsScriptPost<{ retried: number; succeeded: number }>(gasConfig, {
        action: 'retryWebhooks',
      });
      await refreshRemoteDashboard(gasConfig, true);
      showToast(`Retried ${res.retried} webhook(s): ${res.succeeded} succeeded.`);
    } else {
      const res = retryLocalFailedWebhooks();
      setLocalState(res.state);
      showToast(`Retried ${res.retried} webhook(s): ${res.succeeded} succeeded.`);
    }
  };

  const handleRunRouterOrTest = async () => {
    if (gasConfig.enabled) {
      try {
        const res = await remoteAppsScriptPost<{ routed: number; trashed: number }>(gasConfig, {
          action: 'runRouter',
        });
        await refreshRemoteDashboard(gasConfig);
        showToast(`Router complete: ${res.routed} routed, ${res.trashed} trashed.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Router execution failed.', true);
      }
    } else {
      setRouterModalOpen(true);
    }
  };

  const handleSimulateDelivery = (payload: {
    toAddress: string;
    from: string;
    subject: string;
    body: string;
  }) => {
    const res = simulateIncomingEmail(payload);
    setLocalState(res.state);
    const alertNote = res.webhookDispatched ? ` (${res.webhookDispatched} alert logged)` : '';
    if (res.outcome === 'routed' && res.record) {
      showToast(`Archived to ${res.record.labelName}${alertNote}.`);
    } else if (res.outcome === 'trashed' && res.record) {
      showToast(`Post-expiry email blocked to Trash (${res.record.alias})${alertNote}.`);
    } else {
      showToast('No matching alias found for exact To: address.', true);
    }
  };

  const handleCleanup = async () => {
    if (gasConfig.enabled) {
      try {
        const res = await remoteAppsScriptPost<{
          removedRows: number;
          archivedRows?: number;
          removedLabels: number;
        }>(gasConfig, { action: 'cleanup', daysOld: 7, removeEmptyLabels: true });
        await refreshRemoteDashboard(gasConfig);
        showToast(
          `Moved ${res.archivedRows ?? res.removedRows} rows to Archive and removed ${res.removedLabels} empty labels.`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Cleanup failed.', true);
      }
    } else {
      const res = cleanupLocalExpiredRecords(7);
      setLocalState(res.state);
      showToast(
        `Cleanup complete: moved ${res.archivedRows} expired record(s) (7d+) to Archive.`
      );
    }
  };

  const handleOpenArchive = async () => {
    setArchiveModalOpen(true);
    setArchiveError(null);
    if (gasConfig.enabled) {
      setArchiveLoading(true);
      try {
        const rows = await remoteAppsScriptGet<ArchivedRecord[]>(gasConfig, 'archive');
        setArchiveRecords(rows);
      } catch (err) {
        setArchiveError(err instanceof Error ? err.message : 'Failed to load Archive sheet.');
      } finally {
        setArchiveLoading(false);
      }
    } else {
      setArchiveRecords(localState.archivedRecords || []);
    }
  };

  const handleSaveGasConfig = (next: AppsScriptConfig) => {
    saveAppsScriptConfig(next);
    setGasConfig(next);
    if (next.enabled) {
      showToast('Connected to live Apps Script Web App.');
    } else {
      showToast('Switched to Local Workspace mode.');
    }
  };

  const handleResetDemo = () => {
    const seed = resetDemoState();
    setLocalState(seed);
    setBatchFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
    showToast('Restored sample MentisDrop workspace.');
  };

  const failedWebhooksCount = (dashboard.webhookLogs || []).filter(
    (w) => w.status === 'failed'
  ).length;

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] text-[#0f172a]">
      {/* Top Bar Contract: 3 zones (Wordmark — Nav Links — Primary CTA) */}
      <header className="border-b border-[#e2e8f0] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="text-left text-lg font-bold tracking-tight text-[#0f172a] whitespace-nowrap shrink-0"
          >
            MentisDrop
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {(
              [
                { id: 'dashboard', label: 'Dashboard' },
                { id: 'create', label: 'Create Batch' },
                { id: 'code', label: 'Apps Script' },
                { id: 'deploy', label: 'Deploy Guide' },
              ] as { id: NavView; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeView === item.id
                    ? 'border-[#0f172a] text-[#0f172a]'
                    : 'border-transparent text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('create')}
              className="rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1e293b] whitespace-nowrap shrink-0"
            >
              New Batch
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <div className="flex items-center gap-4 overflow-x-auto border-t border-[#e2e8f0] px-6 py-2 md:hidden">
          {(
            [
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'create', label: 'Create Batch' },
              { id: 'code', label: 'Apps Script' },
              { id: 'deploy', label: 'Deploy Guide' },
            ] as { id: NavView; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                activeView === item.id ? 'text-[#0f172a] underline underline-offset-4' : 'text-[#475569]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Workspace Lockup & Action Strip */}
      <div className="border-b border-[#e2e8f0] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#0f172a]">
              MentisDrop | by MENTISERA
            </h1>
            <p className="mt-0.5 text-xs text-[#475569]">
              Temporary named email aliases. Zero inbox clutter.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPoolModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
            >
              <Users className="h-3.5 w-3.5 text-[#475569]" />
              Pool ({dashboard.baseAccounts.length})
            </button>
            <button
              type="button"
              onClick={() => setWebhookModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
            >
              <Bell className="h-3.5 w-3.5 text-[#475569]" />
              {dashboard.webhookConfig.enabled ? 'Alerts On' : 'Alerts'}
              {failedWebhooksCount > 0 && (
                <span className="rounded bg-[#fef2f2] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#991b1b]">
                  {failedWebhooksCount} failed
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleOpenArchive}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
            >
              <Archive className="h-3.5 w-3.5 text-[#475569]" />
              Archive ({dashboard.summary.archivedCount || 0})
            </button>
            <button
              type="button"
              onClick={() => setGateModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5 text-[#475569]" />
              {localGate.enabled ? 'Gate Active' : 'Access Gate'}
            </button>
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#475569]" />
              {gasConfig.enabled ? 'Live Apps Script' : 'Local Workspace'}
            </button>
            <button
              type="button"
              onClick={handleRunRouterOrTest}
              className="rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
            >
              {gasConfig.enabled ? 'Run Inbox Router' : 'Test Inbox Router'}
            </button>
            <button
              type="button"
              onClick={handleCleanup}
              className="rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#f8fafc] hover:text-[#0f172a] whitespace-nowrap shrink-0"
            >
              Cleanup (7d+)
            </button>
            <button
              type="button"
              onClick={() => setAutoPollEnabled((prev) => !prev)}
              title={`Last synced ${formatShortDate(lastPolledAt)}`}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                autoPollEnabled
                  ? 'border-[#bbf7d0] bg-[#f0fdf4] text-[#166534]'
                  : 'border-[#e2e8f0] bg-white text-[#64748b]'
              }`}
            >
              <RefreshCw className="h-3 w-3" />
              {autoPollEnabled ? 'Auto-Sync 30s' : 'Auto-Sync Off'}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-6">
        {activeView === 'dashboard' && (
          <div className="space-y-6">
            {/* Summary Bar */}
            <section
              aria-label="Summary metrics"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="rounded-lg border border-[#e2e8f0] bg-white p-5">
                <div className="text-xs font-medium text-[#475569]">Active Aliases</div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-[#0f172a] tabular-nums">
                  {dashboard.summary.activeAliases}
                </div>
                <div className="mt-1 text-xs text-[#64748b] tabular-nums">
                  {dashboard.summary.dotPoolUsed} / {dashboard.summary.dotPoolTotal} dot combinations ({dashboard.baseAccounts.length}{' '}
                  {dashboard.baseAccounts.length === 1 ? 'account' : 'accounts'})
                </div>
              </div>

              <div className="rounded-lg border border-[#e2e8f0] bg-white p-5">
                <div className="text-xs font-medium text-[#475569]">Active Batches</div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-[#0f172a] tabular-nums">
                  {dashboard.summary.activeBatches}
                </div>
                <div className="mt-1 text-xs text-[#64748b]">TTL presets: 1h · 24h · 72h · 7d</div>
              </div>

              <div className="rounded-lg border border-[#e2e8f0] bg-white p-5">
                <div className="text-xs font-medium text-[#475569]">Total Emails Received</div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-[#0f172a] tabular-nums">
                  {dashboard.summary.totalReceived}
                </div>
                <div className="mt-1 text-xs text-[#64748b]">
                  Includes Archive history ({dashboard.summary.archivedCount || 0} rows)
                </div>
              </div>

              <div className="rounded-lg border border-[#e2e8f0] bg-white p-5">
                <div className="text-xs font-medium text-[#475569]">Blocked Post-Expiry Emails</div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-[#0f172a] tabular-nums">
                  {dashboard.summary.totalBlocked}
                </div>
                <div className="mt-1 text-xs text-[#64748b]">Moved straight to Trash</div>
              </div>
            </section>

            {/* Split Workspace: Quick Batch Creator + Ledger Table */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <BatchCreatorPanel
                  dotPoolUsed={dashboard.summary.dotPoolUsed}
                  dotPoolTotal={dashboard.summary.dotPoolTotal}
                  accountCount={dashboard.baseAccounts.length}
                  submitting={submittingBatch}
                  onCreateBatch={handleCreateBatch}
                />
              </div>

              <div className="lg:col-span-8">
                <div className="rounded-lg border border-[#e2e8f0] bg-white p-5">
                  {/* Search & Filter Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-1 flex-wrap items-center gap-2.5">
                      <div className="relative min-w-[200px] flex-1">
                        <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#64748b]" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search Name, Alias, BatchId, Notes..."
                          className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] py-1.5 pr-3 pl-8 text-xs text-[#0f172a] placeholder:text-[#94a3b8] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
                        />
                      </div>

                      <div
                        className="inline-flex rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-0.5"
                        role="group"
                        aria-label="Status filter"
                      >
                        {(['all', 'active', 'expired'] as StatusFilter[]).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setStatusFilter(status)}
                            className={`rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                              statusFilter === status
                                ? 'bg-[#0f172a] text-white'
                                : 'text-[#475569] hover:text-[#0f172a]'
                            }`}
                          >
                            {status}
                          </button>
                        ))}
                      </div>

                      <select
                        aria-label="Batch filter"
                        value={batchFilter}
                        onChange={(e) => setBatchFilter(e.target.value)}
                        className="rounded-md border border-[#e2e8f0] bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:outline-2 focus:outline-[#0f172a]"
                      >
                        <option value="all">All Batches</option>
                        {dashboard.batches.map((b) => (
                          <option key={b.batchId} value={b.batchId}>
                            {b.batchId} ({b.totalAliases})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMailMergeModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Mail Merge
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyBatchAll}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {filteredRecords.length === 50
                          ? 'Copy All 50'
                          : `Copy All (${filteredRecords.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export CSV
                      </button>
                    </div>
                  </div>

                  {/* Selected Batch Countdown + Unread + Batch Extend/Expire Controls */}
                  {selectedBatchSummary && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-4 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#475569]">
                        <span>
                          Batch:{' '}
                          <strong className="font-mono text-[#0f172a]">
                            {selectedBatchSummary.batchId}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          Aliases:{' '}
                          <strong className="font-mono text-[#0f172a]">
                            {selectedBatchSummary.totalAliases}
                          </strong>
                        </span>
                        {(selectedBatchSummary.unreadCount || 0) > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-semibold text-[#166534] tabular-nums">
                              {selectedBatchSummary.unreadCount} unread
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          Remaining:{' '}
                          <strong className="font-mono text-[#0f172a]">
                            {formatRemainingWindow(selectedBatchSummary.expiresAt, nowMs)}
                          </strong>
                        </span>
                        {(() => {
                          const batchRem = formatRemainingWindow(
                            selectedBatchSummary.expiresAt,
                            nowMs
                          );
                          const batchActive =
                            selectedBatchSummary.activeCount > 0 && batchRem !== 'Expired';
                          return (
                            <span
                              className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                                batchActive
                                  ? 'bg-[#dcfce7] text-[#166534]'
                                  : 'bg-[#f1f5f9] text-[#475569]'
                              }`}
                            >
                              {batchActive ? 'active' : 'expired'}
                            </span>
                          );
                        })()}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleExtendWindow('batch', selectedBatchSummary.batchId)}
                          className="rounded border border-[#e2e8f0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-[#f1f5f9] whitespace-nowrap shrink-0"
                        >
                          Extend Batch +24h
                        </button>
                        {selectedBatchSummary.activeCount > 0 &&
                          formatRemainingWindow(selectedBatchSummary.expiresAt, nowMs) !==
                            'Expired' && (
                            <button
                              type="button"
                              onClick={() => handleExpireBatch(selectedBatchSummary.batchId)}
                              className="rounded border border-[#fecaca] bg-white px-2.5 py-1 text-[11px] font-medium text-[#991b1b] hover:bg-[#fef2f2] whitespace-nowrap shrink-0"
                            >
                              Expire Batch
                            </button>
                          )}
                      </div>
                    </div>
                  )}

                  {/* Data Table */}
                  <div className="mt-4 overflow-x-auto rounded-md border border-[#e2e8f0]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
                          <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                            Name &amp; Notes
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Alias</th>
                          <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">BatchId</th>
                          <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Status</th>
                          <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                            ExpiresAt
                          </th>
                          <th className="px-3.5 py-2.5 text-right font-semibold whitespace-nowrap">
                            Emails
                          </th>
                          <th className="px-3.5 py-2.5 text-right font-semibold whitespace-nowrap">
                            Trashed
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e2e8f0]">
                        {loadingRemote ? (
                          <tr>
                            <td colSpan={8} className="px-4 py-10 text-center text-[#64748b]">
                              Loading records from Google Sheets...
                            </td>
                          </tr>
                        ) : filteredRecords.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-4 py-12 text-center text-[#475569]">
                              <p>No aliases match the current search or filter.</p>
                              {!gasConfig.enabled && dashboard.records.length === 0 && (
                                <button
                                  type="button"
                                  onClick={handleResetDemo}
                                  className="mt-3 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc]"
                                >
                                  Load Sample Batch
                                </button>
                              )}
                            </td>
                          </tr>
                        ) : (
                          filteredRecords.map((row) => {
                            const rem = formatRemainingWindow(row.expiresAt, nowMs);
                            const isExpired = row.status !== 'active' || rem === 'Expired';
                            const unreadCount = row.unreadCount || 0;
                            return (
                              <tr
                                key={`${row.batchId}-${row.labelName}-${row.alias}`}
                                className="hover:bg-[#f8fafc]"
                              >
                                <td className="px-3.5 py-2.5">
                                  <div className="flex items-center gap-1.5 font-medium text-[#0f172a]">
                                    <span>{row.name}</span>
                                    {unreadCount > 0 && (
                                      <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#166534] tabular-nums">
                                        {unreadCount} new
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#64748b]">
                                    {row.labelName}
                                    {row.notes ? ` · ${row.notes}` : ''}
                                  </div>
                                </td>
                                <td className="px-3.5 py-2.5 font-mono text-[#0f172a]">
                                  {row.alias}
                                </td>
                                <td className="px-3.5 py-2.5 font-mono text-[#475569] tabular-nums">
                                  {row.batchId}
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <span
                                    className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                                      isExpired
                                        ? 'bg-[#f1f5f9] text-[#475569]'
                                        : 'bg-[#dcfce7] text-[#166534]'
                                    }`}
                                  >
                                    {isExpired ? 'expired' : 'active'}
                                  </span>
                                </td>
                                <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#475569] tabular-nums whitespace-nowrap">
                                  {isExpired
                                    ? formatShortDate(row.expiresAt)
                                    : `${formatShortDate(row.expiresAt)} · ${rem}`}
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-mono font-medium text-[#0f172a] tabular-nums">
                                  {row.emailCount}
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-mono text-[#475569] tabular-nums">
                                  {row.trashedCount}
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => handleCopyAlias(row.alias)}
                                      className="rounded border border-[#e2e8f0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-[#f1f5f9]"
                                    >
                                      Copy
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenInbox(row)}
                                      className="inline-flex items-center gap-1 rounded border border-[#e2e8f0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-[#f1f5f9]"
                                    >
                                      <Inbox className="h-3 w-3" />
                                      Open Inbox
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleExtendWindow('alias', row.alias)}
                                      className="rounded border border-[#e2e8f0] bg-white px-2 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-[#f1f5f9]"
                                    >
                                      +24h
                                    </button>
                                    {!isExpired && (
                                      <button
                                        type="button"
                                        onClick={() => handleExpireNow(row.alias)}
                                        className="rounded border border-[#fecaca] bg-white px-2.5 py-1 text-[11px] font-medium text-[#991b1b] hover:bg-[#fef2f2]"
                                      >
                                        Expire
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {!gasConfig.enabled && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748b]">
                      <span>
                        Sheet1 Schema: Name · Alias · LabelName · BatchId · Status · CreatedAt ·
                        ExpiresAt · EmailCount · TrashedCount · Notes
                      </span>
                      <button
                        type="button"
                        onClick={handleResetDemo}
                        className="text-[#475569] underline-offset-2 hover:text-[#0f172a] hover:underline"
                      >
                        Reset Sample Data
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeView === 'create' && (
          <div className="mx-auto max-w-2xl">
            <BatchCreatorPanel
              dotPoolUsed={dashboard.summary.dotPoolUsed}
              dotPoolTotal={dashboard.summary.dotPoolTotal}
              accountCount={dashboard.baseAccounts.length}
              submitting={submittingBatch}
              onCreateBatch={handleCreateBatch}
              expanded
            />
          </div>
        )}

        {activeView === 'code' && <AppsScriptCodeView />}

        {activeView === 'deploy' && <DeploymentChecklistView />}
      </main>

      <footer className="border-t border-[#e2e8f0] bg-white py-5 text-center text-xs text-[#475569]">
        www.mentisera.pk | hello@mentisera.pk
      </footer>

      <EmailReaderDrawer
        record={readerRecord}
        emails={readerEmails}
        loading={readerLoading}
        error={readerError}
        onClose={() => setReaderRecord(null)}
        onCopyAlias={handleCopyAlias}
        onCopyOtp={handleCopyOtp}
        onExpireNow={handleExpireNow}
        onExtendAlias={(alias) => handleExtendWindow('alias', alias)}
        onDownloadAttachment={handleDownloadAttachment}
        onReplyEmail={handleReplyEmail}
      />

      <RouterTestModal
        open={routerModalOpen}
        records={dashboard.records}
        onClose={() => setRouterModalOpen(false)}
        onSimulate={handleSimulateDelivery}
      />

      <AppsScriptSyncModal
        open={syncModalOpen}
        config={gasConfig}
        onClose={() => setSyncModalOpen(false)}
        onSave={handleSaveGasConfig}
      />

      <BaseAccountsModal
        open={poolModalOpen}
        accounts={dashboard.baseAccounts}
        onClose={() => setPoolModalOpen(false)}
        onSave={handleSaveBaseAccounts}
      />

      <WebhookAlertsModal
        open={webhookModalOpen}
        config={dashboard.webhookConfig}
        logs={dashboard.webhookLogs || []}
        onClose={() => setWebhookModalOpen(false)}
        onSave={handleSaveWebhookConfig}
        onTest={handleTestWebhook}
        onRetryFailed={handleRetryWebhooks}
      />

      <MailMergeModal
        open={mailMergeModalOpen}
        records={filteredRecords}
        onClose={() => setMailMergeModalOpen(false)}
        onCopied={(count) => showToast(`Copied ${count} formatted mail-merge messages.`)}
      />

      <ArchiveModal
        open={archiveModalOpen}
        records={archiveRecords}
        loading={archiveLoading}
        error={archiveError}
        onClose={() => setArchiveModalOpen(false)}
      />

      <OperatorGateModal
        open={gateModalOpen}
        gateState={localGate}
        onClose={() => setGateModalOpen(false)}
        onSave={(next) => {
          saveLocalGateState(next);
          setLocalGate(next);
          showToast(
            next.enabled ? 'Operator access gate enabled.' : 'Operator access gate disabled.'
          );
        }}
        onLockNow={() => {
          const locked = { ...localGate, unlocked: false };
          saveLocalGateState(locked);
          setLocalGate(locked);
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-6 bottom-6 z-50 max-w-sm rounded-md px-4 py-2.5 text-xs font-medium text-white shadow-sm ${
            toast.isError ? 'bg-[#991b1b]' : 'bg-[#0f172a]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
