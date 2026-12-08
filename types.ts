import type {
  AIModel,
  AttachmentInput,
  GroundingOptions,
  GroundingSource,
  ProviderId,
  ServerActivityEventPayload,
} from '../../../src/shared/chatTypes.ts';

export interface AdapterMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments?: AttachmentInput[];
}

export interface AdapterGenerateRequest {
  modelId: string;
  systemPrompt?: string;
  grounding?: GroundingOptions;
  messages: AdapterMessage[];
  apiKey: string;
  signal?: AbortSignal;
}

export interface AdapterGenerationResult {
  text: string;
  resolvedModelId?: string;
  groundingSources?: GroundingSource[];
  searchQueries?: string[];
}

export interface AdapterStreamCallbacks {
  onMeta?: (meta: {
    resolvedModelId?: string;
    groundingSources?: GroundingSource[];
    searchQueries?: string[];
  }) => void;
  onActivity?: (activity: ServerActivityEventPayload) => void;
  onDelta: (text: string) => void;
}

export interface VerifyModelsOptions {
  allowPaidProbe?: boolean;
}

export interface AIProviderAdapter {
  readonly id: ProviderId;
  readonly name: string;
  validateKey(apiKey: string): Promise<{ valid: boolean; message: string }>;
  listModels(apiKey?: string): Promise<AIModel[]>;
  verifyModels(
    apiKey?: string,
    targetModelIds?: string[],
    options?: VerifyModelsOptions
  ): Promise<AIModel[]>;
  generateText(req: AdapterGenerateRequest): Promise<AdapterGenerationResult>;
  streamText(
    req: AdapterGenerateRequest,
    callbacks: AdapterStreamCallbacks
  ): Promise<AdapterGenerationResult>;
}
