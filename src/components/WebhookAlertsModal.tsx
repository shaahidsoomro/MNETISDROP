import React, { useEffect, useState } from 'react';
import { X, Bell, Send, RotateCcw } from 'lucide-react';
import { WebhookConfig, WebhookLogEntry } from '../types/mentisdrop';
import { formatShortDate } from '../lib/mentisdrop';

interface WebhookAlertsModalProps {
  open: boolean;
  config: WebhookConfig;
  logs: WebhookLogEntry[];
  onClose: () => void;
  onSave: (nextConfig: WebhookConfig) => Promise<void>;
  onTest: (nextConfig: WebhookConfig) => Promise<void>;
  onRetryFailed: () => Promise<void>;
}

export const WebhookAlertsModal: React.FC<WebhookAlertsModalProps> = ({
  open,
  config,
  logs,
  onClose,
  onSave,
  onTest,
  onRetryFailed,
}) => {
  const [form, setForm] = useState<WebhookConfig>(config);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(config);
      setError(null);
    }
  }, [open, config]);

  if (!open) return null;

  const failedCount = logs.filter((l) => l.status === 'failed').length;

  const validate = (): string | null => {
    if (!form.enabled) return null;
    if (form.provider === 'slack' && !form.slackWebhookUrl.trim()) {
      return 'Slack Incoming Webhook URL is required when alerts are enabled.';
    }
    if (
      form.provider === 'telegram' &&
      (!form.telegramBotToken.trim() || !form.telegramChatId.trim())
    ) {
      return 'Both Telegram Bot Token and Chat ID are required.';
    }
    return null;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validate();
    if (err) {
      setError(err);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(form);
      onClose();
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    const err = validate();
    if (err) {
      setError(err);
      return;
    }
    setTesting(true);
    setError(null);
    try {
      await onTest(form);
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setTesting(false);
    }
  };

  const handleRetry = async () => {
    setRetrying(true);
    setError(null);
    try {
      await onRetryFailed();
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="webhook-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-lg border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div>
            <h2 id="webhook-modal-title" className="text-base font-semibold text-[#0f172a]">
              Telegram &amp; Slack Webhook Alerts
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Push instant alerts (including detected OTPs) and audit or retry failed deliveries.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#e2e8f0] text-[#475569] hover:bg-[#f8fafc] hover:text-[#0f172a]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5">
          <form onSubmit={handleSave} className="space-y-4">
            <label className="flex items-start gap-2.5 rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3 text-xs text-[#475569]">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                className="mt-0.5"
              />
              <span>
                <strong className="block text-[#0f172a]">Enable Real-Time Webhook Alerts</strong>
                Dispatched automatically by routeToNamedInboxes() when matched emails arrive.
              </span>
            </label>

            <div>
              <label htmlFor="wh-provider" className="mb-1.5 block text-xs font-medium text-[#0f172a]">
                Notification Provider
              </label>
              <select
                id="wh-provider"
                value={form.provider}
                onChange={(e) =>
                  setForm({
                    ...form,
                    provider: e.target.value === 'telegram' ? 'telegram' : 'slack',
                  })
                }
                className="w-full rounded-md border border-[#e2e8f0] bg-white px-3 py-2 text-xs text-[#0f172a] focus:outline-2 focus:outline-[#0f172a]"
              >
                <option value="slack">Slack Incoming Webhook</option>
                <option value="telegram">Telegram Bot API</option>
              </select>
            </div>

            {form.provider === 'slack' ? (
              <div>
                <label htmlFor="wh-slack-url" className="mb-1.5 block text-xs font-medium text-[#0f172a]">
                  Slack Incoming Webhook URL
                </label>
                <input
                  id="wh-slack-url"
                  type="url"
                  placeholder="https://hooks.slack.com/services/T000/B000/XXXX"
                  value={form.slackWebhookUrl}
                  onChange={(e) => setForm({ ...form, slackWebhookUrl: e.target.value })}
                  className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-xs text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label htmlFor="wh-tg-token" className="mb-1.5 block text-xs font-medium text-[#0f172a]">
                    Telegram Bot Token
                  </label>
                  <input
                    id="wh-tg-token"
                    type="text"
                    placeholder="123456789:AAH..."
                    value={form.telegramBotToken}
                    onChange={(e) => setForm({ ...form, telegramBotToken: e.target.value })}
                    className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-xs text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
                  />
                </div>
                <div>
                  <label htmlFor="wh-tg-chat" className="mb-1.5 block text-xs font-medium text-[#0f172a]">
                    Telegram Chat ID
                  </label>
                  <input
                    id="wh-tg-chat"
                    type="text"
                    placeholder="-1001234567890"
                    value={form.telegramChatId}
                    onChange={(e) => setForm({ ...form, telegramChatId: e.target.value })}
                    className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-xs text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2 pt-1 text-xs text-[#475569]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.alertOnRouted}
                  onChange={(e) => setForm({ ...form, alertOnRouted: e.target.checked })}
                />
                <span>Alert on active emails archived into MentisDrop/&lt;Name&gt;</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.alertOnBlocked}
                  onChange={(e) => setForm({ ...form, alertOnBlocked: e.target.checked })}
                />
                <span>Alert on post-expiry emails blocked to Trash</span>
              </label>
            </div>

            {error && (
              <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-xs text-[#991b1b]">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#e2e8f0] pt-4">
              <button
                type="button"
                disabled={testing || !form.enabled}
                onClick={handleTest}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3.5 py-2 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {testing ? 'Sending Test...' : 'Send Test Alert'}
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-[#e2e8f0] bg-white px-4 py-2 text-xs font-medium text-[#475569] hover:bg-[#f8fafc]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b] disabled:opacity-50"
                >
                  <Bell className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Alerts'}
                </button>
              </div>
            </div>
          </form>

          {/* Delivery Log & Retry Section */}
          <div className="mt-5 border-t border-[#e2e8f0] pt-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#0f172a]">
                  Recent Webhook Delivery Log ({logs.length})
                </h3>
                <p className="text-[11px] text-[#64748b]">
                  Tracks HTTP response codes and allows one-click retry on failed deliveries.
                </p>
              </div>
              {failedCount > 0 && (
                <button
                  type="button"
                  disabled={retrying}
                  onClick={handleRetry}
                  className="inline-flex items-center gap-1 rounded border border-[#fecaca] bg-white px-2.5 py-1 text-[11px] font-medium text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3 w-3" />
                  {retrying ? 'Retrying...' : `Retry Failed (${failedCount})`}
                </button>
              )}
            </div>

            {logs.length === 0 ? (
              <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-4 py-4 text-center text-xs text-[#64748b]">
                No webhook deliveries recorded yet. Enable alerts and send a test alert or route a message.
              </div>
            ) : (
              <div className="max-h-52 overflow-y-auto rounded-md border border-[#e2e8f0]">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
                      <th className="px-2.5 py-1.5 font-semibold">Status</th>
                      <th className="px-2.5 py-1.5 font-semibold">Provider</th>
                      <th className="px-2.5 py-1.5 font-semibold">Target</th>
                      <th className="px-2.5 py-1.5 font-semibold">Details</th>
                      <th className="px-2.5 py-1.5 font-semibold">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e2e8f0]">
                    {logs.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-2.5 py-2">
                          <span
                            className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              entry.status === 'sent'
                                ? 'bg-[#dcfce7] text-[#166534]'
                                : 'bg-[#fef2f2] text-[#991b1b]'
                            }`}
                          >
                            {entry.status}
                            {entry.retries > 0 ? ` (${entry.retries}r)` : ''}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 capitalize text-[#0f172a]">
                          {entry.provider} · {entry.event}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[#0f172a]">{entry.alias}</td>
                        <td className="px-2.5 py-2 text-[#475569]">
                          {entry.error || `HTTP ${entry.httpCode || 200}`}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[#64748b] tabular-nums whitespace-nowrap">
                          {formatShortDate(entry.timestamp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
