import { FALLBACK_OPENROUTER_MODELS } from '../../../src/config/models.ts';
import { extractSafeErrorMessage } from '../../../src/utils/aiLogic.ts';
import { formatOpenRouterPricing } from '../../../src/utils/modelCatalog.ts';
import type {
  AIModel,
  AttachmentInput,
  ModelCapability,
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

interface OpenRouterRawModel {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  architecture?: {
    modality?: string;
    input_modalities?: string[];
  };
  pricing?: {
    prompt?: string;
    completion?: string;
    image?: string;
    request?: string;
  };
}

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const CACHE_TTL_MS = 5 * 60 * 1000;
const VERIFICATION_TTL_MS = 10 * 60 * 1000;

let cachedCatalog: { fetchedAt: number; models: AIModel[] } | null = null;
const verificationCache = new Map<
  string,
  { checkedAt: number; status: ModelVerificationStatus; availability: AIModel['availability']; note: string }
>();

function getKeySig(apiKey: string): string {
  return `${apiKey.slice(0, 8)}:${apiKey.length}`;
}

function buildOpenRouterMessageContent(
  text: string,
  attachments?: AttachmentInput[]
): string | Array<{ type: string; text?: string; image_url?: { url: string } }> {
  if (!attachments || attachments.length === 0) {
    return text;
  }

  let docBundle = '';
  const imageParts: Array<{ type: string; image_url: { url: string } }> = [];

  for (const att of attachments) {
    if (att.kind === 'document' && att.extractedText) {
      docBundle += `\n\n--- BEGIN ATTACHED DOCUMENT (${att.name}) ---\n${att.extractedText}\n--- END ATTACHED DOCUMENT (${att.name}) ---\n`;
    } else if (att.kind === 'image' && att.base64Data) {
      imageParts.push({
        type: 'image_url',
        image_url: {
          url: `data:${att.mimeType};base64,${att.base64Data}`,
        },
      });
    }
  }

  const combinedText = `${text}${docBundle}`.trim();
  if (imageParts.length === 0) {
    return combinedText;
  }

  return [
    ...(combinedText ? [{ type: 'text', text: combinedText }] : []),
    ...imageParts,
  ];
}

function toOpenRouterMessages(messages: AdapterMessage[], systemPrompt?: string) {
  const result: Array<{ role: string; content: unknown }> = [];
  if (systemPrompt) {
    result.push({ role: 'system', content: systemPrompt });
  }
  for (const msg of messages) {
    if (msg.role === 'system') continue;
    result.push({
      role: msg.role,
      content:
        msg.role === 'user'
          ? buildOpenRouterMessageContent(msg.content, msg.attachments)
          : msg.content,
    });
  }
  return result;
}

function ensureOpenRouterFreeRouter(models: AIModel[], hasKey: boolean): AIModel[] {
  const routerModel: AIModel = {
    id: 'openrouter/free',
    name: 'OpenRouter Free Models Router',
    provider: 'openrouter',
    description:
      'Official OpenRouter Free Models Router. Automatically selects a live $0 free model and displays the actual resolved model returned in the API response.',
    capabilities: ['chat', 'coding', 'streaming'],
    supportsStreaming: true,
    supportsVision: false,
    supportsDocuments: true,
    contextWindow: 128000,
    pricingLabel: '$0.00 — Verified Free Models Router (auto-routes to free models)',
    pricingTier: 'router',
    isFreeVerified: true,
    isRouter: true,
    availability: hasKey ? 'ready' : 'needs-key',
    verificationStatus: 'unverified',
  };

  const withoutRouter = models.filter((m) => m.id !== 'openrouter/free');
  const existingRouter = models.find((m) => m.id === 'openrouter/free');
  if (existingRouter) {
    return [
      {
        ...routerModel,
        contextWindow: existingRouter.contextWindow ?? routerModel.contextWindow,
        description: existingRouter.description || routerModel.description,
      },
      ...withoutRouter,
    ];
  }
  return [routerModel, ...withoutRouter];
}

export class OpenRouterProvider implements AIProviderAdapter {
  readonly id = 'openrouter' as const;
  readonly name = 'OpenRouter';

  async validateKey(apiKey: string): Promise<{ valid: boolean; message: string }> {
    try {
      const res = await fetch(`${OPENROUTER_BASE_URL}/auth/key`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          return { valid: false, message: 'OpenRouter rejected this API key (unauthorized).' };
        }
        return { valid: false, message: `OpenRouter returned HTTP ${res.status} while validating.` };
      }
      return { valid: true, message: 'OpenRouter API key verified for this session.' };
    } catch (err) {
      return { valid: false, message: extractSafeErrorMessage(err) };
    }
  }

  async listModels(apiKey?: string): Promise<AIModel[]> {
    const trimmedKey = apiKey?.trim() || '';
    const hasKey = trimmedKey.length > 0;
    const keySig = hasKey ? getKeySig(trimmedKey) : '';
    const now = Date.now();

    const applyKeyAndCache = (list: AIModel[]): AIModel[] => {
      return ensureOpenRouterFreeRouter(list, hasKey).map((m) => {
        const cachedVerif = keySig ? verificationCache.get(`${keySig}:${m.id}`) : undefined;
        if (cachedVerif && now - cachedVerif.checkedAt < VERIFICATION_TTL_MS) {
          return {
            ...m,
            availability: cachedVerif.availability,
            verificationStatus: cachedVerif.status,
            verificationNote: cachedVerif.note,
            verifiedAt: new Date(cachedVerif.checkedAt).toISOString(),
          };
        }
        return {
          ...m,
          availability: hasKey ? 'ready' : 'needs-key',
          verificationStatus: m.verificationStatus ?? 'unverified',
        };
      });
    };

    if (cachedCatalog && now - cachedCatalog.fetchedAt < CACHE_TTL_MS) {
      return applyKeyAndCache(cachedCatalog.models);
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(`${OPENROUTER_BASE_URL}/models`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const json = (await res.json()) as { data?: OpenRouterRawModel[] };
      const rawList = Array.isArray(json.data) ? json.data : [];

      const curatedIds = new Set([
        'openrouter/free',
        'google/gemini-2.5-flash',
        'openai/gpt-4o-mini',
        'openai/gpt-4.1-mini',
        'anthropic/claude-3.5-sonnet',
        'anthropic/claude-3.7-sonnet',
        'meta-llama/llama-3.3-70b-instruct',
        'meta-llama/llama-3.3-70b-instruct:free',
        'deepseek/deepseek-chat-v3-0324',
        'qwen/qwen-2.5-72b-instruct',
        'mistralai/mistral-small-3.1-24b-instruct',
      ]);

      const prioritized: AIModel[] = [];
      const others: AIModel[] = [];

      for (const item of rawList) {
        if (!item || typeof item.id !== 'string') continue;
        const inputMods = item.architecture?.input_modalities ?? [];
        const modalityStr = item.architecture?.modality ?? '';
        const supportsVision =
          inputMods.includes('image') || modalityStr.includes('image->') || modalityStr.includes('+image');
        const pricing = formatOpenRouterPricing(item.pricing, item.id);
        const capabilities: ModelCapability[] = ['chat', 'streaming', 'document'];
        if (supportsVision) capabilities.push('vision');
        if (/coder|code|claude|gpt-4|deepseek|gemini/i.test(item.id)) capabilities.push('coding');
        if (/r1|thinking|reason|claude-3\.7|o1|o3/i.test(item.id)) capabilities.push('reasoning');

        const model: AIModel = {
          id: item.id,
          name: item.name || item.id,
          provider: 'openrouter',
          description:
            (item.description || 'Model hosted via OpenRouter API.').slice(0, 220),
          capabilities,
          supportsStreaming: true,
          supportsVision,
          supportsDocuments: true,
          contextWindow: item.context_length,
          pricingLabel: pricing.label,
          pricingTier: pricing.pricingTier,
          isFreeVerified: pricing.isFreeVerified,
          requiresPaidTier: pricing.pricingTier === 'paid',
          isRouter: item.id === 'openrouter/free' || item.id.endsWith('/auto'),
          availability: hasKey ? 'ready' : 'needs-key',
          verificationStatus: 'unverified',
        };

        if (curatedIds.has(item.id) || pricing.isFreeVerified) {
          prioritized.push(model);
        } else {
          others.push(model);
        }
      }

      const combined = [...prioritized, ...others].slice(0, 80);
      if (combined.length > 0) {
        cachedCatalog = { fetchedAt: now, models: combined };
        return applyKeyAndCache(combined);
      }
    } catch {
      // Fall back cleanly if OpenRouter live catalog is unreachable
    }

    return applyKeyAndCache(FALLBACK_OPENROUTER_MODELS);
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

    const keySig = getKeySig(trimmedKey);
    const authCheck = await this.validateKey(trimmedKey);
    if (!authCheck.valid) {
      return models.map((m) => ({
        ...m,
        availability: 'needs-key',
        verificationStatus: 'unauthorized',
        verificationNote: authCheck.message,
        verifiedAt: new Date().toISOString(),
      }));
    }

    const allowPaidProbe = Boolean(options?.allowPaidProbe);
    const requested =
      targetModelIds && targetModelIds.length > 0 ? targetModelIds : ['openrouter/free'];
    const modelMap = new Map(models.map((m) => [m.id, m]));
    const idsToProbe = requested
      .filter((id) => {
        const meta = modelMap.get(id);
        if (!meta) return true;
        if (meta.pricingTier === 'paid' && !allowPaidProbe && requested.length > 1) {
          return false;
        }
        return true;
      })
      .slice(0, 3);

    await Promise.all(
      idsToProbe.map(async (modelId) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try {
          const res = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${trimmedKey}`,
              'X-Title': 'NEXTGEN AI',
            },
            body: JSON.stringify({
              model: modelId,
              messages: [{ role: 'user', content: 'OK' }],
              max_tokens: 4,
              stream: false,
            }),
            signal: controller.signal,
          });
          if (res.ok) {
            const json = (await res.json()) as { model?: string };
            verificationCache.set(`${keySig}:${modelId}`, {
              checkedAt: Date.now(),
              status: 'verified',
              availability: 'ready',
              note: json.model
                ? `Verified live via OpenRouter (resolved to ${json.model}).`
                : 'Verified live via OpenRouter API.',
            });
          } else if (res.status === 401) {
            verificationCache.set(`${keySig}:${modelId}`, {
              checkedAt: Date.now(),
              status: 'unauthorized',
              availability: 'needs-key',
              note: 'OpenRouter key rejected (401 Unauthorized).',
            });
          } else if (res.status === 402 || res.status === 403) {
            verificationCache.set(`${keySig}:${modelId}`, {
              checkedAt: Date.now(),
              status: 'paid-tier-required',
              availability: 'paid-tier',
              note: 'Requires OpenRouter credits or eligible tier.',
            });
          } else if (res.status === 429) {
            verificationCache.set(`${keySig}:${modelId}`, {
              checkedAt: Date.now(),
              status: 'rate-limited',
              availability: 'ready',
              note: 'OpenRouter rate limit reached; retry shortly.',
            });
          } else if (res.status >= 500) {
            verificationCache.set(`${keySig}:${modelId}`, {
              checkedAt: Date.now(),
              status: 'verification-failed',
              availability: 'ready',
              note: `OpenRouter upstream returned HTTP ${res.status}.`,
            });
          } else {
            verificationCache.set(`${keySig}:${modelId}`, {
              checkedAt: Date.now(),
              status: 'unavailable',
              availability: 'unavailable',
              note: `OpenRouter verification returned HTTP ${res.status}.`,
            });
          }
        } catch (err) {
          const msg = extractSafeErrorMessage(err).toLowerCase();
          const isTransient =
            (err instanceof Error && err.name === 'AbortError') ||
            msg.includes('abort') ||
            msg.includes('timeout') ||
            msg.includes('network') ||
            msg.includes('fetch failed');
          if (isTransient) {
            verificationCache.set(`${keySig}:${modelId}`, {
              checkedAt: Date.now(),
              status: 'verification-failed',
              availability: 'ready',
              note: 'OpenRouter verification timed out; retry.',
            });
          } else {
            verificationCache.set(`${keySig}:${modelId}`, {
              checkedAt: Date.now(),
              status: 'unavailable',
              availability: 'unavailable',
              note: extractSafeErrorMessage(err),
            });
          }
        } finally {
          clearTimeout(timer);
        }
      })
    );

    return this.listModels(trimmedKey);
  }

  async generateText(req: AdapterGenerateRequest): Promise<AdapterGenerationResult> {
    const res = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${req.apiKey}`,
        'X-Title': 'NEXTGEN AI',
      },
      body: JSON.stringify({
        model: req.modelId,
        messages: toOpenRouterMessages(req.messages, req.systemPrompt),
        stream: false,
      }),
      signal: req.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(extractSafeErrorMessage(`OpenRouter error (${res.status}): ${errBody || res.statusText}`));
    }

    const json = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (json.error?.message) {
      throw new Error(extractSafeErrorMessage(json.error.message));
    }
    const content = json.choices?.[0]?.message?.content ?? '';
    if (!content) {
      throw new Error('OpenRouter returned an empty response.');
    }
    return {
      text: content,
      resolvedModelId: typeof json.model === 'string' && json.model.trim() ? json.model.trim() : req.modelId,
    };
  }

  async streamText(
    req: AdapterGenerateRequest,
    callbacks: AdapterStreamCallbacks
  ): Promise<AdapterGenerationResult> {
    const lastUserMessage = [...req.messages].reverse().find((m) => m.role === 'user');
    const latestAttachments = lastUserMessage?.attachments ?? [];
    const docAttachments = latestAttachments.filter((a) => a.kind === 'document' && a.extractedText);
    const imageAttachments = latestAttachments.filter((a) => a.kind === 'image' && a.base64Data);

    if (docAttachments.length > 0) {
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
    if (imageAttachments.length > 0) {
      const names = imageAttachments.map((i) => i.name).slice(0, 2).join(', ');
      callbacks.onActivity?.({
        kind: 'understanding-image',
        title: imageAttachments.length > 1 ? 'Understanding images' : 'Understanding an image',
        detail: imageAttachments.length > 2 ? `${names} +${imageAttachments.length - 2} more` : names,
        status: 'active',
      });
    }

    callbacks.onActivity?.({
      kind: 'thinking',
      title: 'Thinking',
      status: 'active',
    });

    const res = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${req.apiKey}`,
        'X-Title': 'NEXTGEN AI',
      },
      body: JSON.stringify({
        model: req.modelId,
        messages: toOpenRouterMessages(req.messages, req.systemPrompt),
        stream: true,
      }),
      signal: req.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(extractSafeErrorMessage(`OpenRouter error (${res.status}): ${errBody || res.statusText}`));
    }

    if (!res.body) {
      throw new Error('OpenRouter streaming response body was unavailable.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let resolvedModelId: string | undefined;
    let emittedDelta = false;

    while (true) {
      if (req.signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            model?: string;
            choices?: Array<{ delta?: { content?: string } }>;
            error?: { message?: string };
          };
          if (parsed.error?.message) {
            throw new Error(extractSafeErrorMessage(parsed.error.message));
          }
          if (!resolvedModelId && typeof parsed.model === 'string' && parsed.model.trim()) {
            resolvedModelId = parsed.model.trim();
            callbacks.onMeta?.({ resolvedModelId });
          }
          const delta = parsed.choices?.[0]?.delta?.content ?? '';
          if (delta) {
            if (!emittedDelta) {
              emittedDelta = true;
              callbacks.onActivity?.({
                kind: 'generating',
                title: 'Generating response',
                status: 'active',
              });
            }
            fullText += delta;
            callbacks.onDelta(delta);
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && parseErr.message.startsWith('OpenRouter')) {
            throw parseErr;
          }
        }
      }
    }

    return {
      text: fullText,
      resolvedModelId: resolvedModelId || req.modelId,
    };
  }
}

export { OpenRouterProvider as OpenRouterProviderAdapter };
