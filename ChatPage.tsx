import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CloudUpload,
  Code2,
  Columns2,
  Download,
  Eye,
  FileCode2,
  FileText,
  FolderOpen,
  Languages,
  Lock,
  LogIn,
  Maximize2,
  MoreHorizontal,
  PenLine,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { AI_TOOLS } from '../config/models.ts';
import { ChatBreadcrumb } from '../components/chat/ChatBreadcrumb.tsx';
import { ChatComposer } from '../components/chat/ChatComposer.tsx';
import { MessageList } from '../components/chat/MessageList.tsx';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer.tsx';
import { NextgenLogo } from '../components/common/NextgenLogo.tsx';
import { MessageListSkeleton } from '../components/common/WorkspaceUI.tsx';
import { useChatMessages, useWorkspace } from '../contexts/AppContext.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { GUEST_BANNER_TEXT, GUEST_LOCKED_LABEL } from '../utils/guestMode.ts';
import { getPinnedMessagesSummary } from '../utils/workspaceExpansionLogic.ts';

const EMPTY_STATE_CARDS = [
  {
    id: 'card-write',
    category: 'Write',
    icon: PenLine,
    title: 'Draft a clear message or essay',
    prompt:
      'Help me write a concise, persuasive message about ',
  },
  {
    id: 'card-summarize',
    category: 'Summarize',
    icon: FileText,
    title: 'Distill notes into key takeaways',
    prompt:
      'Summarize the key points, decisions, and next steps from the text below:\n\n',
  },
  {
    id: 'card-translate',
    category: 'Translate',
    icon: Languages,
    title: 'Translate with natural tone',
    prompt:
      'Translate the following into natural, idiomatic English while preserving the original tone:\n\n',
  },
  {
    id: 'card-code',
    category: 'Code',
    icon: Code2,
    title: 'Debug or build clean code',
    prompt:
      'Review this code for bugs, edge cases, and cleaner structure:\n\n```\n\n```',
  },
] as const;

const ROTATING_TAGLINES = [
  'Ask anything, draft faster, or analyze documents with your active model.',
  'Thoughtful answers, structured writing, and code assistance in one workspace.',
];

function getTimeGreeting(name?: string | null): string {
  const hour = new Date().getHours();
  let base = 'Working late tonight?';
  if (hour >= 5 && hour < 12) base = 'Good morning';
  else if (hour >= 12 && hour < 17) base = 'Good afternoon';
  else if (hour >= 17 && hour < 21) base = 'Good evening';

  const clean =
    name &&
    !name.includes('@') &&
    name.toLowerCase() !== 'member' &&
    !/^\d+$/.test(name)
      ? name.trim()
      : null;

  if (clean) {
    const first = clean.split(/\s+/)[0];
    return base.endsWith('?') ? `${first}, working late tonight?` : `${base}, ${first}`;
  }
  return base;
}

const PinnedMessagesPopover = memo(function PinnedMessagesPopover({
  scrollContainerRef,
}: {
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { activeMessages } = useChatMessages();
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);
  const pinned = useMemo(() => getPinnedMessagesSummary(activeMessages), [activeMessages]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  if (pinned.length === 0) return null;

  const jumpToMessage = (messageId: string) => {
    setOpen(false);
    const root = scrollContainerRef.current ?? document;
    const target = root.querySelector(`[data-message-id="${messageId}"]`);
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="relative" ref={popRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="Jump to pinned messages in this thread"
        className="min-h-[34px] px-2.5 py-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[var(--ng-cyan)]/50 bg-[var(--ng-cyan-soft)] text-xs font-semibold text-[var(--ng-cyan)] transition-colors cursor-pointer whitespace-nowrap tabular-nums"
      >
        <Pin className="w-3.5 h-3.5" />
        <span>Pinned ({pinned.length})</span>
      </button>
      {open && (
        <div
          className="absolute right-0 mt-1.5 w-72 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] p-2 z-40 space-y-1"
          style={{ boxShadow: 'var(--ng-shadow-lg)' }}
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--ng-text-soft)] border-b border-[var(--ng-border)]">
            Pinned Messages Index
          </div>
          <div className="max-h-60 overflow-y-auto ng-scrollbar space-y-1 pt-1">
            {pinned.map((item) => (
              <button
                key={item.messageId}
                type="button"
                onClick={() => jumpToMessage(item.messageId)}
                className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--ng-surface-2)] text-xs transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[var(--ng-cyan)] uppercase">
                  <span>{item.role === 'user' ? 'You' : 'Assistant'}</span>
                  <span className="tabular-nums">#{item.index}</span>
                </div>
                <p className="text-[var(--ng-text)] line-clamp-2 mt-0.5">{item.excerpt}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

const SplitCanvasPane = memo(function SplitCanvasPane() {
  const {
    canvasDocs,
    activeCanvasId,
    setActiveCanvasId,
    createCanvasDoc,
    updateCanvasDoc,
    runCanvasAssist,
    setSplitCanvasOpen,
    setSection,
    addToast,
  } = useWorkspace();
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [assisting, setAssisting] = useState(false);

  const activeDoc =
    canvasDocs.find((d) => d.id === activeCanvasId) ?? canvasDocs[0] ?? null;

  const handleAssist = async (action: 'polish' | 'expand') => {
    if (!activeDoc || !activeDoc.content.trim() || assisting) return;
    setAssisting(true);
    try {
      await runCanvasAssist(activeDoc.id, action);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Canvas assist failed.');
    } finally {
      setAssisting(false);
    }
  };

  return (
    <aside
      aria-label="Split Canvas co-editor"
      className="hidden lg:flex flex-col border-l border-[var(--ng-border)] bg-[var(--ng-bg-elevated)]/90 min-h-0 overflow-hidden"
    >
      <div className="px-3 py-2 border-b border-[var(--ng-border)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FileCode2 className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
          <select
            aria-label="Active Canvas document"
            value={activeDoc?.id ?? ''}
            onChange={(e) => setActiveCanvasId(e.target.value || null)}
            className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-[var(--ng-text)] focus:outline-none cursor-pointer truncate"
          >
            {canvasDocs.length === 0 ? (
              <option value="">No Canvas Doc</option>
            ) : (
              canvasDocs.map((d) => (
                <option key={d.id} value={d.id} className="bg-[var(--ng-surface)]">
                  {d.title}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              void createCanvasDoc({
                title: `Split Note ${canvasDocs.length + 1}`,
                content: '# Notes\n\n',
              })
            }
            title="New Canvas Document"
            aria-label="New Canvas Document"
            className="p-1.5 rounded-lg text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSection('canvas')}
            title="Open Full Canvas Workspace"
            aria-label="Open Full Canvas Workspace"
            className="p-1.5 rounded-lg text-[var(--ng-text-muted)] hover:text-[var(--ng-cyan)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSplitCanvasOpen(false)}
            title="Close Split Canvas"
            aria-label="Close Split Canvas"
            className="p-1.5 rounded-lg text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>



      {activeDoc ? (
        <>
          <div className="px-3 py-1.5 border-b border-[var(--ng-border)]/70 flex items-center justify-between gap-2 bg-[var(--ng-surface)]/50 shrink-0">
            <div className="inline-flex items-center rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer ${
                  viewMode === 'edit'
                    ? 'bg-[var(--ng-surface-2)] text-[var(--ng-text)]'
                    : 'text-[var(--ng-text-muted)]'
                }`}
              >
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer ${
                  viewMode === 'preview'
                    ? 'bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)]'
                    : 'text-[var(--ng-text-muted)]'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Preview</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={assisting || !activeDoc.content.trim()}
                onClick={() => void handleAssist('polish')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ng-border)] text-[11px] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer disabled:opacity-45"
              >
                <Wand2 className="w-3 h-3 text-[var(--ng-cyan)]" />
                <span>{assisting ? 'Working...' : 'Polish'}</span>
              </button>
              <button
                type="button"
                disabled={assisting || !activeDoc.content.trim()}
                onClick={() => void handleAssist('expand')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ng-border)] text-[11px] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer disabled:opacity-45"
              >
                <Sparkles className="w-3 h-3 text-[var(--ng-cyan)]" />
                <span>Expand</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto ng-scrollbar p-3">
            {viewMode === 'edit' ? (
              <textarea
                value={activeDoc.content}
                onChange={(e) =>
                  void updateCanvasDoc(activeDoc.id, { content: e.target.value })
                }
                aria-label="Split Canvas content"
                placeholder="Write Markdown, specs, or ```html prototypes..."
                className="w-full h-full min-h-[360px] resize-none bg-transparent text-xs sm:text-sm font-mono text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none leading-relaxed"
              />
            ) : (
              <MarkdownRenderer content={activeDoc.content} />
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <p className="text-xs text-[var(--ng-text-muted)]">
            No Canvas document yet. Create one to co-edit beside your conversation.
          </p>
          <button
            type="button"
            onClick={() =>
              void createCanvasDoc({
                title: 'Workspace Scratchpad',
                content: '# Workspace Notes\n\n',
              })
            }
            className="px-3 py-1.5 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer"
          >
            Create Document
          </button>
        </div>
      )}
    </aside>
  );
});

export function ChatPage() {
  const {
    activeConversation,
    activeMessageCount,
    loadingMessages,
    activeToolId,
    projects,
    activeProjectId,
    setActiveProjectId,
    activePersona,
    splitCanvasOpen,
    setSplitCanvasOpen,
    temporaryMode,
    pendingMemorySuggestion,
    acceptMemorySuggestion,
    dismissMemorySuggestion,
    setComposerDraft,
    startNewConversation,
    renameConversation,
    assignConversationProject,
    deleteConversation,
    exportConversation,
    importConversationsFromFile,
    setSection,
    guestMigrationCount,
    guestMigrationDismissed,
    dismissGuestMigration,
    removeGuestChats,
    migrateGuestChatsToAccount,
    addToast,
  } = useWorkspace();
  const { user, gateUser, isGuest, openSignInModal } = useAuth();
  const { activeMessages } = useChatMessages();

  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);
  const messageScrollRef = useRef<HTMLDivElement | null>(null);

  const activeMatchesCount = useMemo(() => {
    if (!chatSearchQuery.trim()) return 0;
    const q = chatSearchQuery.trim().toLowerCase();
    return activeMessages.filter(
      (m) =>
        (m.content && m.content.toLowerCase().includes(q)) ||
        (m.attachments && m.attachments.some((a) => a.name.toLowerCase().includes(q)))
    ).length;
  }, [activeMessages, chatSearchQuery]);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [actionsMenuOpen]);

  const effectiveToolId = activeConversation?.toolId ?? activeToolId;
  const activeToolLabel = AI_TOOLS.find((t) => t.id === effectiveToolId)?.shortName;

  const rawDisplayName = user?.displayName || gateUser?.displayName;
  const displayName =
    rawDisplayName &&
    !rawDisplayName.includes('@') &&
    rawDisplayName.toLowerCase() !== 'member' &&
    !/^\d+$/.test(rawDisplayName)
      ? rawDisplayName.trim()
      : null;
  const greeting = useMemo(() => getTimeGreeting(displayName), [displayName]);
  const tagline = useMemo(
    () => ROTATING_TAGLINES[new Date().getMinutes() % ROTATING_TAGLINES.length],
    []
  );

  const handleFillComposerFromCard = useCallback(
    (prompt: string) => {
      setComposerDraft(prompt);
      window.requestAnimationFrame(() => {
        const inputEl = document.querySelector<HTMLTextAreaElement>(
          '[data-testid="chat-composer-input"]'
        );
        if (inputEl) {
          inputEl.focus();
          const len = prompt.length;
          inputEl.setSelectionRange(len, len);
        }
      });
    },
    [setComposerDraft]
  );

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await importConversationsFromFile(file);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to import conversation.');
    }
  };

  const handleSelectProjectFolder = useCallback(
    (projectId: string | null) => {
      if (activeConversation) {
        void assignConversationProject(activeConversation.id, projectId);
      } else {
        setActiveProjectId(projectId);
      }
    },
    [activeConversation, assignConversationProject, setActiveProjectId]
  );

  const handleJumpToTop = useCallback(() => {
    messageScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleJumpToLatest = useCallback(() => {
    const el = messageScrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, []);

  const handleNavigateWelcome = useCallback(() => setSection('welcome'), [setSection]);
  const handleResetToNewChat = useCallback(
    () => startNewConversation('chat'),
    [startNewConversation]
  );
  const handleOpenTools = useCallback(() => setSection('tools'), [setSection]);
  const handleOpenProjectsManager = useCallback(() => setSection('documents'), [setSection]);
  const handleRenameConversation = useCallback(
    async (newTitle: string) => {
      if (activeConversation) {
        await renameConversation(activeConversation.id, newTitle);
      }
    },
    [activeConversation, renameConversation]
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.md,.markdown"
        className="hidden"
        onChange={handleImportFile}
      />

      {/* Conversation Breadcrumb & Grouped "..." Actions Menu */}
      <div className="px-3 sm:px-5 min-h-[44px] py-1 border-b border-[var(--ng-border)] bg-[var(--ng-bg-elevated)]/80 backdrop-blur-sm flex items-center justify-between gap-2 shrink-0 z-10">
        <ChatBreadcrumb
          activeConversation={activeConversation}
          projects={projects}
          activeProjectId={activeProjectId}
          activePersona={activePersona}
          activeToolId={effectiveToolId}
          activeToolLabel={activeToolLabel}
          temporaryMode={temporaryMode}
          messageCount={activeMessageCount}
          onNavigateWelcome={handleNavigateWelcome}
          onResetToNewChat={handleResetToNewChat}
          onOpenTools={handleOpenTools}
          onOpenProjectsManager={handleOpenProjectsManager}
          onSelectProjectFolder={handleSelectProjectFolder}
          onRenameConversation={handleRenameConversation}
          onJumpToTop={handleJumpToTop}
          onJumpToLatest={handleJumpToLatest}
        />

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setChatSearchOpen((v) => !v);
              if (chatSearchOpen) setChatSearchQuery('');
            }}
            aria-label="Search conversation"
            title="Search messages in this conversation"
            data-testid="toggle-chat-search-btn"
            className={`min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer ng-press ${
              chatSearchOpen
                ? 'border-[var(--ng-cyan)] bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)]'
                : 'border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          <PinnedMessagesPopover scrollContainerRef={messageScrollRef} />

          <div className="relative" ref={actionsMenuRef}>
            <button
              type="button"
              onClick={() => setActionsMenuOpen((prev) => !prev)}
              aria-label="Conversation actions"
              aria-expanded={actionsMenuOpen}
              title="Import, Download Chat, Split Canvas, or Delete"
              data-testid="chat-actions-menu-btn"
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] transition-colors cursor-pointer ng-press"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {actionsMenuOpen && (
              <div
                role="menu"
                aria-label="Conversation actions menu"
                data-testid="chat-actions-menu"
                className="ng-popover-enter absolute right-0 mt-1.5 w-60 rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] p-1.5 z-40 space-y-0.5"
                style={{ boxShadow: 'var(--ng-shadow-lg)' }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    setSplitCanvasOpen(!splitCanvasOpen);
                  }}
                  className="hidden lg:flex w-full min-h-[40px] items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-2">
                    <Columns2 className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
                    <span>{splitCanvasOpen ? 'Close Split Canvas' : 'Split Canvas'}</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-import-chat-btn"
                  title={isGuest ? GUEST_LOCKED_LABEL : 'Import Chat (.json / .md)'}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    if (isGuest) {
                      openSignInModal();
                      return;
                    }
                    importInputRef.current?.click();
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Upload className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
                    <span>Import Chat (.json / .md)</span>
                  </span>
                  {isGuest && <Lock className="w-3.5 h-3.5 text-[var(--ng-text-soft)] shrink-0" />}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-download-json-btn"
                  title={isGuest ? GUEST_LOCKED_LABEL : 'Download Chat (JSON)'}
                  disabled={!isGuest && (!activeConversation || activeMessageCount === 0)}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    if (isGuest) {
                      openSignInModal();
                      return;
                    }
                    if (activeConversation) {
                      void exportConversation(activeConversation.id, 'json');
                    }
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
                    <span>Download Chat (JSON)</span>
                  </span>
                  {isGuest && <Lock className="w-3.5 h-3.5 text-[var(--ng-text-soft)] shrink-0" />}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-download-md-btn"
                  title={isGuest ? GUEST_LOCKED_LABEL : 'Download Chat (Markdown)'}
                  disabled={!isGuest && (!activeConversation || activeMessageCount === 0)}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    if (isGuest) {
                      openSignInModal();
                      return;
                    }
                    if (activeConversation) {
                      void exportConversation(activeConversation.id, 'markdown');
                    }
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-[var(--ng-text-muted)] shrink-0" />
                    <span>Download Chat (Markdown)</span>
                  </span>
                  {isGuest && <Lock className="w-3.5 h-3.5 text-[var(--ng-text-soft)] shrink-0" />}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  title={isGuest ? GUEST_LOCKED_LABEL : 'Docs & Projects'}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    setSection('documents');
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <FolderOpen className="w-4 h-4 text-[var(--ng-text-muted)] shrink-0" />
                    <span>Docs &amp; Projects</span>
                  </span>
                  {isGuest && <Lock className="w-3.5 h-3.5 text-[var(--ng-text-soft)] shrink-0" />}
                </button>

                {activeConversation && (
                  <>
                    <div className="border-t border-[var(--ng-border)] my-1" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        void deleteConversation(activeConversation.id);
                      }}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--ng-danger)] hover:bg-[var(--ng-danger-soft)] cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>Delete Conversation</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* In-Chat Search Bar (100% Client-Side) */}
      {chatSearchOpen && (
        <div
          data-testid="in-chat-search-bar"
          className="px-3 sm:px-5 py-2 border-b border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] flex items-center gap-2 text-xs shrink-0 ng-popover-enter"
        >
          <Search className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
          <input
            type="text"
            autoFocus
            value={chatSearchQuery}
            onChange={(e) => setChatSearchQuery(e.target.value)}
            placeholder="Search in conversation..."
            data-testid="in-chat-search-input"
            className="flex-1 bg-transparent border-none text-xs sm:text-sm text-[var(--ng-text)] placeholder-[var(--ng-text-soft)] focus:outline-none"
          />
          {chatSearchQuery && (
            <span
              data-testid="chat-search-match-count"
              className="text-[11px] font-semibold text-[var(--ng-text-soft)] tabular-nums shrink-0"
            >
              {activeMatchesCount === 0
                ? 'No matches'
                : `${activeMatchesCount} match${activeMatchesCount === 1 ? '' : 'es'}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setChatSearchQuery('');
              setChatSearchOpen(false);
            }}
            aria-label="Close search"
            data-testid="close-chat-search-btn"
            className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--ng-surface-hover)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Guest Mode Unsaved Banner & Temporary Chat Indicator */}
      {isGuest && (
        <div
          data-testid="guest-mode-banner"
          className="px-3 sm:px-5 py-2 border-b border-[var(--ng-border)] bg-[var(--ng-accent-soft)] flex items-center justify-between gap-2.5 flex-wrap shrink-0"
        >
          <div className="flex items-center gap-2 text-xs text-[var(--ng-text)] min-w-0">
            <span className="truncate sm:whitespace-normal">{GUEST_BANNER_TEXT}</span>
            {temporaryMode && (
              <span className="px-2 py-0.5 rounded-md border border-[var(--ng-cyan)]/50 bg-[var(--ng-cyan-soft)] text-[11px] font-semibold text-[var(--ng-cyan)] shrink-0">
                Temporary Chat
              </span>
            )}
          </div>
          <button
            type="button"
            data-testid="guest-banner-sign-in-btn"
            onClick={openSignInModal}
            className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign in</span>
          </button>
        </div>
      )}

      {!isGuest && temporaryMode && (
        <div
          data-testid="temp-chat-banner"
          className="px-3 sm:px-5 py-1.5 border-b border-[var(--ng-border)] bg-[var(--ng-cyan-soft)] flex items-center justify-between gap-2 text-xs text-[var(--ng-cyan)] shrink-0"
        >
          <span className="font-medium">Temporary Chat — this thread is not saved to History.</span>
        </div>
      )}

      {/* Memory Suggestion Banner */}
      {pendingMemorySuggestion && (
        <div className="px-4 py-2 border-b border-[var(--ng-border)] bg-[var(--ng-accent-soft)] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-2 text-xs text-[var(--ng-text)] min-w-0">
            <Brain className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
            <span className="truncate">
              Save preference to Memory? &ldquo;{pendingMemorySuggestion.content}&rdquo;
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void acceptMemorySuggestion()}
              className="px-2.5 py-1 rounded-lg bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Save Memory
            </button>
            <button
              type="button"
              onClick={dismissMemorySuggestion}
              className="px-2.5 py-1 rounded-lg border border-[var(--ng-border)] text-xs text-[var(--ng-text-muted)] cursor-pointer whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Optional Guest-to-Cloud Migration Banner */}
      {user && guestMigrationCount > 0 && !guestMigrationDismissed && (
        <div className="px-4 py-2.5 border-b border-[var(--ng-border)] bg-[var(--ng-accent-soft)] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--ng-text)]">
            <CloudUpload className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
            <span>
              You have {guestMigrationCount} local guest conversation
              {guestMigrationCount === 1 ? '' : 's'}. Sync them to your Google account?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void migrateGuestChatsToAccount()}
              className="px-3 py-1.5 rounded-lg bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
            >
              Sync Guest Chats
            </button>
            <button
              type="button"
              onClick={() => void removeGuestChats()}
              title="Remove local guest conversations"
              className="px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] hover:bg-[var(--ng-surface-hover)] text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] cursor-pointer flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
            <button
              type="button"
              onClick={dismissGuestMigration}
              aria-label="Dismiss guest sync banner"
              title="Dismiss"
              className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-lg hover:bg-[var(--ng-surface-hover)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div
        className={`flex-1 min-h-0 grid overflow-hidden ${
          splitCanvasOpen
            ? 'grid-cols-1 lg:grid-cols-[minmax(0,1.18fr)_minmax(340px,0.82fr)]'
            : 'grid-cols-1'
        }`}
      >
        <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
          {/* Message Viewport or Personalized Greeting Home */}
          {loadingMessages ? (
            <MessageListSkeleton label="Loading conversation history..." />
          ) : activeMessageCount === 0 ? (
            <div className="flex-1 overflow-y-auto ng-scrollbar px-3 sm:px-4 py-4 sm:py-6 flex flex-col items-center ng-thread-enter">
              <div className="max-w-[720px] w-full space-y-4 sm:space-y-6 my-auto">
                {/* Hero Brand Focal Anchor */}
                <div className="text-center space-y-2 sm:space-y-3">
                  <div className="relative inline-flex items-center justify-center p-2 rounded-3xl ng-emblem-enter">
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(236, 72, 153, 0.22) 0%, rgba(124, 58, 237, 0.16) 45%, transparent 74%)',
                        filter: 'blur(10px)',
                      }}
                    />
                    <NextgenLogo
                      size={52}
                      showWordmark={false}
                      intensity="idle"
                    />
                  </div>

                  <div className="space-y-1">
                    <h2
                      className="font-display text-xl sm:text-3xl font-bold text-[var(--ng-text)] mx-auto"
                      style={{ textWrap: 'balance' }}
                    >
                      {greeting}
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--ng-text-muted)] max-w-md mx-auto leading-relaxed">
                      {tagline}
                    </p>
                  </div>
                </div>

                {/* 4 Clean Suggestion Cards (Fill input on tap) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                  {EMPTY_STATE_CARDS.map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        data-testid={card.id}
                        onClick={() => handleFillComposerFromCard(card.prompt)}
                        className="ng-press text-left min-h-[58px] p-3 sm:p-4 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] hover:border-[var(--ng-border-strong)] group cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ng-cyan)]">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{card.category}</span>
                          </span>
                          <ArrowRight className="w-4 h-4 text-[var(--ng-text-soft)] group-hover:text-[var(--ng-text)] group-hover:translate-x-0.5 transition-all shrink-0" />
                        </div>
                        <div className="font-display font-semibold text-sm text-[var(--ng-text)] mt-1">
                          {card.title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <MessageList
              scrollContainerRef={messageScrollRef}
              searchQuery={chatSearchOpen ? chatSearchQuery : undefined}
            />
          )}

          <ChatComposer />
        </div>

        {splitCanvasOpen && <SplitCanvasPane />}
      </div>
    </div>
  );
}
