import { normalizeThemeId } from '../config/models.ts';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PROVIDER,
  type ArenaComparisonRecord,
  type CanvasDocument,
  type ChatMessage,
  type Conversation,
  type CustomInstructions,
  type CustomPersona,
  type MemoryItem,
  type PersonalizationSettings,
  type ProjectItem,
  type PromptSnippet,
  type ProviderId,
  type StudyDeck,
  type ThemeId,
} from '../shared/chatTypes.ts';
import { isGuestSessionActive } from '../utils/guestMode.ts';
import { STARTER_PERSONAS, STARTER_PROMPT_SNIPPETS } from '../utils/workspaceExpansionLogic.ts';

const THEME_KEY = 'nextgen_theme_v1';
const PREFS_KEY = 'nextgen_prefs_v1';
const GUEST_CONVS_KEY = 'nextgen_guest_conversations_v1';
const GUEST_MSGS_KEY = 'nextgen_guest_messages_v1';
const ONBOARDED_KEY = 'nextgen_entered_app_v1';
const CUSTOM_INSTRUCTIONS_KEY = 'nextgen_custom_instructions_v1';
const PERSONALIZATION_KEY = 'nextgen_personalization_v1';
const MEMORIES_KEY = 'nextgen_memories_v1';
const PROJECTS_KEY = 'nextgen_projects_v1';
const CANVAS_DOCS_KEY = 'nextgen_canvas_docs_v1';
const RECENT_SEARCHES_KEY = 'nextgen_recent_searches_v1';
const SIDEBAR_COLLAPSED_KEY = 'nextgen_sidebar_collapsed_v1';
const PAID_CONSENT_KEY = 'nextgen_paid_model_consent_v1';
const ACTIVE_CONV_ID_KEY = 'nextgen_active_conv_id_v1';
const PERSONAS_KEY = 'nextgen_personas_v1';
const PROMPT_SNIPPETS_KEY = 'nextgen_prompt_snippets_v1';
const STUDY_DECKS_KEY = 'nextgen_study_decks_v1';
const ARENA_HISTORY_KEY = 'nextgen_arena_history_v1';
const ACTIVE_PERSONA_KEY = 'nextgen_active_persona_id_v1';
const SPLIT_CANVAS_KEY = 'nextgen_split_canvas_v1';

export function loadActiveConversationId(): string | null {
  if (isGuestSessionActive()) return null;
  try {
    return window.localStorage.getItem(ACTIVE_CONV_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveConversationId(id: string | null): void {
  if (isGuestSessionActive()) return;
  try {
    if (id) {
      window.localStorage.setItem(ACTIVE_CONV_ID_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_CONV_ID_KEY);
    }
  } catch {
    // ignore
  }
}


export interface StoredUserPrefs {
  defaultProvider: ProviderId;
  defaultModelId: string;
}

export const DEFAULT_CUSTOM_INSTRUCTIONS: CustomInstructions = {
  responseStyle: '',
  preferredLanguage: '',
  detailLevel: 'balanced',
  codingPreferences: '',
  additionalContext: '',
};

export const DEFAULT_PERSONALIZATION: PersonalizationSettings = {
  memoryEnabled: true,
  autoSuggestMemory: true,
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadStoredTheme(): ThemeId {
  try {
    const val = window.localStorage.getItem(THEME_KEY);
    return normalizeThemeId(val);
  } catch {
    return 'midnight';
  }
}

export function saveStoredTheme(theme: ThemeId): void {
  try {
    window.localStorage.setItem(THEME_KEY, normalizeThemeId(theme));
  } catch {
    // ignore
  }
}

export function loadStoredPrefs(): StoredUserPrefs {
  const parsed = safeReadJson<Partial<StoredUserPrefs>>(PREFS_KEY, {});
  return {
    defaultProvider:
      parsed.defaultProvider === 'openrouter' ? 'openrouter' : DEFAULT_PROVIDER,
    defaultModelId:
      typeof parsed.defaultModelId === 'string' && parsed.defaultModelId.trim()
        ? parsed.defaultModelId
        : DEFAULT_GEMINI_MODEL,
  };
}

export function saveStoredPrefs(prefs: StoredUserPrefs): void {
  safeWriteJson(PREFS_KEY, prefs);
}

export function loadHasEnteredApp(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveHasEnteredApp(entered: boolean): void {
  try {
    if (entered) {
      window.localStorage.setItem(ONBOARDED_KEY, '1');
    } else {
      window.localStorage.removeItem(ONBOARDED_KEY);
    }
  } catch {
    // ignore
  }
}

export function loadGuestConversations(): Conversation[] {
  if (isGuestSessionActive()) return [];
  const list = safeReadJson<Conversation[]>(GUEST_CONVS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveGuestConversations(conversations: Conversation[]): void {
  if (isGuestSessionActive()) return;
  safeWriteJson(GUEST_CONVS_KEY, conversations.filter((c) => !c.temporary));
}

export function loadGuestMessagesMap(): Record<string, ChatMessage[]> {
  if (isGuestSessionActive()) return {};
  const map = safeReadJson<Record<string, ChatMessage[]>>(GUEST_MSGS_KEY, {});
  return map && typeof map === 'object' ? map : {};
}

export function saveGuestMessagesMap(map: Record<string, ChatMessage[]>): void {
  if (isGuestSessionActive()) return;
  safeWriteJson(GUEST_MSGS_KEY, map);
}

export function clearGuestHistoryStorage(): void {
  try {
    window.localStorage.removeItem(GUEST_CONVS_KEY);
    window.localStorage.removeItem(GUEST_MSGS_KEY);
  } catch {
    // ignore
  }
}

export function loadCustomInstructions(): CustomInstructions {
  const raw = safeReadJson<Partial<CustomInstructions>>(CUSTOM_INSTRUCTIONS_KEY, {});
  return {
    responseStyle: typeof raw.responseStyle === 'string' ? raw.responseStyle : '',
    preferredLanguage: typeof raw.preferredLanguage === 'string' ? raw.preferredLanguage : '',
    detailLevel:
      raw.detailLevel === 'concise' || raw.detailLevel === 'detailed'
        ? raw.detailLevel
        : 'balanced',
    codingPreferences: typeof raw.codingPreferences === 'string' ? raw.codingPreferences : '',
    additionalContext: typeof raw.additionalContext === 'string' ? raw.additionalContext : '',
  };
}

export function saveCustomInstructions(instructions: CustomInstructions): void {
  safeWriteJson(CUSTOM_INSTRUCTIONS_KEY, instructions);
}

export function loadPersonalizationSettings(): PersonalizationSettings {
  const raw = safeReadJson<Partial<PersonalizationSettings>>(PERSONALIZATION_KEY, {});
  return {
    memoryEnabled: typeof raw.memoryEnabled === 'boolean' ? raw.memoryEnabled : true,
    autoSuggestMemory: typeof raw.autoSuggestMemory === 'boolean' ? raw.autoSuggestMemory : true,
  };
}

export function savePersonalizationSettings(settings: PersonalizationSettings): void {
  safeWriteJson(PERSONALIZATION_KEY, settings);
}

export function loadStoredMemories(): MemoryItem[] {
  const list = safeReadJson<MemoryItem[]>(MEMORIES_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveStoredMemories(memories: MemoryItem[]): void {
  safeWriteJson(MEMORIES_KEY, memories);
}

export function loadStoredProjects(): ProjectItem[] {
  const list = safeReadJson<ProjectItem[]>(PROJECTS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveStoredProjects(projects: ProjectItem[]): void {
  safeWriteJson(PROJECTS_KEY, projects);
}

export function loadCanvasDocuments(): CanvasDocument[] {
  const list = safeReadJson<CanvasDocument[]>(CANVAS_DOCS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveCanvasDocuments(docs: CanvasDocument[]): void {
  safeWriteJson(CANVAS_DOCS_KEY, docs);
}

export function loadRecentSearches(): string[] {
  const list = safeReadJson<string[]>(RECENT_SEARCHES_KEY, []);
  return Array.isArray(list) ? list.filter((s) => typeof s === 'string').slice(0, 8) : [];
}

export function saveRecentSearches(items: string[]): void {
  safeWriteJson(RECENT_SEARCHES_KEY, items.slice(0, 8));
}

export function loadSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // ignore
  }
}

export function loadPaidModelConsents(): string[] {
  const list = safeReadJson<string[]>(PAID_CONSENT_KEY, []);
  return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
}

export function savePaidModelConsents(ids: string[]): void {
  safeWriteJson(PAID_CONSENT_KEY, Array.from(new Set(ids)));
}

export function loadStoredPersonas(): CustomPersona[] {
  try {
    const raw = window.localStorage.getItem(PERSONAS_KEY);
    if (!raw) {
      const now = new Date().toISOString();
      return STARTER_PERSONAS.map((p) => ({ ...p, createdAt: now, updatedAt: now }));
    }
    const parsed = JSON.parse(raw) as CustomPersona[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredPersonas(personas: CustomPersona[]): void {
  safeWriteJson(PERSONAS_KEY, personas);
}

export function loadStoredPromptSnippets(): PromptSnippet[] {
  try {
    const raw = window.localStorage.getItem(PROMPT_SNIPPETS_KEY);
    if (!raw) {
      const now = new Date().toISOString();
      return STARTER_PROMPT_SNIPPETS.map((s) => ({ ...s, createdAt: now, updatedAt: now }));
    }
    const parsed = JSON.parse(raw) as PromptSnippet[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredPromptSnippets(snippets: PromptSnippet[]): void {
  safeWriteJson(PROMPT_SNIPPETS_KEY, snippets);
}

export function loadStoredStudyDecks(): StudyDeck[] {
  const list = safeReadJson<StudyDeck[]>(STUDY_DECKS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveStoredStudyDecks(decks: StudyDeck[]): void {
  safeWriteJson(STUDY_DECKS_KEY, decks);
}

export function loadArenaHistory(): ArenaComparisonRecord[] {
  const list = safeReadJson<ArenaComparisonRecord[]>(ARENA_HISTORY_KEY, []);
  return Array.isArray(list) ? list.slice(0, 50) : [];
}

export function saveArenaHistory(records: ArenaComparisonRecord[]): void {
  safeWriteJson(ARENA_HISTORY_KEY, records.slice(0, 50));
}

export function loadActivePersonaId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_PERSONA_KEY);
  } catch {
    return null;
  }
}

export function saveActivePersonaId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(ACTIVE_PERSONA_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_PERSONA_KEY);
    }
  } catch {
    // ignore
  }
}

export function loadSplitCanvasOpen(): boolean {
  try {
    return window.localStorage.getItem(SPLIT_CANVAS_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveSplitCanvasOpen(open: boolean): void {
  try {
    window.localStorage.setItem(SPLIT_CANVAS_KEY, open ? '1' : '0');
  } catch {
    // ignore
  }
}
