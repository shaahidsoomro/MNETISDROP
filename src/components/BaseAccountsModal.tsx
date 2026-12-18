import React, { useEffect, useState } from 'react';
import { X, Users } from 'lucide-react';
import { BaseAccountInfo } from '../types/mentisdrop';
import { normalizeGmailAccount } from '../lib/mentisdrop';

interface BaseAccountsModalProps {
  open: boolean;
  accounts: BaseAccountInfo[];
  onClose: () => void;
  onSave: (accounts: string[]) => Promise<void>;
}

export const BaseAccountsModal: React.FC<BaseAccountsModalProps> = ({
  open,
  accounts,
  onClose,
  onSave,
}) => {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setText(accounts.map((a) => a.email).join('\n') || 'sh.hussain@gmail.com');
      setError(null);
    }
  }, [open, accounts]);

  if (!open) return null;

  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  let previewCapacity = 0;
  let previewError: string | null = null;
  for (const line of lines) {
    try {
      previewCapacity += normalizeGmailAccount(line).capacity;
    } catch (err) {
      previewError = err instanceof Error ? err.message : String(err);
      break;
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewError) {
      setError(previewError);
      return;
    }
    if (lines.length === 0) {
      setError('At least one @gmail.com base account is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(lines);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pool-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div>
            <h2 id="pool-modal-title" className="text-base font-semibold text-[#0f172a]">
              Base Gmail Accounts Pool
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Add multiple @gmail.com accounts to scale past 256 dot combinations.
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

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <label htmlFor="pool-accounts-text" className="font-medium text-[#0f172a]">
                Gmail Accounts (one per line)
              </label>
              <span className="font-mono text-[#475569] tabular-nums">
                {previewError ? 'Invalid address' : `${previewCapacity.toLocaleString()} total combinations`}
              </span>
            </div>
            <textarea
              id="pool-accounts-text"
              rows={5}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              placeholder={'sh.hussain@gmail.com\nops.mentisera@gmail.com'}
              className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-xs text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
            />
            <p className="mt-1.5 text-xs leading-relaxed text-[#64748b]">
              In Gmail, set secondary pool accounts to auto-forward incoming messages to sh.hussain@gmail.com so routeToNamedInboxes() processes all aliases in a single inbox scan.
            </p>
          </div>

          {(error || previewError) && (
            <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-xs text-[#991b1b]">
              {error || previewError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#e2e8f0] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#e2e8f0] bg-white px-4 py-2 text-xs font-medium text-[#475569] hover:bg-[#f8fafc]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(previewError)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b] disabled:opacity-50"
            >
              <Users className="h-3.5 w-3.5" />
              {saving ? 'Saving Pool...' : 'Save Account Pool'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
