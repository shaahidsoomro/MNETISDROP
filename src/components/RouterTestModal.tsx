import React, { useState } from 'react';
import { X, Send } from 'lucide-react';
import { AliasRecord } from '../types/mentisdrop';

interface RouterTestModalProps {
  open: boolean;
  records: AliasRecord[];
  onClose: () => void;
  onSimulate: (payload: {
    toAddress: string;
    from: string;
    subject: string;
    body: string;
  }) => void;
}

export const RouterTestModal: React.FC<RouterTestModalProps> = ({
  open,
  records,
  onClose,
  onSimulate,
}) => {
  const [toAddress, setToAddress] = useState(records[0]?.alias || '');
  const [from, setFrom] = useState('Notifications <alerts@partner-portal.pk>');
  const [subject, setSubject] = useState('Verification code for your registration');
  const [body, setBody] = useState(
    'Hello,\n\nYour confirmation reference is MNT-8821. This message verifies exact-dot matching in routeToNamedInboxes().'
  );

  if (!open) return null;

  const selectedRecord = records.find(
    (r) => r.alias.toLowerCase() === toAddress.trim().toLowerCase()
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!toAddress.trim()) return;
    onSimulate({ toAddress, from, subject, body });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="router-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div>
            <h2 id="router-modal-title" className="text-base font-semibold text-[#0f172a]">
              Test Inbox Router
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Simulate an incoming email to verify exact-dot matching and expiry rules.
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
            <label
              htmlFor="sim-to"
              className="mb-1.5 block text-xs font-medium text-[#0f172a]"
            >
              Recipient Alias (Exact Verbatim To: Address)
            </label>
            <select
              id="sim-to"
              value={toAddress}
              onChange={(e) => setToAddress(e.target.value)}
              className="w-full rounded-md border border-[#e2e8f0] bg-white px-3 py-2 font-mono text-xs text-[#0f172a] focus:outline-2 focus:outline-[#0f172a]"
            >
              {records.map((r) => (
                <option key={r.alias} value={r.alias}>
                  {r.alias} — {r.name} ({r.status})
                </option>
              ))}
            </select>
            {selectedRecord && (
              <p className="mt-1.5 text-xs text-[#475569]">
                Expected route:{' '}
                {selectedRecord.status === 'active'
                  ? `Apply ${selectedRecord.labelName}, archive out of Inbox, EmailCount + 1.`
                  : 'Alias is expired. Move message straight to Trash, TrashedCount + 1.'}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="sim-from"
              className="mb-1.5 block text-xs font-medium text-[#0f172a]"
            >
              From
            </label>
            <input
              id="sim-from"
              type="text"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-sm text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
            />
          </div>

          <div>
            <label
              htmlFor="sim-subject"
              className="mb-1.5 block text-xs font-medium text-[#0f172a]"
            >
              Subject
            </label>
            <input
              id="sim-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-sm text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
            />
          </div>

          <div>
            <label
              htmlFor="sim-body"
              className="mb-1.5 block text-xs font-medium text-[#0f172a]"
            >
              Message Body
            </label>
            <textarea
              id="sim-body"
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-sm text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
            />
          </div>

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
              disabled={!toAddress}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Simulate Delivery
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
