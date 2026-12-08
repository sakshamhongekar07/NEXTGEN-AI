import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Cpu,
  Download,
  FileCode2,
  FileText,
  FolderKanban,
  FolderOpen,
  Gamepad2,
  GraduationCap,
  History,
  MapPin,
  MessageSquare,
  MessageSquarePlus,
  MessagesSquare,
  Palette,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { AI_TOOLS, THEMES } from '../../config/models.ts';
import { useChatMessages, useWorkspace } from '../../contexts/AppContext.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';

interface CommandItem {
  id: string;
  group:
    | 'Quick Actions'
    | 'Conversations'
    | 'Loaded Messages'
    | 'Personas'
    | '/Slash Prompts'
    | 'Study Decks'
    | 'AI Models'
    | 'AI Tools'
    | 'Canvas Documents'
    | 'Projects'
    | 'Themes'
    | 'Conversation IO'
    | 'Navigation';
  label: string;
  subtitle?: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  onRun: () => void;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)] rounded px-0.5">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function CommandPalette() {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    importConversationsFromFile,
    addToast,
  } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await importConversationsFromFile(file);
      setCommandPaletteOpen(false);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to import conversation.');
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.md,.markdown"
        className="hidden"
        onChange={handleImportChange}
      />
      {commandPaletteOpen && <CommandPaletteDialog fileInputRef={fileInputRef} />}
    </>
  );
}

function CommandPaletteDialog({
  fileInputRef,
}: {
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const {
    setCommandPaletteOpen,
    setSection,
    enterWorkspace,
    startNewConversation,
    setModelPickerOpen,
    verifyModels,
    activeConversation,
    exportConversation,
    conversations,
    openConversation,
    models,
    requestUseModel,
    canvasDocs,
    setActiveCanvasId,
    projects,
    setActiveProjectId,
    setActiveToolId,
    recentSearches,
    recordRecentSearch,
    clearRecentSearches,
    personas,
    setActivePersonaId,
    promptSnippets,
    incrementSnippetUsage,
    setComposerDraft,
    studyDecks,
    setActiveStudyDeckId,
    openSettingsTab,
    addToast,
  } = useWorkspace();
  const { messagesByConv } = useChatMessages();
  const { setTheme } = useTheme();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setQuery('');
    setSelectedIndex(0);
    setTimeout(() => inputRef.current?.focus(), 10);
  }, []);

  const commands = useMemo<CommandItem[]>(() => {
    const closeAndRun = (fn: () => void) => () => {
      if (query.trim().length >= 2) {
        recordRecentSearch(query.trim());
      }
      setCommandPaletteOpen(false);
      fn();
    };

    const items: CommandItem[] = [
      {
        id: 'new-chat',
        group: 'Quick Actions',
        label: 'New Conversation',
        subtitle: 'Start a fresh multi-model chat session',
        shortcut: 'Ctrl/Cmd+N',
        icon: MessageSquarePlus,
        onRun: closeAndRun(() => startNewConversation('chat')),
      },
      {
        id: 'open-model-picker',
        group: 'Quick Actions',
        label: 'Switch AI Model',
        subtitle: 'Open the unified Gemini & OpenRouter model selector',
        shortcut: 'Alt+M',
        icon: Cpu,
        onRun: closeAndRun(() => {
          enterWorkspace('chat');
          setModelPickerOpen(true);
        }),
      },
      {
        id: 'verify-models',
        group: 'Quick Actions',
        label: 'Verify Free & Accessible Models',
        subtitle: 'Probe free Gemini and OpenRouter models via live API',
        icon: ShieldCheck,
        onRun: closeAndRun(() => void verifyModels()),
      },
      {
        id: 'import-chat',
        group: 'Conversation IO',
        label: 'Import Conversation (.json / .md)',
        subtitle: 'Upload a saved NEXTGEN JSON or Markdown conversation to resume',
        icon: Upload,
        onRun: () => {
          fileInputRef.current?.click();
        },
      },
    ];

    if (activeConversation) {
      items.push(
        {
          id: 'export-json',
          group: 'Conversation IO',
          label: `Export "${activeConversation.title}" as JSON`,
          subtitle: 'Download structured JSON with full message history and model tags',
          icon: Download,
          onRun: closeAndRun(() => void exportConversation(activeConversation.id, 'json')),
        },
        {
          id: 'export-md',
          group: 'Conversation IO',
          label: `Export "${activeConversation.title}" as Markdown`,
          subtitle: 'Download readable Markdown transcript (.md)',
          icon: FileText,
          onRun: closeAndRun(() => void exportConversation(activeConversation.id, 'markdown')),
        }
      );
    }

    // Navigation
    items.push(
      {
        id: 'nav-chat',
        group: 'Navigation',
        label: 'Go to AI Chat',
        icon: MessagesSquare,
        onRun: closeAndRun(() => enterWorkspace('chat')),
      },
      {
        id: 'nav-model-arena',
        group: 'Navigation',
        label: 'Go to Model Arena',
        subtitle: 'Compare two AI models side-by-side with Blind Mode & voting',
        icon: Scale,
        onRun: closeAndRun(() => enterWorkspace('model-arena')),
      },
      {
        id: 'nav-study-decks',
        group: 'Navigation',
        label: 'Go to Study Decks & Flashcards',
        subtitle: 'Offline Flip Cards, Quiz Mode, and AI deck generation',
        icon: GraduationCap,
        onRun: closeAndRun(() => enterWorkspace('study-decks')),
      },
      {
        id: 'nav-canvas',
        group: 'Navigation',
        label: 'Go to Canvas Workspace',
        subtitle: 'Split Markdown editor, live preview, and AI rewrite tools',
        icon: FileCode2,
        onRun: closeAndRun(() => enterWorkspace('canvas')),
      },
      {
        id: 'nav-studio',
        group: 'Navigation',
        label: 'Go to Creative & Voice Studio',
        subtitle: 'Image Lab, Lyria Music, Omni Video, Audio Transcribe & Live Voice',
        icon: Wand2,
        onRun: closeAndRun(() => enterWorkspace('studio')),
      },
      {
        id: 'nav-maps',
        group: 'Navigation',
        label: 'Go to Maps Explorer',
        subtitle: 'Interactive Google Map, Places search, and Maps Grounding',
        icon: MapPin,
        onRun: closeAndRun(() => enterWorkspace('maps')),
      },
      {
        id: 'nav-arena-3d',
        group: 'Navigation',
        label: 'Go to NEXTGEN Neon Velocity 3D',
        subtitle: 'Three.js cyberpunk hovercraft runner arcade game',
        icon: Gamepad2,
        onRun: closeAndRun(() => enterWorkspace('arena-3d')),
      },
      {
        id: 'nav-models',
        group: 'Navigation',
        label: 'Go to AI Models',
        icon: Cpu,
        onRun: closeAndRun(() => enterWorkspace('models')),
      },
      {
        id: 'nav-tools',
        group: 'Navigation',
        label: 'Go to AI Tools',
        icon: Sparkles,
        onRun: closeAndRun(() => enterWorkspace('tools')),
      },
      {
        id: 'nav-history',
        group: 'Navigation',
        label: 'Go to Chat History',
        icon: History,
        onRun: closeAndRun(() => enterWorkspace('history')),
      },
      {
        id: 'nav-documents',
        group: 'Navigation',
        label: 'Go to Docs & Projects',
        icon: FolderOpen,
        onRun: closeAndRun(() => enterWorkspace('documents')),
      },
      {
        id: 'nav-personas-settings',
        group: 'Navigation',
        label: 'Manage Personas & /Slash Prompts',
        icon: Sparkles,
        onRun: closeAndRun(() => openSettingsTab('personas')),
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        label: 'Go to Settings',
        icon: Settings,
        onRun: closeAndRun(() => enterWorkspace('settings')),
      },
      {
        id: 'nav-help',
        group: 'Navigation',
        label: 'Go to How to Use & Shortcuts',
        icon: BookOpen,
        onRun: closeAndRun(() => setSection('how-to-use')),
      }
    );

    // 8 AI Tools
    for (const tool of AI_TOOLS) {
      items.push({
        id: `tool-${tool.id}`,
        group: 'AI Tools',
        label: tool.name,
        subtitle: tool.description,
        icon: Sparkles,
        onRun: closeAndRun(() => {
          setActiveToolId(tool.id);
          enterWorkspace('tools');
        }),
      });
    }

    // Conversations
    for (const conv of conversations) {
      items.push({
        id: `conv-${conv.id}`,
        group: 'Conversations',
        label: conv.title,
        subtitle: `${conv.modelId} · ${conv.messageCount} messages${conv.lastMessagePreview ? ` · ${conv.lastMessagePreview}` : ''}`,
        icon: MessagesSquare,
        onRun: closeAndRun(() => void openConversation(conv.id)),
      });
    }

    // Loaded Message Snippets (indexed for fast keyword lookup)
    for (const conv of conversations) {
      const msgs = messagesByConv[conv.id] ?? [];
      for (const msg of msgs) {
        if (!msg.content || msg.content.length < 4) continue;
        items.push({
          id: `msg-${msg.id}`,
          group: 'Loaded Messages',
          label: `${msg.role === 'user' ? 'You' : 'AI'} in "${conv.title}"`,
          subtitle: msg.content.slice(0, 140),
          icon: MessageSquare,
          onRun: closeAndRun(() => void openConversation(conv.id)),
        });
      }
    }

    // Models
    for (const m of models.slice(0, 45)) {
      items.push({
        id: `model-${m.provider}-${m.id}`,
        group: 'AI Models',
        label: m.name,
        subtitle: `${m.provider === 'gemini' ? 'Google Gemini' : 'OpenRouter'} · ${m.id} · ${m.pricingLabel}`,
        icon: Cpu,
        onRun: closeAndRun(() => requestUseModel(m, { navigateToChat: true })),
      });
    }

    // Canvas Docs
    for (const docItem of canvasDocs) {
      items.push({
        id: `canvas-${docItem.id}`,
        group: 'Canvas Documents',
        label: docItem.title,
        subtitle: docItem.content.slice(0, 100) || 'Empty canvas document',
        icon: FileCode2,
        onRun: closeAndRun(() => {
          setActiveCanvasId(docItem.id);
          enterWorkspace('canvas');
        }),
      });
    }

    // Projects
    for (const proj of projects) {
      items.push({
        id: `project-${proj.id}`,
        group: 'Projects',
        label: `Project: ${proj.name}`,
        subtitle: proj.description || 'Activate project workspace context',
        icon: FolderKanban,
        onRun: closeAndRun(() => {
          setActiveProjectId(proj.id);
          enterWorkspace('chat');
          addToast('success', `Active project set to "${proj.name}".`);
        }),
      });
    }

    // Personas
    for (const p of personas) {
      items.push({
        id: `persona-${p.id}`,
        group: 'Personas',
        label: `Persona: ${p.name}`,
        subtitle: p.tagline || p.instructions.slice(0, 100),
        icon: Sparkles,
        onRun: closeAndRun(() => {
          setActivePersonaId(p.id);
          enterWorkspace('chat');
          addToast('success', `Active persona set to "${p.name}".`);
        }),
      });
    }

    // /Slash Prompt Snippets
    for (const snip of promptSnippets) {
      items.push({
        id: `snippet-${snip.id}`,
        group: '/Slash Prompts',
        label: `/${snip.slug} — ${snip.title}`,
        subtitle: `${snip.category} · ${snip.content.slice(0, 90)}`,
        icon: Terminal,
        onRun: closeAndRun(() => {
          setComposerDraft(snip.content);
          void incrementSnippetUsage(snip.id);
          enterWorkspace('chat');
        }),
      });
    }

    // Study Decks
    for (const deck of studyDecks) {
      items.push({
        id: `deck-${deck.id}`,
        group: 'Study Decks',
        label: deck.title,
        subtitle: `${deck.topic} · ${deck.cards.length} cards`,
        icon: GraduationCap,
        onRun: closeAndRun(() => {
          setActiveStudyDeckId(deck.id);
          enterWorkspace('study-decks');
        }),
      });
    }

    // Themes
    for (const themeMeta of THEMES) {
      items.push({
        id: `theme-${themeMeta.id}`,
        group: 'Themes',
        label: `Theme: ${themeMeta.name}`,
        subtitle: themeMeta.subtitle,
        icon: Palette,
        onRun: closeAndRun(() => {
          setTheme(themeMeta.id);
          addToast('success', `Theme switched to ${themeMeta.name}.`);
        }),
      });
    }

    return items;
  }, [
    activeConversation,
    addToast,
    canvasDocs,
    conversations,
    enterWorkspace,
    exportConversation,
    incrementSnippetUsage,
    messagesByConv,
    models,
    openConversation,
    openSettingsTab,
    personas,
    projects,
    promptSnippets,
    query,
    recordRecentSearch,
    requestUseModel,
    setActiveCanvasId,
    setActivePersonaId,
    setActiveProjectId,
    setActiveStudyDeckId,
    setActiveToolId,
    setCommandPaletteOpen,
    setComposerDraft,
    setModelPickerOpen,
    setSection,
    setTheme,
    startNewConversation,
    studyDecks,
    verifyModels,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Keep default list compact when search box is empty (hide raw Loaded Messages until searched)
      return commands
        .filter((cmd) => cmd.group !== 'Loaded Messages' && cmd.group !== 'AI Models')
        .slice(0, 28);
    }
    return commands
      .filter(
        (cmd) =>
          cmd.label.toLowerCase().includes(q) ||
          (cmd.subtitle?.toLowerCase().includes(q) ?? false) ||
          cmd.group.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setCommandPaletteOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      filtered[selectedIndex].onRun();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] px-3 sm:px-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCommandPaletteOpen(false);
      }}
    >
      <div
        onKeyDown={handleKeyDown}
        className="w-full max-w-2xl rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] overflow-hidden flex flex-col max-h-[80dvh]"
        style={{ boxShadow: 'var(--ng-shadow-lg)' }}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--ng-border)] bg-[var(--ng-bg-elevated)]">
          <Search className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations, messages, models, tools, canvas, themes..."
            aria-label="Search commands"
            className="flex-1 bg-transparent text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(false)}
            aria-label="Close command palette"
            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[var(--ng-text-muted)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Recent Searches Chips */}
        {!query && recentSearches.length > 0 && (
          <div className="px-4 py-2 border-b border-[var(--ng-border)] bg-[var(--ng-bg-elevated)]/60 flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--ng-text-soft)]">
              <Clock className="w-3 h-3" /> Recent:
            </span>
            {recentSearches.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setQuery(term)}
                className="px-2 py-0.5 rounded-md border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text-muted)] cursor-pointer"
              >
                {term}
              </button>
            ))}
            <button
              type="button"
              onClick={clearRecentSearches}
              className="ml-auto text-[10px] text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto ng-scrollbar p-2 space-y-1">
          {filtered.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onRun}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)]'
                    : 'border border-transparent hover:bg-[var(--ng-surface-2)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[var(--ng-bg-elevated)] border border-[var(--ng-border)] flex items-center justify-center text-[var(--ng-cyan)] shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ng-text)] truncate">
                      <HighlightMatch text={item.label} query={query} />
                    </p>
                    {item.subtitle && (
                      <p className="text-xs text-[var(--ng-text-muted)] truncate">
                        <HighlightMatch text={item.subtitle} query={query} />
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] uppercase tracking-wider text-[var(--ng-text-soft)] hidden sm:inline">
                    {item.group}
                  </span>
                  {item.shortcut && (
                    <kbd className="px-2 py-0.5 rounded-md border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[11px] font-mono text-[var(--ng-text-muted)]">
                      {item.shortcut}
                    </kbd>
                  )}
                </div>
              </button>
            );
          })}

          {filtered.length === 0 && (
            <div className="py-8 text-center text-sm text-[var(--ng-text-muted)]">
              No items matched &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] flex items-center justify-between text-[11px] text-[var(--ng-text-soft)]">
          <span>Use ↑ ↓ to navigate · Enter to run · Esc to close</span>
          <span className="font-mono">Ctrl/Cmd+K</span>
        </div>
      </div>
    </div>
  );
}
