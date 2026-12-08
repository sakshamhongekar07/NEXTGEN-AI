import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ModelGateRequest } from '../components/common/OpenRouterConnectModal.tsx';
import { ToastContainer, type ToastItem } from '../components/common/Toast.tsx';
import { CURATED_GEMINI_MODELS } from '../config/models.ts';
import {
  estimateTokenCount,
  recordRequestTelemetry,
} from '../services/telemetryService.ts';
import {
  assistCanvasDocument,
  disconnectProviderSessionKey,
  fetchAvailableModels,
  fetchProvidersStatus,
  fetchStudioHealth,
  generateConversationTitle,
  generateStudyDeckAI,
  streamChatCompletion,
  uploadAndAnalyzeAttachment,
  validateAndConnectProviderKey,
  verifyModelsAvailability,
} from '../services/apiClient.ts';
import {
  clearAllCloudConversations,
  deleteCloudCanvasDocument,
  deleteCloudConversation,
  deleteCloudMemory,
  deleteCloudMessageIds,
  deleteCloudPersona,
  deleteCloudProject,
  deleteCloudPromptSnippet,
  deleteCloudStudyDeck,
  getCloudUserProfile,
  loadCloudCanvasDocuments,
  loadCloudMemories,
  loadCloudMessages,
  loadCloudPersonas,
  loadCloudProjects,
  loadCloudPromptSnippets,
  loadCloudStudyDecks,
  migrateGuestHistoryToCloud,
  saveCloudCanvasDocument,
  saveCloudConversation,
  saveCloudMemory,
  saveCloudMessage,
  saveCloudPersona,
  saveCloudProject,
  saveCloudPromptSnippet,
  saveCloudStudyDeck,
  subscribeUserConversations,
  upsertCloudUserProfile,
} from '../services/firestoreService.ts';
import {
  clearGuestHistoryStorage,
  DEFAULT_CUSTOM_INSTRUCTIONS,
  DEFAULT_PERSONALIZATION,
  loadActiveConversationId,
  loadActivePersonaId,
  loadArenaHistory,
  loadCanvasDocuments,
  loadCustomInstructions,
  loadGuestConversations,
  loadGuestMessagesMap,
  loadHasEnteredApp,
  loadPaidModelConsents,
  loadPersonalizationSettings,
  loadRecentSearches,
  loadSidebarCollapsed,
  loadSplitCanvasOpen,
  loadStoredMemories,
  loadStoredPersonas,
  loadStoredPrefs,
  loadStoredProjects,
  loadStoredPromptSnippets,
  loadStoredStudyDecks,
  saveActiveConversationId,
  saveActivePersonaId,
  saveArenaHistory,
  saveCanvasDocuments,
  saveCustomInstructions,
  saveGuestConversations,
  saveGuestMessagesMap,
  saveHasEnteredApp,
  savePaidModelConsents,
  savePersonalizationSettings,
  saveRecentSearches,
  saveSidebarCollapsed,
  saveSplitCanvasOpen,
  saveStoredMemories,
  saveStoredPersonas,
  saveStoredPrefs,
  saveStoredProjects,
  saveStoredPromptSnippets,
  saveStoredStudyDecks,
} from '../services/localStorageService.ts';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PROVIDER,
  MAX_DOCUMENT_TEXT_CHARS,
  type AIModel,
  type AIProviderStatus,
  type AppSection,
  type ArenaComparisonRecord,
  type AttachmentInput,
  type CanvasDocument,
  type ChatMessage,
  type ChatRoleId,
  type Conversation,
  type CustomInstructions,
  type CustomPersona,
  type FlashcardRating,
  type GroundingOptions,
  type GroundingSource,
  type LiveActivityState,
  type MemoryCategory,
  type MemoryItem,
  type PersonalizationSettings,
  type ProjectItem,
  type PromptSnippet,
  type ProviderId,
  type StudioHealthSummary,
  type StudyDeck,
  type StudyFlashcard,
  type ToolId,
} from '../shared/chatTypes.ts';
import {
  buildPersonalizationSystemBlock,
  containsSensitiveSecret,
  extractSafeMemorySuggestion,
  generateFallbackTopicTitle,
  mapFriendlyChatError,
  parseMemoryCommand,
  selectRelevantMemories,
} from '../utils/aiLogic.ts';
import {
  buildSafeExportFileName,
  exportAllConversationsToJson,
  exportConversationToJson,
  exportConversationToMarkdown,
  parseImportedConversationFile,
} from '../utils/conversationIO.ts';
import { processBrowserTextDocument, sanitizeConversationTitle } from '../utils/validation.ts';
import { findVerifiedFreeTextModel, findVerifiedFreeVisionModel } from '../utils/modelCatalog.ts';
import { classifyConnectivityError } from '../utils/networkLogic.ts';
import {
  applyGroundingActivity,
  applyServerActivityEvent,
  cancelActivityState,
  completeActivityState,
  createInitialActivityState,
  failActivityState,
  transitionToGenerating,
} from '../utils/chatActivityLogic.ts';
import { createFrameBatcher, patchStreamingMessageInList } from '../utils/streamScheduler.ts';
import {
  STARTER_PERSONAS,
  STARTER_PROMPT_SNIPPETS,
  forkConversationHistory,
  sanitizeSlug,
  scheduleFlashcardReview,
} from '../utils/workspaceExpansionLogic.ts';
import { useAuth } from './AuthContext.tsx';
import { useConnectivity } from './ConnectivityContext.tsx';
import { useTheme } from './ThemeContext.tsx';

export type { AppSection } from '../shared/chatTypes.ts';

interface SendChatArgs {
  prompt: string;
  attachments?: AttachmentInput[];
  toolId?: ToolId;
  toolOptions?: Record<string, string>;
  rolePreset?: ChatRoleId;
  grounding?: GroundingOptions;
  forceNewConversation?: boolean;
}

interface AppContextValue {
  section: AppSection;
  setSection: (sec: AppSection) => void;
  enterWorkspace: (target?: AppSection) => void;

  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;

  providers: AIProviderStatus[];
  models: AIModel[];
  modelsLoading: boolean;
  verifyingModels: boolean;
  refreshModelsAndProviders: () => Promise<void>;
  verifyModels: (
    provider?: ProviderId,
    modelIds?: string[],
    allowPaidProbe?: boolean
  ) => Promise<void>;
  connectProviderKey: (
    provider: ProviderId,
    apiKey: string
  ) => Promise<{ valid: boolean; message: string }>;
  disconnectProviderKey: (provider: ProviderId) => Promise<void>;

  selectedProvider: ProviderId;
  selectedModelId: string;
  selectModel: (provider: ProviderId, modelId: string, persistDefault?: boolean) => void;
  requestUseModel: (
    model: AIModel,
    options?: { navigateToChat?: boolean }
  ) => void;
  modelGate: ModelGateRequest | null;
  setModelGate: (gate: ModelGateRequest | null) => void;
  confirmPaidModel: (model: AIModel) => void;

  activeToolId: ToolId;
  setActiveToolId: (tool: ToolId) => void;
  rolePreset: ChatRoleId;
  setRolePreset: (role: ChatRoleId) => void;
  groundingSearch: boolean;
  setGroundingSearch: React.Dispatch<React.SetStateAction<boolean>>;
  groundingMaps: boolean;
  setGroundingMaps: React.Dispatch<React.SetStateAction<boolean>>;

  temporaryMode: boolean;
  setTemporaryMode: (enabled: boolean) => void;

  modelPickerOpen: boolean;
  setModelPickerOpen: (open: boolean) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;

  conversations: Conversation[];
  activeConversationId: string | null;
  activeConversation: Conversation | null;
  activeMessageCount: number;
  activeMessages: ChatMessage[];
  messagesByConv: Record<string, ChatMessage[]>;
  activityByMessageId: Record<string, LiveActivityState>;
  loadingMessages: boolean;
  isStreaming: boolean;
  streamingMessageId: string | null;

  openConversation: (conversationId: string) => Promise<void>;
  startNewConversation: (toolId?: ToolId) => void;
  renameConversation: (conversationId: string, newTitle: string) => Promise<void>;
  assignConversationProject: (conversationId: string, projectId: string | null) => Promise<void>;
  togglePinConversation: (conversationId: string) => Promise<void>;
  deleteConversation: (conversationId: string) => Promise<void>;
  clearAllConversations: () => Promise<void>;

  exportConversation: (conversationId: string, format: 'json' | 'markdown') => Promise<void>;
  exportAllConversations: () => Promise<void>;
  importConversationsFromFile: (file: File) => Promise<void>;

  sendChatTurn: (args: SendChatArgs) => Promise<{ ok: boolean; connectivityError?: boolean; error?: string }>;
  stopGeneration: () => void;
  regenerateAssistantMessage: (messageId: string) => Promise<void>;
  continueAssistantMessage: (messageId: string) => Promise<void>;
  editAndResendMessage: (messageId: string, updatedText: string) => Promise<void>;
  setMessageFeedback: (
    conversationId: string,
    messageId: string,
    feedback: 'up' | 'down' | null
  ) => Promise<void>;
  togglePinMessage: (conversationId: string, messageId: string) => Promise<void>;
  forkConversationAtMessage: (conversationId: string, messageId: string) => Promise<void>;

  memories: MemoryItem[];
  personalization: PersonalizationSettings;
  customInstructions: CustomInstructions;
  pendingMemorySuggestion: { content: string; category: MemoryCategory } | null;
  acceptMemorySuggestion: () => Promise<void>;
  dismissMemorySuggestion: () => void;
  addMemory: (
    content: string,
    category?: MemoryCategory,
    source?: MemoryItem['source']
  ) => Promise<boolean>;
  updateMemory: (id: string, patch: Partial<Pick<MemoryItem, 'content' | 'category' | 'active'>>) => Promise<void>;
  deleteMemory: (id: string) => Promise<void>;
  clearMemories: () => Promise<void>;
  updateCustomInstructions: (next: CustomInstructions) => Promise<void>;
  updatePersonalization: (next: PersonalizationSettings) => Promise<void>;

  projects: ProjectItem[];
  activeProjectId: string | null;
  setActiveProjectId: (projectId: string | null) => void;
  createProject: (input: {
    name: string;
    description?: string;
    instructions?: string;
    color?: string;
  }) => Promise<ProjectItem>;
  updateProject: (id: string, patch: Partial<ProjectItem>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;

  canvasDocs: CanvasDocument[];
  activeCanvasId: string | null;
  setActiveCanvasId: (id: string | null) => void;
  createCanvasDoc: (input?: {
    title?: string;
    content?: string;
    language?: string;
    sourceMessageId?: string;
    conversationId?: string;
  }) => Promise<CanvasDocument>;
  updateCanvasDoc: (id: string, patch: Partial<CanvasDocument>) => Promise<void>;
  deleteCanvasDoc: (id: string) => Promise<void>;
  openInCanvas: (payload: {
    title?: string;
    content: string;
    sourceMessageId?: string;
    conversationId?: string;
  }) => Promise<void>;
  runCanvasAssist: (
    docId: string,
    action: 'rewrite' | 'polish' | 'summarize' | 'expand' | 'clean' | 'custom',
    instruction?: string
  ) => Promise<CanvasDocument | null>;
  splitCanvasOpen: boolean;
  setSplitCanvasOpen: (open: boolean) => void;

  personas: CustomPersona[];
  activePersonaId: string | null;
  activePersona: CustomPersona | null;
  setActivePersonaId: (id: string | null) => void;
  createPersona: (input: {
    name: string;
    tagline?: string;
    instructions: string;
    preferredProvider?: ProviderId;
    preferredModelId?: string;
    accentColor?: string;
  }) => Promise<CustomPersona>;
  updatePersona: (id: string, patch: Partial<CustomPersona>) => Promise<void>;
  deletePersona: (id: string) => Promise<void>;
  restoreStarterPersonas: () => Promise<void>;

  promptSnippets: PromptSnippet[];
  createPromptSnippet: (input: {
    slug: string;
    title: string;
    category?: string;
    content: string;
  }) => Promise<PromptSnippet>;
  updatePromptSnippet: (id: string, patch: Partial<PromptSnippet>) => Promise<void>;
  deletePromptSnippet: (id: string) => Promise<void>;
  incrementSnippetUsage: (id: string) => Promise<void>;
  restoreStarterSnippets: () => Promise<void>;

  studyDecks: StudyDeck[];
  activeStudyDeckId: string | null;
  setActiveStudyDeckId: (id: string | null) => void;
  createStudyDeck: (input: {
    title: string;
    topic?: string;
    sourceConversationId?: string;
    cards?: StudyFlashcard[];
  }) => Promise<StudyDeck>;
  updateStudyDeck: (id: string, patch: Partial<StudyDeck>) => Promise<void>;
  deleteStudyDeck: (id: string) => Promise<void>;
  rateFlashcard: (deckId: string, cardId: string, rating: FlashcardRating) => Promise<void>;
  generateAndSaveStudyDeck: (input: {
    topic?: string;
    sourceText?: string;
    cardCount?: number;
    sourceConversationId?: string;
  }) => Promise<StudyDeck>;
  createStudyDeckFromConversation: (
    conversationId: string,
    cardCount?: number
  ) => Promise<StudyDeck>;

  arenaHistory: ArenaComparisonRecord[];
  recordArenaComparison: (record: Omit<ArenaComparisonRecord, 'id' | 'createdAt'>) => void;
  clearArenaHistory: () => void;
  promoteArenaResponse: (payload: {
    prompt: string;
    responseText: string;
    provider: ProviderId;
    modelId: string;
  }) => Promise<void>;

  preferredSettingsTab: string | null;
  setPreferredSettingsTab: (tab: string | null) => void;
  openSettingsTab: (tab: string) => void;

  recentSearches: string[];
  recordRecentSearch: (q: string) => void;
  clearRecentSearches: () => void;

  sessionFiles: AttachmentInput[];
  addAnalyzedFile: (file: File) => Promise<AttachmentInput>;
  removeSessionFile: (id: string) => void;
  pendingAttachments: AttachmentInput[];
  setPendingAttachments: React.Dispatch<React.SetStateAction<AttachmentInput[]>>;
  composerDraft: string;
  setComposerDraft: React.Dispatch<React.SetStateAction<string>>;

  guestMigrationCount: number;
  guestMigrationDismissed: boolean;
  dismissGuestMigration: () => void;
  removeGuestChats: () => void;
  migrateGuestChatsToAccount: () => Promise<void>;

  studioHealth: StudioHealthSummary | null;
  studioHealthLoading: boolean;
  refreshStudioHealth: (forceRefresh?: boolean) => Promise<void>;

  addToast: (type: ToastItem['type'], message: string) => void;
}

export interface MessagesContextValue {
  activeMessages: ChatMessage[];
  messagesByConv: Record<string, ChatMessage[]>;
  activityByMessageId: Record<string, LiveActivityState>;
}

export type WorkspaceContextValue = Omit<
  AppContextValue,
  'activeMessages' | 'messagesByConv' | 'activityByMessageId'
>;

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
const MessagesContext = createContext<MessagesContextValue | null>(null);

const VALID_SECTIONS: Set<AppSection> = new Set([
  'welcome',
  'chat',
  'model-arena',
  'canvas',
  'models',
  'tools',
  'study-decks',
  'documents',
  'history',
  'studio',
  'maps',
  'arena-3d',
  'tic-tac-toe',
  'analytics',
  'how-to-use',
  'settings',
]);

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ng_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function triggerTextFileDownload(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const { isOffline, reportRequestFailure } = useConnectivity();

  const [section, setSection] = useState<AppSection>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get('section') as AppSection | null;
      if (requested && VALID_SECTIONS.has(requested)) {
        return requested;
      }
      if (params.get('autostart') === '1') {
        return 'chat';
      }
      if (loadHasEnteredApp()) {
        return 'chat';
      }
    }
    return 'welcome';
  });

  const [sidebarCollapsed, setSidebarCollapsedState] = useState<boolean>(() =>
    loadSidebarCollapsed()
  );
  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    setSidebarCollapsedState(collapsed);
    saveSidebarCollapsed(collapsed);
  }, []);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const addToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = generateId();
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const [providers, setProviders] = useState<AIProviderStatus[]>([]);
  const [composerDraft, setComposerDraft] = useState<string>('');
  const [models, setModels] = useState<AIModel[]>(CURATED_GEMINI_MODELS);
  const [modelsLoading, setModelsLoading] = useState<boolean>(true);
  const [verifyingModels, setVerifyingModels] = useState<boolean>(false);

  const [modelPickerOpen, setModelPickerOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [modelGate, setModelGate] = useState<ModelGateRequest | null>(null);

  const initialPrefs = useMemo(() => loadStoredPrefs(), []);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>(
    initialPrefs.defaultProvider || DEFAULT_PROVIDER
  );
  const [selectedModelId, setSelectedModelId] = useState<string>(
    initialPrefs.defaultModelId || DEFAULT_GEMINI_MODEL
  );
  const [paidConsents, setPaidConsents] = useState<string[]>(() => loadPaidModelConsents());

  const [activeToolId, setActiveToolId] = useState<ToolId>('chat');
  const [rolePreset, setRolePreset] = useState<ChatRoleId>('general');
  const [groundingSearch, setGroundingSearch] = useState<boolean>(false);
  const [groundingMaps, setGroundingMaps] = useState<boolean>(false);
  const [temporaryMode, setTemporaryModeState] = useState<boolean>(false);

  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadGuestConversations()
  );
  const [messagesByConv, setMessagesByConv] = useState<Record<string, ChatMessage[]>>(() =>
    loadGuestMessagesMap()
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(() =>
    loadActiveConversationId()
  );
  const [loadingMessages, setLoadingMessages] = useState<boolean>(false);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [activityByMessageId, setActivityByMessageId] = useState<Record<string, LiveActivityState>>(
    {}
  );

  const [studioHealth, setStudioHealth] = useState<StudioHealthSummary | null>(null);
  const [studioHealthLoading, setStudioHealthLoading] = useState<boolean>(false);

  const refreshStudioHealth = useCallback(
    async (forceRefresh = false) => {
      if (isOffline) {
        setStudioHealth((prev) =>
          prev
            ? {
                ...prev,
                overall: 'offline',
                timestamp: new Date().toISOString(),
              }
            : {
                overall: 'offline',
                services: [],
                timestamp: new Date().toISOString(),
              }
        );
        return;
      }
      setStudioHealthLoading(true);
      try {
        const summary = await fetchStudioHealth(forceRefresh);
        setStudioHealth(summary);
      } catch (err) {
        reportRequestFailure(err);
      } finally {
        setStudioHealthLoading(false);
      }
    },
    [isOffline, reportRequestFailure]
  );

  useEffect(() => {
    void refreshStudioHealth();
    const timer = setInterval(() => void refreshStudioHealth(), 60_000);
    return () => clearInterval(timer);
  }, [refreshStudioHealth]);

  const [memories, setMemories] = useState<MemoryItem[]>(() => loadStoredMemories());
  const [personalization, setPersonalization] = useState<PersonalizationSettings>(() =>
    loadPersonalizationSettings()
  );
  const [customInstructions, setCustomInstructions] = useState<CustomInstructions>(() =>
    loadCustomInstructions()
  );
  const [pendingMemorySuggestion, setPendingMemorySuggestion] = useState<{
    content: string;
    category: MemoryCategory;
  } | null>(null);

  const [projects, setProjects] = useState<ProjectItem[]>(() => loadStoredProjects());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const [canvasDocs, setCanvasDocs] = useState<CanvasDocument[]>(() => loadCanvasDocuments());
  const [activeCanvasId, setActiveCanvasId] = useState<string | null>(() => {
    const existing = loadCanvasDocuments();
    return existing[0]?.id ?? null;
  });
  const [splitCanvasOpen, setSplitCanvasOpenState] = useState<boolean>(() =>
    loadSplitCanvasOpen()
  );

  const [personas, setPersonas] = useState<CustomPersona[]>(() => loadStoredPersonas());
  const [activePersonaId, setActivePersonaIdState] = useState<string | null>(() =>
    loadActivePersonaId()
  );
  const [promptSnippets, setPromptSnippets] = useState<PromptSnippet[]>(() =>
    loadStoredPromptSnippets()
  );
  const [studyDecks, setStudyDecks] = useState<StudyDeck[]>(() => loadStoredStudyDecks());
  const [activeStudyDeckId, setActiveStudyDeckId] = useState<string | null>(() => {
    const existing = loadStoredStudyDecks();
    return existing[0]?.id ?? null;
  });
  const [arenaHistory, setArenaHistory] = useState<ArenaComparisonRecord[]>(() =>
    loadArenaHistory()
  );
  const [preferredSettingsTab, setPreferredSettingsTab] = useState<string | null>(null);

  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());

  const [sessionFiles, setSessionFiles] = useState<AttachmentInput[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentInput[]>([]);
  const [guestMigrationCount, setGuestMigrationCount] = useState<number>(() =>
    loadGuestConversations().length
  );
  const [guestMigrationDismissed, setGuestMigrationDismissed] = useState<boolean>(false);

  // Synchronous ref mirrors eliminate stale closures across async streaming turns
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeStreamingMsgIdRef = useRef<string | null>(null);
  const conversationsRef = useRef<Conversation[]>(conversations);
  const messagesByConvRef = useRef<Record<string, ChatMessage[]>>(messagesByConv);
  const activeConvIdRef = useRef<string | null>(activeConversationId);
  const isStreamingRef = useRef<boolean>(isStreaming);
  const temporaryModeRef = useRef<boolean>(temporaryMode);
  const activeProjectIdRef = useRef<string | null>(activeProjectId);
  const activePersonaIdRef = useRef<string | null>(activePersonaId);
  const memoriesRef = useRef<MemoryItem[]>(memories);
  const customInstructionsRef = useRef<CustomInstructions>(customInstructions);
  const personalizationRef = useRef<PersonalizationSettings>(personalization);
  const projectsRef = useRef<ProjectItem[]>(projects);
  const canvasDocsRef = useRef<CanvasDocument[]>(canvasDocs);
  const personasRef = useRef<CustomPersona[]>(personas);
  const promptSnippetsRef = useRef<PromptSnippet[]>(promptSnippets);
  const studyDecksRef = useRef<StudyDeck[]>(studyDecks);
  const paidConsentsRef = useRef<string[]>(paidConsents);
  const providersRef = useRef<AIProviderStatus[]>(providers);
  const modelsRef = useRef<AIModel[]>(models);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);
  useEffect(() => {
    messagesByConvRef.current = messagesByConv;
  }, [messagesByConv]);
  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);
  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);
  useEffect(() => {
    temporaryModeRef.current = temporaryMode;
  }, [temporaryMode]);
  useEffect(() => {
    activeProjectIdRef.current = activeProjectId;
  }, [activeProjectId]);
  useEffect(() => {
    activePersonaIdRef.current = activePersonaId;
  }, [activePersonaId]);
  useEffect(() => {
    memoriesRef.current = memories;
  }, [memories]);
  useEffect(() => {
    customInstructionsRef.current = customInstructions;
  }, [customInstructions]);
  useEffect(() => {
    personalizationRef.current = personalization;
  }, [personalization]);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);
  useEffect(() => {
    canvasDocsRef.current = canvasDocs;
  }, [canvasDocs]);
  useEffect(() => {
    personasRef.current = personas;
  }, [personas]);
  useEffect(() => {
    promptSnippetsRef.current = promptSnippets;
  }, [promptSnippets]);
  useEffect(() => {
    studyDecksRef.current = studyDecks;
  }, [studyDecks]);
  useEffect(() => {
    paidConsentsRef.current = paidConsents;
  }, [paidConsents]);
  useEffect(() => {
    providersRef.current = providers;
  }, [providers]);
  useEffect(() => {
    modelsRef.current = models;
  }, [models]);

  const setActiveConversationSync = useCallback((id: string | null) => {
    activeConvIdRef.current = id;
    setActiveConversationId(id);
    saveActiveConversationId(id);
  }, []);

  const persistGuestSnapshot = useCallback(
    (nextConvs: Conversation[], nextMsgsMap: Record<string, ChatMessage[]>) => {
      if (user) return;
      const persistentConvs = nextConvs.filter((c) => !c.temporary);
      const persistentIds = new Set(persistentConvs.map((c) => c.id));
      const persistentMsgs: Record<string, ChatMessage[]> = {};
      for (const [cid, list] of Object.entries(nextMsgsMap)) {
        if (persistentIds.has(cid)) {
          persistentMsgs[cid] = list;
        }
      }
      saveGuestConversations(persistentConvs);
      saveGuestMessagesMap(persistentMsgs);
    },
    [user]
  );

  const commitConversationAndMessages = useCallback(
    (nextConvs: Conversation[], nextMsgsMap: Record<string, ChatMessage[]>) => {
      conversationsRef.current = nextConvs;
      messagesByConvRef.current = nextMsgsMap;
      setConversations(nextConvs);
      setMessagesByConv(nextMsgsMap);
      persistGuestSnapshot(nextConvs, nextMsgsMap);
    },
    [persistGuestSnapshot]
  );

  const setTemporaryMode = useCallback((enabled: boolean) => {
    temporaryModeRef.current = enabled;
    setTemporaryModeState(enabled);
    if (enabled) {
      setActiveConversationSync(null);
      setPendingAttachments([]);
    }
  }, [setActiveConversationSync]);

  const refreshModelsAndProviders = useCallback(async () => {
    setModelsLoading(true);
    try {
      const [provData, modelData] = await Promise.all([
        fetchProvidersStatus(),
        fetchAvailableModels(),
      ]);
      providersRef.current = provData.providers;
      setProviders(provData.providers);
      if (modelData.models.length > 0) {
        modelsRef.current = modelData.models;
        setModels(modelData.models);
        const hasStoredPref =
          typeof window !== 'undefined' && Boolean(window.localStorage.getItem('nextgen_prefs_v1'));
        if (!hasStoredPref) {
          const current = modelData.models.find((m) => m.id === selectedModelId);
          if (current && current.availability !== 'ready') {
            const firstFreeReady =
              modelData.models.find((m) => m.availability === 'ready' && m.isFreeVerified) ||
              modelData.models.find((m) => m.availability === 'ready');
            if (firstFreeReady) {
              setSelectedProvider(firstFreeReady.provider);
              setSelectedModelId(firstFreeReady.id);
            }
          }
        }
      }
    } catch {
      // Keep fallback models if offline
    } finally {
      setModelsLoading(false);
    }
  }, [selectedModelId]);

  const verifyModels = useCallback(
    async (provider?: ProviderId, modelIds?: string[], allowPaidProbe = false) => {
      setVerifyingModels(true);
      try {
        const result = await verifyModelsAvailability(provider, modelIds, allowPaidProbe);
        providersRef.current = result.providers;
        setProviders(result.providers);
        if (result.models.length > 0) {
          modelsRef.current = result.models;
          setModels(result.models);
        }
        addToast(
          'success',
          allowPaidProbe
            ? 'Verified models including requested paid-tier probe.'
            : 'Verified free/accessible models (paid models require explicit permission).'
        );
      } catch (err) {
        addToast(
          'error',
          err instanceof Error ? err.message : 'Unable to verify models right now.'
        );
      } finally {
        setVerifyingModels(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    void refreshModelsAndProviders();
  }, [refreshModelsAndProviders]);

  useEffect(() => {
    const onRestored = () => {
      void refreshModelsAndProviders();
      void refreshStudioHealth(true);
    };
    window.addEventListener('nextgen-connection-restored', onRestored);
    return () => window.removeEventListener('nextgen-connection-restored', onRestored);
  }, [refreshModelsAndProviders, refreshStudioHealth]);

  // Sync user profile, conversations, memories, projects, and canvas docs
  useEffect(() => {
    if (!user) {
      const guestConvs = loadGuestConversations();
      const guestMsgs = loadGuestMessagesMap();
      conversationsRef.current = guestConvs;
      messagesByConvRef.current = guestMsgs;
      setConversations(guestConvs);
      setMessagesByConv(guestMsgs);
      setGuestMigrationCount(guestConvs.length);
      setActiveConversationSync(
        activeConvIdRef.current && guestConvs.some((c) => c.id === activeConvIdRef.current)
          ? activeConvIdRef.current
          : null
      );
      return;
    }

    setGuestMigrationCount(loadGuestConversations().length);

    let cancelled = false;
    void (async () => {
      try {
        const [
          profile,
          cloudMemories,
          cloudProjects,
          cloudDocs,
          cloudPersonas,
          cloudSnippets,
          cloudDecks,
        ] = await Promise.all([
          getCloudUserProfile(user.uid),
          loadCloudMemories(user.uid).catch(() => []),
          loadCloudProjects(user.uid).catch(() => []),
          loadCloudCanvasDocuments(user.uid).catch(() => []),
          loadCloudPersonas(user.uid).catch(() => []),
          loadCloudPromptSnippets(user.uid).catch(() => []),
          loadCloudStudyDecks(user.uid).catch(() => []),
        ]);
        if (cancelled) return;

        if (profile) {
          setTheme(profile.theme);
          setSelectedProvider(profile.defaultProvider);
          setSelectedModelId(profile.defaultModelId);
          setCustomInstructions(profile.customInstructions);
          setPersonalization(profile.personalization);
          saveCustomInstructions(profile.customInstructions);
          savePersonalizationSettings(profile.personalization);
        } else {
          await upsertCloudUserProfile(user, {
            theme,
            defaultProvider: selectedProvider,
            defaultModelId: selectedModelId,
            customInstructions: customInstructionsRef.current,
            personalization: personalizationRef.current,
          });
        }

        if (cloudMemories.length > 0) {
          setMemories(cloudMemories);
          saveStoredMemories(cloudMemories);
        }
        if (cloudProjects.length > 0) {
          setProjects(cloudProjects);
          saveStoredProjects(cloudProjects);
        }
        if (cloudDocs.length > 0) {
          setCanvasDocs(cloudDocs);
          saveCanvasDocuments(cloudDocs);
          setActiveCanvasId((prev) => prev || cloudDocs[0].id);
        }
        if (cloudPersonas.length > 0) {
          setPersonas(cloudPersonas);
          personasRef.current = cloudPersonas;
          saveStoredPersonas(cloudPersonas);
        }
        if (cloudSnippets.length > 0) {
          setPromptSnippets(cloudSnippets);
          promptSnippetsRef.current = cloudSnippets;
          saveStoredPromptSnippets(cloudSnippets);
        }
        if (cloudDecks.length > 0) {
          setStudyDecks(cloudDecks);
          studyDecksRef.current = cloudDecks;
          saveStoredStudyDecks(cloudDecks);
          setActiveStudyDeckId((prev) => prev || cloudDecks[0].id);
        }
      } catch (err) {
        console.error(err);
      }
    })();

    const unsub = subscribeUserConversations(
      user.uid,
      (cloudConvs) => {
        // Preserve any active in-memory temporary conversation in the session
        const activeTemp = conversationsRef.current.filter((c) => c.temporary);
        const merged = [...activeTemp, ...cloudConvs];
        conversationsRef.current = merged;
        setConversations(merged);
      },
      (err) => {
        addToast('error', err.message);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [user]);

  useEffect(() => {
    saveStoredPrefs({
      defaultProvider: selectedProvider,
      defaultModelId: selectedModelId,
    });
    if (user) {
      void upsertCloudUserProfile(user, {
        theme,
        defaultProvider: selectedProvider,
        defaultModelId: selectedModelId,
        customInstructions,
        personalization,
      }).catch(() => {});
    }
  }, [theme, selectedProvider, selectedModelId, customInstructions, personalization, user]);

  const enterWorkspace = useCallback((target: AppSection = 'chat') => {
    saveHasEnteredApp(true);
    setSection(target);
  }, []);

  const selectModel = useCallback(
    (provider: ProviderId, modelId: string, persistDefault = true) => {
      setSelectedProvider(provider);
      setSelectedModelId(modelId);
      if (persistDefault) {
        saveStoredPrefs({ defaultProvider: provider, defaultModelId: modelId });
      }
    },
    []
  );

  const confirmPaidModel = useCallback(
    (model: AIModel) => {
      const next = Array.from(new Set([...paidConsentsRef.current, model.id]));
      paidConsentsRef.current = next;
      setPaidConsents(next);
      savePaidModelConsents(next);
      selectModel(model.provider, model.id, true);
      setModelPickerOpen(false);
      addToast('success', `Active model switched to ${model.name} (conversation context preserved).`);
    },
    [selectModel, addToast]
  );

  const requestUseModel = useCallback(
    (model: AIModel, options?: { navigateToChat?: boolean }) => {
      const provStatus = providersRef.current.find((p) => p.id === model.provider);
      const provReady = provStatus ? provStatus.available : model.availability !== 'needs-key';

      if (!provReady || model.availability === 'needs-key') {
        setModelGate({
          kind: model.provider === 'openrouter' ? 'openrouter-key' : 'gemini-key',
          model,
        });
        return;
      }

      if (
        model.availability === 'unavailable' ||
        model.verificationStatus === 'unavailable' ||
        model.verificationStatus === 'unauthorized'
      ) {
        const suggested =
          modelsRef.current.find((m) => m.availability === 'ready' && m.isFreeVerified) ||
          modelsRef.current.find((m) => m.availability === 'ready');
        setModelGate({
          kind: 'unavailable',
          model,
          reason:
            model.verificationNote ||
            `${model.name} could not be accessed with the currently configured API key.`,
          suggestedModel: suggested,
        });
        return;
      }

      const needsPaidConfirm =
        (model.requiresPaidTier ||
          model.availability === 'paid-tier' ||
          model.pricingTier === 'paid' ||
          model.verificationStatus === 'paid-tier-required') &&
        !paidConsentsRef.current.includes(model.id);

      if (needsPaidConfirm) {
        setModelGate({ kind: 'paid-consent', model });
        return;
      }

      selectModel(model.provider, model.id, true);
      setModelPickerOpen(false);
      addToast('success', `Switched model to ${model.name} (conversation context preserved).`);
      if (options?.navigateToChat) {
        saveHasEnteredApp(true);
        setSection('chat');
      }
    },
    [selectModel, addToast]
  );

  const connectProviderKey = useCallback(
    async (provider: ProviderId, apiKey: string) => {
      const result = await validateAndConnectProviderKey(provider, apiKey);
      if (result.providers.length > 0) {
        providersRef.current = result.providers;
        setProviders(result.providers);
      }
      if (result.valid) {
        await refreshModelsAndProviders();
        addToast('success', result.message);
      } else {
        addToast('error', result.message);
      }
      return { valid: result.valid, message: result.message };
    },
    [addToast, refreshModelsAndProviders]
  );

  const disconnectProviderKey = useCallback(
    async (provider: ProviderId) => {
      const nextProviders = await disconnectProviderSessionKey(provider);
      providersRef.current = nextProviders;
      setProviders(nextProviders);
      await refreshModelsAndProviders();
      addToast(
        'info',
        `Disconnected session key for ${provider === 'gemini' ? 'Google Gemini' : 'OpenRouter'}.`
      );
    },
    [addToast, refreshModelsAndProviders]
  );

  const openConversation = useCallback(
    async (conversationId: string) => {
      setActiveConversationSync(conversationId);
      setSection('chat');
      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (conv) {
        setTemporaryModeState(Boolean(conv.temporary));
        temporaryModeRef.current = Boolean(conv.temporary);
        setSelectedProvider(conv.provider);
        setSelectedModelId(conv.modelId);
        if (conv.projectId) {
          setActiveProjectId(conv.projectId);
        }
        const nextPersonaId =
          conv.personaId && personasRef.current.some((p) => p.id === conv.personaId)
            ? conv.personaId
            : null;
        activePersonaIdRef.current = nextPersonaId;
        setActivePersonaIdState(nextPersonaId);
        saveActivePersonaId(nextPersonaId);
      }
      if (user && !conv?.temporary) {
        setLoadingMessages(true);
        try {
          const cloudMsgs = await loadCloudMessages(user.uid, conversationId);
          const nextMap = { ...messagesByConvRef.current, [conversationId]: cloudMsgs };
          messagesByConvRef.current = nextMap;
          setMessagesByConv(nextMap);
        } catch (err) {
          addToast(
            'error',
            err instanceof Error ? err.message : 'Unable to load conversation messages.'
          );
        } finally {
          setLoadingMessages(false);
        }
      }
    },
    [user, addToast, setActiveConversationSync]
  );

  const startNewConversation = useCallback(
    (toolId: ToolId = 'chat') => {
      saveHasEnteredApp(true);
      setActiveConversationSync(null);
      setActiveToolId(toolId);
      setPendingAttachments([]);
      setSection('chat');
    },
    [setActiveConversationSync]
  );

  // Global keyboard shortcuts: Cmd/Ctrl+K (Command Palette), Cmd/Ctrl+N or Alt+N (New Chat), Alt+M (Model Selector)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;

      if (mod && !e.altKey && !e.shiftKey && key === 'k') {
        e.preventDefault();
        setModelPickerOpen(false);
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (e.altKey && !mod && key === 'm') {
        e.preventDefault();
        setCommandPaletteOpen(false);
        saveHasEnteredApp(true);
        setModelPickerOpen(true);
        return;
      }

      if ((mod && !e.altKey && !e.shiftKey && key === 'n') || (e.altKey && !mod && key === 'n')) {
        e.preventDefault();
        setCommandPaletteOpen(false);
        setModelPickerOpen(false);
        startNewConversation('chat');
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [startNewConversation]);

  const renameConversation = useCallback(
    async (conversationId: string, newTitle: string) => {
      const clean = sanitizeConversationTitle(newTitle);
      const now = new Date().toISOString();

      const nextConvs = conversationsRef.current.map((c) =>
        c.id === conversationId ? { ...c, title: clean, autoTitled: true, updatedAt: now } : c
      );
      const updatedConv = nextConvs.find((c) => c.id === conversationId);
      commitConversationAndMessages(nextConvs, messagesByConvRef.current);

      if (user && updatedConv && !updatedConv.temporary) {
        await saveCloudConversation(user.uid, updatedConv);
      }
      addToast('success', 'Conversation renamed.');
    },
    [user, commitConversationAndMessages, addToast]
  );

  const assignConversationProject = useCallback(
    async (conversationId: string, projectId: string | null) => {
      const now = new Date().toISOString();
      const nextConvs = conversationsRef.current.map((c) =>
        c.id === conversationId
          ? { ...c, projectId: projectId ?? undefined, updatedAt: now }
          : c
      );
      const updatedConv = nextConvs.find((c) => c.id === conversationId);
      commitConversationAndMessages(nextConvs, messagesByConvRef.current);
      setActiveProjectId(projectId);

      if (user && updatedConv && !updatedConv.temporary) {
        await saveCloudConversation(user.uid, updatedConv);
      }

      const proj = projectId
        ? projectsRef.current.find((p) => p.id === projectId)
        : null;
      addToast(
        'info',
        proj ? `Moved conversation to "${proj.name}".` : 'Removed conversation from folder.'
      );
    },
    [user, commitConversationAndMessages, addToast]
  );

  const togglePinConversation = useCallback(
    async (conversationId: string) => {
      const now = new Date().toISOString();

      const nextConvs = conversationsRef.current.map((c) =>
        c.id === conversationId ? { ...c, pinned: !c.pinned, updatedAt: now } : c
      );
      const updatedConv = nextConvs.find((c) => c.id === conversationId);
      commitConversationAndMessages(nextConvs, messagesByConvRef.current);

      if (user && updatedConv && !updatedConv.temporary) {
        await saveCloudConversation(user.uid, updatedConv);
      }
      addToast('info', updatedConv?.pinned ? 'Conversation pinned.' : 'Conversation unpinned.');
    },
    [user, commitConversationAndMessages, addToast]
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      const removed = conversationsRef.current.find((c) => c.id === conversationId);
      const nextConvs = conversationsRef.current.filter((c) => c.id !== conversationId);
      const nextMsgs = { ...messagesByConvRef.current };
      delete nextMsgs[conversationId];

      commitConversationAndMessages(nextConvs, nextMsgs);
      if (activeConvIdRef.current === conversationId) {
        setActiveConversationSync(null);
      }

      if (user && !removed?.temporary) {
        await deleteCloudConversation(user.uid, conversationId);
      }
      addToast('info', 'Conversation deleted.');
    },
    [user, commitConversationAndMessages, setActiveConversationSync, addToast]
  );

  const clearAllConversations = useCallback(async () => {
    commitConversationAndMessages([], {});
    setActiveConversationSync(null);
    if (!user) {
      clearGuestHistoryStorage();
      setGuestMigrationCount(0);
    } else {
      await clearAllCloudConversations(user.uid);
    }
    addToast('info', 'Conversation history cleared.');
  }, [user, commitConversationAndMessages, setActiveConversationSync, addToast]);

  const exportConversation = useCallback(
    async (conversationId: string, format: 'json' | 'markdown') => {
      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv) {
        addToast('error', 'Select or start a conversation before exporting.');
        return;
      }

      let msgs = messagesByConvRef.current[conversationId] ?? [];
      if (user && !conv.temporary && msgs.length === 0) {
        try {
          msgs = await loadCloudMessages(user.uid, conversationId);
        } catch {
          msgs = [];
        }
      }

      if (format === 'json') {
        const content = exportConversationToJson(conv, msgs);
        triggerTextFileDownload(
          buildSafeExportFileName(conv.title, 'json'),
          content,
          'application/json;charset=utf-8'
        );
        addToast('success', `Exported "${conv.title}" as JSON.`);
      } else {
        const content = exportConversationToMarkdown(conv, msgs);
        triggerTextFileDownload(
          buildSafeExportFileName(conv.title, 'md'),
          content,
          'text/markdown;charset=utf-8'
        );
        addToast('success', `Exported "${conv.title}" as Markdown.`);
      }
    },
    [user, addToast]
  );

  const exportAllConversations = useCallback(async () => {
    const exportable = conversationsRef.current.filter((c) => !c.temporary);
    if (exportable.length === 0) {
      addToast('info', 'No saved conversations to export yet.');
      return;
    }

    const fullMessagesMap: Record<string, ChatMessage[]> = { ...messagesByConvRef.current };
    if (user) {
      for (const conv of exportable) {
        if (!fullMessagesMap[conv.id]) {
          try {
            fullMessagesMap[conv.id] = await loadCloudMessages(user.uid, conv.id);
          } catch {
            fullMessagesMap[conv.id] = [];
          }
        }
      }
    }

    const json = exportAllConversationsToJson(exportable, fullMessagesMap);
    triggerTextFileDownload(
      `nextgen-ai-history-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json;charset=utf-8'
    );
    addToast(
      'success',
      `Exported ${exportable.length} conversation${exportable.length === 1 ? '' : 's'} as JSON.`
    );
  }, [user, addToast]);

  const importConversationsFromFile = useCallback(
    async (file: File) => {
      if (file.size > 15 * 1024 * 1024) {
        addToast('error', 'Import file must be 15 MB or smaller.');
        return;
      }

      const rawText = await file.text();
      const { conversations: importedEntries } = parseImportedConversationFile(
        file.name,
        rawText,
        generateId
      );

      const importedConvs = importedEntries.map((entry) => entry.conversation);
      const nextMsgsMap = { ...messagesByConvRef.current };
      for (const entry of importedEntries) {
        nextMsgsMap[entry.conversation.id] = entry.messages;
      }

      const nextConvs = [...importedConvs, ...conversationsRef.current].sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      );

      commitConversationAndMessages(nextConvs, nextMsgsMap);

      if (user) {
        for (const entry of importedEntries) {
          await saveCloudConversation(user.uid, entry.conversation);
          for (const msg of entry.messages) {
            await saveCloudMessage(user.uid, msg);
          }
        }
      }

      const first = importedEntries[0].conversation;
      setTemporaryModeState(false);
      temporaryModeRef.current = false;
      setActiveConversationSync(first.id);
      setSelectedProvider(first.provider);
      setSelectedModelId(first.modelId);
      saveHasEnteredApp(true);
      setSection('chat');

      addToast(
        'success',
        `Imported ${importedEntries.length} conversation${importedEntries.length === 1 ? '' : 's'} from "${file.name}".`
      );
    },
    [user, commitConversationAndMessages, setActiveConversationSync, addToast]
  );

  // Memory management helpers
  const addMemory = useCallback(
    async (
      content: string,
      category: MemoryCategory = 'note',
      source: MemoryItem['source'] = 'manual'
    ): Promise<boolean> => {
      const clean = content.trim().slice(0, 400);
      if (!clean) return false;
      if (containsSensitiveSecret(clean)) {
        addToast(
          'error',
          'Sensitive secrets (API keys, passwords, tokens, card numbers) cannot be saved to Memory.'
        );
        return false;
      }
      const existing = memoriesRef.current.find(
        (m) => m.content.toLowerCase() === clean.toLowerCase()
      );
      if (existing) {
        addToast('info', 'That memory is already saved.');
        return true;
      }
      const now = new Date().toISOString();
      const item: MemoryItem = {
        id: generateId(),
        content: clean,
        category,
        active: true,
        source,
        createdAt: now,
        updatedAt: now,
      };
      const next = [item, ...memoriesRef.current];
      memoriesRef.current = next;
      setMemories(next);
      saveStoredMemories(next);
      if (user) {
        void saveCloudMemory(user.uid, item).catch(() => {});
      }
      return true;
    },
    [user, addToast]
  );

  const updateMemory = useCallback(
    async (id: string, patch: Partial<Pick<MemoryItem, 'content' | 'category' | 'active'>>) => {
      if (patch.content && containsSensitiveSecret(patch.content)) {
        addToast('error', 'Memory cannot store API keys, passwords, or secrets.');
        return;
      }
      const now = new Date().toISOString();
      let updatedItem: MemoryItem | null = null;
      const next = memoriesRef.current.map((m) => {
        if (m.id === id) {
          updatedItem = {
            ...m,
            ...patch,
            content: patch.content !== undefined ? patch.content.trim().slice(0, 400) : m.content,
            updatedAt: now,
          };
          return updatedItem;
        }
        return m;
      });
      memoriesRef.current = next;
      setMemories(next);
      saveStoredMemories(next);
      if (user && updatedItem) {
        void saveCloudMemory(user.uid, updatedItem).catch(() => {});
      }
    },
    [user, addToast]
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      const next = memoriesRef.current.filter((m) => m.id !== id);
      memoriesRef.current = next;
      setMemories(next);
      saveStoredMemories(next);
      if (user) {
        void deleteCloudMemory(user.uid, id).catch(() => {});
      }
    },
    [user]
  );

  const clearMemories = useCallback(async () => {
    const ids = memoriesRef.current.map((m) => m.id);
    memoriesRef.current = [];
    setMemories([]);
    saveStoredMemories([]);
    if (user) {
      for (const id of ids) {
        void deleteCloudMemory(user.uid, id).catch(() => {});
      }
    }
    addToast('info', 'All saved memories cleared.');
  }, [user, addToast]);

  const acceptMemorySuggestion = useCallback(async () => {
    if (!pendingMemorySuggestion) return;
    const saved = await addMemory(
      pendingMemorySuggestion.content,
      pendingMemorySuggestion.category,
      'auto'
    );
    setPendingMemorySuggestion(null);
    if (saved) {
      addToast('success', 'Saved preference to Memory.');
    }
  }, [pendingMemorySuggestion, addMemory, addToast]);

  const dismissMemorySuggestion = useCallback(() => {
    setPendingMemorySuggestion(null);
  }, []);

  const updateCustomInstructions = useCallback(
    async (next: CustomInstructions) => {
      customInstructionsRef.current = next;
      setCustomInstructions(next);
      saveCustomInstructions(next);
      addToast('success', 'Custom instructions updated.');
    },
    [addToast]
  );

  const updatePersonalization = useCallback(
    async (next: PersonalizationSettings) => {
      personalizationRef.current = next;
      setPersonalization(next);
      savePersonalizationSettings(next);
    },
    []
  );

  // Projects CRUD
  const createProject = useCallback(
    async (input: {
      name: string;
      description?: string;
      instructions?: string;
      color?: string;
    }): Promise<ProjectItem> => {
      const now = new Date().toISOString();
      const item: ProjectItem = {
        id: generateId(),
        name: (input.name || 'Untitled Project').trim().slice(0, 80),
        description: (input.description || '').trim().slice(0, 300),
        instructions: (input.instructions || '').trim().slice(0, 1500),
        color: input.color || '#7c3aed',
        createdAt: now,
        updatedAt: now,
      };
      const next = [item, ...projectsRef.current];
      projectsRef.current = next;
      setProjects(next);
      saveStoredProjects(next);
      setActiveProjectId(item.id);
      if (user) {
        void saveCloudProject(user.uid, item).catch(() => {});
      }
      addToast('success', `Project "${item.name}" created.`);
      return item;
    },
    [user, addToast]
  );

  const updateProject = useCallback(
    async (id: string, patch: Partial<ProjectItem>) => {
      const now = new Date().toISOString();
      let updated: ProjectItem | null = null;
      const next = projectsRef.current.map((p) => {
        if (p.id === id) {
          updated = { ...p, ...patch, updatedAt: now };
          return updated;
        }
        return p;
      });
      projectsRef.current = next;
      setProjects(next);
      saveStoredProjects(next);
      if (user && updated) {
        void saveCloudProject(user.uid, updated).catch(() => {});
      }
    },
    [user]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      const next = projectsRef.current.filter((p) => p.id !== id);
      projectsRef.current = next;
      setProjects(next);
      saveStoredProjects(next);
      if (activeProjectIdRef.current === id) {
        setActiveProjectId(null);
      }
      if (user) {
        void deleteCloudProject(user.uid, id).catch(() => {});
      }
      addToast('info', 'Project removed.');
    },
    [user, addToast]
  );

  // Canvas Documents CRUD & AI Assist
  const createCanvasDoc = useCallback(
    async (input?: {
      title?: string;
      content?: string;
      language?: string;
      sourceMessageId?: string;
      conversationId?: string;
    }): Promise<CanvasDocument> => {
      const now = new Date().toISOString();
      const docItem: CanvasDocument = {
        id: generateId(),
        title: (input?.title || 'Untitled Canvas Document').trim().slice(0, 140),
        content: input?.content ?? '',
        language: input?.language || 'markdown',
        sourceMessageId: input?.sourceMessageId,
        conversationId: input?.conversationId,
        projectId: activeProjectIdRef.current ?? undefined,
        createdAt: now,
        updatedAt: now,
      };
      const next = [docItem, ...canvasDocsRef.current];
      canvasDocsRef.current = next;
      setCanvasDocs(next);
      saveCanvasDocuments(next);
      setActiveCanvasId(docItem.id);
      if (user) {
        void saveCloudCanvasDocument(user.uid, docItem).catch(() => {});
      }
      return docItem;
    },
    [user]
  );

  const updateCanvasDoc = useCallback(
    async (id: string, patch: Partial<CanvasDocument>) => {
      const now = new Date().toISOString();
      let updated: CanvasDocument | null = null;
      const next = canvasDocsRef.current.map((d) => {
        if (d.id === id) {
          updated = { ...d, ...patch, updatedAt: now };
          return updated;
        }
        return d;
      });
      canvasDocsRef.current = next;
      setCanvasDocs(next);
      saveCanvasDocuments(next);
      if (user && updated) {
        void saveCloudCanvasDocument(user.uid, updated).catch(() => {});
      }
    },
    [user]
  );

  const deleteCanvasDoc = useCallback(
    async (id: string) => {
      const next = canvasDocsRef.current.filter((d) => d.id !== id);
      canvasDocsRef.current = next;
      setCanvasDocs(next);
      saveCanvasDocuments(next);
      if (activeCanvasId === id) {
        setActiveCanvasId(next[0]?.id ?? null);
      }
      if (user) {
        void deleteCloudCanvasDocument(user.uid, id).catch(() => {});
      }
      addToast('info', 'Canvas document deleted.');
    },
    [user, activeCanvasId, addToast]
  );

  const openInCanvas = useCallback(
    async (payload: {
      title?: string;
      content: string;
      sourceMessageId?: string;
      conversationId?: string;
    }) => {
      const existing = payload.sourceMessageId
        ? canvasDocsRef.current.find((d) => d.sourceMessageId === payload.sourceMessageId)
        : null;
      if (existing) {
        setActiveCanvasId(existing.id);
      } else {
        await createCanvasDoc({
          title: payload.title || generateFallbackTopicTitle(payload.content.slice(0, 120)),
          content: payload.content,
          sourceMessageId: payload.sourceMessageId,
          conversationId: payload.conversationId,
        });
      }
      saveHasEnteredApp(true);
      setSection('canvas');
    },
    [createCanvasDoc]
  );

  const runCanvasAssist = useCallback(
    async (
      docId: string,
      action: 'rewrite' | 'polish' | 'summarize' | 'expand' | 'clean' | 'custom',
      instruction?: string
    ): Promise<CanvasDocument | null> => {
      const docItem = canvasDocsRef.current.find((d) => d.id === docId);
      if (!docItem) return null;
      const res = await assistCanvasDocument({
        action,
        content: docItem.content,
        instruction,
        provider: selectedProvider,
        modelId: selectedModelId,
      });
      await updateCanvasDoc(docId, { content: res.text });
      addToast('success', `Canvas updated (${action}).`);
      return canvasDocsRef.current.find((d) => d.id === docId) ?? null;
    },
    [selectedProvider, selectedModelId, updateCanvasDoc, addToast]
  );

  const setSplitCanvasOpen = useCallback(
    (open: boolean) => {
      setSplitCanvasOpenState(open);
      saveSplitCanvasOpen(open);
      if (open && !activeCanvasId && canvasDocsRef.current.length === 0) {
        void createCanvasDoc({
          title: 'Workspace Scratchpad',
          content: '# Workspace Notes\n\nCo-edit notes, specs, or HTML/SVG prototypes right beside AI Chat.',
          language: 'markdown',
        });
      } else if (open && !activeCanvasId && canvasDocsRef.current[0]) {
        setActiveCanvasId(canvasDocsRef.current[0].id);
      }
    },
    [activeCanvasId, createCanvasDoc]
  );

  const setActivePersonaId = useCallback(
    (id: string | null) => {
      activePersonaIdRef.current = id;
      setActivePersonaIdState(id);
      saveActivePersonaId(id);
      if (id) {
        const persona = personasRef.current.find((p) => p.id === id);
        if (persona?.preferredProvider && persona.preferredModelId) {
          setSelectedProvider(persona.preferredProvider);
          setSelectedModelId(persona.preferredModelId);
        }
      }
    },
    []
  );

  const createPersona = useCallback(
    async (input: {
      name: string;
      tagline?: string;
      instructions: string;
      preferredProvider?: ProviderId;
      preferredModelId?: string;
      accentColor?: string;
    }): Promise<CustomPersona> => {
      const now = new Date().toISOString();
      const item: CustomPersona = {
        id: generateId(),
        name: (input.name || 'Custom Persona').trim().slice(0, 120),
        tagline: (input.tagline || '').trim().slice(0, 240),
        instructions: (input.instructions || '').trim().slice(0, 4000),
        preferredProvider: input.preferredProvider,
        preferredModelId: input.preferredModelId,
        accentColor: input.accentColor || '#22d3ee',
        createdAt: now,
        updatedAt: now,
      };
      const next = [item, ...personasRef.current];
      personasRef.current = next;
      setPersonas(next);
      saveStoredPersonas(next);
      if (user) {
        void saveCloudPersona(user.uid, item).catch(() => {});
      }
      addToast('success', `Persona "${item.name}" created.`);
      return item;
    },
    [user, addToast]
  );

  const updatePersona = useCallback(
    async (id: string, patch: Partial<CustomPersona>) => {
      const now = new Date().toISOString();
      let updated: CustomPersona | null = null;
      const next = personasRef.current.map((p) => {
        if (p.id === id) {
          updated = { ...p, ...patch, updatedAt: now };
          return updated;
        }
        return p;
      });
      personasRef.current = next;
      setPersonas(next);
      saveStoredPersonas(next);
      if (user && updated) {
        void saveCloudPersona(user.uid, updated).catch(() => {});
      }
    },
    [user]
  );

  const deletePersona = useCallback(
    async (id: string) => {
      const next = personasRef.current.filter((p) => p.id !== id);
      personasRef.current = next;
      setPersonas(next);
      saveStoredPersonas(next);
      if (activePersonaIdRef.current === id) {
        setActivePersonaId(null);
      }
      if (user) {
        void deleteCloudPersona(user.uid, id).catch(() => {});
      }
      addToast('info', 'Persona removed.');
    },
    [user, setActivePersonaId, addToast]
  );

  const restoreStarterPersonas = useCallback(async () => {
    const now = new Date().toISOString();
    const existingIds = new Set(personasRef.current.map((p) => p.id));
    const missing = STARTER_PERSONAS.filter((p) => !existingIds.has(p.id)).map((p) => ({
      ...p,
      createdAt: now,
      updatedAt: now,
    }));
    if (missing.length === 0) {
      addToast('info', 'All starter personas are already present.');
      return;
    }
    const next = [...personasRef.current, ...missing];
    personasRef.current = next;
    setPersonas(next);
    saveStoredPersonas(next);
    if (user) {
      for (const p of missing) {
        void saveCloudPersona(user.uid, p).catch(() => {});
      }
    }
    addToast('success', `Restored ${missing.length} starter persona${missing.length === 1 ? '' : 's'}.`);
  }, [user, addToast]);

  const createPromptSnippet = useCallback(
    async (input: {
      slug: string;
      title: string;
      category?: string;
      content: string;
    }): Promise<PromptSnippet> => {
      const now = new Date().toISOString();
      const item: PromptSnippet = {
        id: generateId(),
        slug: sanitizeSlug(input.slug || input.title || 'prompt') || 'prompt',
        title: (input.title || 'Prompt Snippet').trim().slice(0, 120),
        category: (input.category || 'General').trim().slice(0, 64),
        content: (input.content || '').slice(0, 8000),
        usageCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      const next = [item, ...promptSnippetsRef.current];
      promptSnippetsRef.current = next;
      setPromptSnippets(next);
      saveStoredPromptSnippets(next);
      if (user) {
        void saveCloudPromptSnippet(user.uid, item).catch(() => {});
      }
      addToast('success', `Saved slash prompt /${item.slug}.`);
      return item;
    },
    [user, addToast]
  );

  const updatePromptSnippet = useCallback(
    async (id: string, patch: Partial<PromptSnippet>) => {
      const now = new Date().toISOString();
      let updated: PromptSnippet | null = null;
      const next = promptSnippetsRef.current.map((s) => {
        if (s.id === id) {
          updated = {
            ...s,
            ...patch,
            slug: patch.slug !== undefined ? sanitizeSlug(patch.slug) || s.slug : s.slug,
            updatedAt: now,
          };
          return updated;
        }
        return s;
      });
      promptSnippetsRef.current = next;
      setPromptSnippets(next);
      saveStoredPromptSnippets(next);
      if (user && updated) {
        void saveCloudPromptSnippet(user.uid, updated).catch(() => {});
      }
    },
    [user]
  );

  const deletePromptSnippet = useCallback(
    async (id: string) => {
      const next = promptSnippetsRef.current.filter((s) => s.id !== id);
      promptSnippetsRef.current = next;
      setPromptSnippets(next);
      saveStoredPromptSnippets(next);
      if (user) {
        void deleteCloudPromptSnippet(user.uid, id).catch(() => {});
      }
      addToast('info', 'Slash prompt removed.');
    },
    [user, addToast]
  );

  const incrementSnippetUsage = useCallback(
    async (id: string) => {
      const target = promptSnippetsRef.current.find((s) => s.id === id);
      if (!target) return;
      await updatePromptSnippet(id, { usageCount: (target.usageCount || 0) + 1 });
    },
    [updatePromptSnippet]
  );

  const restoreStarterSnippets = useCallback(async () => {
    const now = new Date().toISOString();
    const existingSlugs = new Set(promptSnippetsRef.current.map((s) => s.slug.toLowerCase()));
    const missing = STARTER_PROMPT_SNIPPETS.filter(
      (s) => !existingSlugs.has(s.slug.toLowerCase())
    ).map((s) => ({
      ...s,
      createdAt: now,
      updatedAt: now,
    }));
    if (missing.length === 0) {
      addToast('info', 'All starter slash commands are already present.');
      return;
    }
    const next = [...promptSnippetsRef.current, ...missing];
    promptSnippetsRef.current = next;
    setPromptSnippets(next);
    saveStoredPromptSnippets(next);
    if (user) {
      for (const s of missing) {
        void saveCloudPromptSnippet(user.uid, s).catch(() => {});
      }
    }
    addToast('success', `Restored ${missing.length} starter slash prompt${missing.length === 1 ? '' : 's'}.`);
  }, [user, addToast]);

  const createStudyDeck = useCallback(
    async (input: {
      title: string;
      topic?: string;
      sourceConversationId?: string;
      cards?: StudyFlashcard[];
    }): Promise<StudyDeck> => {
      const now = new Date().toISOString();
      const deck: StudyDeck = {
        id: generateId(),
        title: (input.title || 'New Study Deck').trim().slice(0, 160),
        topic: (input.topic || input.title || 'General').trim().slice(0, 160),
        sourceConversationId: input.sourceConversationId,
        cards: input.cards ?? [],
        createdAt: now,
        updatedAt: now,
      };
      const next = [deck, ...studyDecksRef.current];
      studyDecksRef.current = next;
      setStudyDecks(next);
      saveStoredStudyDecks(next);
      setActiveStudyDeckId(deck.id);
      if (user) {
        void saveCloudStudyDeck(user.uid, deck).catch(() => {});
      }
      return deck;
    },
    [user]
  );

  const updateStudyDeck = useCallback(
    async (id: string, patch: Partial<StudyDeck>) => {
      const now = new Date().toISOString();
      let updated: StudyDeck | null = null;
      const next = studyDecksRef.current.map((d) => {
        if (d.id === id) {
          updated = { ...d, ...patch, updatedAt: now };
          return updated;
        }
        return d;
      });
      studyDecksRef.current = next;
      setStudyDecks(next);
      saveStoredStudyDecks(next);
      if (user && updated) {
        void saveCloudStudyDeck(user.uid, updated).catch(() => {});
      }
    },
    [user]
  );

  const deleteStudyDeck = useCallback(
    async (id: string) => {
      const next = studyDecksRef.current.filter((d) => d.id !== id);
      studyDecksRef.current = next;
      setStudyDecks(next);
      saveStoredStudyDecks(next);
      if (activeStudyDeckId === id) {
        setActiveStudyDeckId(next[0]?.id ?? null);
      }
      if (user) {
        void deleteCloudStudyDeck(user.uid, id).catch(() => {});
      }
      addToast('info', 'Study deck deleted.');
    },
    [user, activeStudyDeckId, addToast]
  );

  const rateFlashcard = useCallback(
    async (deckId: string, cardId: string, rating: FlashcardRating) => {
      const targetDeck = studyDecksRef.current.find((d) => d.id === deckId);
      if (!targetDeck) return;
      const updatedCards = targetDeck.cards.map((c) =>
        c.id === cardId ? scheduleFlashcardReview(c, rating) : c
      );
      await updateStudyDeck(deckId, { cards: updatedCards });
    },
    [updateStudyDeck]
  );

  const generateAndSaveStudyDeck = useCallback(
    async (input: {
      topic?: string;
      sourceText?: string;
      cardCount?: number;
      sourceConversationId?: string;
    }): Promise<StudyDeck> => {
      const generated = await generateStudyDeckAI({
        topic: input.topic,
        sourceText: input.sourceText,
        cardCount: input.cardCount,
        provider: selectedProvider,
        modelId: selectedModelId,
      });
      const deck = await createStudyDeck({
        title: generated.title,
        topic: generated.topic,
        sourceConversationId: input.sourceConversationId,
        cards: generated.cards,
      });
      addToast('success', `Created "${deck.title}" (${deck.cards.length} cards).`);
      return deck;
    },
    [selectedProvider, selectedModelId, createStudyDeck, addToast]
  );

  const createStudyDeckFromConversation = useCallback(
    async (conversationId: string, cardCount = 8): Promise<StudyDeck> => {
      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      let msgs = messagesByConvRef.current[conversationId] ?? [];
      if (user && conv && !conv.temporary && msgs.length === 0) {
        msgs = await loadCloudMessages(user.uid, conversationId).catch(() => []);
      }
      const sourceText = msgs
        .filter((m) => m.content.trim())
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
        .join('\n\n')
        .slice(0, 16000);
      if (!sourceText.trim()) {
        throw new Error('This conversation has no text to convert into flashcards yet.');
      }
      const deck = await generateAndSaveStudyDeck({
        topic: conv?.title || 'Conversation Study Deck',
        sourceText,
        cardCount,
        sourceConversationId: conversationId,
      });
      saveHasEnteredApp(true);
      setSection('study-decks');
      return deck;
    },
    [user, generateAndSaveStudyDeck]
  );

  const recordArenaComparison = useCallback(
    (record: Omit<ArenaComparisonRecord, 'id' | 'createdAt'>) => {
      const full: ArenaComparisonRecord = {
        ...record,
        id: generateId(),
        createdAt: new Date().toISOString(),
      };
      setArenaHistory((prev) => {
        const next = [full, ...prev].slice(0, 50);
        saveArenaHistory(next);
        return next;
      });
      addToast('success', 'Arena vote recorded.');
    },
    [addToast]
  );

  const clearArenaHistory = useCallback(() => {
    setArenaHistory([]);
    saveArenaHistory([]);
    addToast('info', 'Arena voting history cleared.');
  }, [addToast]);

  const promoteArenaResponse = useCallback(
    async (payload: {
      prompt: string;
      responseText: string;
      provider: ProviderId;
      modelId: string;
    }) => {
      const now = new Date().toISOString();
      const convId = generateId();
      const title = sanitizeConversationTitle(generateFallbackTopicTitle(payload.prompt));
      const userMsg: ChatMessage = {
        id: generateId(),
        conversationId: convId,
        role: 'user',
        content: payload.prompt,
        createdAt: now,
        updatedAt: now,
      };
      const assistantTime = new Date(Date.now() + 2).toISOString();
      const assistantMsg: ChatMessage = {
        id: generateId(),
        conversationId: convId,
        role: 'assistant',
        content: payload.responseText,
        provider: payload.provider,
        modelId: payload.modelId,
        createdAt: assistantTime,
        updatedAt: assistantTime,
      };
      const newConv: Conversation = {
        id: convId,
        title,
        provider: payload.provider,
        modelId: payload.modelId,
        toolId: 'chat',
        rolePreset: 'general',
        temporary: false,
        autoTitled: true,
        messageCount: 2,
        lastMessagePreview: payload.responseText.slice(0, 140),
        createdAt: now,
        updatedAt: assistantTime,
      };

      const nextMap = { ...messagesByConvRef.current, [convId]: [userMsg, assistantMsg] };
      const nextConvs = [newConv, ...conversationsRef.current];
      commitConversationAndMessages(nextConvs, nextMap);
      setActiveConversationSync(convId);
      setSelectedProvider(payload.provider);
      setSelectedModelId(payload.modelId);
      if (user) {
        await saveCloudConversation(user.uid, newConv).catch(() => {});
        await saveCloudMessage(user.uid, userMsg).catch(() => {});
        await saveCloudMessage(user.uid, assistantMsg).catch(() => {});
      }
      saveHasEnteredApp(true);
      setSection('chat');
      addToast('success', 'Promoted Arena winner into a live AI Chat.');
    },
    [user, commitConversationAndMessages, setActiveConversationSync, addToast]
  );

  const openSettingsTab = useCallback((tab: string) => {
    setPreferredSettingsTab(tab);
    saveHasEnteredApp(true);
    setSection('settings');
  }, []);

  const recordRecentSearch = useCallback((q: string) => {
    const clean = q.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        8
      );
      saveRecentSearches(next);
      return next;
    });
  }, []);

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    saveRecentSearches([]);
  }, []);

  const updateMessageActivity = useCallback(
    (messageId: string, updater: (prev: LiveActivityState) => LiveActivityState) => {
      setActivityByMessageId((prevMap) => {
        const current = prevMap[messageId];
        if (!current) return prevMap;
        const next = updater(current);
        if (next === current) return prevMap;
        return { ...prevMap, [messageId]: next };
      });
    },
    []
  );

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const stopGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    isStreamingRef.current = false;
    setIsStreaming(false);
    setStreamingMessageId(null);
    const activeMsgId = activeStreamingMsgIdRef.current;
    if (activeMsgId) {
      updateMessageActivity(activeMsgId, (prev) => cancelActivityState(prev));
    }
  }, [updateMessageActivity]);

  const streamAssistantForMessages = useCallback(
    async (params: {
      conversation: Conversation;
      historyWithUser: ChatMessage[];
      assistantMsg: ChatMessage;
      attachmentsForCurrentTurn?: AttachmentInput[];
      toolId?: ToolId;
      toolOptions?: Record<string, string>;
      rolePreset?: ChatRoleId;
      grounding?: GroundingOptions;
      systemPrompt?: string;
    }) => {
      const {
        conversation,
        historyWithUser,
        assistantMsg,
        attachmentsForCurrentTurn,
        toolId,
        toolOptions,
        rolePreset: turnRole,
        grounding,
        systemPrompt,
      } = params;

      const startMs = Date.now();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      activeStreamingMsgIdRef.current = assistantMsg.id;
      isStreamingRef.current = true;
      setIsStreaming(true);
      setStreamingMessageId(assistantMsg.id);

      const effectiveToolId = toolId ?? conversation.toolId ?? 'chat';
      const lastTurnAttachments =
        attachmentsForCurrentTurn?.map((a) => ({
          id: a.id,
          name: a.name,
          kind: a.kind,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
        })) ?? historyWithUser[historyWithUser.length - 1]?.attachments;

      const initialActivity = createInitialActivityState({
        messageId: assistantMsg.id,
        modelLabel: conversation.modelId,
        toolId: effectiveToolId,
        attachments: lastTurnAttachments,
        now: startMs,
      });
      setActivityByMessageId((prev) => ({
        ...prev,
        [assistantMsg.id]: initialActivity,
      }));

      let latestText = '';
      let hasStartedText = false;
      let resolvedModelId: string | undefined = assistantMsg.resolvedModelId;
      let latestSources: GroundingSource[] | undefined = assistantMsg.groundingSources;
      let latestQueries: string[] | undefined = assistantMsg.searchQueries;
      let streamFailedMessage: string | null = null;

      const flushStreamingMessage = () => {
        const list = messagesByConvRef.current[conversation.id] ?? [];
        const updated = patchStreamingMessageInList(list, assistantMsg.id, {
          content: latestText,
          resolvedModelId,
          groundingSources: latestSources,
          searchQueries: latestQueries,
        });
        if (updated !== list) {
          const nextMap = { ...messagesByConvRef.current, [conversation.id]: updated };
          messagesByConvRef.current = nextMap;
          setMessagesByConv(nextMap);
        }
      };
      const deltaBatcher = createFrameBatcher(flushStreamingMessage);

      let streamConnectivityError = false;
      try {
        const lastIndex = historyWithUser.length - 1;
        const payloadMessages = historyWithUser.map((m, idx) => ({
          role: m.role,
          content: m.content,
          attachments: idx === lastIndex ? attachmentsForCurrentTurn : undefined,
        }));

        await streamChatCompletion(
          {
            conversationId: conversation.id,
            provider: conversation.provider,
            modelId: conversation.modelId,
            toolId: effectiveToolId,
            rolePreset: turnRole ?? conversation.rolePreset ?? 'general',
            grounding,
            toolOptions,
            systemPrompt,
            messages: payloadMessages,
          },
          {
            onMeta: (meta) => {
              if (meta.resolvedModelId) resolvedModelId = meta.resolvedModelId;
              if (meta.groundingSources) latestSources = meta.groundingSources;
              if (meta.searchQueries) latestQueries = meta.searchQueries;
              if (meta.searchQueries?.length || meta.groundingSources?.length) {
                updateMessageActivity(assistantMsg.id, (prev) =>
                  applyGroundingActivity(prev, meta)
                );
              }
              if (meta.resolvedModelId || meta.groundingSources || meta.searchQueries) {
                deltaBatcher.cancel();
                flushStreamingMessage();
              }
            },
            onActivity: (activity) => {
              updateMessageActivity(assistantMsg.id, (prev) =>
                applyServerActivityEvent(prev, activity)
              );
            },
            onDelta: (delta) => {
              if (!hasStartedText) {
                hasStartedText = true;
                updateMessageActivity(assistantMsg.id, (prev) => transitionToGenerating(prev));
              }
              latestText += delta;
              deltaBatcher.schedule();
            },
            onDone: (fullText, meta) => {
              deltaBatcher.cancel();
              latestText = fullText || latestText;
              if (meta?.resolvedModelId) resolvedModelId = meta.resolvedModelId;
              if (meta?.groundingSources) latestSources = meta.groundingSources;
              if (meta?.searchQueries) latestQueries = meta.searchQueries;
              updateMessageActivity(assistantMsg.id, (prev) => completeActivityState(prev));
            },
            onError: (errMsg) => {
              deltaBatcher.cancel();
              streamFailedMessage = errMsg;
              updateMessageActivity(assistantMsg.id, (prev) => failActivityState(prev, errMsg));
            },
          },
          controller.signal
        );
      } catch (err) {
        if (!controller.signal.aborted) {
          const classified = classifyConnectivityError(err);
          streamConnectivityError = classified.isConnectivityIssue;
          if (classified.isConnectivityIssue) {
            reportRequestFailure(err);
          }
          streamFailedMessage = classified.message;
          updateMessageActivity(assistantMsg.id, (prev) =>
            failActivityState(prev, classified.message)
          );
        }
      } finally {
        deltaBatcher.cancel();
        abortControllerRef.current = null;
        if (activeStreamingMsgIdRef.current === assistantMsg.id) {
          activeStreamingMsgIdRef.current = null;
        }
        isStreamingRef.current = false;
        setIsStreaming(false);
        setStreamingMessageId(null);

        if (controller.signal.aborted) {
          updateMessageActivity(assistantMsg.id, (prev) => cancelActivityState(prev));
        } else if (!streamFailedMessage) {
          updateMessageActivity(assistantMsg.id, (prev) => completeActivityState(prev));
        }
      }

      const now = new Date().toISOString();
      const finalAssistantMsg: ChatMessage = {
        ...assistantMsg,
        resolvedModelId,
        groundingSources: latestSources,
        searchQueries: latestQueries,
        content:
          latestText ||
          (streamFailedMessage
            ? ''
            : controller.signal.aborted
              ? '(Generation stopped)'
              : '(No response returned)'),
        stopped: controller.signal.aborted ? true : undefined,
        error: streamFailedMessage ?? undefined,
        updatedAt: now,
      };

      // Use live ref state so any concurrent title update is preserved!
      const liveConv =
        conversationsRef.current.find((c) => c.id === conversation.id) ?? conversation;
      const finalConv: Conversation = {
        ...liveConv,
        messageCount: historyWithUser.length + 1,
        lastMessagePreview: (finalAssistantMsg.content || finalAssistantMsg.error || '').slice(0, 160),
        updatedAt: now,
      };

      const currentMsgs = messagesByConvRef.current[conversation.id] ?? [];
      const updatedMsgs = currentMsgs.map((m) =>
        m.id === assistantMsg.id ? finalAssistantMsg : m
      );
      const nextMap = { ...messagesByConvRef.current, [conversation.id]: updatedMsgs };
      const nextConvs = conversationsRef.current
        .map((c) => (c.id === conversation.id ? finalConv : c))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

      commitConversationAndMessages(nextConvs, nextMap);

      // Record real token telemetry
      const lastUserMsg = historyWithUser[historyWithUser.length - 1];
      const promptTokens = lastUserMsg ? estimateTokenCount(lastUserMsg.content) : 0;
      const completionTokens = estimateTokenCount(finalAssistantMsg.content);
      recordRequestTelemetry({
        conversationId: finalConv.id,
        conversationTitle: finalConv.title,
        provider: finalConv.provider,
        modelId: finalAssistantMsg.resolvedModelId || finalConv.modelId,
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
        durationMs: Date.now() - startMs,
        status: streamFailedMessage ? 'error' : 'success',
      });

      if (user && !finalConv.temporary) {
        await saveCloudConversation(user.uid, finalConv).catch(() => {});
        await saveCloudMessage(user.uid, finalAssistantMsg).catch(() => {});
      }

      if (streamFailedMessage) {
        addToast('error', mapFriendlyChatError(streamFailedMessage));
      }

      return {
        ok: !streamFailedMessage,
        connectivityError: streamConnectivityError,
        error: streamFailedMessage ?? undefined,
      };
    },
    [user, commitConversationAndMessages, addToast, reportRequestFailure, updateMessageActivity]
  );

  const sendChatTurn = useCallback(
    async ({
      prompt,
      attachments = [],
      toolId,
      toolOptions,
      rolePreset: turnRole,
      grounding,
      forceNewConversation,
    }: SendChatArgs): Promise<{ ok: boolean; connectivityError?: boolean; error?: string }> => {
      const trimmed = prompt.trim();
      if (!trimmed && attachments.length === 0) return { ok: false };
      if (isStreamingRef.current) return { ok: false };

      if (isOffline) {
        const msg = 'Connect to the internet to send messages.';
        addToast('error', msg);
        return { ok: false, connectivityError: true, error: msg };
      }

      const hasImage = attachments.some((a) => a.kind === 'image');
      const hasDoc = attachments.some((a) => a.kind === 'document');
      if (hasImage) {
        const verifiedVision = findVerifiedFreeVisionModel(
          modelsRef.current,
          providersRef.current,
          selectedProvider,
          selectedModelId
        );
        if (!verifiedVision) {
          const errMsg = 'Needs a vision model';
          addToast('error', errMsg);
          return { ok: false, error: errMsg };
        }
      }
      if (hasDoc) {
        const verifiedText = findVerifiedFreeTextModel(
          modelsRef.current,
          providersRef.current,
          selectedProvider,
          selectedModelId
        );
        if (!verifiedText) {
          const errMsg = 'No model is connected yet.';
          addToast('error', errMsg);
          return { ok: false, error: errMsg };
        }
      }

      const now = new Date().toISOString();
      const effectiveTool = toolId ?? activeToolId ?? 'chat';
      const effectiveRole = turnRole ?? rolePreset ?? 'general';
      const isTemporary = temporaryModeRef.current;

      // Check local Memory commands first
      const memCmd = parseMemoryCommand(trimmed);
      if (memCmd && attachments.length === 0 && !forceNewConversation) {
        let replyText = '';
        if (memCmd.type === 'remember') {
          if (containsSensitiveSecret(memCmd.content)) {
            replyText =
              'I skipped saving that because NEXTGEN AI blocks storing passwords, API keys, tokens, OTPs, or payment details in Memory.';
          } else {
            await addMemory(memCmd.content, 'note', 'command');
            replyText = `Saved to your NEXTGEN Memory:\n\n- "${memCmd.content}"`;
          }
        } else if (memCmd.type === 'list') {
          const activeList = memoriesRef.current.filter((m) => m.active);
          replyText =
            activeList.length === 0
              ? 'You have no saved memories yet. Say **"Remember this: ..."** or manage memories in **Settings > Memory**.'
              : `Here is what NEXTGEN currently remembers (${activeList.length}):\n\n${activeList
                  .map((m) => `- **[${m.category}]** ${m.content}`)
                  .join('\n')}`;
        } else if (memCmd.type === 'update') {
          const match = memoriesRef.current.find((m) =>
            m.content.toLowerCase().includes(memCmd.target.toLowerCase())
          );
          if (match) {
            await updateMemory(match.id, { content: memCmd.replacement });
            replyText = `Updated memory:\n- Replaced: "${match.content}"\n- With: "${memCmd.replacement}"`;
          } else {
            replyText = `I couldn't find an existing memory matching "${memCmd.target}".`;
          }
        } else if (memCmd.type === 'forget') {
          const matches = memoriesRef.current.filter((m) =>
            m.content.toLowerCase().includes(memCmd.target.toLowerCase())
          );
          if (matches.length > 0) {
            for (const m of matches) {
              await deleteMemory(m.id);
            }
            replyText = `Removed ${matches.length} matching memor${matches.length === 1 ? 'y' : 'ies'} for "${memCmd.target}".`;
          } else {
            replyText = `No saved memory matched "${memCmd.target}".`;
          }
        }

        let targetConv =
          activeConvIdRef.current
            ? conversationsRef.current.find((c) => c.id === activeConvIdRef.current) ?? null
            : null;
        if (!targetConv) {
          const newId = generateId();
          targetConv = {
            id: newId,
            title: 'Memory Update',
            provider: selectedProvider,
            modelId: selectedModelId,
            toolId: effectiveTool,
            rolePreset: effectiveRole,
            temporary: isTemporary,
            projectId: activeProjectIdRef.current ?? undefined,
            autoTitled: true,
            messageCount: 0,
            lastMessagePreview: replyText.slice(0, 140),
            createdAt: now,
            updatedAt: now,
          };
          setActiveConversationSync(newId);
        }

        const userMsg: ChatMessage = {
          id: generateId(),
          conversationId: targetConv.id,
          role: 'user',
          content: trimmed,
          createdAt: now,
          updatedAt: now,
        };
        const assistantMsg: ChatMessage = {
          id: generateId(),
          conversationId: targetConv.id,
          role: 'assistant',
          content: replyText,
          provider: selectedProvider,
          modelId: selectedModelId,
          memoryUsed: true,
          createdAt: new Date(Date.now() + 2).toISOString(),
          updatedAt: new Date(Date.now() + 2).toISOString(),
        };
        const existingMsgs = messagesByConvRef.current[targetConv.id] ?? [];
        const updatedMsgs = [...existingMsgs, userMsg, assistantMsg];
        const finalConv: Conversation = {
          ...targetConv,
          messageCount: updatedMsgs.length,
          lastMessagePreview: replyText.slice(0, 140),
          updatedAt: assistantMsg.updatedAt,
        };
        const nextMap = { ...messagesByConvRef.current, [targetConv.id]: updatedMsgs };
        const nextConvs = [
          finalConv,
          ...conversationsRef.current.filter((c) => c.id !== finalConv.id),
        ];
        commitConversationAndMessages(nextConvs, nextMap);
        if (user && !finalConv.temporary) {
          await saveCloudConversation(user.uid, finalConv).catch(() => {});
          await saveCloudMessage(user.uid, userMsg).catch(() => {});
          await saveCloudMessage(user.uid, assistantMsg).catch(() => {});
        }
        return { ok: true };
      }

      const effectiveGrounding: GroundingOptions | undefined =
        grounding ??
        (selectedProvider === 'gemini' && (groundingSearch || groundingMaps)
          ? {
              googleSearch: groundingSearch,
              googleMaps: groundingMaps,
            }
          : undefined);

      // Read synchronous activeConvIdRef + conversationsRef to guarantee multi-turn continuity!
      let targetConv =
        !forceNewConversation && activeConvIdRef.current
          ? conversationsRef.current.find((c) => c.id === activeConvIdRef.current) ?? null
          : null;

      const isFirstTurn = !targetConv;
      const initialFallbackTitle = generateFallbackTopicTitle(
        trimmed || attachments[0]?.name || 'New Chat'
      );

      const resolvedPersonaId = targetConv
        ? targetConv.personaId ?? activePersonaIdRef.current ?? undefined
        : activePersonaIdRef.current ?? undefined;
      const activePersonaObj = resolvedPersonaId
        ? personasRef.current.find((p) => p.id === resolvedPersonaId) ?? null
        : null;

      if (!targetConv) {
        const newId = generateId();
        targetConv = {
          id: newId,
          title: sanitizeConversationTitle(initialFallbackTitle),
          provider: selectedProvider,
          modelId: selectedModelId,
          toolId: effectiveTool,
          rolePreset: effectiveRole,
          personaId: activePersonaObj?.id,
          temporary: isTemporary,
          projectId: activeProjectIdRef.current ?? undefined,
          autoTitled: false,
          messageCount: 0,
          lastMessagePreview: trimmed.slice(0, 140),
          createdAt: now,
          updatedAt: now,
        };
        setActiveConversationSync(newId);
      } else {
        targetConv = {
          ...targetConv,
          provider: selectedProvider,
          modelId: selectedModelId,
          toolId: effectiveTool,
          rolePreset: effectiveRole,
          personaId: activePersonaObj?.id,
          updatedAt: now,
        };
      }

      // Compute Memory, Project & Active Persona personalization context
      const relevantMemories =
        !targetConv.temporary && personalizationRef.current.memoryEnabled
          ? selectRelevantMemories(trimmed, memoriesRef.current)
          : [];
      const activeProject = targetConv.projectId
        ? projectsRef.current.find((p) => p.id === targetConv!.projectId) ?? null
        : activeProjectIdRef.current
          ? projectsRef.current.find((p) => p.id === activeProjectIdRef.current) ?? null
          : null;

      const personalizationBlock = buildPersonalizationSystemBlock({
        instructions: customInstructionsRef.current,
        memories: relevantMemories,
        project: activeProject,
      });
      const personaBlock = activePersonaObj
        ? `[Active AI Persona: ${activePersonaObj.name}]\n${activePersonaObj.instructions}`
        : '';
      const combinedSystemPrompt = [personaBlock, personalizationBlock]
        .filter((part) => Boolean(part && part.trim()))
        .join('\n\n');

      // Suggest safe durable memory when enabled
      if (
        !targetConv.temporary &&
        personalizationRef.current.memoryEnabled &&
        personalizationRef.current.autoSuggestMemory &&
        trimmed
      ) {
        const suggestion = extractSafeMemorySuggestion(trimmed);
        if (
          suggestion &&
          !memoriesRef.current.some(
            (m) => m.content.toLowerCase() === suggestion.content.toLowerCase()
          )
        ) {
          setPendingMemorySuggestion(suggestion);
        }
      }

      const userMsg: ChatMessage = {
        id: generateId(),
        conversationId: targetConv.id,
        role: 'user',
        content: trimmed || `Analyze attached ${attachments.map((a) => a.name).join(', ')}`,
        toolId: effectiveTool,
        rolePreset: effectiveRole,
        attachments: attachments.map((a) => ({
          id: a.id,
          name: a.name,
          kind: a.kind,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          excerpt: a.extractedText ? a.extractedText.slice(0, 160) : undefined,
        })),
        createdAt: now,
        updatedAt: now,
      };

      const assistantMsg: ChatMessage = {
        id: generateId(),
        conversationId: targetConv.id,
        role: 'assistant',
        content: '',
        provider: selectedProvider,
        modelId: selectedModelId,
        toolId: effectiveTool,
        rolePreset: effectiveRole,
        memoryUsed: relevantMemories.length > 0,
        memoryCount: relevantMemories.length,
        createdAt: new Date(Date.now() + 2).toISOString(),
        updatedAt: new Date(Date.now() + 2).toISOString(),
      };

      const existingMsgs = forceNewConversation
        ? []
        : messagesByConvRef.current[targetConv.id] ?? [];
      const historyWithUser = [...existingMsgs, userMsg];
      const nextMsgsList = [...historyWithUser, assistantMsg];

      const nextMap = { ...messagesByConvRef.current, [targetConv.id]: nextMsgsList };
      const nextConvs = [
        targetConv,
        ...conversationsRef.current.filter((c) => c.id !== targetConv!.id),
      ];

      commitConversationAndMessages(nextConvs, nextMap);
      setPendingAttachments([]);

      if (user && !targetConv.temporary) {
        await saveCloudConversation(user.uid, targetConv);
        await saveCloudMessage(user.uid, userMsg);
      }

      // Trigger non-blocking AI topic title generation on first turn of persistent conversations
      if (isFirstTurn && trimmed && !targetConv.temporary) {
        const convIdForTitle = targetConv.id;
        void generateConversationTitle(trimmed, selectedProvider)
          .then(({ title }) => {
            const cleanTitle = sanitizeConversationTitle(title || initialFallbackTitle);
            const updatedConvs = conversationsRef.current.map((c) =>
              c.id === convIdForTitle && !c.autoTitled
                ? { ...c, title: cleanTitle, autoTitled: true }
                : c
            );
            conversationsRef.current = updatedConvs;
            setConversations(updatedConvs);
            persistGuestSnapshot(updatedConvs, messagesByConvRef.current);
            const updatedTarget = updatedConvs.find((c) => c.id === convIdForTitle);
            if (user && updatedTarget && !updatedTarget.temporary) {
              void saveCloudConversation(user.uid, updatedTarget).catch(() => {});
            }
          })
          .catch(() => {});
      }

      return await streamAssistantForMessages({
        conversation: targetConv,
        historyWithUser,
        assistantMsg,
        attachmentsForCurrentTurn: attachments,
        toolId: effectiveTool,
        toolOptions,
        rolePreset: effectiveRole,
        grounding: effectiveGrounding,
        systemPrompt: combinedSystemPrompt || undefined,
      });
    },
    [
      activeToolId,
      rolePreset,
      groundingSearch,
      groundingMaps,
      selectedProvider,
      selectedModelId,
      user,
      isOffline,
      addToast,
      addMemory,
      updateMemory,
      deleteMemory,
      setActiveConversationSync,
      commitConversationAndMessages,
      persistGuestSnapshot,
      streamAssistantForMessages,
    ]
  );

  const regenerateAssistantMessage = useCallback(
    async (messageId: string) => {
      const convId = activeConvIdRef.current;
      if (!convId || isStreamingRef.current) return;
      const conv = conversationsRef.current.find((c) => c.id === convId);
      const msgs = messagesByConvRef.current[convId] ?? [];
      const idx = msgs.findIndex((m) => m.id === messageId);
      if (!conv || idx <= 0) return;

      const historyWithUser = msgs.slice(0, idx);
      const removedIds = msgs.slice(idx).map((m) => m.id);
      const now = new Date().toISOString();

      const freshAssistant: ChatMessage = {
        id: generateId(),
        conversationId: conv.id,
        role: 'assistant',
        content: '',
        provider: selectedProvider,
        modelId: selectedModelId,
        toolId: conv.toolId,
        rolePreset: conv.rolePreset,
        createdAt: now,
        updatedAt: now,
      };

      const updatedConv: Conversation = {
        ...conv,
        provider: selectedProvider,
        modelId: selectedModelId,
        updatedAt: now,
      };

      const nextMap = { ...messagesByConvRef.current, [conv.id]: [...historyWithUser, freshAssistant] };
      const nextConvs = conversationsRef.current.map((c) => (c.id === conv.id ? updatedConv : c));
      commitConversationAndMessages(nextConvs, nextMap);

      if (user && !conv.temporary) {
        await deleteCloudMessageIds(user.uid, conv.id, removedIds);
      }

      const personaId = conv.personaId ?? activePersonaIdRef.current;
      const personaObj = personaId ? personasRef.current.find((p) => p.id === personaId) : null;
      const personaSystemPrompt = personaObj
        ? `[Active AI Persona: ${personaObj.name}]\n${personaObj.instructions}`
        : undefined;

      await streamAssistantForMessages({
        conversation: updatedConv,
        historyWithUser,
        assistantMsg: freshAssistant,
        systemPrompt: personaSystemPrompt,
      });
    },
    [selectedProvider, selectedModelId, user, commitConversationAndMessages, streamAssistantForMessages]
  );

  const continueAssistantMessage = useCallback(
    async (messageId: string) => {
      const convId = activeConvIdRef.current;
      if (!convId || isStreamingRef.current) return;
      const conv = conversationsRef.current.find((c) => c.id === convId);
      const msgs = messagesByConvRef.current[convId] ?? [];
      const idx = msgs.findIndex((m) => m.id === messageId);
      if (!conv || idx < 0) return;

      const now = new Date().toISOString();
      const continueUserMsg: ChatMessage = {
        id: generateId(),
        conversationId: conv.id,
        role: 'user',
        content: 'Continue seamlessly from where you left off without repeating earlier text.',
        createdAt: now,
        updatedAt: now,
      };
      const freshAssistant: ChatMessage = {
        id: generateId(),
        conversationId: conv.id,
        role: 'assistant',
        content: '',
        provider: selectedProvider,
        modelId: selectedModelId,
        toolId: conv.toolId,
        rolePreset: conv.rolePreset,
        createdAt: new Date(Date.now() + 2).toISOString(),
        updatedAt: new Date(Date.now() + 2).toISOString(),
      };

      const historyWithUser = [...msgs.slice(0, idx + 1), continueUserMsg];
      const nextMap = { ...messagesByConvRef.current, [conv.id]: [...historyWithUser, freshAssistant] };
      const updatedConv: Conversation = {
        ...conv,
        provider: selectedProvider,
        modelId: selectedModelId,
        updatedAt: now,
      };
      const nextConvs = conversationsRef.current.map((c) => (c.id === conv.id ? updatedConv : c));
      commitConversationAndMessages(nextConvs, nextMap);

      if (user && !conv.temporary) {
        await saveCloudMessage(user.uid, continueUserMsg);
      }

      const personaId = conv.personaId ?? activePersonaIdRef.current;
      const personaObj = personaId ? personasRef.current.find((p) => p.id === personaId) : null;
      const personaSystemPrompt = personaObj
        ? `[Active AI Persona: ${personaObj.name}]\n${personaObj.instructions}`
        : undefined;

      await streamAssistantForMessages({
        conversation: updatedConv,
        historyWithUser,
        assistantMsg: freshAssistant,
        systemPrompt: personaSystemPrompt,
      });
    },
    [selectedProvider, selectedModelId, user, commitConversationAndMessages, streamAssistantForMessages]
  );

  const editAndResendMessage = useCallback(
    async (messageId: string, updatedText: string) => {
      const convId = activeConvIdRef.current;
      if (!convId || isStreamingRef.current) return;
      const trimmed = updatedText.trim();
      if (!trimmed) return;

      const conv = conversationsRef.current.find((c) => c.id === convId);
      const msgs = messagesByConvRef.current[convId] ?? [];
      const idx = msgs.findIndex((m) => m.id === messageId);
      if (!conv || idx < 0) return;

      const now = new Date().toISOString();
      const editedUser: ChatMessage = {
        ...msgs[idx],
        content: trimmed,
        updatedAt: now,
      };
      const removedIds = msgs.slice(idx + 1).map((m) => m.id);
      const historyWithUser = [...msgs.slice(0, idx), editedUser];

      const freshAssistant: ChatMessage = {
        id: generateId(),
        conversationId: conv.id,
        role: 'assistant',
        content: '',
        provider: selectedProvider,
        modelId: selectedModelId,
        toolId: conv.toolId,
        rolePreset: conv.rolePreset,
        createdAt: new Date(Date.now() + 2).toISOString(),
        updatedAt: new Date(Date.now() + 2).toISOString(),
      };

      const updatedConv: Conversation = {
        ...conv,
        provider: selectedProvider,
        modelId: selectedModelId,
        updatedAt: now,
      };

      const nextMap = { ...messagesByConvRef.current, [conv.id]: [...historyWithUser, freshAssistant] };
      const nextConvs = conversationsRef.current.map((c) => (c.id === conv.id ? updatedConv : c));
      commitConversationAndMessages(nextConvs, nextMap);

      if (user && !conv.temporary) {
        await deleteCloudMessageIds(user.uid, conv.id, removedIds);
        await saveCloudMessage(user.uid, editedUser);
      }

      const personaId = conv.personaId ?? activePersonaIdRef.current;
      const personaObj = personaId ? personasRef.current.find((p) => p.id === personaId) : null;
      const personaSystemPrompt = personaObj
        ? `[Active AI Persona: ${personaObj.name}]\n${personaObj.instructions}`
        : undefined;

      await streamAssistantForMessages({
        conversation: updatedConv,
        historyWithUser,
        assistantMsg: freshAssistant,
        systemPrompt: personaSystemPrompt,
      });
    },
    [selectedProvider, selectedModelId, user, commitConversationAndMessages, streamAssistantForMessages]
  );

  const setMessageFeedback = useCallback(
    async (conversationId: string, messageId: string, feedback: 'up' | 'down' | null) => {
      const msgs = messagesByConvRef.current[conversationId] ?? [];
      let updatedMsg: ChatMessage | null = null;
      const nextMsgs = msgs.map((m) => {
        if (m.id === messageId) {
          updatedMsg = { ...m, feedback, updatedAt: new Date().toISOString() };
          return updatedMsg;
        }
        return m;
      });
      const nextMap = { ...messagesByConvRef.current, [conversationId]: nextMsgs };
      messagesByConvRef.current = nextMap;
      setMessagesByConv(nextMap);
      persistGuestSnapshot(conversationsRef.current, nextMap);

      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (user && updatedMsg && conv && !conv.temporary) {
        void saveCloudMessage(user.uid, updatedMsg).catch(() => {});
      }
    },
    [user, persistGuestSnapshot]
  );

  const togglePinMessage = useCallback(
    async (conversationId: string, messageId: string) => {
      const msgs = messagesByConvRef.current[conversationId] ?? [];
      let updatedMsg: ChatMessage | null = null;
      const nextMsgs = msgs.map((m) => {
        if (m.id === messageId) {
          updatedMsg = { ...m, pinned: !m.pinned, updatedAt: new Date().toISOString() };
          return updatedMsg;
        }
        return m;
      });
      if (!updatedMsg) return;
      const nextMap = { ...messagesByConvRef.current, [conversationId]: nextMsgs };
      messagesByConvRef.current = nextMap;
      setMessagesByConv(nextMap);
      persistGuestSnapshot(conversationsRef.current, nextMap);

      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (user && conv && !conv.temporary) {
        void saveCloudMessage(user.uid, updatedMsg).catch(() => {});
      }
      addToast('info', (updatedMsg as ChatMessage).pinned ? 'Message pinned to thread index.' : 'Message unpinned.');
    },
    [user, persistGuestSnapshot, addToast]
  );

  const forkConversationAtMessage = useCallback(
    async (conversationId: string, messageId: string) => {
      const sourceConv = conversationsRef.current.find((c) => c.id === conversationId);
      const sourceMsgs = messagesByConvRef.current[conversationId] ?? [];
      if (!sourceConv) return;

      const forked = forkConversationHistory({
        sourceConv,
        sourceMessages: sourceMsgs,
        upToMessageId: messageId,
        generateId,
      });
      if (!forked) return;

      const nextMap = {
        ...messagesByConvRef.current,
        [forked.conversation.id]: forked.messages,
      };
      const nextConvs = [forked.conversation, ...conversationsRef.current];
      commitConversationAndMessages(nextConvs, nextMap);
      setActiveConversationSync(forked.conversation.id);
      setSelectedProvider(forked.conversation.provider);
      setSelectedModelId(forked.conversation.modelId);

      if (user && !forked.conversation.temporary) {
        await saveCloudConversation(user.uid, forked.conversation).catch(() => {});
        for (const m of forked.messages) {
          await saveCloudMessage(user.uid, m).catch(() => {});
        }
      }
      saveHasEnteredApp(true);
      setSection('chat');
      addToast('success', `Branched new chat "${forked.conversation.title}".`);
    },
    [user, commitConversationAndMessages, setActiveConversationSync, addToast]
  );

  const addAnalyzedFile = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        const errMsg = 'PDF support coming soon. Only .txt and .md files up to 10 MB are currently supported.';
        addToast('error', errMsg);
        throw new Error(errMsg);
      }

      const isTextDoc =
        lower.endsWith('.txt') ||
        lower.endsWith('.md') ||
        lower.endsWith('.markdown') ||
        file.type === 'text/plain' ||
        file.type === 'text/markdown' ||
        file.type === 'text/x-markdown';

      if (isTextDoc) {
        const verifiedTextModel = findVerifiedFreeTextModel(modelsRef.current, providersRef.current);
        if (!verifiedTextModel) {
          const errMsg = 'No model is connected yet.';
          addToast('error', errMsg);
          throw new Error(errMsg);
        }

        const rawText = await file.text();
        const processed = processBrowserTextDocument(rawText, MAX_DOCUMENT_TEXT_CHARS);
        if (processed.shortened) {
          addToast('info', 'This file was shortened to fit.');
        }

        const analyzed: AttachmentInput = {
          id: generateId(),
          name: file.name,
          kind: 'document',
          mimeType: file.type || 'text/plain',
          sizeBytes: file.size,
          base64Data: '',
          extractedText: processed.extractedText,
          excerpt: processed.excerpt,
          shortened: processed.shortened,
        };

        setSessionFiles((prev) => [analyzed, ...prev.filter((f) => f.name !== analyzed.name)]);
        addToast('success', `Ready: ${analyzed.name}`);
        return analyzed;
      }

      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower);
      if (isImage) {
        const verifiedVisionModel = findVerifiedFreeVisionModel(modelsRef.current, providersRef.current);
        if (!verifiedVisionModel) {
          const errMsg = 'Needs a vision model';
          addToast('error', 'Needs a vision model. Please connect a vision-capable free model.');
          throw new Error(errMsg);
        }
      }

      const analyzed = await uploadAndAnalyzeAttachment(file);
      setSessionFiles((prev) => [analyzed, ...prev.filter((f) => f.name !== analyzed.name)]);
      addToast('success', `Ready: ${analyzed.name}`);
      return analyzed;
    },
    [addToast]
  );

  const removeSessionFile = useCallback((id: string) => {
    setSessionFiles((prev) => prev.filter((f) => f.id !== id));
    setPendingAttachments((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const dismissGuestMigration = useCallback(() => {
    setGuestMigrationDismissed(true);
  }, []);

  const removeGuestChats = useCallback(() => {
    clearGuestHistoryStorage();
    setGuestMigrationCount(0);
    setGuestMigrationDismissed(true);
    addToast('info', 'Local guest conversations removed.');
  }, [addToast]);

  const migrateGuestChatsToAccount = useCallback(async () => {
    if (!user) return;
    const guestConvs = loadGuestConversations();
    const guestMsgs = loadGuestMessagesMap();
    if (guestConvs.length === 0) return;

    const count = await migrateGuestHistoryToCloud(user.uid, guestConvs, guestMsgs);
    clearGuestHistoryStorage();
    setGuestMigrationCount(0);
    setGuestMigrationDismissed(true);
    addToast(
      'success',
      `Migrated ${count} guest conversation${count === 1 ? '' : 's'} to your account.`
    );
  }, [user, addToast]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const activePersona = useMemo(() => {
    const pid = activeConversation?.personaId ?? activePersonaId;
    if (!pid) return null;
    return personas.find((p) => p.id === pid) ?? null;
  }, [activeConversation?.personaId, activePersonaId, personas]);

  const activeMessages = useMemo(
    () => (activeConversationId ? messagesByConv[activeConversationId] ?? [] : []),
    [activeConversationId, messagesByConv]
  );

  const activeMessageCount = activeMessages.length;

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const workspaceValue = useMemo<WorkspaceContextValue>(
    () => ({
      section,
      setSection,
      enterWorkspace,
      sidebarCollapsed,
      setSidebarCollapsed,
      providers,
      models,
      modelsLoading,
      verifyingModels,
      refreshModelsAndProviders,
      verifyModels,
      connectProviderKey,
      disconnectProviderKey,
      selectedProvider,
      selectedModelId,
      selectModel,
      requestUseModel,
      modelGate,
      setModelGate,
      confirmPaidModel,
      activeToolId,
      setActiveToolId,
      rolePreset,
      setRolePreset,
      groundingSearch,
      setGroundingSearch,
      groundingMaps,
      setGroundingMaps,
      temporaryMode,
      setTemporaryMode,
      modelPickerOpen,
      setModelPickerOpen,
      commandPaletteOpen,
      setCommandPaletteOpen,
      conversations,
      activeConversationId,
      activeConversation,
      activeMessageCount,
      loadingMessages,
      isStreaming,
      streamingMessageId,
      openConversation,
      startNewConversation,
      renameConversation,
      assignConversationProject,
      togglePinConversation,
      deleteConversation,
      clearAllConversations,
      exportConversation,
      exportAllConversations,
      importConversationsFromFile,
      sendChatTurn,
      stopGeneration,
      regenerateAssistantMessage,
      continueAssistantMessage,
      editAndResendMessage,
      setMessageFeedback,
      togglePinMessage,
      forkConversationAtMessage,
      memories,
      personalization,
      customInstructions,
      pendingMemorySuggestion,
      acceptMemorySuggestion,
      dismissMemorySuggestion,
      addMemory,
      updateMemory,
      deleteMemory,
      clearMemories,
      updateCustomInstructions,
      updatePersonalization,
      projects,
      activeProjectId,
      setActiveProjectId,
      createProject,
      updateProject,
      deleteProject,
      canvasDocs,
      activeCanvasId,
      setActiveCanvasId,
      createCanvasDoc,
      updateCanvasDoc,
      deleteCanvasDoc,
      openInCanvas,
      runCanvasAssist,
      splitCanvasOpen,
      setSplitCanvasOpen,
      personas,
      activePersonaId,
      activePersona,
      setActivePersonaId,
      createPersona,
      updatePersona,
      deletePersona,
      restoreStarterPersonas,
      promptSnippets,
      createPromptSnippet,
      updatePromptSnippet,
      deletePromptSnippet,
      incrementSnippetUsage,
      restoreStarterSnippets,
      studyDecks,
      activeStudyDeckId,
      setActiveStudyDeckId,
      createStudyDeck,
      updateStudyDeck,
      deleteStudyDeck,
      rateFlashcard,
      generateAndSaveStudyDeck,
      createStudyDeckFromConversation,
      arenaHistory,
      recordArenaComparison,
      clearArenaHistory,
      promoteArenaResponse,
      preferredSettingsTab,
      setPreferredSettingsTab,
      openSettingsTab,
      recentSearches,
      recordRecentSearch,
      clearRecentSearches,
      sessionFiles,
      addAnalyzedFile,
      removeSessionFile,
      pendingAttachments,
      setPendingAttachments,
      composerDraft,
      setComposerDraft,
      guestMigrationCount,
      guestMigrationDismissed,
      dismissGuestMigration,
      removeGuestChats,
      migrateGuestChatsToAccount,
      studioHealth,
      studioHealthLoading,
      refreshStudioHealth,
      addToast,
    }),
    [
      section,
      enterWorkspace,
      sidebarCollapsed,
      setSidebarCollapsed,
      providers,
      models,
      modelsLoading,
      verifyingModels,
      refreshModelsAndProviders,
      verifyModels,
      connectProviderKey,
      disconnectProviderKey,
      selectedProvider,
      selectedModelId,
      selectModel,
      requestUseModel,
      modelGate,
      confirmPaidModel,
      activeToolId,
      rolePreset,
      groundingSearch,
      groundingMaps,
      temporaryMode,
      setTemporaryMode,
      modelPickerOpen,
      commandPaletteOpen,
      conversations,
      activeConversationId,
      activeConversation,
      activeMessageCount,
      loadingMessages,
      isStreaming,
      streamingMessageId,
      openConversation,
      startNewConversation,
      renameConversation,
      assignConversationProject,
      togglePinConversation,
      deleteConversation,
      clearAllConversations,
      exportConversation,
      exportAllConversations,
      importConversationsFromFile,
      sendChatTurn,
      stopGeneration,
      regenerateAssistantMessage,
      continueAssistantMessage,
      editAndResendMessage,
      setMessageFeedback,
      togglePinMessage,
      forkConversationAtMessage,
      memories,
      personalization,
      customInstructions,
      pendingMemorySuggestion,
      acceptMemorySuggestion,
      dismissMemorySuggestion,
      addMemory,
      updateMemory,
      deleteMemory,
      clearMemories,
      updateCustomInstructions,
      updatePersonalization,
      projects,
      activeProjectId,
      createProject,
      updateProject,
      deleteProject,
      canvasDocs,
      activeCanvasId,
      createCanvasDoc,
      updateCanvasDoc,
      deleteCanvasDoc,
      openInCanvas,
      runCanvasAssist,
      splitCanvasOpen,
      setSplitCanvasOpen,
      personas,
      activePersonaId,
      activePersona,
      setActivePersonaId,
      createPersona,
      updatePersona,
      deletePersona,
      restoreStarterPersonas,
      promptSnippets,
      createPromptSnippet,
      updatePromptSnippet,
      deletePromptSnippet,
      incrementSnippetUsage,
      restoreStarterSnippets,
      studyDecks,
      activeStudyDeckId,
      createStudyDeck,
      updateStudyDeck,
      deleteStudyDeck,
      rateFlashcard,
      generateAndSaveStudyDeck,
      createStudyDeckFromConversation,
      arenaHistory,
      recordArenaComparison,
      clearArenaHistory,
      promoteArenaResponse,
      preferredSettingsTab,
      openSettingsTab,
      recentSearches,
      recordRecentSearch,
      clearRecentSearches,
      sessionFiles,
      addAnalyzedFile,
      removeSessionFile,
      pendingAttachments,
      composerDraft,
      guestMigrationCount,
      guestMigrationDismissed,
      dismissGuestMigration,
      removeGuestChats,
      migrateGuestChatsToAccount,
      studioHealth,
      studioHealthLoading,
      refreshStudioHealth,
      addToast,
    ]
  );

  const messagesValue = useMemo<MessagesContextValue>(
    () => ({
      activeMessages,
      messagesByConv,
      activityByMessageId,
    }),
    [activeMessages, messagesByConv, activityByMessageId]
  );

  return (
    <WorkspaceContext.Provider value={workspaceValue}>
      <MessagesContext.Provider value={messagesValue}>
        {children}
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </MessagesContext.Provider>
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside AppProvider.');
  }
  return ctx;
}

export function useChatMessages(): MessagesContextValue {
  const ctx = useContext(MessagesContext);
  if (!ctx) {
    throw new Error('useChatMessages must be used inside AppProvider.');
  }
  return ctx;
}

export function useApp(): AppContextValue {
  const workspace = useWorkspace();
  const messages = useChatMessages();
  return useMemo(
    () => ({
      ...workspace,
      ...messages,
    }),
    [workspace, messages]
  );
}
