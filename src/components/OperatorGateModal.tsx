import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { LocalGateState } from '../lib/mentisdrop';

interface OperatorGateScreenProps {
  mode: 'local' | 'remote';
  onUnlock: (passcode: string) => Promise<void>;
  onSwitchToLocal?: () => void;
}

export const OperatorGateScreen: React.FC<OperatorGateScreenProps> = ({
  mode,
  onUnlock,
  onSwitchToLocal,
}) => {
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onUnlock(passcode);
      setPasscode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid operator passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] text-[#0f172a]">
      <header className="border-b border-[#e2e8f0] bg-white px-6 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <span className="text-lg font-bold tracking-tight text-[#0f172a]">MentisDrop</span>
          <span className="text-xs text-[#475569]">MENTISERA Operator Access</span>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-[#e2e8f0] bg-white p-7">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-[#0f172a]" />
            <h1 className="text-base font-semibold text-[#0f172a]">
              Operator Authentication Required
            </h1>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            {mode === 'remote'
              ? 'Enter the MENTISDROP_OPERATOR_PASSCODE configured in your Apps Script Project Properties.'
              : 'Enter your local workspace operator passcode to unlock MentisDrop.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="gate-passcode"
                className="mb-1.5 block text-xs font-medium text-[#0f172a]"
              >
                Operator Passcode
              </label>
              <input
                id="gate-passcode"
                type="password"
                required
                autoFocus
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-sm text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
              />
            </div>

            {error && (
              <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-xs text-[#991b1b]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !passcode}
              className="w-full rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b] disabled:opacity-50"
            >
              {submitting ? 'Verifying...' : 'Unlock Console'}
            </button>

            {mode === 'remote' && onSwitchToLocal && (
              <button
                type="button"
                onClick={onSwitchToLocal}
                className="w-full rounded-md border border-[#e2e8f0] bg-white px-4 py-2 text-xs font-medium text-[#475569] hover:bg-[#f8fafc]"
              >
                Return to Local Workspace
              </button>
            )}
          </form>
        </div>
      </main>

      <footer className="border-t border-[#e2e8f0] bg-white py-5 text-center text-xs text-[#475569]">
        www.mentisera.pk | hello@mentisera.pk
      </footer>
    </div>
  );
};

interface OperatorGateModalProps {
  open: boolean;
  gateState: LocalGateState;
  onClose: () => void;
  onSave: (next: LocalGateState) => void;
  onLockNow: () => void;
}

export const OperatorGateModal: React.FC<OperatorGateModalProps> = ({
  open,
  gateState,
  onClose,
  onSave,
  onLockNow,
}) => {
  const [enabled, setEnabled] = useState(gateState.enabled);
  const [passcode, setPasscode] = useState(gateState.passcode);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (enabled && passcode.trim().length < 4) {
      setError('Passcode must be at least 4 characters.');
      return;
    }
    onSave({
      enabled,
      passcode: passcode.trim(),
      unlocked: true,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gate-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div>
            <h2 id="gate-modal-title" className="text-base font-semibold text-[#0f172a]">
              Operator Access Lock
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Require a passcode when opening the MentisDrop console.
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
          <label className="flex items-start gap-2.5 rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3 text-xs text-[#475569]">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => {
                setEnabled(e.target.checked);
                setError(null);
              }}
              className="mt-0.5"
            />
            <span>
              <strong className="block text-[#0f172a]">Enable Passcode Gate</strong>
              For Live Apps Script deployments, set MENTISDROP_OPERATOR_PASSCODE in Script Properties.
            </span>
          </label>

          {enabled && (
            <div>
              <label htmlFor="local-passcode" className="mb-1.5 block text-xs font-medium text-[#0f172a]">
                Local Console Passcode
              </label>
              <input
                id="local-passcode"
                type="password"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  setError(null);
                }}
                placeholder="Minimum 4 characters"
                className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-sm text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
              />
            </div>
          )}

          {error && (
            <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-xs text-[#991b1b]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-2.5 border-t border-[#e2e8f0] pt-4">
            {gateState.enabled ? (
              <button
                type="button"
                onClick={() => {
                  onLockNow();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3.5 py-2 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc]"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock Now
              </button>
            ) : (
              <span />
            )}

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
                className="rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b]"
              >
                Save Gate Settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
