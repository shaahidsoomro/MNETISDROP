import React, { useState } from 'react';
import {
  X,
  Mail,
  Copy,
  ShieldAlert,
  Paperclip,
  Reply,
  Clock,
  Check,
  Download,
} from 'lucide-react';
import { AliasRecord, EmailMessage } from '../types/mentisdrop';
import {
  extractOtpCodes,
  formatRemainingWindow,
  formatShortDate,
  sanitizeEmailHtml,
} from '../lib/mentisdrop';

interface EmailReaderDrawerProps {
  record: AliasRecord | null;
  emails: EmailMessage[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onCopyAlias: (alias: string) => void;
  onCopyOtp: (code: string) => void;
  onExpireNow: (alias: string) => void;
  onExtendAlias: (alias: string) => void;
  onDownloadAttachment: (mail: EmailMessage, attachmentIndex: number) => Promise<void>;
  onReplyEmail: (payload: {
    threadId?: string;
    labelName: string;
    alias: string;
    to: string;
    subject: string;
    body: string;
  }) => Promise<void>;
}

export const EmailReaderDrawer: React.FC<EmailReaderDrawerProps> = ({
  record,
  emails,
  loading,
  error,
  onClose,
  onCopyAlias,
  onCopyOtp,
  onExpireNow,
  onExtendAlias,
  onDownloadAttachment,
  onReplyEmail,
}) => {
  const [htmlViewIds, setHtmlViewIds] = useState<Record<string, boolean>>({});
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [copiedOtpId, setCopiedOtpId] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  if (!record) return null;

  const remaining = formatRemainingWindow(record.expiresAt);
  const isExpired = record.status === 'expired' || remaining === 'Expired';
  const visibleEmails = emails.filter((m) => !m.trashed);

  const toggleHtmlView = (id: string) => {
    setHtmlViewIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSendReply = async (mail: EmailMessage) => {
    if (!replyBody.trim()) return;
    setSendingReply(true);
    try {
      await onReplyEmail({
        threadId: mail.threadId,
        labelName: record.labelName,
        alias: record.alias,
        to: mail.from,
        subject: mail.subject.startsWith('Re:') ? mail.subject : `Re: ${mail.subject}`,
        body: replyBody.trim(),
      });
      setReplyBody('');
      setReplyOpenId(null);
    } finally {
      setSendingReply(false);
    }
  };

  const handleAttachmentDownload = async (mail: EmailMessage, idx: number, attIndex?: number) => {
    const targetIdx = typeof attIndex === 'number' ? attIndex : idx;
    const key = `${mail.id}:${targetIdx}`;
    setDownloadingKey(key);
    try {
      await onDownloadAttachment(mail, targetIdx);
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0f172a]/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-[#e2e8f0] bg-white">
        <div className="flex items-start justify-between gap-4 border-b border-[#e2e8f0] px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2
                id="drawer-title"
                className="truncate text-lg font-semibold text-[#0f172a]"
              >
                {record.labelName}
              </h2>
              <span
                className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${
                  isExpired
                    ? 'bg-[#f1f5f9] text-[#475569]'
                    : 'bg-[#dcfce7] text-[#166534]'
                }`}
              >
                {isExpired ? 'expired' : 'active'}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#475569]">
              <span className="font-mono text-[#0f172a]">{record.alias}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Batch {record.batchId}</span>
              {record.notes && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{record.notes}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {isExpired ? `Expired ${formatShortDate(record.expiresAt)}` : `${remaining} remaining`}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#e2e8f0] bg-white text-[#475569] transition-colors hover:bg-[#f8fafc] hover:text-[#0f172a] focus-visible:outline-2 focus-visible:outline-[#0f172a]"
            aria-label="Close inbox reader"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e8f0] bg-[#f8fafc] px-6 py-3">
          <div className="flex items-center gap-4 text-xs text-[#475569]">
            <span className="tabular-nums">
              Messages: <strong className="text-[#0f172a]">{visibleEmails.length}</strong>
            </span>
            {record.trashedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 tabular-nums text-[#475569]">
                <ShieldAlert className="h-3.5 w-3.5" />
                {record.trashedCount} post-expiry blocked
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onCopyAlias(record.alias)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] transition-colors hover:bg-[#f1f5f9] whitespace-nowrap shrink-0"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Alias
            </button>
            <button
              type="button"
              onClick={() => onExtendAlias(record.alias)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] transition-colors hover:bg-[#f1f5f9] whitespace-nowrap shrink-0"
            >
              <Clock className="h-3.5 w-3.5" />
              Extend +24h
            </button>
            {!isExpired && (
              <button
                type="button"
                onClick={() => onExpireNow(record.alias)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#fecaca] bg-white px-3 py-1.5 text-xs font-medium text-[#991b1b] transition-colors hover:bg-[#fef2f2] whitespace-nowrap shrink-0"
              >
                Expire Now
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="space-y-4">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="animate-pulse rounded-lg border border-[#e2e8f0] p-4"
                >
                  <div className="h-4 w-2/3 rounded bg-[#e2e8f0]" />
                  <div className="mt-2 h-3 w-1/2 rounded bg-[#f1f5f9]" />
                  <div className="mt-4 h-16 w-full rounded bg-[#f8fafc]" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rounded-lg border border-[#fecaca] bg-[#fef2f2] p-4 text-sm text-[#991b1b]">
              {error}
            </div>
          ) : visibleEmails.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-6 py-14 text-center">
              <Mail className="h-6 w-6 text-[#64748b]" />
              <h3 className="mt-3 text-sm font-semibold text-[#0f172a]">
                No archived messages in {record.labelName}
              </h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#475569]">
                Messages addressed to {record.alias} inside the active window are automatically labeled and archived here by routeToNamedInboxes().
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleEmails.map((mail) => {
                const otps = extractOtpCodes(`${mail.subject}\n${mail.body}`);
                const showHtml = Boolean(htmlViewIds[mail.id] && mail.htmlBody);
                const isReplying = replyOpenId === mail.id;

                return (
                  <article
                    key={mail.id}
                    className="rounded-lg border border-[#e2e8f0] bg-white p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-semibold text-[#0f172a]">
                        {mail.subject}
                      </h3>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {mail.isUnread && (
                          <span className="rounded bg-[#dcfce7] px-2 py-0.5 text-[11px] font-semibold text-[#166534] whitespace-nowrap">
                            New
                          </span>
                        )}
                        {mail.isOutboundReply && (
                          <span className="rounded bg-[#f1f5f9] px-2 py-0.5 text-[11px] font-medium text-[#475569] whitespace-nowrap">
                            Sent Reply
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#e2e8f0] pb-3 text-xs text-[#475569]">
                      <span>
                        From: <span className="font-medium text-[#0f172a]">{mail.from}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        To: <span className="font-mono text-[#0f172a]">{mail.to}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatShortDate(mail.date)}</span>
                    </div>

                    {otps.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#dcfce7] px-3.5 py-2 text-xs text-[#166534]">
                        <span>
                          Detected verification OTP:{' '}
                          <strong className="font-mono text-sm tracking-wider">{otps[0]}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onCopyOtp(otps[0]);
                            setCopiedOtpId(mail.id);
                            setTimeout(() => setCopiedOtpId(null), 1800);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#bbf7d0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#166534] hover:bg-[#f0fdf4]"
                        >
                          {copiedOtpId === mail.id ? (
                            <>
                              <Check className="h-3 w-3" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy OTP
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {mail.htmlBody && (
                        <button
                          type="button"
                          onClick={() => toggleHtmlView(mail.id)}
                          className="rounded border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-[#f1f5f9]"
                        >
                          {showHtml ? 'Show Plain Text' : 'Render Sanitized HTML'}
                        </button>
                      )}
                      {!mail.isOutboundReply && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyOpenId(isReplying ? null : mail.id);
                            setReplyBody('');
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#e2e8f0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-[#f8fafc]"
                        >
                          <Reply className="h-3 w-3" />
                          Reply from {record.alias}
                        </button>
                      )}
                    </div>

                    {showHtml && mail.htmlBody ? (
                      <iframe
                        title={`Email HTML preview ${mail.id}`}
                        sandbox="allow-same-origin"
                        srcDoc={sanitizeEmailHtml(mail.htmlBody)}
                        className="mt-3 h-56 w-full rounded border border-[#e2e8f0] bg-white"
                      />
                    ) : (
                      <div className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#0f172a]">
                        {mail.body || mail.snippet}
                      </div>
                    )}

                    {mail.attachments && mail.attachments.length > 0 && (
                      <div className="mt-3 border-t border-[#e2e8f0] pt-3">
                        <div className="text-[11px] font-medium text-[#475569]">
                          Attachments ({mail.attachments.length})
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {mail.attachments.map((att, idx) => {
                            const targetIdx = typeof att.index === 'number' ? att.index : idx;
                            const dlKey = `${mail.id}:${targetIdx}`;
                            const isDl = downloadingKey === dlKey;
                            return (
                              <div
                                key={`${att.name}-${idx}`}
                                className="inline-flex items-center gap-2 rounded border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-1.5 text-xs text-[#0f172a]"
                              >
                                <Paperclip className="h-3 w-3 text-[#64748b]" />
                                <span className="font-medium">{att.name}</span>
                                <span className="font-mono text-[11px] text-[#64748b] tabular-nums">
                                  {Math.max(1, Math.round(att.size / 1024))} KB
                                </span>
                                <button
                                  type="button"
                                  disabled={isDl}
                                  onClick={() => handleAttachmentDownload(mail, idx, att.index)}
                                  className="inline-flex items-center gap-1 rounded border border-[#cbd5e1] bg-white px-2 py-0.5 text-[11px] font-medium text-[#0f172a] hover:bg-[#f1f5f9] disabled:opacity-50"
                                >
                                  <Download className="h-3 w-3" />
                                  {isDl ? 'Saving...' : 'Download'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isReplying && (
                      <div className="mt-4 border-t border-[#e2e8f0] pt-4">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                          <span>
                            From: <strong className="font-mono text-[#0f172a]">{record.alias}</strong>
                          </span>
                          <span>
                            To: <strong className="text-[#0f172a]">{mail.from}</strong>
                          </span>
                        </div>
                        <textarea
                          rows={3}
                          value={replyBody}
                          onChange={(e) => setReplyBody(e.target.value)}
                          placeholder={`Write reply from ${record.alias}...`}
                          className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-sm text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
                        />
                        <div className="mt-2.5 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReplyOpenId(null)}
                            className="rounded border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#f8fafc]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={sendingReply || !replyBody.trim()}
                            onClick={() => handleSendReply(mail)}
                            className="rounded bg-[#0f172a] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1e293b] disabled:opacity-50"
                          >
                            {sendingReply ? 'Sending...' : 'Send Reply'}
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
