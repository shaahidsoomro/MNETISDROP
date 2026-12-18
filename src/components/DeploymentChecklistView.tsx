import React, { useState } from 'react';
import { Copy, Check, Download } from 'lucide-react';
import deploymentMdRaw from '../../apps-script/DEPLOYMENT.md?raw';
import { SHEET_HEADERS } from '../lib/mentisdrop';

interface ChecklistStep {
  id: string;
  phase: string;
  title: string;
  instructions: string[];
}

const CHECKLIST_STEPS: ChecklistStep[] = [
  {
    id: 'step-sheet',
    phase: '01. Google Sheet Setup',
    title: 'Create MentisDrop Database Spreadsheet',
      instructions: [
      'Sign in to Google Drive as sh.hussain@gmail.com and create a new Google Spreadsheet named MentisDrop Database.',
      'Confirm the first tab is named Sheet1 (case-sensitive).',
      'Paste the 10 column headers into Row 1 (A1:J1) and freeze Row 1: Name, Alias, LabelName, BatchId, Status, CreatedAt, ExpiresAt, EmailCount, TrashedCount, Notes.',
    ],
  },
  {
    id: 'step-script',
    phase: '02. Apps Script Files',
    title: 'Paste Code.gs and Index.html',
    instructions: [
      'From the Google Sheet, open Extensions -> Apps Script and rename the project to MentisDrop Backend.',
      'Replace Code.gs with the full Code.gs file from the Apps Script tab.',
      'Add an HTML file named Index (saved as Index.html) and paste the full Index.html file.',
      'Select setupSheet from the editor function dropdown, click Run, and grant Google Sheets + Gmail permissions.',
    ],
  },
  {
    id: 'step-webapp',
    phase: '03. Web App Deployment',
    title: 'Publish Standalone Apps Script Web App',
    instructions: [
      'Click Deploy -> New deployment -> Select type: Web app.',
      'Set Execute as: Me (sh.hussain@gmail.com) and Who has access: Only myself (or Anyone if connecting mentisdrop.mentisera.pk with the Operator Passcode Gate enabled).',
      'Click Deploy and copy the generated /exec Web app URL.',
    ],
  },
  {
    id: 'step-trigger',
    phase: '04. Time-Driven Trigger',
    title: 'Schedule 5-Minute Inbox Routing',
    instructions: [
      'Open Triggers (clock icon) in Apps Script and click + Add Trigger.',
      'Choose function routeToNamedInboxes, Deployment: Head, Event source: Time-driven, Type: Minutes timer, Interval: Every 5 minutes.',
      'Optionally add a daily trigger at 3:00 AM for cleanupExpiredRecords (or run installTriggers() once in the editor).',
    ],
  },
  {
    id: 'step-firebase',
    phase: '05. Archive, Pool, Alerts & Gate',
    title: 'Archive Audit Tab, Pool Scaling & Webhook Retries',
    instructions: [
      'cleanupExpiredRecords() moves 7+ day expired rows to an auto-created Archive sheet tab instead of deleting cumulative received and blocked counts.',
      'To scale past 256 dot combinations, add extra @gmail.com accounts in Base Accounts Pool and set Gmail auto-forwarding to sh.hussain@gmail.com.',
      'Configure Slack or Telegram Webhook Alerts to push real-time notifications (including detected OTPs) and audit or retry failed deliveries.',
      'In Apps Script Project Settings -> Script Properties, set MENTISDROP_OPERATOR_PASSCODE and optional MENTISDROP_API_KEY for mentisdrop.mentisera.pk.',
    ],
  },
];

const CHECKLIST_STORAGE_KEY = 'mentisdrop_deploy_checks_v1';

export const DeploymentChecklistView: React.FC = () => {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [copiedHeaders, setCopiedHeaders] = useState(false);

  const toggleStep = (id: string) => {
    const next = { ...checked, [id]: !checked[id] };
    setChecked(next);
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
  };

  const completedCount = CHECKLIST_STEPS.filter((s) => checked[s.id]).length;

  const copySheetHeaders = async () => {
    await navigator.clipboard.writeText(SHEET_HEADERS.join('\t'));
    setCopiedHeaders(true);
    setTimeout(() => setCopiedHeaders(false), 2000);
  };

  const downloadChecklist = () => {
    const blob = new Blob([deploymentMdRaw], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'DEPLOYMENT.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#e2e8f0] bg-white px-6 py-5">
        <div>
          <h2 className="text-base font-semibold text-[#0f172a]">
            100% Google Stack Deployment Checklist
          </h2>
          <p className="mt-1 text-xs text-[#475569]">
            Zero external cost deployment for sh.hussain@gmail.com using Google Sheets, GmailApp, and Apps Script.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-xs text-[#475569] tabular-nums">
            {completedCount} / {CHECKLIST_STEPS.length} steps verified
          </span>
          <button
            type="button"
            onClick={copySheetHeaders}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3.5 py-2 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
          >
            {copiedHeaders ? (
              <Check className="h-3.5 w-3.5 text-[#166534]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedHeaders ? 'Copied Row 1 Headers' : 'Copy Sheet1 Headers'}
          </button>
          <button
            type="button"
            onClick={downloadChecklist}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e293b] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Download DEPLOYMENT.md
          </button>
        </div>
      </div>

      {/* Exact Sheet1 Schema Reference */}
      <div className="overflow-x-auto rounded-lg border border-[#e2e8f0] bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#0f172a]">
            Sheet1 Row 1 Schema (Columns A to J)
          </h3>
          <span className="text-xs text-[#64748b]">Tab-separated for direct paste into A1</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10">
          {SHEET_HEADERS.map((col, idx) => (
            <div
              key={col}
              className="rounded border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-2 text-center"
            >
              <div className="font-mono text-[10px] text-[#64748b]">
                {String.fromCharCode(65 + idx)}1
              </div>
              <div className="mt-0.5 truncate font-mono text-xs font-medium text-[#0f172a]">
                {col}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Step Cards */}
      <div className="space-y-4">
        {CHECKLIST_STEPS.map((step) => {
          const isDone = Boolean(checked[step.id]);
          return (
            <div
              key={step.id}
              className="rounded-lg border border-[#e2e8f0] bg-white p-5 transition-colors"
            >
              <label className="flex cursor-pointer items-start gap-3.5">
                <input
                  type="checkbox"
                  checked={isDone}
                  onChange={() => toggleStep(step.id)}
                  className="mt-1 h-4 w-4 rounded border-[#cbd5e1]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                    <span className="font-medium text-[#0f172a]">{step.phase}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        isDone
                          ? 'bg-[#dcfce7] text-[#166534]'
                          : 'bg-[#f1f5f9] text-[#475569]'
                      }`}
                    >
                      {isDone ? 'completed' : 'pending'}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-[#0f172a]">
                    {step.title}
                  </h3>
                  <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[#475569]">
                    {step.instructions.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ol>
                </div>
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
};
