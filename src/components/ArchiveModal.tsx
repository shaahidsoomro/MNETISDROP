import React from 'react';
import { X, Download, Archive } from 'lucide-react';
import { ArchivedRecord } from '../types/mentisdrop';
import { exportRecordsToCsv, formatShortDate } from '../lib/mentisdrop';

interface ArchiveModalProps {
  open: boolean;
  records: ArchivedRecord[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

export const ArchiveModal: React.FC<ArchiveModalProps> = ({
  open,
  records,
  loading,
  error,
  onClose,
}) => {
  if (!open) return null;

  const totalArchivedReceived = records.reduce((sum, r) => sum + (r.emailCount || 0), 0);
  const totalArchivedBlocked = records.reduce((sum, r) => sum + (r.trashedCount || 0), 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-lg border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div>
            <h2 id="archive-modal-title" className="text-base font-semibold text-[#0f172a]">
              Archive Sheet History ({records.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Expired aliases purged from Sheet1 after 7+ days are preserved here so historical audit totals remain intact.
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e8f0] bg-[#f8fafc] px-6 py-3 text-xs text-[#475569]">
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span>
              Archived Rows: <strong className="font-mono text-[#0f172a]">{records.length}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Historical Received:{' '}
              <strong className="font-mono text-[#0f172a]">{totalArchivedReceived}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Historical Blocked:{' '}
              <strong className="font-mono text-[#0f172a]">{totalArchivedBlocked}</strong>
            </span>
          </div>

          <button
            type="button"
            disabled={records.length === 0}
            onClick={() => exportRecordsToCsv(records, 'archive')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-[#f1f5f9] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export Archive CSV
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6">
          {loading ? (
            <div className="py-12 text-center text-xs text-[#64748b]">
              Loading archived records...
            </div>
          ) : error ? (
            <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] p-4 text-xs text-[#991b1b]">
              {error}
            </div>
          ) : records.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-6 py-12 text-center">
              <Archive className="h-6 w-6 text-[#64748b]" />
              <p className="mt-3 text-sm font-medium text-[#0f172a]">No archived records yet</p>
              <p className="mt-1 max-w-sm text-xs text-[#475569]">
                When Cleanup (7d+) runs, expired records older than 7 days move from Sheet1 into the Archive tab instead of being permanently erased.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border border-[#e2e8f0]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Name &amp; Notes</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Alias</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">BatchId</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold whitespace-nowrap">Emails</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold whitespace-nowrap">Trashed</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">ArchivedAt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2e8f0]">
                  {records.map((r, idx) => (
                    <tr key={`${r.batchId}-${r.alias}-${idx}`} className="hover:bg-[#f8fafc]">
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#0f172a]">{r.name}</div>
                        <div className="text-[11px] text-[#64748b]">
                          {r.labelName}
                          {r.notes ? ` · ${r.notes}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[#0f172a]">{r.alias}</td>
                      <td className="px-3.5 py-2.5 font-mono text-[#475569] tabular-nums">
                        {r.batchId}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-medium text-[#0f172a] tabular-nums">
                        {r.emailCount}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-[#475569] tabular-nums">
                        {r.trashedCount}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#475569] tabular-nums whitespace-nowrap">
                        {formatShortDate(r.archivedAt)}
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
  );
};
