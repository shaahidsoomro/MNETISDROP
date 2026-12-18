import React, { useState } from 'react';
import {
  EXPIRY_HOURS,
  MAX_BATCH_SIZE,
  sanitizeLabelSegment,
  TTL_PRESETS,
} from '../lib/mentisdrop';

interface BatchCreatorPanelProps {
  dotPoolUsed: number;
  dotPoolTotal: number;
  accountCount: number;
  submitting: boolean;
  onCreateBatch: (
    namesInput: string,
    usePlusFallback: boolean,
    batchNotes: string,
    ttlHours: number
  ) => Promise<void>;
  expanded?: boolean;
}

const SAMPLE_5_NAMES = [
  'Usman Raza | Keynote Speaker',
  'Fatima Noor | Vendor Compliance',
  'Hamza Siddiqui | Press Accreditation',
  'Sanaullah Mir | Partner Desk',
  'Zainab Malik | Sponsor Lead',
].join('\n');

const SAMPLE_50_NAMES = Array.from({ length: 50 }, (_, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  return `Delegate ${num} | Cohort Batch`;
}).join('\n');

export const BatchCreatorPanel: React.FC<BatchCreatorPanelProps> = ({
  dotPoolUsed,
  dotPoolTotal,
  accountCount,
  submitting,
  onCreateBatch,
  expanded = false,
}) => {
  const [namesText, setNamesText] = useState('');
  const [batchNotes, setBatchNotes] = useState('');
  const [ttlHours, setTtlHours] = useState<number>(EXPIRY_HOURS);
  const [usePlusFallback, setUsePlusFallback] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const parsedNames = namesText
    .split(/\r?\n/)
    .map((line) => {
      const idx = line.indexOf('|');
      return sanitizeLabelSegment(idx !== -1 ? line.slice(0, idx) : line);
    })
    .filter(Boolean);
  const count = parsedNames.length;
  const remainingDots = Math.max(0, dotPoolTotal - dotPoolUsed);
  const overLimit = count > MAX_BATCH_SIZE;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (count === 0) {
      setLocalError('Enter at least one recipient name (one per line).');
      return;
    }
    if (overLimit) {
      setLocalError(`Maximum ${MAX_BATCH_SIZE} names allowed per batch.`);
      return;
    }
    try {
      await onCreateBatch(namesText, usePlusFallback, batchNotes, ttlHours);
      setNamesText('');
      setBatchNotes('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="rounded-lg border border-[#e2e8f0] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#0f172a]">
            Create Alias Batch
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#475569]">
            Paste up to 50 names (optionally <span className="font-mono">Name | Note</span>). Duplicate names auto-disambiguate nested Gmail labels.
          </p>
        </div>
        <div className="text-right text-xs text-[#475569] tabular-nums">
          <div className="font-mono font-medium text-[#0f172a]">
            {remainingDots} / {dotPoolTotal} free
          </div>
          <div className="text-[11px] text-[#64748b]">
            {accountCount} {accountCount === 1 ? 'Gmail account' : 'Gmail accounts'} in pool
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <label htmlFor="batch-names-input" className="text-xs font-medium text-[#0f172a]">
            Recipient Names
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setNamesText(SAMPLE_5_NAMES);
                setLocalError(null);
              }}
              className="text-xs font-medium text-[#475569] underline-offset-2 hover:text-[#0f172a] hover:underline"
            >
              Fill 5 Sample
            </button>
            <button
              type="button"
              onClick={() => {
                setNamesText(SAMPLE_50_NAMES);
                setLocalError(null);
              }}
              className="text-xs font-medium text-[#475569] underline-offset-2 hover:text-[#0f172a] hover:underline"
            >
              Fill 50 Batch
            </button>
            <span
              className={`font-mono text-xs tabular-nums ${
                overLimit ? 'font-semibold text-[#991b1b]' : 'text-[#475569]'
              }`}
            >
              {count} / {MAX_BATCH_SIZE}
            </span>
          </div>
        </div>

        <textarea
          id="batch-names-input"
          value={namesText}
          onChange={(e) => {
            setNamesText(e.target.value);
            if (localError) setLocalError(null);
          }}
          placeholder={'Shahid Hussain | VIP Delegate\nZahid Hussain | Vendor RFQ\nAli Khan'}
          rows={expanded ? 12 : 8}
          className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3.5 py-2.5 text-sm leading-relaxed text-[#0f172a] placeholder:text-[#94a3b8] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
        />

        <div className="mt-3.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-[#0f172a]">Active Window (TTL Preset)</span>
            <span className="font-mono text-[11px] text-[#64748b] tabular-nums">
              {TTL_PRESETS.find((p) => p.hours === ttlHours)?.description || `${ttlHours}h`}
            </span>
          </div>
          <div
            className="grid grid-cols-4 gap-1.5 rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-1"
            role="group"
            aria-label="Active window TTL preset"
          >
            {TTL_PRESETS.map((preset) => (
              <button
                key={preset.hours}
                type="button"
                onClick={() => setTtlHours(preset.hours)}
                className={`rounded py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  ttlHours === preset.hours
                    ? 'bg-[#0f172a] text-white'
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3.5">
          <label
            htmlFor="batch-notes-input"
            className="mb-1.5 block text-xs font-medium text-[#0f172a]"
          >
            Default Batch Note (Mail-Merge &amp; CSV Column)
          </label>
          <input
            id="batch-notes-input"
            type="text"
            value={batchNotes}
            onChange={(e) => setBatchNotes(e.target.value)}
            placeholder="e.g. Q4 Vendor Onboarding"
            className="w-full rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs text-[#0f172a] placeholder:text-[#94a3b8] focus:bg-white focus:outline-2 focus:outline-[#0f172a]"
          />
        </div>

        <label className="mt-4 flex items-start gap-2.5 text-xs leading-relaxed text-[#475569]">
          <input
            type="checkbox"
            checked={usePlusFallback}
            onChange={(e) => setUsePlusFallback(e.target.checked)}
            className="mt-0.5 rounded border-[#cbd5e1]"
          />
          <span>
            Enable plus-addressing fallback (
            <span className="font-mono text-[#0f172a]">sh.hussain+name@gmail.com</span>) if all dot
            combinations in the account pool are currently occupied.
          </span>
        </label>

        {localError && (
          <div className="mt-3 rounded-md border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-xs text-[#991b1b]">
            {localError}
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-3">
          <span className="text-xs text-[#64748b]">
            Creates nested <span className="font-mono">MentisDrop/&lt;Name&gt;</span> labels
          </span>
          <button
            type="submit"
            disabled={submitting || count === 0 || overLimit}
            className="rounded-md bg-[#0f172a] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1e293b] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {submitting
              ? 'Generating Batch...'
              : `Generate ${count > 0 ? count : ''} Alias${count === 1 ? '' : 'es'}`}
          </button>
        </div>
      </form>
    </div>
  );
};
