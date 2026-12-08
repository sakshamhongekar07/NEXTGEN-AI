import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Command,
  Cpu,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  Gamepad2,
  GraduationCap,
  History,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  MessageSquarePlus,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Scale,
  Search,
  Settings,
  Sparkles,
  Trash2,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { useWorkspace, type AppSection } from '../../contexts/AppContext.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useConnectivity } from '../../contexts/ConnectivityContext.tsx';
import type { Conversation } from '../../shared/chatTypes.ts';
import { GUEST_LOCKED_LABEL, isGuestSectionLocked } from '../../utils/guestMode.ts';
import { getOfflineCapabilityInfo } from '../../utils/networkLogic.ts';
import { NextgenLogo } from '../common/NextgenLogo.tsx';
import { PWAInstallButton } from '../common/PWAWidgets.tsx';

interface NavItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'chat', label: 'Chat', icon: MessagesSquare },
  { id: 'model-arena', label: 'Best', icon: Scale },
  { id: 'history', label: 'History', icon: History },
  { id: 'tools', label: 'Tools', icon: Sparkles },
  { id: 'models', label: 'AI Models', icon: Cpu },
  { id: 'canvas', label: 'Canvas', icon: FileCode2 },
  { id: 'documents', label: 'Docs & Projects', icon: FolderOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const MORE_FEATURES_NAV: NavItem[] = [
  { id: 'study-decks', label: 'Study Decks', icon: GraduationCap },
  { id: 'studio', label: 'Creative & Voice Studio', icon: Wand2 },
  { id: 'maps', label: 'Maps Explorer', icon: MapPin },
  { id: 'arena-3d', label: 'Neon Velocity 3D', icon: Gamepad2 },
  { id: 'tic-tac-toe', label: 'Offline Tic-Tac-Toe', icon: Gamepad2 },
  { id: 'analytics', label: 'Token Analytics', icon: BarChart3 },
  { id: 'how-to-use', label: 'How to Use', icon: BookOpen },
];

type DateBucket = 'Pinned' | 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';

function getDateBucket(conv: Conversation, nowMs: number): DateBucket {
  if (conv.pinned) return 'Pinned';
  const updatedMs = Date.parse(conv.updatedAt);
  if (Number.isNaN(updatedMs)) return 'Older';
  const nowDate = new Date(nowMs);
  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOf7Days = startOfToday - 7 * 86_400_000;

  if (updatedMs >= startOfToday) return 'Today';
  if (updatedMs >= startOfYesterday) return 'Yesterday';
  if (updatedMs >= startOf7Days) return 'Previous 7 Days';
  return 'Older';
}

function RailTooltip({ label, show }: { label: string; show: boolean }) {
  if (!show) return null;
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-full ml-2.5 px-2.5 py-1 rounded-lg border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] text-xs font-medium text-[var(--ng-text)] whitespace-nowrap opacity-0 translate-x-1 group-hover/rail:opacity-100 group-hover/rail:translate-x-0 group-focus-within/rail:opacity-100 group-focus-within/rail:translate-x-0 transition-all motion-reduce:transition-none duration-150 z-50"
      style={{ boxShadow: 'var(--ng-shadow-md)' }}
    >
      {label}
    </span>
  );
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selectors = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selectors)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    section,
    setSection,
    sidebarCollapsed,
    setSidebarCollapsed,
    conversations,
    activeConversationId,
    openConversation,
    startNewConversation,
    renameConversation,
    togglePinConversation,
    deleteConversation,
    setCommandPaletteOpen,
    temporaryMode,
    setTemporaryMode,
    studioHealth,
    studioHealthLoading,
    refreshStudioHealth,
  } = useWorkspace();
  const { user, gateUser, isGuest, openSignInModal, signOutGate } = useAuth();
  const { isOffline, retryConnection, isChecking: checkingConnection } = useConnectivity();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [moreFeaturesOpen, setMoreFeaturesOpen] = useState(false);
  const [studioPopoverOpen, setStudioPopoverOpen] = useState(false);

  const studioPopoverRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerAsideRef = useRef<HTMLElement | null>(null);
  const wasDrawerOpenRef = useRef(false);

  const closeDrawer = useCallback((restoreFocus = true) => {
    setDrawerOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        menuButtonRef.current?.focus();
      });
    }
  }, []);

  // Lock background scroll, trap focus, and handle Escape on mobile drawer
  useEffect(() => {
    if (!drawerOpen) {
      if (wasDrawerOpenRef.current) {
        wasDrawerOpenRef.current = false;
        window.requestAnimationFrame(() => {
          menuButtonRef.current?.focus();
        });
      }
      return;
    }

    wasDrawerOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      if (!drawerAsideRef.current) return;
      const focusables = getFocusableElements(drawerAsideRef.current);
      if (focusables.length > 0) {
        focusables[0].focus();
      }
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (e.key === 'Tab' && drawerAsideRef.current) {
        const focusables = getFocusableElements(drawerAsideRef.current);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !drawerAsideRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !drawerAsideRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  useEffect(() => {
    if (!studioPopoverOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (studioPopoverRef.current && !studioPopoverRef.current.contains(e.target as Node)) {
        setStudioPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [studioPopoverOpen]);

  const handleNav = (id: AppSection) => {
    setSection(id);
    setDrawerOpen(false);
  };

  const handleOpenConv = async (id: string) => {
    setDrawerOpen(false);
    await openConversation(id);
  };

  const handleNewChat = () => {
    setDrawerOpen(false);
    startNewConversation('chat');
  };

  const groupedConversations = useMemo(() => {
    if (isGuest) return [];
    const q = sidebarSearch.trim().toLowerCase();
    const filtered = q
      ? conversations.filter(
          (c) =>
            !c.temporary &&
            (c.title.toLowerCase().includes(q) ||
              (c.lastMessagePreview ?? '').toLowerCase().includes(q))
        )
      : conversations.filter((c) => !c.temporary);

    const nowMs = Date.now();
    const buckets: Record<DateBucket, Conversation[]> = {
      Pinned: [],
      Today: [],
      Yesterday: [],
      'Previous 7 Days': [],
      Older: [],
    };
    for (const conv of filtered) {
      buckets[getDateBucket(conv, nowMs)].push(conv);
    }
    const order: DateBucket[] = ['Pinned', 'Today', 'Yesterday', 'Previous 7 Days', 'Older'];
    return order
      .map((label) => ({ label, items: buckets[label] }))
      .filter((g) => g.items.length > 0);
  }, [conversations, sidebarSearch, isGuest]);

  const allNavItems = [...PRIMARY_NAV, ...MORE_FEATURES_NAV];
  const currentNavTitle =
    allNavItems.find((item) => item.id === section)?.label ?? 'NEXTGEN AI';

  const commitSidebarRename = async (id: string) => {
    setEditingConvId(null);
    if (editingTitle.trim()) {
      await renameConversation(id, editingTitle);
    }
  };

  const rawAccountName = user?.displayName || gateUser?.displayName;
  const validAccountName =
    rawAccountName &&
    !rawAccountName.includes('@') &&
    rawAccountName.toLowerCase() !== 'member' &&
    !/^\d+$/.test(rawAccountName)
      ? rawAccountName.trim()
      : null;
  const accountName = validAccountName || (user || gateUser ? 'Signed In' : 'Guest Mode');
  const accountEmail =
    user?.email || gateUser?.email || 'Chats not saved in guest mode';

  const renderSidebar = (isMobileDrawer: boolean) => {
    const collapsed = !isMobileDrawer && sidebarCollapsed;

    return (
      <div className="flex flex-col h-full bg-[var(--ng-bg-elevated)] border-r border-[var(--ng-border)]">
        {/* Brand header & Collapse Toggle */}
        <div
          className={`flex items-center h-14 border-b border-[var(--ng-border)] shrink-0 ${
            collapsed ? 'justify-center px-1.5 gap-1' : 'justify-between px-3.5'
          }`}
        >
          {!collapsed && (
            <button
              type="button"
              onClick={() => handleNav('welcome')}
              className="min-h-[44px] flex items-center text-left hover:opacity-95 transition-opacity cursor-pointer"
              aria-label="Go to NEXTGEN AI Welcome page"
              title="Welcome / Onboarding"
            >
              <NextgenLogo size={28} showWordmark />
            </button>
          )}

          {!isMobileDrawer ? (
            <div className={collapsed ? 'relative group/rail' : 'shrink-0'}>
              <button
                type="button"
                data-testid="sidebar-collapse-toggle"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                aria-expanded={!collapsed}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] transition-colors cursor-pointer"
              >
                {collapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
              <RailTooltip label="Expand sidebar" show={collapsed} />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => closeDrawer(true)}
              aria-label="Close navigation menu"
              data-testid="mobile-drawer-close-btn"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Primary Actions */}
        <div className={`p-2.5 space-y-2 shrink-0 ${collapsed ? 'flex flex-col items-center' : ''}`}>
          <div className={collapsed ? 'relative group/rail' : 'w-full'}>
            <button
              type="button"
              onClick={handleNewChat}
              data-testid="sidebar-new-chat-btn"
              title="New chat (Ctrl/Cmd+N)"
              aria-label="New chat"
              className={`${
                collapsed
                  ? 'w-10 h-10 p-0 justify-center'
                  : 'w-full min-h-[44px] min-[769px]:min-h-[40px] px-3.5 py-2 justify-center'
              } flex items-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap`}
              style={{ boxShadow: 'var(--ng-shadow-sm)' }}
            >
              <MessageSquarePlus className="w-4 h-4 shrink-0" />
              {!collapsed && <span>New chat</span>}
            </button>
            <RailTooltip label="New chat" show={collapsed} />
          </div>

          {!collapsed ? (
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setCommandPaletteOpen(true);
              }}
              aria-label="Open Command Palette (Ctrl/Cmd+K)"
              className="w-full min-h-[44px] min-[769px]:min-h-[36px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Command className="w-3.5 h-3.5 text-[var(--ng-cyan)] shrink-0" />
                <span className="truncate">Search &amp; Commands</span>
              </span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[10px] font-mono shrink-0">
                Ctrl+K
              </kbd>
            </button>
          ) : (
            <div className="relative group/rail">
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                aria-label="Search & Commands"
                className="w-10 h-10 flex items-center justify-center rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-cyan)] transition-colors cursor-pointer"
              >
                <Command className="w-4 h-4" />
              </button>
              <RailTooltip label="Search & Commands" show />
            </div>
          )}
        </div>

        {/* Primary Navigation */}
        <nav
          aria-label="Primary navigation"
          className={`px-2 space-y-0.5 shrink-0 ${collapsed ? 'flex flex-col items-center' : ''}`}
        >
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const isActive = section === item.id;
            const cap = getOfflineCapabilityInfo(item.id);
            const lockedForGuest = isGuest && isGuestSectionLocked(item.id);
            const tooltipText = lockedForGuest
              ? `${item.label} — ${GUEST_LOCKED_LABEL}`
              : item.label;

            return (
              <div key={item.id} className={collapsed ? 'relative group/rail' : 'w-full'}>
                <button
                  type="button"
                  data-testid={`nav-item-${item.id}`}
                  onClick={() => handleNav(item.id)}
                  title={lockedForGuest ? GUEST_LOCKED_LABEL : `${item.label} — ${cap.label}`}
                  aria-label={lockedForGuest ? `${item.label} (${GUEST_LOCKED_LABEL})` : item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`${
                    collapsed
                      ? 'w-10 h-10 justify-center px-0'
                      : 'w-full min-h-[44px] min-[769px]:min-h-[38px] px-3 py-1.5 justify-start'
                  } flex items-center gap-2.5 rounded-xl text-[13px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[var(--ng-accent-soft)] text-[var(--ng-text)] border border-[var(--ng-border-strong)]'
                      : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[var(--ng-cyan)]' : 'text-[var(--ng-text-soft)]'
                    }`}
                  />
                  {!collapsed && (
                    <>
                      <span className="truncate flex-1 text-left">{item.label}</span>
                      {lockedForGuest ? (
                        <span
                          title={GUEST_LOCKED_LABEL}
                          aria-label={GUEST_LOCKED_LABEL}
                          data-testid={`nav-lock-${item.id}`}
                          className="text-[var(--ng-text-soft)] shrink-0"
                        >
                          <Lock className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        isOffline &&
                        !cap.offlineCapable && (
                          <span className="text-[10px] font-medium text-[var(--ng-text-soft)] shrink-0">
                            Online
                          </span>
                        )
                      )}
                    </>
                  )}
                </button>
                <RailTooltip label={tooltipText} show={collapsed} />
              </div>
            );
          })}

          {/* Workspace Tools Accordion */}
          <div className="pt-1.5 w-full">
            {!collapsed ? (
              <div>
                <button
                  type="button"
                  onClick={() => setMoreFeaturesOpen((prev) => !prev)}
                  aria-expanded={moreFeaturesOpen}
                  className="w-full min-h-[44px] min-[769px]:min-h-[34px] px-3 py-1 flex items-center justify-between text-xs font-semibold text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] rounded-xl hover:bg-[var(--ng-surface-2)] transition-colors cursor-pointer"
                >
                  <span>More Workspace Tools</span>
                  {moreFeaturesOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>

                {moreFeaturesOpen && (
                  <div className="pl-2 space-y-0.5 pt-0.5">
                    {MORE_FEATURES_NAV.map((item) => {
                      const Icon = item.icon;
                      const isActive = section === item.id;
                      const cap = getOfflineCapabilityInfo(item.id);
                      const lockedForGuest = isGuest && isGuestSectionLocked(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`nav-item-${item.id}`}
                          onClick={() => handleNav(item.id)}
                          title={
                            lockedForGuest ? GUEST_LOCKED_LABEL : `${item.label} — ${cap.label}`
                          }
                          aria-label={
                            lockedForGuest ? `${item.label} (${GUEST_LOCKED_LABEL})` : item.label
                          }
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full min-h-[44px] min-[769px]:min-h-[32px] px-3 py-1 flex items-center gap-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[var(--ng-accent-soft)] text-[var(--ng-text)] border border-[var(--ng-border-strong)]'
                              : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] border border-transparent'
                          }`}
                        >
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive ? 'text-[var(--ng-cyan)]' : 'text-[var(--ng-text-soft)]'
                            }`}
                          />
                          <span className="truncate flex-1 text-left">{item.label}</span>
                          {lockedForGuest ? (
                            <span
                              title={GUEST_LOCKED_LABEL}
                              aria-label={GUEST_LOCKED_LABEL}
                              className="text-[var(--ng-text-soft)] shrink-0"
                            >
                              <Lock className="w-3 h-3" />
                            </span>
                          ) : (
                            isOffline &&
                            cap.offlineCapable && (
                              <span className="text-[10px] font-medium text-[var(--ng-success)] shrink-0">
                                Offline
                              </span>
                            )
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center space-y-1 pt-1 border-t border-[var(--ng-border)]">
                {MORE_FEATURES_NAV.slice(0, 4).map((item) => {
                  const Icon = item.icon;
                  const isActive = section === item.id;
                  const lockedForGuest = isGuest && isGuestSectionLocked(item.id);
                  return (
                    <div key={item.id} className="relative group/rail">
                      <button
                        type="button"
                        onClick={() => handleNav(item.id)}
                        aria-label={
                          lockedForGuest ? `${item.label} (${GUEST_LOCKED_LABEL})` : item.label
                        }
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-10 h-10 flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[var(--ng-accent-soft)] text-[var(--ng-cyan)] border border-[var(--ng-border-strong)]'
                            : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] border border-transparent'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </button>
                      <RailTooltip
                        label={lockedForGuest ? `${item.label} — ${GUEST_LOCKED_LABEL}` : item.label}
                        show
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        {/* Date-grouped Chat History (hidden when collapsed) */}
        {!collapsed && (
          <div className="mt-2.5 pt-2.5 border-t border-[var(--ng-border)] flex-1 min-h-0 overflow-hidden flex flex-col px-2.5">
            {isGuest ? (
              <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-3 space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--ng-text)]">
                  <Lock className="w-3.5 h-3.5 text-[var(--ng-cyan)] shrink-0" />
                  <span>Saved History Locked</span>
                </div>
                <p className="text-[11px] text-[var(--ng-text-muted)] leading-relaxed">
                  Guest chats are not saved to History.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    openSignInModal();
                  }}
                  className="min-h-[36px] text-xs font-semibold text-[var(--ng-cyan)] hover:underline cursor-pointer"
                >
                  {GUEST_LOCKED_LABEL}
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between px-1 pb-1.5">
                  <span className="text-[11px] font-semibold text-[var(--ng-text-soft)]">
                    Recent Chats
                  </span>
                  {conversations.filter((c) => !c.temporary).length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleNav('history')}
                      className="text-[11px] font-medium text-[var(--ng-cyan)] hover:underline cursor-pointer"
                    >
                      Manage
                    </button>
                  )}
                </div>

                {conversations.filter((c) => !c.temporary).length > 0 && (
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 text-[var(--ng-text-soft)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={sidebarSearch}
                      onChange={(e) => setSidebarSearch(e.target.value)}
                      placeholder="Filter chats..."
                      aria-label="Filter sidebar chats"
                      className="w-full h-9 pl-8 pr-2 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                    />
                  </div>
                )}

                <div className="flex-1 overflow-y-auto ng-scrollbar space-y-3 pb-2">
                  {groupedConversations.length === 0 ? (
                    <p className="px-2 py-2 text-xs text-[var(--ng-text-soft)]">
                      {conversations.filter((c) => !c.temporary).length === 0
                        ? 'No saved chats yet.'
                        : 'No matching conversations.'}
                    </p>
                  ) : (
                    groupedConversations.map((group) => (
                      <div key={group.label} className="space-y-0.5">
                        <p className="px-2 py-0.5 text-[11px] font-semibold text-[var(--ng-text-soft)]">
                          {group.label}
                        </p>
                        {group.items.map((conv) => {
                          const isSelected = section === 'chat' && activeConversationId === conv.id;
                          const isEditing = editingConvId === conv.id;
                          return (
                            <div
                              key={conv.id}
                              className={`group flex items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
                                isSelected
                                  ? 'bg-[var(--ng-surface-2)] text-[var(--ng-text)] border border-[var(--ng-border)]'
                                  : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface)] border border-transparent'
                              }`}
                            >
                              {isEditing ? (
                                <div className="flex items-center gap-1 flex-1 min-w-0">
                                  <input
                                    type="text"
                                    value={editingTitle}
                                    onChange={(e) => setEditingTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void commitSidebarRename(conv.id);
                                      if (e.key === 'Escape') setEditingConvId(null);
                                    }}
                                    autoFocus
                                    className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[var(--ng-bg)] border border-[var(--ng-border-strong)] text-xs text-[var(--ng-text)] focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void commitSidebarRename(conv.id)}
                                    aria-label="Save title"
                                    className="p-1 text-[var(--ng-success)] cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenConv(conv.id)}
                                    className="flex-1 min-w-0 min-h-[36px] text-left text-xs truncate cursor-pointer flex items-center gap-1.5 py-0.5"
                                    title={conv.title}
                                  >
                                    {conv.pinned && (
                                      <Pin className="w-3 h-3 text-[var(--ng-cyan)] shrink-0" />
                                    )}
                                    <span className="truncate font-medium">{conv.title}</span>
                                  </button>
                                  <div className="flex sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 items-center gap-0.5 shrink-0 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={() => void togglePinConversation(conv.id)}
                                      aria-label={conv.pinned ? 'Unpin conversation' : 'Pin conversation'}
                                      title={conv.pinned ? 'Unpin' : 'Pin'}
                                      className="min-w-[44px] min-h-[44px] sm:min-w-[26px] sm:min-h-[26px] flex items-center justify-center rounded text-[var(--ng-text-soft)] hover:text-[var(--ng-cyan)] cursor-pointer"
                                    >
                                      {conv.pinned ? (
                                        <PinOff className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                      ) : (
                                        <Pin className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingConvId(conv.id);
                                        setEditingTitle(conv.title);
                                      }}
                                      aria-label="Rename conversation"
                                      title="Rename"
                                      className="min-w-[44px] min-h-[44px] sm:min-w-[26px] sm:min-h-[26px] flex items-center justify-center rounded text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void deleteConversation(conv.id)}
                                      aria-label="Delete conversation"
                                      title="Delete"
                                      className="min-w-[44px] min-h-[44px] sm:min-w-[26px] sm:min-h-[26px] flex items-center justify-center rounded text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {collapsed && <div className="flex-1" />}

        {/* PWA Install & Account Footer */}
        <div
          className={`p-2.5 border-t border-[var(--ng-border)] space-y-2 shrink-0 ${
            collapsed ? 'flex flex-col items-center' : ''
          }`}
        >
          <PWAInstallButton compact={collapsed} />

          {!collapsed && (
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={() => handleNav('welcome')}
                className="min-h-[36px] text-[11px] font-medium text-[var(--ng-text-soft)] hover:text-[var(--ng-cyan)] transition-colors cursor-pointer"
              >
                Replay Welcome
              </button>
              <button
                type="button"
                onClick={() => handleNav('how-to-use')}
                className="min-h-[36px] text-[11px] font-medium text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] transition-colors cursor-pointer"
              >
                Guide
              </button>
            </div>
          )}

          {isGuest ? (
            collapsed ? (
              <div className="relative group/rail">
                <button
                  type="button"
                  data-testid="sidebar-sign-in-btn"
                  onClick={openSignInModal}
                  aria-label="Sign in"
                  className="w-10 h-10 flex items-center justify-center rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-[var(--ng-cyan)] cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                </button>
                <RailTooltip label="Sign in" show />
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-2.5 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[var(--ng-surface-2)] flex items-center justify-center text-[var(--ng-text-muted)] shrink-0">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[var(--ng-text)] truncate">
                      Guest Mode
                    </p>
                    <p className="text-[11px] text-[var(--ng-text-soft)] truncate">
                      5 free messages/day
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="sidebar-sign-in-btn"
                  onClick={() => {
                    setDrawerOpen(false);
                    openSignInModal();
                  }}
                  className="w-full min-h-[44px] min-[769px]:min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-xs font-semibold text-[var(--ng-accent-fg)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in</span>
                </button>
              </div>
            )
          ) : collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <div className="relative group/rail">
                <button
                  type="button"
                  onClick={() => handleNav('settings')}
                  aria-label={`Account: ${accountName}`}
                  className="w-10 h-10 flex items-center justify-center rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                >
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={accountName}
                      className="w-7 h-7 rounded-lg object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <User className="w-4 h-4 text-[var(--ng-cyan)]" />
                  )}
                </button>
                <RailTooltip label={accountName} show />
              </div>
              <div className="relative group/rail">
                <button
                  type="button"
                  data-testid="sidebar-sign-out-btn"
                  onClick={() => void signOutGate()}
                  aria-label="Sign out"
                  className="w-10 h-10 flex items-center justify-center rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
                <RailTooltip label="Sign out" show />
              </div>
            </div>
          ) : (
            <div className="w-full space-y-1.5">
              <button
                type="button"
                onClick={() => handleNav('settings')}
                title={accountName}
                className="w-full min-h-[44px] flex items-center gap-2.5 p-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] transition-colors text-left cursor-pointer"
              >
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={accountName}
                    className="w-8 h-8 rounded-lg object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-[var(--ng-accent-soft)] flex items-center justify-center text-[var(--ng-cyan)] shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[var(--ng-text)] truncate">
                    {accountName}
                  </p>
                  <p className="text-[11px] text-[var(--ng-text-soft)] truncate">
                    {accountEmail}
                  </p>
                </div>
              </button>
              <button
                type="button"
                data-testid="sidebar-sign-out-btn"
                onClick={() => {
                  setDrawerOpen(false);
                  void signOutGate();
                }}
                className="w-full min-h-[44px] min-[769px]:min-h-[36px] px-3 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const studioOverallStatus = isOffline ? 'offline' : studioHealth?.overall || 'ready';
  const studioStatusBadgeColor =
    studioOverallStatus === 'ready'
      ? 'bg-[var(--ng-success)]'
      : studioOverallStatus === 'degraded'
        ? 'bg-[var(--ng-warning)]'
        : 'bg-[var(--ng-danger)]';

  return (
    <>
      <div className="flex-1 min-h-0 w-full flex overflow-hidden ng-app-bg">
        {/* Desktop & Tablet Collapsible Sidebar (> 768px) */}
        <aside
          data-testid="desktop-sidebar"
          className={`ng-sidebar-aside hidden min-[769px]:block shrink-0 h-full transition-[width] duration-200 motion-reduce:transition-none motion-reduce:duration-0 ${
            sidebarCollapsed ? 'w-[64px]' : 'w-[260px]'
          }`}
        >
          {renderSidebar(false)}
        </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Persistent Top Navbar */}
        <header className="h-[52px] px-2.5 sm:px-5 border-b border-[var(--ng-border)] bg-[var(--ng-glass)] backdrop-blur-md flex items-center justify-between gap-2 shrink-0 z-20">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              data-testid="mobile-menu-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="min-[769px]:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer ng-press shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <NextgenLogo size={24} showWordmark={false} />
              <span className="font-display font-bold text-sm sm:text-base text-[var(--ng-text)] truncate">
                {currentNavTitle}
              </span>
            </div>

            {/* Live Studio Connectivity Health Popover */}
            <div className="relative shrink-0" ref={studioPopoverRef}>
              <button
                type="button"
                onClick={() => setStudioPopoverOpen((prev) => !prev)}
                aria-expanded={studioPopoverOpen}
                aria-label="Creative & Voice Studio connectivity status"
                title="View Studio services availability"
                data-testid="studio-status-btn"
                className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[11px] sm:text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer transition-colors whitespace-nowrap shrink-0 ng-press"
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${studioStatusBadgeColor}`} />
                <span className="font-medium">
                  {isOffline ? 'Offline' : `Studio: ${studioOverallStatus}`}
                </span>
              </button>

              {studioPopoverOpen && (
                <div
                  className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto top-[56px] sm:top-auto sm:mt-2 sm:w-72 rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] p-4 z-50 space-y-3"
                  style={{ boxShadow: 'var(--ng-shadow-lg)' }}
                >
                  <div className="flex items-center justify-between border-b border-[var(--ng-border)] pb-2.5">
                    <div>
                      <h3 className="font-display font-semibold text-xs text-[var(--ng-text)]">
                        Studio Services Health
                      </h3>
                      <p className="text-[11px] text-[var(--ng-text-soft)]">
                        {isOffline ? 'Offline — waiting for connection' : 'Real-time backend readiness'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void retryConnection();
                        void refreshStudioHealth(true);
                      }}
                      disabled={studioHealthLoading || checkingConnection}
                      aria-label="Refresh studio health"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-cyan)] cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${
                          studioHealthLoading || checkingConnection ? 'animate-spin' : ''
                        }`}
                      />
                    </button>
                  </div>

                  <div className="space-y-2">
                    {studioHealth?.services.map((svc) => (
                      <div
                        key={svc.id}
                        className="flex items-start justify-between gap-2 p-2.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--ng-text)] truncate">{svc.name}</p>
                          <p className="text-[11px] text-[var(--ng-text-soft)] truncate font-mono">
                            {svc.modelId}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            svc.status === 'ready'
                              ? 'text-[var(--ng-success)]'
                              : 'text-[var(--ng-danger)]'
                          }`}
                        >
                          {svc.status}
                        </span>
                      </div>
                    )) || (
                      <p className="text-xs text-[var(--ng-text-soft)] text-center py-2">
                        Checking studio availability...
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Top-Right Temp Chat & Sign-In Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isGuest && (
              <button
                type="button"
                data-testid="header-sign-in-btn"
                onClick={openSignInModal}
                className="min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] hover:bg-[var(--ng-accent)] hover:text-[var(--ng-accent-fg)] text-xs font-semibold text-[var(--ng-text)] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ng-press"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Sign in</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTemporaryMode(!temporaryMode)}
              aria-pressed={temporaryMode}
              aria-label={temporaryMode ? 'Temp Chat is ON (click to disable)' : 'Enable Temp Chat'}
              title={
                temporaryMode
                  ? 'Temp Chat ON — messages are not saved to History'
                  : 'Temp Chat — start an ephemeral session not saved to History'
              }
              data-testid="header-temp-chat-btn"
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer ng-press shrink-0 ${
                temporaryMode
                  ? 'border-[var(--ng-cyan)] bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)]'
                  : 'border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
              }`}
            >
              {temporaryMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-hidden flex flex-col">{children}</main>
      </div>
      </div>

      {/* Mobile Drawer (<= 768px) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 min-[769px]:hidden flex"
          data-testid="mobile-drawer-overlay"
        >
          <div
            data-testid="mobile-drawer-backdrop"
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => closeDrawer(true)}
            aria-hidden="true"
          />
          <aside
            ref={drawerAsideRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            data-testid="mobile-drawer"
            className="relative z-10 w-[260px] max-w-[85vw] h-full shadow-2xl"
          >
            {renderSidebar(true)}
          </aside>
        </div>
      )}
    </>
  );
}
