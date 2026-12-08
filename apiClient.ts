import type {
  AIModel,
  AIProviderStatus,
  AttachmentInput,
  ChatRequestPayload,
  GroundingOptions,
  GroundingSource,
  ProviderId,
  StreamEvent,
  StudioHealthSummary,
  StudyFlashcard,
} from '../shared/chatTypes.ts';
import { parseJsonApiResponse } from '../utils/apiResponse.ts';

// Strictly held in volatile JavaScript memory — never persisted to localStorage, sessionStorage, URLs, or Firestore.
let volatileSessionToken: string | null = null;

export function getVolatileSessionToken(): string | null {
  return volatileSessionToken;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    ...(extra ?? {}),
  };
  if (volatileSessionToken) {
    headers['x-nextgen-session'] = volatileSessionToken;
  }
  return headers;
}

export async function fetchMapsConfig(): Promise<{ apiKey: string; configured: boolean }> {
  const viteKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();
  if (viteKey && !viteKey.startsWith('MY_')) {
    return { apiKey: viteKey, configured: true };
  }
  const res = await fetch('/api/maps/config', { headers: buildHeaders() });
  if (!res.ok) {
    return { apiKey: '', configured: false };
  }
  return (await res.json()) as { apiKey: string; configured: boolean };
}

export async function fetchProvidersStatus(): Promise<{
  providers: AIProviderStatus[];
  sessionToken: string;
}> {
  const res = await fetch('/api/providers', {
    headers: buildHeaders(),
  });
  if (!res.ok) {
    throw new Error('Unable to fetch AI provider configuration.');
  }
  const data = (await res.json()) as {
    providers: AIProviderStatus[];
    sessionToken: string;
  };
  if (data.sessionToken) {
    volatileSessionToken = data.sessionToken;
  }
  return data;
}

export async function validateAndConnectProviderKey(
  provider: ProviderId,
  apiKey: string
): Promise<{
  valid: boolean;
  message: string;
  maskedKey: string | null;
  providers: AIProviderStatus[];
}> {
  const res = await fetch('/api/providers/validate', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ provider, apiKey }),
  });

  const data = (await res.json()) as {
    valid: boolean;
    message: string;
    maskedKey?: string | null;
    sessionToken?: string;
    providers?: AIProviderStatus[];
  };

  if (data.sessionToken) {
    volatileSessionToken = data.sessionToken;
  }

  return {
    valid: Boolean(data.valid),
    message: data.message || 'Validation failed.',
    maskedKey: data.maskedKey ?? null,
    providers: data.providers ?? [],
  };
}

export async function disconnectProviderSessionKey(
  provider: ProviderId
): Promise<AIProviderStatus[]> {
  const res = await fetch(`/api/providers/${provider}`, {
    method: 'DELETE',
    headers: buildHeaders(),
  });
  if (!res.ok) {
    throw new Error('Unable to disconnect provider key.');
  }
  const data = (await res.json()) as { providers: AIProviderStatus[] };
  return data.providers;
}

export async function fetchAvailableModels(provider?: ProviderId): Promise<{
  models: AIModel[];
  providers: AIProviderStatus[];
}> {
  const qs = provider ? `?provider=${encodeURIComponent(provider)}` : '';
  const res = await fetch(`/api/models${qs}`, {
    headers: buildHeaders(),
  });
  if (!res.ok) {
    throw new Error('Failed to load AI model catalog.');
  }
  return (await res.json()) as {
    models: AIModel[];
    providers: AIProviderStatus[];
  };
}

export async function verifyModelsAvailability(
  provider?: ProviderId,
  modelIds?: string[],
  allowPaidProbe = false
): Promise<{
  models: AIModel[];
  providers: AIProviderStatus[];
}> {
  const res = await fetch('/api/models/verify', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ provider, modelIds, allowPaidProbe }),
  });
  if (!res.ok) {
    throw new Error('Failed to verify AI model availability.');
  }
  return (await res.json()) as {
    models: AIModel[];
    providers: AIProviderStatus[];
  };
}

export async function generateConversationTitle(
  prompt: string,
  provider?: ProviderId
): Promise<{ title: string; source: 'ai' | 'fallback' }> {
  const res = await fetch('/api/titles/generate', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prompt: prompt.slice(0, 1500), provider }),
  });
  if (!res.ok) {
    throw new Error('Title generation request failed.');
  }
  return (await res.json()) as { title: string; source: 'ai' | 'fallback' };
}

export async function assistCanvasDocument(payload: {
  action: 'rewrite' | 'polish' | 'summarize' | 'expand' | 'clean' | 'custom';
  content: string;
  instruction?: string;
  provider?: ProviderId;
  modelId?: string;
}): Promise<{
  text: string;
  provider: ProviderId;
  modelId: string;
  resolvedModelId?: string;
}> {
  const res = await fetch('/api/canvas/assist', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse<{
    text?: string;
    provider?: ProviderId;
    modelId?: string;
    resolvedModelId?: string;
  }>(res, 'Canvas AI action');
  if (typeof data.text !== 'string') {
    throw new Error('Canvas AI action returned an invalid response payload.');
  }
  return {
    text: data.text,
    provider: data.provider || 'gemini',
    modelId: data.modelId || 'gemini-4-hydrogen',
    resolvedModelId: data.resolvedModelId,
  };
}

export function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadAndAnalyzeAttachment(file: File): Promise<AttachmentInput> {
  const base64Data = await fileToBase64(file);
  const res = await fetch('/api/files/analyze', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      base64Data,
    }),
  });

  const data = (await res.json()) as {
    attachment?: {
      id: string;
      name: string;
      kind: 'image' | 'document';
      mimeType: string;
      sizeBytes: number;
      extractedText?: string;
      excerpt?: string;
    };
    error?: string;
  };

  if (!res.ok || !data.attachment) {
    throw new Error(data.error || `Failed to process "${file.name}".`);
  }

  return {
    id: data.attachment.id,
    name: data.attachment.name,
    kind: data.attachment.kind,
    mimeType: data.attachment.mimeType,
    sizeBytes: data.attachment.sizeBytes,
    base64Data: data.attachment.kind === 'image' ? base64Data : '',
    previewUrl:
      data.attachment.kind === 'image'
        ? `data:${data.attachment.mimeType};base64,${base64Data}`
        : undefined,
    extractedText: data.attachment.extractedText,
  };
}

export async function runSingleChatTurn(payload: {
  provider: ProviderId;
  modelId: string;
  prompt: string;
  grounding?: GroundingOptions;
  systemPrompt?: string;
}): Promise<{
  text: string;
  resolvedModelId?: string;
  groundingSources?: GroundingSource[];
  searchQueries?: string[];
}> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      provider: payload.provider,
      modelId: payload.modelId,
      grounding: payload.grounding,
      systemPrompt: payload.systemPrompt,
      messages: [{ role: 'user', content: payload.prompt }],
    }),
  });
  const data = await parseJsonApiResponse<{
    text?: string;
    resolvedModelId?: string;
    groundingSources?: GroundingSource[];
    searchQueries?: string[];
  }>(res, 'Chat request');
  return {
    text: data.text ?? '',
    resolvedModelId: data.resolvedModelId,
    groundingSources: data.groundingSources,
    searchQueries: data.searchQueries,
  };
}

export async function generateStudioImage(payload: {
  prompt: string;
  modelId?: 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1' | 'gemini-3-pro-image';
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  imageSize: '1K' | '2K' | '4K';
  useSearchGrounding?: boolean;
  referenceImage?: { mimeType: string; base64Data: string };
}): Promise<{
  images: Array<{ mimeType: string; dataUrl: string }>;
  text: string;
  modelId: string;
  groundingSources?: GroundingSource[];
}> {
  const res = await fetch('/api/media/image', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse<{
    images?: Array<{ mimeType: string; dataUrl: string }>;
    text?: string;
    modelId?: string;
    groundingSources?: GroundingSource[];
  }>(res, 'Image generation');
  if (!Array.isArray(data.images) || data.images.length === 0) {
    throw new Error('Image generation completed without returning image data.');
  }
  return {
    images: data.images,
    text: data.text ?? '',
    modelId: data.modelId || payload.modelId || 'gemini-3.1-flash-lite-image',
    groundingSources: data.groundingSources,
  };
}

export async function generateStudioMusic(payload: {
  prompt: string;
  modelId: 'lyria-3-clip-preview' | 'lyria-3-pro-preview';
  referenceImage?: { mimeType: string; base64Data: string };
}): Promise<{
  audioDataUrl: string;
  mimeType: string;
  lyrics: string;
  modelId: string;
}> {
  const res = await fetch('/api/media/music', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse<{
    audioDataUrl?: string;
    mimeType?: string;
    lyrics?: string;
    modelId?: string;
  }>(res, 'Music generation');
  if (!data.audioDataUrl) {
    throw new Error('Music generation completed without returning audio data.');
  }
  return {
    audioDataUrl: data.audioDataUrl,
    mimeType: data.mimeType || 'audio/mpeg',
    lyrics: data.lyrics ?? '',
    modelId: data.modelId || payload.modelId,
  };
}

export async function generateStudioVideo(payload: {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  referenceImage?: { mimeType: string; base64Data: string };
}): Promise<{
  videoDataUrl: string;
  mimeType: string;
  interactionId?: string;
  modelId: string;
}> {
  const res = await fetch('/api/media/video', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse<{
    videoDataUrl?: string;
    mimeType?: string;
    interactionId?: string;
    modelId?: string;
  }>(res, 'Video generation');
  if (!data.videoDataUrl) {
    throw new Error('Video generation completed without returning video data.');
  }
  return {
    videoDataUrl: data.videoDataUrl,
    mimeType: data.mimeType || 'video/mp4',
    interactionId: data.interactionId,
    modelId: data.modelId || 'gemini-omni-1.2-flash',
  };
}

export async function transcribeAudioBlob(
  blob: Blob,
  prompt?: string
): Promise<{ transcript: string; modelId: string }> {
  const audioBase64 = await fileToBase64(blob);
  const res = await fetch('/api/audio/transcribe', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      audioBase64,
      mimeType: blob.type || 'audio/webm',
      prompt,
    }),
  });
  const data = await parseJsonApiResponse<{
    transcript?: string;
    modelId?: string;
  }>(res, 'Audio transcription');
  if (!data.transcript) {
    throw new Error('Audio transcription completed without returning a transcript.');
  }
  return {
    transcript: data.transcript,
    modelId: data.modelId || 'gemini-3.5-transcribe',
  };
}

export async function streamChatCompletion(
  payload: ChatRequestPayload & { toolOptions?: Record<string, string> },
  handlers: {
    onMeta?: (meta: {
      resolvedModelId?: string;
      groundingSources?: GroundingSource[];
      searchQueries?: string[];
    }) => void;
    onActivity?: (activity: import('../shared/chatTypes.ts').ServerActivityEventPayload) => void;
    onDelta: (text: string) => void;
    onDone: (
      fullText: string,
      meta?: {
        resolvedModelId?: string;
        groundingSources?: GroundingSource[];
        searchQueries?: string[];
      }
    ) => void;
    onError: (message: string) => void;
  },
  signal: AbortSignal
): Promise<void> {
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || `Request failed with status ${res.status}.`);
  }

  if (!res.body) {
    throw new Error('Streaming response stream was not available.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  let completed = false;
  let lastResolvedModelId: string | undefined;
  let lastSources: GroundingSource[] | undefined;
  let lastQueries: string[] | undefined;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const rawJson = line.slice(5).trim();
        if (!rawJson) continue;
        const event = JSON.parse(rawJson) as StreamEvent;

        if (event.type === 'meta') {
          if (event.resolvedModelId) lastResolvedModelId = event.resolvedModelId;
          if (event.groundingSources) lastSources = event.groundingSources;
          if (event.searchQueries) lastQueries = event.searchQueries;
          if (event.resolvedModelId || event.groundingSources || event.searchQueries) {
            handlers.onMeta?.({
              resolvedModelId: lastResolvedModelId,
              groundingSources: lastSources,
              searchQueries: lastQueries,
            });
          }
        } else if (event.type === 'activity') {
          handlers.onActivity?.(event.activity);
        } else if (event.type === 'delta') {
          accumulated += event.text;
          handlers.onDelta(event.text);
        } else if (event.type === 'done') {
          completed = true;
          const resolved = event.resolvedModelId || lastResolvedModelId;
          const groundingSources = event.groundingSources || lastSources;
          const searchQueries = event.searchQueries || lastQueries;
          handlers.onDone(event.fullText || accumulated, {
            resolvedModelId: resolved,
            groundingSources,
            searchQueries,
          });
        } else if (event.type === 'error') {
          completed = true;
          handlers.onError(event.message);
          return;
        }
      }
    }
  }

  if (!completed && !signal.aborted) {
    handlers.onDone(accumulated, {
      resolvedModelId: lastResolvedModelId,
      groundingSources: lastSources,
      searchQueries: lastQueries,
    });
  }
}

export async function fetchStudioHealth(forceRefresh = false): Promise<StudioHealthSummary> {
  const qs = forceRefresh ? '?refresh=1' : '';
  const res = await fetch(`/api/studio/health${qs}`, { headers: buildHeaders() });
  if (!res.ok) {
    throw new Error('Unable to fetch Studio health status.');
  }
  return (await res.json()) as StudioHealthSummary;
}

export async function generateStudyDeckAI(payload: {
  topic?: string;
  sourceText?: string;
  cardCount?: number;
  provider?: ProviderId;
  modelId?: string;
}): Promise<{
  title: string;
  topic: string;
  cards: StudyFlashcard[];
  provider: ProviderId;
  modelId: string;
}> {
  const res = await fetch('/api/study/generate', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse<{
    title?: string;
    topic?: string;
    cards?: StudyFlashcard[];
    provider?: ProviderId;
    modelId?: string;
  }>(res, 'Study deck generation');
  if (!Array.isArray(data.cards) || data.cards.length === 0) {
    throw new Error('Study deck generation returned an empty deck.');
  }
  return {
    title: data.title || payload.topic || 'Study Deck',
    topic: data.topic || payload.topic || 'General',
    cards: data.cards,
    provider: data.provider || 'gemini',
    modelId: data.modelId || 'gemini-4-hydrogen',
  };
}

