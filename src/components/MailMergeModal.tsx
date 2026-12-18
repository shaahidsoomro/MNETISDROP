import React, { useMemo, useState } from 'react';
import { X, Copy, Download, Check } from 'lucide-react';
import { AliasRecord } from '../types/mentisdrop';
import { formatShortDate } from '../lib/mentisdrop';

interface MailMergeModalProps {
  open: boolean;
  records: AliasRecord[];
  onClose: () => void;
  onCopied: (count: number) => void;
}

const DEFAULT_TEMPLATE = `Hi {Name},

Your temporary MentisDrop submission email is: {Alias}
Batch Reference: {BatchId}
Active Until: {ExpiresAt}
Notes: {Notes}

All replies sent to this address are archived directly into your dedicated workspace.`;

const PRESET_TEMPLATES: { label: string; body: string }[] = [
  {
    label: 'Cohort Onboarding',
    body: DEFAULT_TEMPLATE,
  },
  {
    label: 'OTP / Portal Access',
    body: `Hello {Name}, use {Alias} when registering on the portal (Batch {BatchId}, valid until {ExpiresAt}).`,
  },
  {
    label: 'CSV Summary Line',
    body: `{Name} <{Alias}> | {BatchId} | Expires {ExpiresAt} | {Notes}`,
  },
];

export const MailMergeModal: React.FC<MailMergeModalProps> = ({
  open,
  records,
  onClose,
  onCopied,
}) => {
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE);
  const [copiedAll, setCopiedAll] = useState(false);

  const formattedMessages = useMemo(() => {
    return records.map((r) => {
      const rendered = template
        .replace(/\{Name\}/g, r.name || '')
        .replace(/\{Alias\}/g, r.alias || '')
        .replace(/\{BatchId\}/g, r.batchId || '')
        .replace(/\{ExpiresAt\}/g, formatShortDate(r.expiresAt))
        .replace(/\{Notes\}/g, r.notes || '-');
      return { record: r, text: rendered };
    });
  }, [records, template]);

  if (!open) return null;

  const combinedText = formattedMessages
    .map((m) => `--- ${m.record.name} (${m.record.alias}) ---\n${m.text}`)
    .join('\n\n');

  const handleCopyAll = async () => {
    if (!combinedText) return;
    await navigator.clipboard.writeText(combinedText);
    setCopiedAll(true);
    onCopied(formattedMessages.length);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  const handleDownloadTxt = () => {
    if (!combinedText) return;
    const blob = new Blob([combinedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `mentisdrop-mail-merge-${records.length}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const insertToken = (token: string) => {
    setTemplate((prev) => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' '}${token}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mailmerge-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-lg border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div>
            <h2 id="mailmerge-modal-title" className="text-base font-semibold text-[#0f172a]">
              Mail-Merge Message Generator ({records.length} Recipients)
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Format customized alias instructions for recipients or teammates using your current table view.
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

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#475569]">Insert token:</span>
              {['{Name}', '{Alias}', '{BatchId}', '{ExpiresAt}', '{Notes}'].map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => insertToken(tok)}
                  className="rounded border border-[#e2e8f0] bg-[#f8fafc] px-2 py-0.5 font-mono text-[11px] text-[#0f172a] hover:bg-[#f1f5f9]"
                >
                  {tok}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {PRESET_TEMPLATES.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setTemplate(p.body)}
                  className="rounded border border-[#e2e8f0] bg-white px-2 py-0.5 text-[11px] font-medium text-[#475569] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="mm-template" className="mb-1.5 block text-xs font-medium text-[#0f172a]">
              Message Template
            </label>
            <textarea
              id="mm-template"
              rows={6}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-xs leading-relaxed text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-[#0f172a]">
                Live Output Preview ({formattedMessages.length})
              </span>
              <span className="text-[11px] text-[#64748b]">
                Showing formatted output for current search &amp; batch filter
              </span>
            </div>
            {formattedMessages.length === 0 ? (
              <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-4 py-6 text-center text-xs text-[#64748b]">
                No records match the current filter.
              </div>
            ) : (
              <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3.5 font-mono text-xs leading-relaxed text-[#0f172a]">
                {combinedText}
              </pre>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#e2e8f0] bg-[#f8fafc] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#e2e8f0] bg-white px-4 py-2 text-xs font-medium text-[#475569] hover:bg-[#f1f5f9]"
          >
            Close
          </button>
          <button
            type="button"
            disabled={formattedMessages.length === 0}
            onClick={handleDownloadTxt}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-4 py-2 text-xs font-medium text-[#0f172a] hover:bg-[#f1f5f9] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download TXT
          </button>
          <button
            type="button"
            disabled={formattedMessages.length === 0}
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b] disabled:opacity-50"
          >
            {copiedAll ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedAll ? 'Copied All' : `Copy All (${formattedMessages.length})`}
          </button>
        </div>
      </div>
    </div>
  );
};
