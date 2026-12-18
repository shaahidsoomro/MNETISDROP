import React, { useState } from 'react';
import { X, Link2 } from 'lucide-react';
import { AppsScriptConfig } from '../types/mentisdrop';

interface AppsScriptSyncModalProps {
  open: boolean;
  config: AppsScriptConfig;
  onClose: () => void;
  onSave: (nextConfig: AppsScriptConfig) => void;
}

export const AppsScriptSyncModal: React.FC<AppsScriptSyncModalProps> = ({
  open,
  config,
  onClose,
  onSave,
}) => {
  const [webAppUrl, setWebAppUrl] = useState(config.webAppUrl);
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [enabled, setEnabled] = useState(config.enabled);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      enabled: enabled && Boolean(webAppUrl.trim()),
      webAppUrl: webAppUrl.trim(),
      apiKey: apiKey.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div>
            <h2 id="sync-modal-title" className="text-base font-semibold text-[#0f172a]">
              Google Apps Script Connection
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Optional bridge to your live Google Sheet and Gmail Apps Script deployment.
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
              onChange={(e) => setEnabled(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong className="block text-[#0f172a]">Use Live Apps Script Endpoint</strong>
              When unchecked, MentisDrop runs in Local Workspace mode using browser storage.
            </span>
          </label>

          <div>
            <label
              htmlFor="gas-url"
              className="mb-1.5 block text-xs font-medium text-[#0f172a]"
            >
              Apps Script Web App URL
            </label>
            <input
              id="gas-url"
              type="url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={webAppUrl}
              onChange={(e) => setWebAppUrl(e.target.value)}
              className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-xs text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
            />
          </div>

          <div>
            <label
              htmlFor="gas-key"
              className="mb-1.5 block text-xs font-medium text-[#0f172a]"
            >
              Optional Shared API Key (MENTISDROP_API_KEY)
            </label>
            <input
              id="gas-key"
              type="password"
              placeholder="Leave blank if not configured in Script Properties"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-xs text-[#0f172a] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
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
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b]"
            >
              <Link2 className="h-3.5 w-3.5" />
              Save Connection
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
