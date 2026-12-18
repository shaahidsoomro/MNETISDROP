import React, { useState } from 'react';
import { Copy, Download, Check } from 'lucide-react';
import codeGsRaw from '../../apps-script/Code.gs?raw';
import indexHtmlRaw from '../../apps-script/Index.html?raw';

type FileTab = 'Code.gs' | 'Index.html';

export const AppsScriptCodeView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<FileTab>('Code.gs');
  const [copied, setCopied] = useState(false);

  const currentContent = activeTab === 'Code.gs' ? codeGsRaw : indexHtmlRaw;
  const lineCount = currentContent.split('\n').length;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(currentContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const mime = activeTab === 'Code.gs' ? 'text/plain;charset=utf-8' : 'text/html;charset=utf-8';
    const blob = new Blob([currentContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeTab;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#e2e8f0] bg-white px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-[#0f172a]">
            Google Apps Script Source Deliverables
          </h2>
          <p className="mt-0.5 text-xs text-[#475569]">
            Production-ready Code.gs and Index.html ready to paste into your Google Sheet Apps Script editor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-0.5">
            {(['Code.gs', 'Index.html'] as FileTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`rounded px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab
                    ? 'bg-[#0f172a] text-white'
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#e2e8f0] bg-white px-3.5 py-2 text-xs font-medium text-[#0f172a] hover:bg-[#f8fafc] whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#166534]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : `Copy ${activeTab}`}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e293b] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Download {activeTab}
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] bg-[#f8fafc] px-5 py-2.5 text-xs text-[#475569]">
          <span className="font-mono font-medium text-[#0f172a]">{activeTab}</span>
          <span className="font-mono tabular-nums">{lineCount} lines</span>
        </div>
        <pre className="max-h-[640px] overflow-auto p-5 font-mono text-xs leading-relaxed text-[#0f172a]">
          <code>{currentContent}</code>
        </pre>
      </div>
    </div>
  );
};
