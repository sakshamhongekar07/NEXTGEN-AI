import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Code2,
  FileSearch,
  FileText,
  Image as ImageIcon,
  Languages,
  Lightbulb,
  Loader2,
  Lock,
  LogIn,
  PenTool,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  PageContainer,
  PageHeader,
  SectionCard,
} from '../components/common/WorkspaceUI.tsx';
import { AI_TOOLS } from '../config/models.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import {
  DEFAULT_GEMINI_MODEL,
  type AttachmentInput,
  type ToolId,
} from '../shared/chatTypes.ts';
import {
  GUEST_LIMIT_REACHED_TEXT,
  GUEST_LOCKED_LABEL,
  consumeGuestDailyMessage,
  formatGuestRemainingLabel,
  getRemainingGuestMessages,
  isGuestToolLocked,
  subscribeGuestUsage,
} from '../utils/guestMode.ts';
import { validateAttachmentMeta } from '../utils/validation.ts';

const TOOL_ICONS: Record<ToolId, React.ComponentType<{ className?: string }>> = {
  chat: Sparkles,
  writing: PenTool,
  coding: Code2,
  summarizer: FileText,
  translator: Languages,
  brainstorming: Lightbulb,
  research: Compass,
  'document-analysis': FileSearch,
  'image-understanding': ImageIcon,
};

export function ToolsPage() {
  const {
    selectedModelId,
    models,
    addAnalyzedFile,
    sendChatTurn,
    setSection,
    setActiveToolId,
    addToast,
  } = useApp();
  const { isGuest, openSignInModal } = useAuth();

  const [chosenToolId, setChosenToolId] = useState<ToolId>('writing');
  const [promptInput, setPromptInput] = useState('');
  const [optionValues, setOptionValues] = useState<Record<string, string>>({});
  const [attachments, setAttachments] = useState<AttachmentInput[]>([]);
  const [uploading, setUploading] = useState(false);
  const [running, setRunning] = useState(false);
  const [guestRemaining, setGuestRemaining] = useState<number>(() =>
    getRemainingGuestMessages()
  );
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setGuestRemaining(getRemainingGuestMessages());
    return subscribeGuestUsage(() => setGuestRemaining(getRemainingGuestMessages()));
  }, []);

  const activeTool = useMemo(
    () => AI_TOOLS.find((t) => t.id === chosenToolId) ?? AI_TOOLS[0],
    [chosenToolId]
  );

  const effectiveModelId = isGuest ? DEFAULT_GEMINI_MODEL : selectedModelId;
  const activeModel = models.find((m) => m.id === effectiveModelId);
  const activeToolLocked = isGuest && isGuestToolLocked(activeTool.id);
  const guestLimitReached = isGuest && guestRemaining <= 0;

  const handleSelectTool = (toolId: ToolId) => {
    setChosenToolId(toolId);
    setAttachments([]);
    const tool = AI_TOOLS.find((t) => t.id === toolId);
    if (tool?.options) {
      const defaults: Record<string, string> = {};
      for (const opt of tool.options) {
        defaults[opt.key] = opt.defaultValue;
      }
      setOptionValues(defaults);
    } else {
      setOptionValues({});
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    if (isGuest) {
      openSignInModal();
      return;
    }

    setUploading(true);
    try {
      for (const file of files) {
        const check = validateAttachmentMeta(file.name, file.type, file.size);
        if (!check.ok) {
          addToast('error', check.error || 'Unsupported file.');
          continue;
        }
        if (activeTool.requiresAttachment && check.kind !== activeTool.requiresAttachment) {
          addToast(
            'error',
            `${activeTool.name} expects a ${activeTool.requiresAttachment} file.`
          );
          continue;
        }
        const analyzed = await addAnalyzedFile(file);
        setAttachments((prev) => [...prev, analyzed]);
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRunTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (running || uploading) return;

    if (activeToolLocked) {
      openSignInModal();
      return;
    }

    if (isGuest && guestLimitReached) {
      addToast('info', GUEST_LIMIT_REACHED_TEXT);
      openSignInModal();
      return;
    }

    if (activeTool.requiresAttachment && attachments.length === 0) {
      addToast(
        'error',
        `Please attach a ${activeTool.requiresAttachment} file before running ${activeTool.name}.`
      );
      return;
    }

    if (!promptInput.trim() && attachments.length === 0) {
      addToast('error', 'Enter instructions or upload a file to run this tool.');
      return;
    }

    if (isGuest) {
      const quota = consumeGuestDailyMessage();
      setGuestRemaining(quota.remaining);
      if (!quota.allowed) {
        addToast('info', GUEST_LIMIT_REACHED_TEXT);
        return;
      }
    }

    setRunning(true);
    setActiveToolId(activeTool.id);
    setSection('chat');
    try {
      await sendChatTurn({
        prompt: promptInput.trim() || `Run ${activeTool.name} on the attached file(s).`,
        attachments,
        toolId: activeTool.id,
        toolOptions: optionValues,
        forceNewConversation: true,
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <PageContainer maxWidth="max-w-6xl">
      <PageHeader
        eyebrow="Workflows"
        title="AI Productivity Tools"
        description={`Purpose-built workflows wired directly to ${
          activeModel?.name || effectiveModelId
        } with streaming output${isGuest ? ' (default model in guest mode).' : ' and file support.'}`}
        icon={<Sparkles className="w-4 h-4" />}
      />

      {isGuest && (
        <div
          data-testid="tools-guest-banner"
          className="rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs sm:text-sm"
        >
          <span className="text-[var(--ng-text)]">
            {guestLimitReached
              ? GUEST_LIMIT_REACHED_TEXT
              : `Guest mode includes Writing, Summarize, Translate, and Brainstorm. ${formatGuestRemainingLabel(
                  guestRemaining
                )}`}
          </span>
          <button
            type="button"
            onClick={openSignInModal}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign in</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tool Selector List */}
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
          {AI_TOOLS.map((tool) => {
            const Icon = TOOL_ICONS[tool.id];
            const isSelected = tool.id === activeTool.id;
            const locked = isGuest && isGuestToolLocked(tool.id);

            return (
              <button
                key={tool.id}
                type="button"
                data-testid={`tool-item-${tool.id}`}
                title={locked ? GUEST_LOCKED_LABEL : tool.name}
                onClick={() => handleSelectTool(tool.id)}
                className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer flex items-start gap-3 ${
                  isSelected
                    ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)]'
                    : 'ng-card hover:bg-[var(--ng-surface-2)]'
                } ${locked ? 'opacity-85' : ''}`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-[var(--ng-accent)] text-[var(--ng-accent-fg)]'
                      : 'bg-[var(--ng-surface-2)] text-[var(--ng-cyan)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-bold text-sm text-[var(--ng-text)] truncate">
                      {tool.name}
                    </h2>
                    {locked && (
                      <span
                        data-testid={`tool-lock-${tool.id}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[11px] font-medium text-[var(--ng-text-soft)] shrink-0"
                      >
                        <Lock className="w-3 h-3" />
                        <span>{GUEST_LOCKED_LABEL}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--ng-text-muted)] mt-0.5 line-clamp-2">
                    {tool.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Tool Workspace */}
        <SectionCard className="lg:col-span-7" padding="p-5 sm:p-6">
          {activeToolLocked ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] flex items-center justify-center text-[var(--ng-cyan)] mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-display text-lg font-bold text-[var(--ng-text)]">
                  {activeTool.name} — {GUEST_LOCKED_LABEL}
                </h2>
                <p className="text-sm text-[var(--ng-text-muted)] leading-relaxed">
                  {activeTool.description}
                </p>
              </div>
              <button
                type="button"
                data-testid="tool-locked-sign-in-btn"
                onClick={openSignInModal}
                className="min-h-[44px] px-5 py-2 inline-flex items-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign in</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleRunTool} className="space-y-5">
              <div className="space-y-1 border-b border-[var(--ng-border)] pb-4">
                <h2 className="font-display text-xl font-bold text-[var(--ng-text)]">
                  {activeTool.name}
                </h2>
                <p className="text-sm text-[var(--ng-text-muted)]">{activeTool.description}</p>
              </div>

              {/* Tool Options */}
              {activeTool.options && activeTool.options.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeTool.options.map((opt) => (
                    <label key={opt.key} className="block space-y-1.5">
                      <span className="text-xs font-semibold text-[var(--ng-text-muted)]">
                        {opt.label}
                      </span>
                      <select
                        value={optionValues[opt.key] ?? opt.defaultValue}
                        onChange={(e) =>
                          setOptionValues((prev) => ({ ...prev, [opt.key]: e.target.value }))
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                      >
                        {opt.options?.map((choice) => (
                          <option key={choice} value={choice}>
                            {choice}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}

              {/* Quick-start presets */}
              {activeTool.presets.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-[var(--ng-text-soft)] uppercase tracking-wider">
                    Quick Examples
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {activeTool.presets.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setPromptInput(preset.prompt)}
                        className="px-3 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* File Attachment Zone (locked for guests) */}
              {activeTool.supportsAttachment && !isGuest && (
                <div className="space-y-2.5">
                  <input
                    ref={fileRef}
                    type="file"
                    accept={
                      activeTool.requiresAttachment === 'image'
                        ? '.png,.jpg,.jpeg,.webp'
                        : activeTool.requiresAttachment === 'document'
                          ? '.pdf,.txt,.md,.markdown'
                          : '.png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.markdown'
                    }
                    onChange={handleUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-dashed border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] flex items-center justify-center gap-2 text-sm font-medium text-[var(--ng-text)] transition-colors cursor-pointer"
                  >
                    {uploading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--ng-cyan)]" />
                    ) : (
                      <Upload className="w-4 h-4 text-[var(--ng-cyan)]" />
                    )}
                    <span>
                      {activeTool.requiresAttachment === 'image'
                        ? 'Upload PNG, JPG, JPEG, or WebP (<= 8 MB)'
                        : activeTool.requiresAttachment === 'document'
                          ? 'Upload PDF, TXT, or Markdown (<= 10 MB)'
                          : 'Attach Optional Document or Image'}
                    </span>
                  </button>

                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)]"
                        >
                          {att.kind === 'image' && att.previewUrl ? (
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="w-8 h-8 rounded object-cover"
                            />
                          ) : (
                            <FileText className="w-4 h-4 text-[var(--ng-cyan)]" />
                          )}
                          <span className="truncate max-w-[180px]">{att.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setAttachments((prev) => prev.filter((x) => x.id !== att.id))
                            }
                            aria-label={`Remove ${att.name}`}
                            className="text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Prompt Area */}
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[var(--ng-text-muted)]">
                  Instructions / Input
                </span>
                <textarea
                  rows={5}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder={activeTool.placeholder}
                  className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3.5 text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)] leading-relaxed"
                />
              </label>

              <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
                <span className="text-xs text-[var(--ng-text-soft)]">
                  Streams live in AI Chat using {activeModel?.name || effectiveModelId}
                </span>
                <button
                  type="submit"
                  disabled={running || uploading || guestLimitReached}
                  className="min-h-[42px] px-5 py-2 inline-flex items-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Run {activeTool.shortName}</span>
                </button>
              </div>
            </form>
          )}
        </SectionCard>
      </div>
    </PageContainer>
  );
}
