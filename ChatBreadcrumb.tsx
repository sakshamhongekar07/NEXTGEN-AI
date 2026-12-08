import { memo, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Home,
  Pencil,
  Sparkles,
  UserCog,
  X,
} from 'lucide-react';
import type { Conversation, CustomPersona, ProjectItem, ToolId } from '../../shared/chatTypes.ts';
import {
  buildChatBreadcrumbTrail,
  resolveChatFolderProject,
} from '../../utils/chatBreadcrumb.ts';

interface ChatBreadcrumbProps {
  activeConversation: Conversation | null;
  projects: ProjectItem[];
  activeProjectId: string | null;
  activePersona?: CustomPersona | null;
  activeToolId: ToolId;
  activeToolLabel?: string;
  temporaryMode: boolean;
  messageCount: number;
  onNavigateWelcome: () => void;
  onResetToNewChat: () => void;
  onOpenTools: () => void;
  onOpenProjectsManager: () => void;
  onSelectProjectFolder: (projectId: string | null) => void;
  onRenameConversation: (newTitle: string) => Promise<void>;
  onJumpToTop?: () => void;
  onJumpToLatest?: () => void;
}

export const ChatBreadcrumb = memo(function ChatBreadcrumb({
  activeConversation,
  projects,
  activeProjectId,
  activePersona,
  activeToolId,
  activeToolLabel,
  temporaryMode,
  messageCount,
  onNavigateWelcome,
  onResetToNewChat,
  onOpenTools,
  onOpenProjectsManager,
  onSelectProjectFolder,
  onRenameConversation,
  onJumpToTop,
  onJumpToLatest,
}: ChatBreadcrumbProps) {
  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const folderMenuRef = useRef<HTMLDivElement | null>(null);

  const activeProject = resolveChatFolderProject(
    activeConversation,
    activeProjectId,
    projects
  );

  const { segments, messageCount: safeCount, isLongSession } =
    buildChatBreadcrumbTrail({
      activeConversation,
      activeProject,
      activePersona,
      activeToolId,
      activeToolLabel,
      temporaryMode,
      messageCount,
    });

  useEffect(() => {
    setRenaming(false);
    setFolderMenuOpen(false);
  }, [activeConversation?.id]);

  useEffect(() => {
    if (!folderMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        folderMenuRef.current &&
        !folderMenuRef.current.contains(e.target as Node)
      ) {
        setFolderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [folderMenuOpen]);

  const startRename = () => {
    if (!activeConversation) return;
    setTitleDraft(activeConversation.title);
    setRenaming(true);
  };

  const commitRename = async () => {
    if (!activeConversation) return;
    setRenaming(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== activeConversation.title) {
      await onRenameConversation(trimmed);
    }
  };

  const isTemp = Boolean(temporaryMode || activeConversation?.temporary);

  return (
    <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1">
      <nav
        aria-label="Chat breadcrumb"
        data-testid="chat-breadcrumb"
        className="flex items-center min-w-0 flex-1"
      >
        <ol className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 text-[11px] sm:text-[13px]">
          {segments.map((seg, index) => {
            const isFirst = index === 0;
            const liVisibilityClass =
              seg.kind === 'temporary' || seg.kind === 'folder'
                ? 'hidden sm:flex'
                : seg.kind === 'persona' || seg.kind === 'tool'
                  ? 'hidden md:flex'
                  : 'flex';

            return (
              <li
                key={seg.id}
                className={`${liVisibilityClass} items-center gap-1 sm:gap-1.5 min-w-0 ${
                  seg.isCurrent ? 'flex-1 overflow-hidden' : 'shrink-0'
                }`}
              >
                {!isFirst && (
                  <ChevronRight
                    className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--ng-text-soft)] shrink-0"
                    aria-hidden="true"
                  />
                )}

                {seg.kind === 'workspace' && (
                  <button
                    type="button"
                    onClick={onNavigateWelcome}
                    title="Go to Workspace Overview"
                    className="min-h-[36px] inline-flex items-center gap-1 text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Home className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--ng-text-soft)] hidden sm:inline" />
                    <span>{seg.label}</span>
                  </button>
                )}

                {seg.kind === 'chat-root' && (
                  <button
                    type="button"
                    onClick={onResetToNewChat}
                    title="Start a new AI Chat"
                    className="min-h-[36px] inline-flex items-center gap-1 text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>{seg.label}</span>
                  </button>
                )}

                {seg.kind === 'temporary' && (
                  <span
                    title="Temporary Chat is enabled — excluded from saved history and memory"
                    className="inline-flex items-center gap-1 font-medium text-[var(--ng-cyan)] whitespace-nowrap"
                  >
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                    <span>{seg.label}</span>
                  </span>
                )}

                {seg.kind === 'folder' && (
                  <div className="relative" ref={folderMenuRef}>
                    <button
                      type="button"
                      onClick={() => setFolderMenuOpen((o) => !o)}
                      aria-expanded={folderMenuOpen}
                      aria-label={`Folder: ${seg.label}. Click to switch folder`}
                      title={`Project folder: ${seg.label}`}
                      className="inline-flex items-center gap-1 text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:underline underline-offset-4 transition-colors cursor-pointer max-w-[140px]"
                    >
                      <FolderOpen
                        className="w-3.5 h-3.5 shrink-0"
                        style={seg.color ? { color: seg.color } : undefined}
                      />
                      <span className="truncate font-medium">{seg.label}</span>
                      <ChevronDown className="w-3 h-3 text-[var(--ng-text-soft)] shrink-0" />
                    </button>

                    {folderMenuOpen && (
                      <FolderMenuPopover
                        projects={projects}
                        activeProjectId={activeProject?.id ?? null}
                        onSelect={(pid) => {
                          setFolderMenuOpen(false);
                          onSelectProjectFolder(pid);
                        }}
                        onManage={() => {
                          setFolderMenuOpen(false);
                          onOpenProjectsManager();
                        }}
                      />
                    )}
                  </div>
                )}

                {seg.kind === 'persona' && (
                  <span
                    title={`Active Persona: ${seg.label}`}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--ng-border)] bg-[var(--ng-surface)] text-[11px] font-medium text-[var(--ng-text)] whitespace-nowrap max-w-[130px]"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color || 'var(--ng-cyan)' }}
                      aria-hidden="true"
                    />
                    <UserCog className="w-3 h-3 text-[var(--ng-text-soft)] shrink-0" />
                    <span className="truncate">{seg.label}</span>
                  </span>
                )}

                {seg.kind === 'tool' && (
                  <button
                    type="button"
                    onClick={onOpenTools}
                    title={`Active AI Tool: ${seg.label}`}
                    className="inline-flex items-center gap-1 text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3 h-3 text-[var(--ng-cyan)]" />
                    <span>{seg.label}</span>
                  </button>
                )}

                {seg.kind === 'conversation' && (
                  <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
                    {activeConversation && renaming ? (
                      <div className="flex items-center gap-1 flex-1 max-w-xs">
                        <input
                          type="text"
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitRename();
                            if (e.key === 'Escape') setRenaming(false);
                          }}
                          autoFocus
                          aria-label="Conversation title"
                          className="flex-1 min-w-0 min-h-[36px] px-2 py-0.5 rounded-lg border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] text-xs sm:text-sm text-[var(--ng-text)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void commitRename()}
                          aria-label="Save title"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ng-success)] hover:bg-[var(--ng-surface-2)] cursor-pointer shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenaming(false)}
                          aria-label="Cancel rename"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ng-text-muted)] hover:bg-[var(--ng-surface-2)] cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        {activeConversation ? (
                          <h1
                            aria-current="page"
                            title={seg.label}
                            className="font-display font-semibold text-xs sm:text-sm text-[var(--ng-text)] truncate"
                          >
                            {seg.label}
                          </h1>
                        ) : (
                          <span
                            aria-current="page"
                            className="font-display font-semibold text-xs sm:text-sm text-[var(--ng-text)] truncate"
                          >
                            {seg.label}
                          </span>
                        )}

                        {safeCount > 0 && (
                          <span
                            data-testid="message-count-badge"
                            title={`${safeCount} ${safeCount === 1 ? 'message' : 'messages'} in this chat`}
                            className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-[var(--ng-border)] bg-[var(--ng-surface)] text-[10px] sm:text-[11px] font-semibold text-[var(--ng-text-muted)] tabular-nums whitespace-nowrap shrink-0"
                          >
                            {safeCount}
                            <span className="hidden sm:inline ml-1">
                              {safeCount === 1 ? 'msg' : 'msgs'}
                            </span>
                          </span>
                        )}

                        {activeConversation?.forkedFromTitle && (
                          <span
                            title={`Branched from ${activeConversation.forkedFromTitle}`}
                            className="hidden lg:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[var(--ng-border)] bg-[var(--ng-surface)] text-[10px] text-[var(--ng-text-soft)] whitespace-nowrap shrink-0 max-w-[140px]"
                          >
                            <GitBranch className="w-2.5 h-2.5 text-[var(--ng-cyan)] shrink-0" />
                            <span className="truncate">
                              from {activeConversation.forkedFromTitle}
                            </span>
                          </span>
                        )}

                        {activeConversation && (
                          <button
                            type="button"
                            onClick={startRename}
                            aria-label="Rename conversation"
                            title="Rename conversation"
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Optional quick folder picker when no folder is assigned yet */}
      {!activeProject && !isTemp && (
        <div className="relative hidden md:block shrink-0" ref={folderMenuRef}>
          <button
            type="button"
            onClick={() => setFolderMenuOpen((o) => !o)}
            aria-expanded={folderMenuOpen}
            aria-label="Assign conversation folder"
            title="Assign to a Project folder"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-cyan)] hover:bg-[var(--ng-surface-2)] transition-colors cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>

          {folderMenuOpen && (
            <FolderMenuPopover
              projects={projects}
              activeProjectId={null}
              onSelect={(pid) => {
                setFolderMenuOpen(false);
                onSelectProjectFolder(pid);
              }}
              onManage={() => {
                setFolderMenuOpen(false);
                onOpenProjectsManager();
              }}
            />
          )}
        </div>
      )}

      {/* Long-session quick scroll controls on tablet/desktop */}
      {safeCount > 0 && isLongSession && onJumpToTop && onJumpToLatest && (
        <div className="hidden md:flex items-center gap-0.5 border-l border-[var(--ng-border)] pl-2 shrink-0 text-[var(--ng-text-soft)]">
          <button
            type="button"
            onClick={onJumpToTop}
            aria-label="Jump to start of conversation"
            title="Jump to start of conversation"
            className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md hover:bg-[var(--ng-surface-2)] hover:text-[var(--ng-text)] transition-colors cursor-pointer"
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onJumpToLatest}
            aria-label="Jump to latest message"
            title="Jump to latest message"
            className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md hover:bg-[var(--ng-surface-2)] hover:text-[var(--ng-text)] transition-colors cursor-pointer"
          >
            <ArrowDown className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
});

function FolderMenuPopover({
  projects,
  activeProjectId,
  onSelect,
  onManage,
}: {
  projects: ProjectItem[];
  activeProjectId: string | null;
  onSelect: (projectId: string | null) => void;
  onManage: () => void;
}) {
  return (
    <div
      role="menu"
      aria-label="Project folders"
      className="absolute left-0 mt-1.5 w-56 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] shadow-xl py-1.5 z-40"
    >
      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
        Folder / Project Scope
      </div>
      <button
        type="button"
        role="menuitem"
        onClick={() => onSelect(null)}
        className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between gap-2 hover:bg-[var(--ng-surface-2)] cursor-pointer ${
          activeProjectId === null
            ? 'text-[var(--ng-cyan)] font-semibold'
            : 'text-[var(--ng-text)]'
        }`}
      >
        <span className="truncate">No Folder (General Chat)</span>
        {activeProjectId === null && <Check className="w-3.5 h-3.5 shrink-0" />}
      </button>

      {projects.length > 0 && (
        <div className="max-h-48 overflow-y-auto ng-scrollbar border-t border-[var(--ng-border)] mt-1 pt-1">
          {projects.map((proj) => {
            const selected = activeProjectId === proj.id;
            return (
              <button
                key={proj.id}
                type="button"
                role="menuitem"
                onClick={() => onSelect(proj.id)}
                className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between gap-2 hover:bg-[var(--ng-surface-2)] cursor-pointer ${
                  selected
                    ? 'text-[var(--ng-cyan)] font-semibold'
                    : 'text-[var(--ng-text)]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Folder
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: proj.color || 'var(--ng-cyan)' }}
                  />
                  <span className="truncate">{proj.name}</span>
                </span>
                {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      <div className="border-t border-[var(--ng-border)] mt-1 pt-1">
        <button
          type="button"
          role="menuitem"
          onClick={onManage}
          className="w-full text-left px-3 py-1.5 text-xs font-medium text-[var(--ng-cyan)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
        >
          Manage Projects &amp; Folders...
        </button>
      </div>
    </div>
  );
}
