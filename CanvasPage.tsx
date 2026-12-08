import React, { useState } from 'react';
import {
  Check,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode2,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer.tsx';
import { NextgenEnergyOrb } from '../components/common/NextgenEnergyOrb.tsx';
import { EmptyStateCard } from '../components/common/WorkspaceUI.tsx';
import { useApp } from '../contexts/AppContext.tsx';

function downloadCanvasText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CanvasPage() {
  const {
    canvasDocs,
    activeCanvasId,
    setActiveCanvasId,
    createCanvasDoc,
    updateCanvasDoc,
    deleteCanvasDoc,
    runCanvasAssist,
    addToast,
  } = useApp();

  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [customPrompt, setCustomPrompt] = useState('');
  const [assisting, setAssisting] = useState(false);
  const [copied, setCopied] = useState(false);

  const activeDoc = canvasDocs.find((d) => d.id === activeCanvasId) ?? canvasDocs[0] ?? null;

  const handleCreateDoc = async () => {
    await createCanvasDoc({
      title: `Canvas Draft ${canvasDocs.length + 1}`,
      content: '# Untitled Draft\n\nStart writing Markdown, technical specs, or code snippets here...\n',
    });
  };

  const handleAssist = async (
    action: 'rewrite' | 'polish' | 'summarize' | 'expand' | 'clean' | 'custom',
    instruction?: string
  ) => {
    if (!activeDoc || assisting) return;
    if (!activeDoc.content.trim()) {
      addToast('info', 'Add some content to the Canvas before running AI edits.');
      return;
    }
    setAssisting(true);
    try {
      await runCanvasAssist(activeDoc.id, action, instruction);
      if (action === 'custom') setCustomPrompt('');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Canvas AI edit failed.');
    } finally {
      setAssisting(false);
    }
  };

  const handleCopy = async () => {
    if (!activeDoc) return;
    try {
      await navigator.clipboard.writeText(activeDoc.content);
      setCopied(true);
      addToast('success', 'Canvas content copied to clipboard.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      addToast('error', 'Clipboard copy failed.');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Top Bar */}
      <div className="px-4 sm:px-6 min-h-[56px] py-2 border-b border-[var(--ng-border)] bg-[var(--ng-glass)] backdrop-blur-md flex items-center justify-between gap-3 shrink-0 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileCode2 className="w-5 h-5 text-[var(--ng-cyan)] shrink-0" />
          <h1 className="font-display font-bold text-base text-[var(--ng-text)] truncate">
            Canvas Workspace
          </h1>

          {canvasDocs.length > 0 && (
            <select
              aria-label="Select Canvas document"
              value={activeDoc?.id ?? ''}
              onChange={(e) => setActiveCanvasId(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs text-[var(--ng-text)] max-w-[200px]"
            >
              {canvasDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void handleCreateDoc()}
            className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface-2)] p-0.5">
            {(
              [
                { id: 'edit', icon: PenLine, label: 'Edit' },
                { id: 'split', icon: Columns2, label: 'Split' },
                { id: 'preview', icon: Eye, label: 'Preview' },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    viewMode === mode.id
                      ? 'bg-[var(--ng-surface)] text-[var(--ng-text)] border border-[var(--ng-border-strong)] shadow-xs'
                      : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{mode.label}</span>
                </button>
              );
            })}
          </div>

          {activeDoc && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text)] cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[var(--ng-success)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCanvasText(
                    `${activeDoc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'canvas'}.md`,
                    activeDoc.content,
                    'text/markdown;charset=utf-8'
                  )
                }
                className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                <span>.md</span>
              </button>
              <button
                type="button"
                onClick={() => void deleteCanvasDoc(activeDoc.id)}
                aria-label="Delete active canvas document"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--ng-border)] text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {!activeDoc ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full">
            <EmptyStateCard
              icon={<FileCode2 className="w-6 h-6" />}
              title="Create or Open a Canvas Document"
              description='Edit long-form drafts, structured Markdown notes, or code snippets side by side with AI polish tools — or send any AI Chat reply directly here with "Open in Canvas".'
              action={
                <button
                  type="button"
                  onClick={() => void handleCreateDoc()}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold cursor-pointer inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create First Document</span>
                </button>
              }
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Document Title + AI Toolbar */}
          <div className="px-4 sm:px-6 py-2.5 border-b border-[var(--ng-border)] bg-[var(--ng-surface)] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shrink-0">
            <input
              type="text"
              value={activeDoc.title}
              onChange={(e) => void updateCanvasDoc(activeDoc.id, { title: e.target.value })}
              aria-label="Canvas document title"
              className="font-display font-bold text-sm sm:text-base bg-transparent text-[var(--ng-text)] focus:outline-none border-b border-transparent focus:border-[var(--ng-border-strong)] py-0.5 min-w-[200px]"
            />

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ng-cyan)] mr-1">
                {assisting ? (
                  <NextgenEnergyOrb size={20} label="Canvas AI processing" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                <span>AI Assist:</span>
              </span>
              {(['rewrite', 'polish', 'summarize', 'expand', 'clean'] as const).map((act) => (
                <button
                  key={act}
                  type="button"
                  disabled={assisting}
                  onClick={() => void handleAssist(act)}
                  className="px-2.5 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium capitalize text-[var(--ng-text)] cursor-pointer disabled:opacity-50"
                >
                  {act}
                </button>
              ))}
            </div>
          </div>

          {/* Custom AI Edit Instruction Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (customPrompt.trim()) {
                void handleAssist('custom', customPrompt.trim());
              }
            }}
            className="px-4 sm:px-6 py-2 border-b border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] flex items-center gap-2 shrink-0"
          >
            <Sparkles className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
            <input
              type="text"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="Ask AI to transform this Canvas (e.g., 'Turn into a TypeScript checklist' or 'Make tone executive')..."
              className="flex-1 bg-transparent text-xs sm:text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!customPrompt.trim() || assisting}
              className="px-3 py-1.5 rounded-lg bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              Apply
            </button>
          </form>

          {/* Split Editor & Live Preview */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--ng-border)] overflow-hidden">
            {(viewMode === 'edit' || viewMode === 'split') && (
              <div className={`flex flex-col min-h-0 ${viewMode === 'edit' ? 'lg:col-span-2' : ''}`}>
                <textarea
                  value={activeDoc.content}
                  onChange={(e) => void updateCanvasDoc(activeDoc.id, { content: e.target.value })}
                  aria-label="Canvas Markdown editor"
                  placeholder="Write Markdown, structured notes, or code..."
                  className="flex-1 w-full resize-none bg-[var(--ng-bg)] p-4 sm:p-6 font-mono text-xs sm:text-sm text-[var(--ng-text)] leading-relaxed focus:outline-none ng-scrollbar"
                />
              </div>
            )}

            {(viewMode === 'preview' || viewMode === 'split') && (
              <div
                className={`overflow-y-auto ng-scrollbar p-4 sm:p-6 bg-[var(--ng-surface)]/50 ${
                  viewMode === 'preview' ? 'lg:col-span-2' : ''
                }`}
              >
                <div className="max-w-3xl mx-auto">
                  <MarkdownRenderer content={activeDoc.content || '*Nothing to preview yet.*'} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
