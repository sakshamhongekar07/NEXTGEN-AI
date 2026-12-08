import { GoogleGenAI, type Content, type Part, type Tool } from '@google/genai';
import { CURATED_GEMINI_MODELS } from '../../../src/config/models.ts';
import {
  extractGroundingMetadataFromCandidate,
  extractSafeErrorMessage,
} from '../../../src/utils/aiLogic.ts';
import type {
  AIModel,
  AttachmentInput,
  GroundingOptions,
  GroundingSource,
  ModelVerificationStatus,
} from '../../../src/shared/chatTypes.ts';
import type {
  AIProviderAdapter,
  AdapterGenerateRequest,
  AdapterGenerationResult,
  AdapterMessage,
  AdapterStreamCallbacks,
  VerifyModelsOptions,
} from '../shared/types.ts';

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildAttachmentParts(attachments?: AttachmentInput[]): Part[] {
  if (!attachments || attachments.length === 0) return [];
  const parts: Part[] = [];

  for (const att of attachments) {
    if (att.kind === 'image' && att.base64Data) {
      parts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.base64Data,
        },
      });
    } else if (att.kind === 'document' && att.extractedText) {
      parts.push({
        text: `\n\n--- BEGIN ATTACHED DOCUMENT (${att.name}) ---\n${att.extractedText}\n--- END ATTACHED DOCUMENT (${att.name}) ---\n`,
      });
    }
  }
  return parts;
}

function toGeminiContents(messages: AdapterMessage[]): Content[] {
  const contents: Content[] = [];
  for (const msg of messages) {
    if (msg.role === 'system') continue;
    const role = msg.role === 'assistant' ? 'model' : 'user';
    const parts: Part[] = [];
    if (msg.content.trim()) {
      parts.push({ text: msg.content });
    }
    if (role === 'user') {
      parts.push(...buildAttachmentParts(msg.attachments));
    }
    if (parts.length > 0) {
      contents.push({ role, parts });
    }
  }
  return contents;
}

function buildGroundingConfig(grounding?: GroundingOptions): {
  tools?: Tool[];
  toolConfig?: {
    retrievalConfig: {
      latLng: { latitude: number; longitude: number };
    };
  };
} {
  if (!grounding || (!grounding.googleSearch && !grounding.googleMaps)) {
    return {};
  }
  const tools: Tool[] = [];
  if (grounding.googleSearch) {
    tools.push({ googleSearch: {} });
  }
  if (grounding.googleMaps) {
    tools.push({ googleMaps: {} });
  }
  const toolConfig =
    grounding.googleMaps && grounding.userLocation
      ? {
          retrievalConfig: {
            latLng: {
              latitude: grounding.userLocation.latitude,
              longitude: grounding.userLocation.longitude,
            },
          },
        }
      : undefined;

  return {
    tools,
    ...(toolConfig ? { toolConfig } : {}),
  };
}

const PAID_GEMINI_STUDIO_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
  'gemini-3-pro-image',
  'gemini-omni-1.2-flash',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'genie-4',
]);

export function mapGeminiError(err: unknown, modelId?: string): Error {
  const raw = extractSafeErrorMessage(err);
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('401')) {
    return new Error('Gemini API key was rejected. Check the configured key or connect a valid key.');
  }
  if (lower.includes('403') || lower.includes('permission') || lower.includes('billing')) {
    return new Error(
      modelId && PAID_GEMINI_STUDIO_MODELS.has(modelId)
        ? `Model "${modelId}" requires an eligible paid billing-enabled Gemini API key.`
        : 'This Gemini model or operation requires an eligible paid Gemini API tier or enabled billing.'
    );
  }
  if (lower.includes('404') || lower.includes('not found')) {
    if (modelId && PAID_GEMINI_STUDIO_MODELS.has(modelId)) {
      return new Error(
        `Model "${modelId}" is not available on this Gemini API key (paid billing tier or preview access required).`
      );
    }
    return new Error(
      modelId
        ? `Gemini model "${modelId}" could not be found or is unavailable for this API key.`
        : 'The selected Gemini model could not be found or is unavailable for this API key.'
    );
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
    return new Error('Gemini rate limit or quota exceeded. Please wait briefly and try again.');
  }
  if (
    lower.includes('503') ||
    lower.includes('high demand') ||
    lower.includes('usually temporary') ||
    lower.includes('overloaded')
  ) {
    return new Error('Gemini is experiencing temporary high demand. Please retry shortly.');
  }
  return new Error(raw);
}

const DEPRECATED_GEMINI_RE = /^(gemini-1\.5|gemini-2\.0|gemini-pro$)/i;
const NON_CHAT_GEMINI_RE =
  /(embedding|imagen|veo|lyria|tts|transcribe|live|decision|genie|image|robotics|computer-use|nano-banana|omni|antigravity|deep-research)/i;

interface CachedModelVerification {
  checkedAt: number;
  availability: AIModel['availability'];
  verificationStatus: ModelVerificationStatus;
  verificationNote: string;
  isFreeVerified?: boolean;
  pricingLabel?: string;
}

let geminiModelsCache: { keyHash: string; fetchedAt: number; models: AIModel[] } | null = null;
const verificationCache = new Map<string, CachedModelVerification>();
const VERIFICATION_TTL_MS = 10 * 60 * 1000;

function getKeySig(apiKey: string): string {
  return `${apiKey.slice(0, 6)}:${apiKey.length}`;
}

function formatGeminiModelName(id: string): string {
  return id
    .split('-')
    .map((part) => (part.length <= 2 || /^\d/.test(part) ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)))
    .join(' ')
    .replace(/\bGEMINI\b/g, 'Gemini')
    .replace(/\bFLASH\b/g, 'Flash')
    .replace(/\bLITE\b/g, 'Lite')
    .replace(/\bPRO\b/g, 'Pro')
    .replace(/\bPREVIEW\b/g, 'Preview');
}

function applyVerificationToModel(model: AIModel, keySig: string): AIModel {
  const cached = verificationCache.get(`${keySig}:${model.id}`);
  if (!cached || Date.now() - cached.checkedAt > VERIFICATION_TTL_MS) {
    return model;
  }
  return {
    ...model,
    availability: cached.availability,
    verificationStatus: cached.verificationStatus,
    verificationNote: cached.verificationNote,
    verifiedAt: new Date(cached.checkedAt).toISOString(),
    isFreeVerified: cached.isFreeVerified ?? model.isFreeVerified,
    pricingLabel: cached.pricingLabel ?? model.pricingLabel,
  };
}

export class GeminiProvider implements AIProviderAdapter {
  readonly id = 'gemini' as const;
  readonly name = 'Google Gemini';

  async validateKey(apiKey: string): Promise<{ valid: boolean; message: string }> {
    const ai = createGeminiClient(apiKey);
    try {
      const pager = await ai.models.list({ config: { pageSize: 10 } });
      for await (const item of pager) {
        if (item.name) {
          return {
            valid: true,
            message: 'Gemini API key verified via official model catalog.',
          };
        }
      }
    } catch (listErr) {
      const listMsg = extractSafeErrorMessage(listErr).toLowerCase();
      if (listMsg.includes('api_key_invalid') || listMsg.includes('api key not valid') || listMsg.includes('401')) {
        return { valid: false, message: mapGeminiError(listErr).message };
      }
    }

    const candidates = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];
    let lastError: unknown = null;
    for (const modelId of candidates) {
      try {
        await ai.models.generateContent({
          model: modelId,
          contents: 'Reply with OK.',
          config: { maxOutputTokens: 8 },
        });
        return {
          valid: true,
          message: `Gemini API key verified (${modelId}).`,
        };
      } catch (err) {
        lastError = err;
        const msg = extractSafeErrorMessage(err).toLowerCase();
        if (msg.includes('api_key_invalid') || msg.includes('api key not valid') || msg.includes('401')) {
          return { valid: false, message: mapGeminiError(err).message };
        }
      }
    }

    return {
      valid: false,
      message: mapGeminiError(lastError).message,
    };
  }

  private async probeSingleModel(
    ai: GoogleGenAI,
    keySig: string,
    model: AIModel
  ): Promise<CachedModelVerification> {
    const cacheKey = `${keySig}:${model.id}`;
    const existing = verificationCache.get(cacheKey);
    if (existing && Date.now() - existing.checkedAt < VERIFICATION_TTL_MS) {
      return existing;
    }

    const runProbeAttempt = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        await ai.models.generateContent({
          model: model.id,
          contents: 'OK',
          config: {
            maxOutputTokens: 4,
            abortSignal: controller.signal,
          },
        });
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      try {
        await runProbeAttempt();
      } catch (firstErr) {
        const firstMsg = extractSafeErrorMessage(firstErr).toLowerCase();
        const shouldRetry =
          firstMsg.includes('503') ||
          firstMsg.includes('high demand') ||
          firstMsg.includes('usually temporary') ||
          firstMsg.includes('overloaded');
        if (!shouldRetry) throw firstErr;
        await new Promise((r) => setTimeout(r, 600));
        await runProbeAttempt();
      }
      const isKnownFree =
        model.id === 'gemini-4-hydrogen' ||
        model.id === 'gemini-3.1-flash-lite' ||
        model.id === 'gemini-2.5-flash-lite' ||
        model.id.startsWith('gemma-4');

      const verifiedEntry: CachedModelVerification = {
        checkedAt: Date.now(),
        availability: 'ready',
        verificationStatus: 'verified',
        verificationNote: 'Verified with live Gemini API request.',
        isFreeVerified: isKnownFree,
        pricingLabel: model.requiresPaidTier
          ? 'Paid Gemini API billing tier (verified active on key)'
          : isKnownFree
            ? 'Free tier (free of charge within rate limits)'
            : 'Included on active Gemini API key (live verified)',
      };
      verificationCache.set(cacheKey, verifiedEntry);
      return verifiedEntry;
    } catch (err) {
      const msg = extractSafeErrorMessage(err).toLowerCase();
      const isAbort = err instanceof Error && err.name === 'AbortError';

      if (msg.includes('api_key_invalid') || msg.includes('api key not valid') || msg.includes('401')) {
        return {
          checkedAt: Date.now(),
          availability: 'needs-key',
          verificationStatus: 'unauthorized',
          verificationNote: 'API key rejected (unauthorized).',
          isFreeVerified: false,
        };
      }

      if (msg.includes('403') || msg.includes('permission') || msg.includes('billing') || msg.includes('tier')) {
        const paidEntry: CachedModelVerification = {
          checkedAt: Date.now(),
          availability: 'paid-tier',
          verificationStatus: 'paid-tier-required',
          verificationNote: 'Requires eligible paid Gemini API billing tier.',
          isFreeVerified: false,
          pricingLabel: 'Paid Gemini API billing required',
        };
        verificationCache.set(cacheKey, paidEntry);
        return paidEntry;
      }

      if (msg.includes('429') || msg.includes('quota') || msg.includes('rate')) {
        return {
          checkedAt: Date.now(),
          availability: model.requiresPaidTier ? 'paid-tier' : 'ready',
          verificationStatus: 'rate-limited',
          verificationNote: 'Rate limit or quota reached during probe; retry shortly.',
          isFreeVerified: false,
        };
      }

      if (
        (msg.includes('404') || msg.includes('not found') || msg.includes('does not exist')) &&
        !msg.includes('503')
      ) {
        const unavailableEntry: CachedModelVerification = {
          checkedAt: Date.now(),
          availability: 'unavailable',
          verificationStatus: 'unavailable',
          verificationNote: 'Not currently exposed for this Gemini API key.',
          isFreeVerified: false,
        };
        verificationCache.set(cacheKey, unavailableEntry);
        return unavailableEntry;
      }

      const isTransient =
        isAbort ||
        msg.includes('abort') ||
        msg.includes('timeout') ||
        msg.includes('timed out') ||
        msg.includes('500') ||
        msg.includes('502') ||
        msg.includes('503') ||
        msg.includes('high demand') ||
        msg.includes('usually temporary') ||
        msg.includes('overloaded') ||
        msg.includes('fetch failed') ||
        msg.includes('network') ||
        msg.includes('econnreset');

      if (isTransient) {
        return {
          checkedAt: Date.now(),
          availability: model.requiresPaidTier ? 'paid-tier' : 'ready',
          verificationStatus: 'verification-failed',
          verificationNote:
            isAbort || msg.includes('abort') || msg.includes('timeout')
              ? 'Verification probe timed out; click Verify Availability to retry.'
              : mapGeminiError(err).message,
          isFreeVerified: false,
        };
      }

      const fallbackEntry: CachedModelVerification = {
        checkedAt: Date.now(),
        availability: model.requiresPaidTier ? 'paid-tier' : 'unavailable',
        verificationStatus: 'unavailable',
        verificationNote: mapGeminiError(err).message,
        isFreeVerified: false,
      };
      verificationCache.set(cacheKey, fallbackEntry);
      return fallbackEntry;
    }
  }

  async listModels(apiKey?: string): Promise<AIModel[]> {
    const trimmedKey = apiKey?.trim() || '';
    const hasKey = trimmedKey.length > 0;
    const baseCurated: AIModel[] = CURATED_GEMINI_MODELS.map((m) => ({
      ...m,
      availability: !hasKey ? 'needs-key' : m.requiresPaidTier ? 'paid-tier' : 'ready',
      verificationStatus: !hasKey ? 'unverified' : m.requiresPaidTier ? 'paid-tier-required' : 'unverified',
    }));

    if (!hasKey) {
      return baseCurated;
    }

    const keySig = getKeySig(trimmedKey);
    const now = Date.now();

    let catalogModels: AIModel[] = baseCurated;
    if (
      geminiModelsCache &&
      geminiModelsCache.keyHash === keySig &&
      now - geminiModelsCache.fetchedAt < 5 * 60 * 1000
    ) {
      catalogModels = geminiModelsCache.models;
    } else {
      try {
        const ai = createGeminiClient(trimmedKey);
        const pager = await ai.models.list({ config: { pageSize: 100 } });
        const curatedIds = new Set(baseCurated.map((m) => m.id));
        const discovered: AIModel[] = [];

        for await (const raw of pager) {
          const cleanId = (raw.name || '').replace(/^models\//, '').trim();
          if (!cleanId || curatedIds.has(cleanId)) continue;
          if (DEPRECATED_GEMINI_RE.test(cleanId) || NON_CHAT_GEMINI_RE.test(cleanId)) continue;

          const supported = raw.supportedActions ?? [];
          if (supported.length > 0 && !supported.includes('generateContent')) continue;

          const paidLikely = /pro|ultra|argon|carbon|neon/i.test(cleanId);
          const isDiscoveredFree =
            cleanId === 'gemini-4-hydrogen' ||
            cleanId === 'gemini-3.1-flash-lite' ||
            cleanId === 'gemini-2.5-flash-lite' ||
            cleanId.startsWith('gemma-4');

          discovered.push({
            id: cleanId,
            name: raw.displayName || formatGeminiModelName(cleanId),
            provider: 'gemini',
            description:
              (raw.description || 'Active Google Gemini model discovered on your API key.').slice(
                0,
                220
              ),
            capabilities: paidLikely
              ? ['chat', 'vision', 'document', 'coding', 'reasoning', 'streaming']
              : ['chat', 'vision', 'document', 'coding', 'streaming'],
            supportsStreaming: true,
            supportsVision: true,
            supportsDocuments: true,
            contextWindow: raw.inputTokenLimit,
            pricingLabel: paidLikely
              ? 'Paid Gemini API billing tier (unverified)'
              : isDiscoveredFree
                ? 'Free tier (free of charge within rate limits)'
                : 'Standard Gemini API tier (unverified)',
            pricingTier: paidLikely ? 'paid' : isDiscoveredFree ? 'verified-free' : 'unknown',
            isFreeVerified: isDiscoveredFree,
            requiresPaidTier: paidLikely,
            availability: paidLikely ? 'paid-tier' : 'ready',
            verificationStatus: paidLikely ? 'paid-tier-required' : isDiscoveredFree ? 'verified' : 'unverified',
          });

          if (discovered.length >= 25) break;
        }

        catalogModels = [...baseCurated, ...discovered];
        geminiModelsCache = { keyHash: keySig, fetchedAt: now, models: catalogModels };
      } catch {
        catalogModels = baseCurated;
      }
    }

    // Never auto-probe paid models during passive catalog listing!
    const ai = createGeminiClient(trimmedKey);
    const curatedToCheck = catalogModels.filter(
      (m) =>
        !m.requiresPaidTier &&
        CURATED_GEMINI_MODELS.some((c) => c.id === m.id) &&
        !verificationCache.has(`${keySig}:${m.id}`)
    );
    const ephemeralResults = new Map<string, CachedModelVerification>();
    if (curatedToCheck.length > 0) {
      for (let i = 0; i < curatedToCheck.length; i += 2) {
        const batch = curatedToCheck.slice(i, i + 2);
        const batchResults = await Promise.all(
          batch.map(async (m) => [m.id, await this.probeSingleModel(ai, keySig, m)] as const)
        );
        for (const [id, res] of batchResults) {
          ephemeralResults.set(id, res);
        }
      }
    }

    return catalogModels.map((m) => {
      const applied = applyVerificationToModel(m, keySig);
      if (!applied.verifiedAt) {
        const eph = ephemeralResults.get(m.id);
        if (eph) {
          return {
            ...applied,
            availability: eph.availability,
            verificationStatus: eph.verificationStatus,
            verificationNote: eph.verificationNote,
            verifiedAt: new Date(eph.checkedAt).toISOString(),
            pricingLabel: eph.pricingLabel ?? applied.pricingLabel,
          };
        }
      }
      return applied;
    });
  }

  async verifyModels(
    apiKey?: string,
    targetModelIds?: string[],
    options?: VerifyModelsOptions
  ): Promise<AIModel[]> {
    const trimmedKey = apiKey?.trim() || '';
    const models = await this.listModels(trimmedKey || undefined);
    if (!trimmedKey) {
      return models;
    }

    const ai = createGeminiClient(trimmedKey);
    const keySig = getKeySig(trimmedKey);
    const explicitTargetSet =
      targetModelIds && targetModelIds.length > 0 ? new Set(targetModelIds) : null;
    const allowPaidProbe = Boolean(options?.allowPaidProbe);

    const candidates = models
      .filter((m) => {
        if (explicitTargetSet) {
          if (!explicitTargetSet.has(m.id)) return false;
          // Only probe paid model if explicitly requested OR allowPaidProbe is true
          return !m.requiresPaidTier || allowPaidProbe || explicitTargetSet.size === 1;
        }
        if (m.requiresPaidTier && !allowPaidProbe) {
          return false;
        }
        return CURATED_GEMINI_MODELS.some((c) => c.id === m.id);
      })
      .slice(0, 8);

    for (const c of candidates) {
      verificationCache.delete(`${keySig}:${c.id}`);
    }

    const ephemeralResults = new Map<string, CachedModelVerification>();
    for (let i = 0; i < candidates.length; i += 2) {
      const batch = candidates.slice(i, i + 2);
      const batchResults = await Promise.all(
        batch.map(async (m) => [m.id, await this.probeSingleModel(ai, keySig, m)] as const)
      );
      for (const [id, res] of batchResults) {
        ephemeralResults.set(id, res);
      }
    }

    return models.map((m) => {
      const applied = applyVerificationToModel(m, keySig);
      const eph = ephemeralResults.get(m.id);
      if (eph) {
        return {
          ...applied,
          availability: eph.availability,
          verificationStatus: eph.verificationStatus,
          verificationNote: eph.verificationNote,
          verifiedAt: new Date(eph.checkedAt).toISOString(),
          pricingLabel: eph.pricingLabel ?? applied.pricingLabel,
        };
      }
      return applied;
    });
  }

  private isTransientHighDemand(err: unknown): boolean {
    const msg = extractSafeErrorMessage(err).toLowerCase();
    return (
      msg.includes('503') ||
      msg.includes('high demand') ||
      msg.includes('usually temporary') ||
      msg.includes('overloaded') ||
      msg.includes('unavailable')
    );
  }

  async generateText(req: AdapterGenerateRequest): Promise<AdapterGenerationResult> {
    const runOnce = async (modelToUse: string) => {
      const ai = createGeminiClient(req.apiKey);
      const contents = toGeminiContents(req.messages);
      const groundingCfg = buildGroundingConfig(req.grounding);
      const response = await ai.models.generateContent({
        model: modelToUse,
        contents,
        config: {
          ...(req.systemPrompt ? { systemInstruction: req.systemPrompt } : {}),
          ...groundingCfg,
          abortSignal: req.signal,
        },
      });
      const text = response.text ?? '';
      if (!text) {
        throw new Error('Gemini returned an empty response. Try rephrasing your prompt.');
      }
      const grounding = extractGroundingMetadataFromCandidate(response.candidates?.[0]);
      return {
        text,
        resolvedModelId: response.modelVersion || modelToUse,
        groundingSources:
          grounding.groundingSources.length > 0 ? grounding.groundingSources : undefined,
        searchQueries:
          grounding.searchQueries.length > 0 ? grounding.searchQueries : undefined,
      };
    };

    try {
      try {
        return await runOnce(req.modelId);
      } catch (firstErr) {
        if (req.signal?.aborted || !this.isTransientHighDemand(firstErr)) {
          throw firstErr;
        }
        await new Promise((r) => setTimeout(r, 600));
        try {
          return await runOnce(req.modelId);
        } catch (secondErr) {
          if (
            req.signal?.aborted ||
            !this.isTransientHighDemand(secondErr) ||
            req.modelId === 'gemini-3.1-flash-lite'
          ) {
            throw secondErr;
          }
          return await runOnce('gemini-3.1-flash-lite');
        }
      }
    } catch (err) {
      throw mapGeminiError(err);
    }
  }

  async streamText(
    req: AdapterGenerateRequest,
    callbacks: AdapterStreamCallbacks
  ): Promise<AdapterGenerationResult> {
    let emittedDelta = false;
    const lastUserMessage = [...req.messages].reverse().find((m) => m.role === 'user');
    const latestAttachments = lastUserMessage?.attachments ?? [];
    const docAttachments = latestAttachments.filter((a) => a.kind === 'document' && a.extractedText);
    const imageAttachments = latestAttachments.filter((a) => a.kind === 'image' && a.base64Data);

    const runStream = async (
      modelToUse: string,
      thinkingDetail?: string
    ): Promise<AdapterGenerationResult> => {
      if (docAttachments.length > 0 && !thinkingDetail) {
        const names = docAttachments.map((d) => d.name).slice(0, 2).join(', ');
        callbacks.onActivity?.({
          kind: 'reading-files',
          title: 'Reading uploaded files',
          detail: docAttachments.length > 2 ? `${names} +${docAttachments.length - 2} more` : names,
          status: 'active',
        });
        callbacks.onActivity?.({
          kind: 'analyzing-documents',
          title: 'Analyzing documents',
          detail: `${docAttachments.length} document${docAttachments.length === 1 ? '' : 's'} attached`,
          status: 'active',
        });
      }
      if (imageAttachments.length > 0 && !thinkingDetail) {
        const names = imageAttachments.map((i) => i.name).slice(0, 2).join(', ');
        callbacks.onActivity?.({
          kind: 'understanding-image',
          title: imageAttachments.length > 1 ? 'Understanding images' : 'Understanding an image',
          detail: imageAttachments.length > 2 ? `${names} +${imageAttachments.length - 2} more` : names,
          status: 'active',
        });
      }

      const ai = createGeminiClient(req.apiKey);
      const contents = toGeminiContents(req.messages);
      const groundingCfg = buildGroundingConfig(req.grounding);

      callbacks.onActivity?.({
        kind: 'thinking',
        title: 'Thinking',
        detail: thinkingDetail,
        status: 'active',
      });

      const stream = await ai.models.generateContentStream({
        model: modelToUse,
        contents,
        config: {
          ...(req.systemPrompt ? { systemInstruction: req.systemPrompt } : {}),
          ...groundingCfg,
          abortSignal: req.signal,
        },
      });

      let fullText = '';
      let resolvedModelId: string | undefined;
      let latestSources: GroundingSource[] = [];
      let latestQueries: string[] = [];
      let emittedSearchActivity = false;
      let emittedSourcesActivity = false;

      for await (const chunk of stream) {
        if (req.signal?.aborted) {
          break;
        }
        if (!resolvedModelId && chunk.modelVersion) {
          resolvedModelId = chunk.modelVersion;
          callbacks.onMeta?.({ resolvedModelId });
        }

        const grounding = extractGroundingMetadataFromCandidate(chunk.candidates?.[0]);
        if (grounding.groundingSources.length > 0 || grounding.searchQueries.length > 0) {
          latestSources =
            grounding.groundingSources.length > 0 ? grounding.groundingSources : latestSources;
          latestQueries =
            grounding.searchQueries.length > 0 ? grounding.searchQueries : latestQueries;

          if (!emittedSearchActivity && latestQueries.length > 0) {
            emittedSearchActivity = true;
            callbacks.onActivity?.({
              kind: 'searching',
              title: 'Searching for information',
              detail: latestQueries.slice(0, 2).join(' · '),
              status: latestSources.length > 0 ? 'completed' : 'active',
            });
          }
          if (!emittedSourcesActivity && latestSources.length > 0) {
            emittedSourcesActivity = true;
            const mapsOnly = latestSources.every((s) => s.kind === 'maps');
            callbacks.onActivity?.({
              kind: 'gathering',
              title: 'Gathering information',
              detail: mapsOnly
                ? `${latestSources.length} place${latestSources.length === 1 ? '' : 's'} verified`
                : `${latestSources.length} source${latestSources.length === 1 ? '' : 's'} gathered`,
              status: 'completed',
            });
            callbacks.onActivity?.({
              kind: 'checking-results',
              title: 'Checking results',
              status: 'active',
            });
          }

          callbacks.onMeta?.({
            resolvedModelId: resolvedModelId || modelToUse,
            groundingSources: latestSources.length > 0 ? latestSources : undefined,
            searchQueries: latestQueries.length > 0 ? latestQueries : undefined,
          });
        }

        const delta = chunk.text ?? '';
        if (delta) {
          if (!emittedDelta) {
            callbacks.onActivity?.({
              kind: 'generating',
              title: 'Generating response',
              status: 'active',
            });
          }
          emittedDelta = true;
          fullText += delta;
          callbacks.onDelta(delta);
        }
      }

      return {
        text: fullText,
        resolvedModelId: resolvedModelId || modelToUse,
        groundingSources: latestSources.length > 0 ? latestSources : undefined,
        searchQueries: latestQueries.length > 0 ? latestQueries : undefined,
      };
    };

    try {
      try {
        return await runStream(req.modelId);
      } catch (firstErr) {
        if (emittedDelta || req.signal?.aborted || !this.isTransientHighDemand(firstErr)) {
          throw firstErr;
        }
        await new Promise((r) => setTimeout(r, 600));
        try {
          return await runStream(req.modelId, 'Retrying after temporary high demand');
        } catch (secondErr) {
          if (
            emittedDelta ||
            req.signal?.aborted ||
            !this.isTransientHighDemand(secondErr) ||
            req.modelId === 'gemini-3.1-flash-lite'
          ) {
            throw secondErr;
          }
          return await runStream('gemini-3.1-flash-lite', 'Switching to fallback model');
        }
      }
    } catch (err) {
      if (req.signal?.aborted) {
        return { text: '', resolvedModelId: req.modelId };
      }
      throw mapGeminiError(err);
    }
  }
}

export { GeminiProvider as GeminiProviderAdapter };
