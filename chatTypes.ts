export type ThemeId = 'midnight' | 'aurora' | 'sunrise' | 'light';

export type LegacyThemeId =
  | 'midnight-aurora'
  | 'cyberpunk'
  | 'obsidian'
  | 'emerald-galaxy'
  | 'crystal'
  | 'sunset'
  | 'arctic'
  | 'lavender-dream'
  | 'pure-light'
  | 'lavender-light';

export type AnyThemeId = ThemeId | LegacyThemeId;

export type ProviderId = 'gemini' | 'openrouter';

export type AppSection =
  | 'welcome'
  | 'chat'
  | 'model-arena'
  | 'canvas'
  | 'models'
  | 'tools'
  | 'study-decks'
  | 'documents'
  | 'history'
  | 'studio'
  | 'maps'
  | 'arena-3d'
  | 'how-to-use'
  | 'settings'
  | 'analytics'
  | 'tic-tac-toe';

export type ToolId =
  | 'chat'
  | 'writing'
  | 'coding'
  | 'summarizer'
  | 'translator'
  | 'brainstorming'
  | 'research'
  | 'document-analysis'
  | 'image-understanding';

export type ChatRoleId =
  | 'general'
  | 'architect'
  | 'researcher'
  | 'creative'
  | 'concise';

export interface GroundingSource {
  kind: 'web' | 'maps';
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets?: Array<{ text: string; uri?: string }>;
}

export interface GroundingOptions {
  googleSearch?: boolean;
  googleMaps?: boolean;
  userLocation?: {
    latitude: number;
    longitude: number;
  };
}

export type AttachmentKind = 'image' | 'document';

export type ModelCapability = 'chat' | 'vision' | 'document' | 'coding' | 'streaming' | 'reasoning';

export type ModelCategory = 'gemini' | 'openrouter' | 'free' | 'advanced';

export type ModelVerificationStatus =
  | 'verified'
  | 'unverified'
  | 'paid-tier-required'
  | 'unavailable'
  | 'unauthorized'
  | 'rate-limited'
  | 'verification-failed';

export type ModelPricingTier = 'verified-free' | 'paid' | 'unknown' | 'router';

export interface AIModel {
  id: string;
  name: string;
  provider: ProviderId;
  description: string;
  capabilities: ModelCapability[];
  supportsStreaming: boolean;
  supportsVision: boolean;
  supportsDocuments: boolean;
  contextWindow?: number;
  pricingLabel: string;
  pricingTier?: ModelPricingTier;
  isFreeVerified?: boolean;
  isDefault?: boolean;
  isRouter?: boolean;
  requiresPaidTier?: boolean;
  availability: 'ready' | 'needs-key' | 'paid-tier' | 'unavailable';
  verificationStatus?: ModelVerificationStatus;
  verificationNote?: string;
  verifiedAt?: string;
}

export interface AIProviderStatus {
  id: ProviderId;
  name: string;
  description: string;
  serverConfigured: boolean;
  sessionConnected: boolean;
  maskedSessionKey: string | null;
  available: boolean;
  supportsStreaming: boolean;
  requiresUserKeyHint: string;
}

export interface AttachmentMetadata {
  id: string;
  name: string;
  kind: AttachmentKind;
  mimeType: string;
  sizeBytes: number;
  excerpt?: string;
}

export interface AttachmentInput {
  id: string;
  name: string;
  kind: AttachmentKind;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
  previewUrl?: string;
  extractedText?: string;
  excerpt?: string;
  shortened?: boolean;
}

export type MemoryCategory = 'preference' | 'project' | 'workflow' | 'context' | 'note';

export interface MemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  active: boolean;
  source?: 'auto' | 'manual' | 'command';
  createdAt: string;
  updatedAt: string;
}

export interface CustomInstructions {
  responseStyle: string;
  preferredLanguage: string;
  detailLevel: 'concise' | 'balanced' | 'detailed';
  codingPreferences: string;
  additionalContext: string;
}

export interface PersonalizationSettings {
  memoryEnabled: boolean;
  autoSuggestMemory: boolean;
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  instructions: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface CanvasDocument {
  id: string;
  title: string;
  content: string;
  language?: string;
  sourceMessageId?: string;
  conversationId?: string;
  projectId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider?: ProviderId;
  modelId?: string;
  resolvedModelId?: string;
  toolId?: ToolId;
  rolePreset?: ChatRoleId;
  attachments?: AttachmentMetadata[];
  groundingSources?: GroundingSource[];
  searchQueries?: string[];
  memoryUsed?: boolean;
  memoryCount?: number;
  feedback?: 'up' | 'down' | null;
  pinned?: boolean;
  stopped?: boolean;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  provider: ProviderId;
  modelId: string;
  toolId?: ToolId;
  rolePreset?: ChatRoleId;
  personaId?: string;
  forkedFromId?: string;
  forkedFromTitle?: string;
  pinned?: boolean;
  temporary?: boolean;
  projectId?: string;
  autoTitled?: boolean;
  messageCount: number;
  lastMessagePreview?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomPersona {
  id: string;
  name: string;
  tagline: string;
  instructions: string;
  preferredProvider?: ProviderId;
  preferredModelId?: string;
  accentColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface PromptSnippet {
  id: string;
  slug: string;
  title: string;
  category: string;
  content: string;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export type FlashcardRating = 'again' | 'good' | 'easy';

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  hint?: string;
  choices?: string[];
  ease: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
  lastRating?: FlashcardRating;
}

export interface StudyDeck {
  id: string;
  title: string;
  topic: string;
  sourceConversationId?: string;
  cards: StudyFlashcard[];
  createdAt: string;
  updatedAt: string;
}

export interface ArenaComparisonRecord {
  id: string;
  prompt: string;
  leftProvider: ProviderId;
  leftModelId: string;
  rightProvider: ProviderId;
  rightModelId: string;
  winner: 'left' | 'right' | 'tie';
  blindMode: boolean;
  createdAt: string;
}

export interface ToolOptionField {
  key: string;
  label: string;
  type: 'select' | 'text';
  options?: string[];
  defaultValue: string;
  placeholder?: string;
}

export interface ToolDefinition {
  id: ToolId;
  name: string;
  shortName: string;
  description: string;
  category: 'create' | 'analyze' | 'explore';
  placeholder: string;
  requiresAttachment?: AttachmentKind;
  supportsAttachment?: AttachmentKind | 'any';
  presets: Array<{ label: string; prompt: string }>;
  options?: ToolOptionField[];
}

export interface ChatRequestPayload {
  conversationId?: string;
  provider: ProviderId;
  modelId: string;
  toolId?: ToolId;
  rolePreset?: ChatRoleId;
  grounding?: GroundingOptions;
  systemPrompt?: string;
  messages: Array<{
    role: 'user' | 'assistant' | 'system';
    content: string;
    attachments?: AttachmentInput[];
  }>;
}

export type RequestLifecyclePhase =
  | 'idle'
  | 'preparing'
  | 'thinking'
  | 'generating'
  | 'completed'
  | 'stopped'
  | 'error';

export type ActivityStepStatus =
  | 'pending'
  | 'active'
  | 'completed'
  | 'cancelled'
  | 'failed';

export type ActivityStepKind =
  | 'understanding'
  | 'reading-files'
  | 'analyzing-documents'
  | 'understanding-image'
  | 'writing-code'
  | 'searching'
  | 'gathering'
  | 'checking-results'
  | 'thinking'
  | 'preparing-answer'
  | 'generating';

export interface ActivityStep {
  id: string;
  kind: ActivityStepKind;
  title: string;
  detail?: string;
  status: ActivityStepStatus;
  startedAt: number;
  completedAt?: number;
}

export interface LiveActivityState {
  messageId: string;
  phase: RequestLifecyclePhase;
  steps: ActivityStep[];
  startedAt: number;
  endedAt?: number;
  errorMessage?: string;
  modelLabel?: string;
  toolId?: ToolId;
}

export interface ServerActivityEventPayload {
  kind: ActivityStepKind;
  title: string;
  detail?: string;
  status: 'active' | 'completed';
}

export type StreamEvent =
  | {
      type: 'meta';
      provider: ProviderId;
      modelId: string;
      resolvedModelId?: string;
      groundingSources?: GroundingSource[];
      searchQueries?: string[];
    }
  | {
      type: 'activity';
      activity: ServerActivityEventPayload;
    }
  | { type: 'delta'; text: string }
  | {
      type: 'done';
      fullText: string;
      provider: ProviderId;
      modelId: string;
      resolvedModelId?: string;
      groundingSources?: GroundingSource[];
      searchQueries?: string[];
    }
  | { type: 'error'; code: string; message: string };

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENT_TEXT_CHARS = 24000;
export const MAX_ATTACHMENTS_PER_MESSAGE = 4;

export const ALLOWED_IMAGE_MIMES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
] as const;

export const ALLOWED_DOC_MIMES = [
  'text/plain',
  'text/markdown',
  'text/x-markdown',
] as const;

export const ALLOWED_DOC_EXTENSIONS = ['.txt', '.md', '.markdown'] as const;
export const ALLOWED_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const;

export const DEFAULT_PROVIDER: ProviderId = 'gemini';
export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export type StudioServiceId =
  | 'creative'
  | 'voice'
  | 'image'
  | 'music'
  | 'video'
  | 'transcribe'
  | 'live';

export interface StudioServiceHealth {
  id: StudioServiceId;
  name: string;
  status: 'ready' | 'degraded' | 'offline';
  modelId: string;
  note: string;
}

export interface StudioHealthSummary {
  overall: 'ready' | 'degraded' | 'offline';
  services: StudioServiceHealth[];
  timestamp: string;
}

