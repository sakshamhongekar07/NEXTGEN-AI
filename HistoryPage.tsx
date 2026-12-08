import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  Download,
  FileText,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  EmptyStateCard,
  InlineBanner,
  PageContainer,
  PageHeader,
} from '../components/common/WorkspaceUI.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { searchConversationsLocally } from '../utils/aiLogic.ts';

export function HistoryPage() {
  const {
    conversations,
    messagesByConv,
    openConversation,
    renameConversation,
    togglePinConversation,
    deleteConversation,
    clearAllConversations,
    exportConversation,
    exportAllConversations,
    importConversationsFromFile,
    startNewConversation,
    guestMigrationCount,
    guestMigrationDismissed,
    dismissGuestMigration,
    removeGuestChats,
    migrateGuestChatsToAccount,
    addToast,
  } = useApp();
  const { user, isGuest } = useAuth();

  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const list = searchConversationsLocally(conversations, messagesByConv, search);
    return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [conversations, messagesByConv, search]);

  const getMatchingMessageExcerpt = (convId: string) => {
    if (!search.trim()) return null;
    const q = search.trim().toLowerCase();
    const msgs = messagesByConv[convId];
    if (!msgs) return null;
    const match = msgs.find((m) => m.content && m.content.toLowerCase().includes(q));
    if (!match) return null;
    const idx = match.content.toLowerCase().indexOf(q);
    const start = Math.max(0, idx - 30);
    const end = Math.min(match.content.length, idx + q.length + 50);
    return (start > 0 ? '...' : '') + match.content.slice(start, end).trim() + (end < match.content.length ? '...' : '');
  };

  const handleSaveRename = async (id: string) => {
    setEditingId(null);
    if (titleDraft.trim()) {
      await renameConversation(id, titleDraft);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await importConversationsFromFile(file);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to import conversation.');
    }
  };

  return (
    <PageContainer maxWidth="max-w-5xl">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.md,.markdown"
        className="hidden"
        onChange={handleImport}
      />

      <PageHeader
        eyebrow="Conversations"
        title="Chat History"
        description={
          isGuest
            ? 'Guest conversations are not saved. Sign in to keep your history.'
            : user
              ? 'Synced privately to your Google account via Cloud Firestore. Export or import JSON/Markdown anytime.'
              : 'Stored locally on this browser for your signed-in session. Continue with Google to sync via Cloud Firestore.'
        }
        icon={<MessageSquare className="w-4 h-4" />}
        actions={
          <>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4 text-[var(--ng-cyan)]" />
              <span>Import (.json / .md)</span>
            </button>

            {conversations.length > 0 && (
              <button
                type="button"
                onClick={() => void exportAllConversations()}
                className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-[var(--ng-cyan)]" />
                <span>Export All JSON</span>
              </button>
            )}

            {conversations.length > 0 &&
              (confirmClearAll ? (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] px-3 py-1.5">
                  <span className="text-xs font-medium text-[var(--ng-text)]">Delete all?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearAll(false);
                      void clearAllConversations();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--ng-danger)] text-white text-xs font-semibold cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-2 py-1 text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-danger-soft)] hover:text-[var(--ng-danger)] text-xs font-medium text-[var(--ng-text-muted)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Clear History</span>
                </button>
              ))}
          </>
        }
      />

      {user && guestMigrationCount > 0 && !guestMigrationDismissed && (
        <InlineBanner
          tone="info"
          message={
            <span className="flex items-center gap-2 text-[var(--ng-text)]">
              <CloudUpload className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
              <span>
                {guestMigrationCount} guest conversation
                {guestMigrationCount === 1 ? '' : 's'} found on this device.
              </span>
            </span>
          }
          action={
            <>
              <button
                type="button"
                onClick={() => void migrateGuestChatsToAccount()}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
              >
                Sync to Account
              </button>
              <button
                type="button"
                onClick={() => void removeGuestChats()}
                title="Remove local guest conversations"
                className="px-3 py-1.5 rounded-xl border border-[var(--ng-border)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] cursor-pointer flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
              <button
                type="button"
                onClick={dismissGuestMigration}
                aria-label="Dismiss guest sync reminder"
                title="Dismiss"
                className="p-1.5 rounded-xl hover:bg-[var(--ng-surface-2)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          }
        />
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-[var(--ng-text-soft)] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search saved conversations by title, content, or model..."
          className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={<MessageSquare className="w-5 h-5" />}
          title={conversations.length === 0 ? 'No conversations yet' : 'No matching conversations'}
          description={
            conversations.length === 0
              ? 'Start chatting or import an exported JSON/Markdown file to build your workspace history.'
              : 'Try a different keyword, model name, or clear your search filter.'
          }
          action={
            <div className="flex items-center justify-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => startNewConversation('chat')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer"
              >
                Start New Conversation
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] cursor-pointer"
              >
                Import Conversation
              </button>
            </div>
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((conv) => (
            <div
              key={conv.id}
              className="rounded-2xl ng-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
                <div className="min-w-0 flex-1 space-y-1">
                  {editingId === conv.id ? (
                    <div className="flex items-center gap-1.5 max-w-md">
                      <input
                        type="text"
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveRename(conv.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        className="flex-1 px-2.5 py-1 rounded-lg border border-[var(--ng-border-strong)] bg-[var(--ng-bg)] text-sm text-[var(--ng-text)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveRename(conv.id)}
                        aria-label="Confirm rename"
                        className="p-1.5 rounded-lg text-[var(--ng-success)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="p-1.5 rounded-lg text-[var(--ng-text-muted)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void openConversation(conv.id)}
                      className="text-left block w-full cursor-pointer group"
                    >
                      <div className="flex items-center gap-2">
                        {conv.pinned && <Pin className="w-3.5 h-3.5 text-[var(--ng-cyan)] shrink-0" />}
                        <h2 className="font-display font-bold text-base text-[var(--ng-text)] group-hover:text-[var(--ng-cyan)] transition-colors truncate">
                          {conv.title}
                        </h2>
                      </div>
                      {conv.lastMessagePreview && (
                        <p className="text-xs text-[var(--ng-text-muted)] truncate mt-0.5">
                          {conv.lastMessagePreview}
                        </p>
                      )}
                    </button>
                  )}

                  <div className="flex items-center gap-2 text-[11px] text-[var(--ng-text-soft)] flex-wrap pt-1 tabular-nums">
                    <span className="font-mono">{conv.modelId}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{conv.messageCount} messages</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{new Date(conv.updatedAt).toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => void openConversation(conv.id)}
                    className="min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--ng-surface-2)] hover:bg-[var(--ng-accent)] hover:text-[var(--ng-accent-fg)] text-xs font-semibold text-[var(--ng-text)] transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePinConversation(conv.id)}
                    aria-label={conv.pinned ? 'Unpin conversation' : 'Pin conversation'}
                    title={conv.pinned ? 'Unpin' : 'Pin'}
                    className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-xl border border-[var(--ng-border)] text-[var(--ng-text-muted)] hover:text-[var(--ng-cyan)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                  >
                    {conv.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportConversation(conv.id, 'json')}
                    aria-label={`Export ${conv.title} as JSON`}
                    title="Export JSON"
                    className="min-h-[44px] sm:min-h-[38px] px-3 sm:px-2.5 flex items-center gap-1 rounded-xl border border-[var(--ng-border)] text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportConversation(conv.id, 'markdown')}
                    aria-label={`Export ${conv.title} as Markdown`}
                    title="Export Markdown"
                    className="min-h-[44px] sm:min-h-[38px] px-3 sm:px-2.5 flex items-center gap-1 rounded-xl border border-[var(--ng-border)] text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>MD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(conv.id);
                      setTitleDraft(conv.title);
                    }}
                    aria-label="Rename conversation"
                    className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-xl border border-[var(--ng-border)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteConversation(conv.id)}
                    aria-label="Delete conversation"
                    className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-xl border border-[var(--ng-border)] text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] hover:bg-[var(--ng-danger-soft)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
    </PageContainer>
  );
}
