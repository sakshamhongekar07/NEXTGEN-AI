import { Type } from '@google/genai';
import { createGeminiClient, GeminiProvider, mapGeminiError } from '../providers/gemini/geminiAdapter.ts';
import { OpenRouterProvider } from '../providers/openrouter/openrouterAdapter.ts';
import {
  clearSessionProviderKey,
  getMaskedSessionKey,
  getSessionProviderKey,
  setSessionProviderKey,
} from '../middleware/sessionAndRateLimit.ts';
import { generateFallbackTopicTitle } from '../../src/utils/aiLogic.ts';
import { sanitizeConversationTitle, validateProviderKeyFormat } from '../../src/utils/validation.ts';
import type {
  AIProviderAdapter,
  AdapterGenerateRequest,
  AdapterGenerationResult,
  AdapterStreamCallbacks,
} from '../providers/shared/types.ts';
import type {
  AIModel,
  AIProviderStatus,
  ProviderId,
  StudyFlashcard,
} from '../../src/shared/chatTypes.ts';

const adapters: Record<ProviderId, AIProviderAdapter> = {
  gemini: new GeminiProvider(),
  openrouter: new OpenRouterProvider(),
};

function getServerEnvKey(provider: ProviderId): string | null {
  if (provider === 'gemini') {
    const raw = process.env.GEMINI_API_KEY?.trim().replace(/^['"]|['"]$/g, '').trim();
    if (!raw || raw === 'MY_GEMINI_API_KEY' || raw === 'undefined' || raw === 'null') return null;
    if (!validateProviderKeyFormat('gemini', raw).valid) return null;
    return raw;
  }
  if (provider === 'openrouter') {
    const raw = process.env.OPENROUTER_API_KEY?.trim().replace(/^['"]|['"]$/g, '').trim();
    if (!raw || /^(MY_|YOUR_|PLACEHOLDER|undefined|null)/i.test(raw)) return null;
    if (!validateProviderKeyFormat('openrouter', raw).valid) return null;
    return raw;
  }
  return null;
}

export function resolveEffectiveApiKey(
  provider: ProviderId,
  sessionToken: string | null
): { apiKey: string | null; source: 'session' | 'server' | 'none' } {
  const sessionKey = getSessionProviderKey(sessionToken, provider);
  if (sessionKey) {
    return { apiKey: sessionKey, source: 'session' };
  }
  const serverKey = getServerEnvKey(provider);
  if (serverKey) {
    return { apiKey: serverKey, source: 'server' };
  }
  return { apiKey: null, source: 'none' };
}

export function getProviderStatuses(sessionToken: string | null): AIProviderStatus[] {
  const geminiServer = Boolean(getServerEnvKey('gemini'));
  const geminiMasked = getMaskedSessionKey(sessionToken, 'gemini');
  const orServer = Boolean(getServerEnvKey('openrouter'));
  const orMasked = getMaskedSessionKey(sessionToken, 'openrouter');

  return [
    {
      id: 'gemini',
      name: 'Google Gemini',
      description: 'Primary built-in multimodal AI provider with streaming, vision, and document support.',
      serverConfigured: geminiServer,
      sessionConnected: Boolean(geminiMasked),
      maskedSessionKey: geminiMasked,
      available: geminiServer || Boolean(geminiMasked),
      supportsStreaming: true,
      requiresUserKeyHint: geminiServer
        ? 'Configured automatically on the server. Optionally connect your own key for this session.'
        : 'Server Gemini key is not set. Connect a Gemini API key in Settings for this session.',
    },
    {
      id: 'openrouter',
      name: 'OpenRouter',
      description: 'Multi-model gateway including openrouter/free Free Models Router and live catalog models.',
      serverConfigured: orServer,
      sessionConnected: Boolean(orMasked),
      maskedSessionKey: orMasked,
      available: orServer || Boolean(orMasked),
      supportsStreaming: true,
      requiresUserKeyHint: orServer
        ? 'Server OpenRouter key is active. You may also override with your own session key.'
        : 'Requires your OpenRouter API key (stored strictly in volatile session memory).',
    },
  ];
}

export async function validateAndStoreSessionKey(
  sessionToken: string,
  provider: ProviderId,
  apiKey: string
): Promise<{ valid: boolean; message: string; maskedKey: string | null }> {
  const adapter = adapters[provider];
  const result = await adapter.validateKey(apiKey);
  if (result.valid) {
    setSessionProviderKey(sessionToken, provider, apiKey.trim());
    return {
      valid: true,
      message: result.message,
      maskedKey: getMaskedSessionKey(sessionToken, provider),
    };
  }
  return {
    valid: false,
    message: result.message,
    maskedKey: getMaskedSessionKey(sessionToken, provider),
  };
}

export function disconnectSessionKey(sessionToken: string | null, provider: ProviderId): void {
  clearSessionProviderKey(sessionToken, provider);
}

export async function listAllModels(
  sessionToken: string | null,
  providerFilter?: ProviderId
): Promise<AIModel[]> {
  const geminiKey = resolveEffectiveApiKey('gemini', sessionToken).apiKey ?? undefined;
  const openrouterKey = resolveEffectiveApiKey('openrouter', sessionToken).apiKey ?? undefined;

  if (providerFilter === 'gemini') {
    return adapters.gemini.listModels(geminiKey);
  }
  if (providerFilter === 'openrouter') {
    return adapters.openrouter.listModels(openrouterKey);
  }

  const [geminiModels, openrouterModels] = await Promise.all([
    adapters.gemini.listModels(geminiKey),
    adapters.openrouter.listModels(openrouterKey),
  ]);

  return [...geminiModels, ...openrouterModels];
}

export async function verifyAllModels(
  sessionToken: string | null,
  providerFilter?: ProviderId,
  modelIds?: string[],
  allowPaidProbe = false
): Promise<AIModel[]> {
  const geminiKey = resolveEffectiveApiKey('gemini', sessionToken).apiKey ?? undefined;
  const openrouterKey = resolveEffectiveApiKey('openrouter', sessionToken).apiKey ?? undefined;

  if (providerFilter === 'gemini') {
    const [geminiModels, openrouterModels] = await Promise.all([
      adapters.gemini.verifyModels(geminiKey, modelIds, { allowPaidProbe }),
      adapters.openrouter.listModels(openrouterKey),
    ]);
    return [...geminiModels, ...openrouterModels];
  }

  if (providerFilter === 'openrouter') {
    const [geminiModels, openrouterModels] = await Promise.all([
      adapters.gemini.listModels(geminiKey),
      adapters.openrouter.verifyModels(openrouterKey, modelIds, { allowPaidProbe }),
    ]);
    return [...geminiModels, ...openrouterModels];
  }

  const [geminiModels, openrouterModels] = await Promise.all([
    adapters.gemini.verifyModels(geminiKey, modelIds, { allowPaidProbe }),
    adapters.openrouter.verifyModels(openrouterKey, modelIds, { allowPaidProbe }),
  ]);

  return [...geminiModels, ...openrouterModels];
}

export async function executeChat(
  provider: ProviderId,
  sessionToken: string | null,
  req: Omit<AdapterGenerateRequest, 'apiKey'>
): Promise<AdapterGenerationResult> {
  const { apiKey } = resolveEffectiveApiKey(provider, sessionToken);
  if (!apiKey) {
    throw new Error(
      provider === 'openrouter'
        ? 'OpenRouter is not connected. Add your OpenRouter API key in Settings to use OpenRouter models.'
        : 'Gemini API key is not configured on the server. Add a Gemini API key in Settings or configure GEMINI_API_KEY.'
    );
  }
  return adapters[provider].generateText({ ...req, apiKey });
}

export async function streamChat(
  provider: ProviderId,
  sessionToken: string | null,
  req: Omit<AdapterGenerateRequest, 'apiKey'>,
  callbacks: AdapterStreamCallbacks
): Promise<AdapterGenerationResult> {
  const { apiKey } = resolveEffectiveApiKey(provider, sessionToken);
  if (!apiKey) {
    throw new Error(
      provider === 'openrouter'
        ? 'OpenRouter is not connected. Add your OpenRouter API key in Settings to use OpenRouter models.'
        : 'Gemini API key is not configured on the server. Add a Gemini API key in Settings or configure GEMINI_API_KEY.'
    );
  }
  return adapters[provider].streamText({ ...req, apiKey }, callbacks);
}

export async function generateTopicTitleWithAI(
  sessionToken: string | null,
  prompt: string,
  preferredProvider?: ProviderId
): Promise<{ title: string; source: 'ai' | 'fallback' }> {
  const fallback = generateFallbackTopicTitle(prompt);
  const geminiKey = resolveEffectiveApiKey('gemini', sessionToken).apiKey;
  const openrouterKey = resolveEffectiveApiKey('openrouter', sessionToken).apiKey;

  const provider: ProviderId | null =
    preferredProvider === 'openrouter' && openrouterKey
      ? 'openrouter'
      : geminiKey
        ? 'gemini'
        : openrouterKey
          ? 'openrouter'
          : null;

  if (!provider) {
    return { title: fallback, source: 'fallback' };
  }

  const apiKey = provider === 'gemini' ? geminiKey! : openrouterKey!;
  const modelId = provider === 'gemini' ? 'gemini-3.1-flash-lite' : 'openrouter/free';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await adapters[provider].generateText({
      modelId,
      apiKey,
      systemPrompt:
        'Generate a concise, meaningful 3 to 6 word topic title summarizing the user prompt. Return ONLY the plain title text with no quotes, markdown, or punctuation at the end.',
      messages: [{ role: 'user', content: prompt.slice(0, 600) }],
      signal: controller.signal,
    });
    const clean = sanitizeConversationTitle(res.text.replace(/^["'`#*-]+|["'`]+$/g, ''));
    if (clean && clean !== 'New Conversation') {
      return { title: clean, source: 'ai' };
    }
    return { title: fallback, source: 'fallback' };
  } catch {
    return { title: fallback, source: 'fallback' };
  } finally {
    clearTimeout(timer);
  }
}

export async function runCanvasAssist(
  sessionToken: string | null,
  options: {
    action: 'rewrite' | 'polish' | 'summarize' | 'expand' | 'clean' | 'custom';
    content: string;
    instruction?: string;
    provider?: ProviderId;
    modelId?: string;
  }
): Promise<AdapterGenerationResult & { provider: ProviderId; modelId: string }> {
  const geminiKey = resolveEffectiveApiKey('gemini', sessionToken).apiKey;
  const openrouterKey = resolveEffectiveApiKey('openrouter', sessionToken).apiKey;
  const requestedProvider = options.provider;

  const provider: ProviderId =
    requestedProvider === 'openrouter' && openrouterKey
      ? 'openrouter'
      : requestedProvider === 'gemini' && geminiKey
        ? 'gemini'
        : geminiKey
          ? 'gemini'
          : 'openrouter';

  const apiKey = provider === 'gemini' ? geminiKey : openrouterKey;
  if (!apiKey) {
    throw new Error('Connect a Gemini or OpenRouter API key to use Canvas AI actions.');
  }

  const modelId =
    options.modelId &&
    ((provider === 'gemini' && !options.modelId.includes('/')) ||
      (provider === 'openrouter' && options.modelId.includes('/')))
      ? options.modelId
      : provider === 'gemini'
        ? 'gemini-4-hydrogen'
        : 'openrouter/free';

  const actionGuidance: Record<typeof options.action, string> = {
    rewrite: 'Rewrite the document with clearer structure, crisp phrasing, and improved flow while preserving all factual details.',
    polish: 'Polish grammar, tone, formatting, and readability cleanly without changing meaning.',
    summarize: 'Create a structured executive summary followed by concise bullet takeaways of the document.',
    expand: 'Expand and enrich the document with concrete elaboration, helpful examples, and clear headings.',
    clean: 'Clean up formatting, fix broken Markdown syntax, remove redundancies, and organize sections cleanly.',
    custom: options.instruction?.trim() || 'Improve the document carefully according to best practices.',
  };

  const result = await adapters[provider].generateText({
    modelId,
    apiKey,
    systemPrompt:
      'You are NEXTGEN AI Canvas Editor. Return ONLY the updated document content in clean Markdown (or matching code/format), ready to replace the editor buffer directly, with no conversational preamble.',
    messages: [
      {
        role: 'user',
        content: `Task: ${actionGuidance[options.action]}${
          options.instruction?.trim() && options.action !== 'custom'
            ? `\nExtra guidance: ${options.instruction.trim()}`
            : ''
        }\n\nDocument:\n${options.content}`,
      },
    ],
  });

  return {
    ...result,
    provider,
    modelId,
  };
}

interface RawGeneratedStudyPayload {
  title?: string;
  topic?: string;
  cards?: Array<{
    front?: string;
    back?: string;
    hint?: string;
    choices?: string[];
  }>;
}

function normalizeStudyDeckResponse(
  raw: RawGeneratedStudyPayload,
  fallbackTopic: string,
  provider: ProviderId,
  modelId: string
): {
  title: string;
  topic: string;
  cards: StudyFlashcard[];
  provider: ProviderId;
  modelId: string;
} {
  const nowIso = new Date().toISOString();
  const safeTopic = (raw.topic?.trim() || fallbackTopic.trim() || 'Study Topic').slice(0, 160);
  const safeTitle = (raw.title?.trim() || `${safeTopic} Study Deck`).slice(0, 160);
  const rawCards = Array.isArray(raw.cards) ? raw.cards : [];

  const cards: StudyFlashcard[] = rawCards
    .filter((c) => c && typeof c.front === 'string' && typeof c.back === 'string' && c.front.trim() && c.back.trim())
    .slice(0, 20)
    .map((c, idx) => {
      const back = c.back!.trim().slice(0, 2000);
      const rawChoices = Array.isArray(c.choices)
        ? c.choices.map((ch) => String(ch).trim()).filter(Boolean)
        : [];
      const uniqueChoices: string[] = [];
      for (const ch of rawChoices) {
        const clipped = ch.slice(0, 220);
        if (!uniqueChoices.some((u) => u.toLowerCase() === clipped.toLowerCase())) {
          uniqueChoices.push(clipped);
        }
      }
      const shortBack = back.slice(0, 220);
      if (!uniqueChoices.some((u) => u.toLowerCase() === shortBack.toLowerCase())) {
        uniqueChoices.unshift(shortBack);
      }
      return {
        id: `card_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        front: c.front!.trim().slice(0, 1000),
        back,
        hint: typeof c.hint === 'string' && c.hint.trim() ? c.hint.trim().slice(0, 400) : undefined,
        choices: uniqueChoices.length >= 2 ? uniqueChoices.slice(0, 4) : undefined,
        ease: 2.5,
        intervalDays: 0,
        repetitions: 0,
        nextReviewAt: nowIso,
      };
    });

  if (cards.length === 0) {
    throw new Error('The AI model returned no usable flashcards. Try refining your topic or prompt.');
  }

  return {
    title: safeTitle,
    topic: safeTopic,
    cards,
    provider,
    modelId,
  };
}

export async function generateStudyDeckWithAI(
  sessionToken: string | null,
  options: {
    topic?: string;
    sourceText?: string;
    cardCount?: number;
    provider?: ProviderId;
    modelId?: string;
  }
): Promise<{
  title: string;
  topic: string;
  cards: StudyFlashcard[];
  provider: ProviderId;
  modelId: string;
}> {
  const geminiKey = resolveEffectiveApiKey('gemini', sessionToken).apiKey;
  const openrouterKey = resolveEffectiveApiKey('openrouter', sessionToken).apiKey;
  const cardCount = Math.min(16, Math.max(4, Math.floor(options.cardCount ?? 8)));
  const topicText = options.topic?.trim() || 'Core Concepts';
  const sourceExcerpt = options.sourceText?.trim().slice(0, 16000) || '';

  const provider: ProviderId =
    options.provider === 'openrouter' && openrouterKey
      ? 'openrouter'
      : geminiKey
        ? 'gemini'
        : openrouterKey
          ? 'openrouter'
          : 'gemini';

  const apiKey = provider === 'gemini' ? geminiKey : openrouterKey;
  if (!apiKey) {
    throw new Error('Connect a Gemini or OpenRouter API key to generate AI flashcard decks.');
  }

  const promptBody = sourceExcerpt
    ? `Create ${cardCount} high-value spaced-repetition flashcards and multiple-choice distractors based on the following topic and conversation material.\nTopic focus: ${topicText}\n\nSource material:\n${sourceExcerpt}`
    : `Create ${cardCount} high-value spaced-repetition flashcards covering key concepts, edge cases, and practical recall questions for the topic: "${topicText}".`;

  if (provider === 'gemini') {
    const modelId =
      options.modelId && !options.modelId.includes('/') ? options.modelId : 'gemini-4-hydrogen';
    const ai = createGeminiClient(apiKey);
    try {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: promptBody,
        config: {
          systemInstruction:
            'You are NEXTGEN Study Architect. Generate accurate, concise flashcards. For every card, provide 4 distinct multiple-choice options in `choices` where one clearly matches `back` and 3 are plausible distractors.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              topic: { type: Type.STRING },
              cards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    front: { type: Type.STRING },
                    back: { type: Type.STRING },
                    hint: { type: Type.STRING },
                    choices: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: ['front', 'back', 'choices'],
                },
              },
            },
            required: ['title', 'topic', 'cards'],
          },
        },
      });
      const parsed = JSON.parse(response.text || '{}') as RawGeneratedStudyPayload;
      return normalizeStudyDeckResponse(parsed, topicText, 'gemini', response.modelVersion || modelId);
    } catch (err) {
      throw mapGeminiError(err, modelId);
    }
  }

  const modelId =
    options.modelId && options.modelId.includes('/') ? options.modelId : 'openrouter/free';
  const result = await adapters.openrouter.generateText({
    modelId,
    apiKey,
    systemPrompt:
      'Return strictly valid JSON matching {"title": string, "topic": string, "cards": [{"front": string, "back": string, "hint": string, "choices": string[]}]}. Include 4 choices per card with one matching `back`. No markdown fences or extra commentary.',
    messages: [{ role: 'user', content: promptBody }],
  });

  const stripped = result.text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');
  const parsed = JSON.parse(stripped) as RawGeneratedStudyPayload;
  return normalizeStudyDeckResponse(
    parsed,
    topicText,
    'openrouter',
    result.resolvedModelId || modelId
  );
}
