import type { Part } from '@google/genai';
import { createGeminiClient, mapGeminiError } from '../providers/gemini/geminiAdapter.ts';
import {
  extractGroundingMetadataFromCandidate,
  extractSafeErrorMessage,
  extractVideoOutputFromInteraction,
} from '../../src/utils/aiLogic.ts';
import type { GroundingSource, StudioHealthSummary, StudioServiceHealth } from '../../src/shared/chatTypes.ts';
import { resolveEffectiveApiKey } from './aiService.ts';

export type StudioImageModelId =
  | 'gemini-3.1-flash-lite-image'
  | 'gemini-nano-banana-2.1'
  | 'gemini-3-pro-image';

export interface ImageGenerationRequest {
  apiKey: string;
  prompt: string;
  modelId?: StudioImageModelId;
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  imageSize?: '1K' | '2K' | '4K';
  useSearchGrounding?: boolean;
  referenceImage?: {
    mimeType: string;
    base64Data: string;
  };
}

export interface ImageGenerationResult {
  images: Array<{ mimeType: string; dataUrl: string }>;
  text: string;
  modelId: string;
  groundingSources?: GroundingSource[];
}

export interface MusicGenerationRequest {
  apiKey: string;
  prompt: string;
  modelId: 'lyria-3-clip-preview' | 'lyria-3-pro-preview';
  referenceImage?: {
    mimeType: string;
    base64Data: string;
  };
}

export interface MusicGenerationResult {
  audioDataUrl: string;
  mimeType: string;
  lyrics: string;
  modelId: string;
}

export interface VideoGenerationRequest {
  apiKey: string;
  prompt: string;
  aspectRatio?: '16:9' | '9:16';
  referenceImage?: {
    mimeType: string;
    base64Data: string;
  };
}

export interface VideoGenerationResult {
  videoDataUrl: string;
  mimeType: string;
  interactionId?: string;
  modelId: string;
}

export interface AudioTranscribeRequest {
  apiKey: string;
  audioBase64: string;
  mimeType: string;
  prompt?: string;
}

export async function generateOrEditImage(
  req: ImageGenerationRequest
): Promise<ImageGenerationResult> {
  // Per gemini-api image docs: default to gemini-3.1-flash-lite-image; upgrade to gemini-nano-banana-2.1 for 2K/4K or search grounding.
  const needsNanoBanana =
    req.modelId === 'gemini-nano-banana-2.1' ||
    Boolean(req.useSearchGrounding) ||
    Boolean(req.imageSize && req.imageSize !== '1K');
  const modelId: StudioImageModelId =
    req.modelId === 'gemini-3-pro-image'
      ? 'gemini-3-pro-image'
      : needsNanoBanana
        ? 'gemini-nano-banana-2.1'
        : req.modelId || 'gemini-3.1-flash-lite-image';

  try {
    const ai = createGeminiClient(req.apiKey);
    const parts: Part[] = [];
    if (req.referenceImage?.base64Data) {
      parts.push({
        inlineData: {
          mimeType: req.referenceImage.mimeType,
          data: req.referenceImage.base64Data,
        },
      });
    }
    parts.push({ text: req.prompt });

    const supportsImageSize =
      modelId === 'gemini-nano-banana-2.1' || modelId === 'gemini-3-pro-image';
    const imageConfig: { aspectRatio: string; imageSize?: string } = {
      aspectRatio: req.aspectRatio || '1:1',
      ...(supportsImageSize ? { imageSize: req.imageSize || '1K' } : {}),
    };

    const tools =
      req.useSearchGrounding && supportsImageSize
        ? [
            {
              googleSearch:
                modelId === 'gemini-nano-banana-2.1'
                  ? {
                      searchTypes: {
                        webSearch: {},
                        imageSearch: {},
                      },
                    }
                  : {},
            },
          ]
        : undefined;

    const response = await ai.models.generateContent({
      model: modelId,
      contents: { parts },
      config: {
        imageConfig,
        ...(tools ? { tools } : {}),
      },
    });

    const candidate = response.candidates?.[0];
    const outParts = candidate?.content?.parts ?? [];
    const images: Array<{ mimeType: string; dataUrl: string }> = [];
    const textChunks: string[] = [];

    for (const part of outParts) {
      if ((part as { thought?: boolean }).thought) continue;
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        images.push({
          mimeType: mime,
          dataUrl: `data:${mime};base64,${part.inlineData.data}`,
        });
      } else if (typeof part.text === 'string' && part.text.trim()) {
        textChunks.push(part.text.trim());
      }
    }

    if (images.length === 0) {
      throw new Error(
        textChunks.join(' ') || `No image was returned by ${modelId}. Try a clearer visual prompt.`
      );
    }

    const grounding = extractGroundingMetadataFromCandidate(candidate);

    return {
      images,
      text: textChunks.join('\n'),
      modelId,
      groundingSources:
        grounding.groundingSources.length > 0 ? grounding.groundingSources : undefined,
    };
  } catch (err) {
    throw mapGeminiError(err, modelId);
  }
}

export async function generateMusicTrack(
  req: MusicGenerationRequest
): Promise<MusicGenerationResult> {
  try {
    const ai = createGeminiClient(req.apiKey);
    const contents = req.referenceImage?.base64Data
      ? {
          parts: [
            { text: req.prompt },
            {
              inlineData: {
                mimeType: req.referenceImage.mimeType,
                data: req.referenceImage.base64Data,
              },
            },
          ],
        }
      : req.prompt;

    // Per gemini-api image_video_music docs: omit responseModalities so stream returns both MP3 inlineData and lyrics text parts.
    const stream = await ai.models.generateContentStream({
      model: req.modelId,
      contents,
    });

    const audioBuffers: Buffer[] = [];
    const textChunks: string[] = [];
    let audioMimeType = 'audio/mpeg';

    for await (const chunk of stream) {
      const outParts = chunk.candidates?.[0]?.content?.parts ?? [];
      for (const part of outParts) {
        if (part.inlineData?.data) {
          if (audioBuffers.length === 0 && part.inlineData.mimeType) {
            audioMimeType = part.inlineData.mimeType;
          }
          audioBuffers.push(Buffer.from(part.inlineData.data, 'base64'));
        } else if (typeof part.text === 'string' && part.text.trim()) {
          textChunks.push(part.text);
        }
      }
    }

    if (audioBuffers.length === 0) {
      throw new Error('Lyria did not return an audio stream for that prompt.');
    }

    const combinedBase64 = Buffer.concat(audioBuffers).toString('base64');
    return {
      audioDataUrl: `data:${audioMimeType};base64,${combinedBase64}`,
      mimeType: audioMimeType,
      lyrics: textChunks.join('').trim(),
      modelId: req.modelId,
    };
  } catch (err) {
    throw mapGeminiError(err, req.modelId);
  }
}

export async function generateOrAnimateVideo(
  req: VideoGenerationRequest
): Promise<VideoGenerationResult> {
  const modelId = 'gemini-omni-1.2-flash';
  try {
    const ai = createGeminiClient(req.apiKey);
    const input = req.referenceImage?.base64Data
      ? [
          {
            type: 'image' as const,
            mime_type: req.referenceImage.mimeType,
            data: req.referenceImage.base64Data,
          },
          { type: 'text' as const, text: req.prompt },
        ]
      : req.prompt;

    const interaction = await ai.interactions.create(
      {
        model: modelId,
        input,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: req.aspectRatio || '16:9',
        },
      },
      { timeout: 300000 }
    );

    const extracted = extractVideoOutputFromInteraction(interaction);
    if (extracted) {
      return {
        ...extracted,
        modelId,
      };
    }

    throw new Error(`${modelId} did not return a video output.`);
  } catch (err) {
    throw mapGeminiError(err, modelId);
  }
}

export async function transcribeAudioClip(
  req: AudioTranscribeRequest
): Promise<{ transcript: string; modelId: string }> {
  const ai = createGeminiClient(req.apiKey);
  const instruction =
    req.prompt?.trim() || 'Transcribe this audio accurately. Return only the spoken transcript (or state if no speech is audible).';

  const audioPart: Part = {
    inlineData: {
      mimeType: req.mimeType,
      data: req.audioBase64,
    },
  };

  // Try dedicated gemini-3.5-transcribe first; if unavailable or gated on this API key, fall back to active multimodal Gemini Flash models.
  const candidates = [
    'gemini-3.5-transcribe',
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-4-hydrogen',
    'gemini-2.5-flash',
  ];
  let lastError: unknown = null;

  for (const modelId of candidates) {
    try {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: { parts: [audioPart, { text: instruction }] },
      });
      const transcript = (response.text ?? '').trim();
      if (!transcript) {
        throw new Error('No speech transcript was returned from the audio.');
      }
      return {
        transcript,
        modelId,
      };
    } catch (err) {
      lastError = err;
      const msg = extractSafeErrorMessage(err).toLowerCase();
      const canFallback =
        msg.includes('404') ||
        msg.includes('not found') ||
        msg.includes('403') ||
        msg.includes('permission') ||
        msg.includes('billing') ||
        msg.includes('is not supported');
      if (!canFallback) {
        throw mapGeminiError(err, modelId);
      }
    }
  }

  throw mapGeminiError(lastError, candidates[0]);
}

export async function checkStudioServicesHealth(sessionToken: string | null): Promise<StudioHealthSummary> {
  const { apiKey } = resolveEffectiveApiKey('gemini', sessionToken);
  const openrouterKey = resolveEffectiveApiKey('openrouter', sessionToken).apiKey;
  const timestamp = new Date().toISOString();

  if (!apiKey && !openrouterKey) {
    const services: StudioServiceHealth[] = [
      { id: 'creative', name: 'Creative Writing', status: 'offline', modelId: 'gemini-4-hydrogen', note: 'Connect a Gemini or OpenRouter API key in Settings.' },
      { id: 'voice', name: 'Browser Voice Studio', status: 'ready', modelId: 'Web Speech API', note: 'Free browser Speech Input & Read Aloud' },
      { id: 'image', name: 'Image Lab', status: 'offline', modelId: 'gemini-3.1-flash-lite-image', note: 'No Gemini API key configured.' },
      { id: 'music', name: 'Music Lab', status: 'offline', modelId: 'lyria-3-clip-preview', note: 'No Gemini API key configured.' },
      { id: 'video', name: 'Video & Animate', status: 'offline', modelId: 'gemini-omni-1.2-flash', note: 'No Gemini API key configured.' },
      { id: 'transcribe', name: 'Audio Transcribe', status: 'offline', modelId: 'gemini-3.5-transcribe', note: 'No Gemini API key configured.' },
      { id: 'live', name: 'Live Voice', status: 'offline', modelId: 'gemini-3.8-live', note: 'No Gemini API key configured.' },
    ];
    return { overall: 'offline', services, timestamp };
  }

  if (!apiKey && openrouterKey) {
    const services: StudioServiceHealth[] = [
      { id: 'creative', name: 'Creative Writing', status: 'ready', modelId: 'openrouter/free', note: 'Connected via OpenRouter chat models' },
      { id: 'voice', name: 'Browser Voice Studio', status: 'ready', modelId: 'Web Speech API', note: 'Free browser Speech Input & Read Aloud' },
      { id: 'image', name: 'Image Lab', status: 'offline', modelId: 'gemini-3.1-flash-lite-image', note: 'Requires Gemini API key.' },
      { id: 'music', name: 'Music Lab', status: 'offline', modelId: 'lyria-3-clip-preview', note: 'Requires Gemini API key.' },
      { id: 'video', name: 'Video & Animate', status: 'offline', modelId: 'gemini-omni-1.2-flash', note: 'Requires Gemini API key.' },
      { id: 'transcribe', name: 'Audio Transcribe', status: 'offline', modelId: 'gemini-3.5-transcribe', note: 'Requires Gemini API key.' },
      { id: 'live', name: 'Live Voice', status: 'offline', modelId: 'gemini-3.8-live', note: 'Requires Gemini API key.' },
    ];
    return { overall: 'degraded', services, timestamp };
  }

  try {
    const ai = createGeminiClient(apiKey!);
    const discoveredIds = new Set<string>();
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    for await (const raw of pager) {
      const cleanId = (raw.name || '').replace(/^models\//, '').trim();
      if (cleanId) discoveredIds.add(cleanId);
    }

    const hasStandardFlash =
      discoveredIds.has('gemini-3.1-flash-lite') ||
      discoveredIds.has('gemini-4-hydrogen') ||
      discoveredIds.has('gemini-2.5-flash') ||
      discoveredIds.size > 0;
    const hasImageModel =
      discoveredIds.has('gemini-3.1-flash-lite-image') || discoveredIds.has('gemini-nano-banana-2.1');
    const hasMusicModel =
      discoveredIds.has('lyria-3-clip-preview') || discoveredIds.has('lyria-3-pro-preview');
    const hasVideoModel = discoveredIds.has('gemini-omni-1.2-flash');
    const hasLiveModel = discoveredIds.has('gemini-3.8-live');

    const services: StudioServiceHealth[] = [
      {
        id: 'creative',
        name: 'Creative Writing',
        status: hasStandardFlash ? 'ready' : 'degraded',
        modelId: discoveredIds.has('gemini-4-hydrogen') ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite',
        note: hasStandardFlash
          ? 'Story, poem, script, rewrite & brainstorming ready'
          : 'Check Gemini key model permissions',
      },
      {
        id: 'voice',
        name: 'Browser Voice Studio',
        status: 'ready',
        modelId: 'Web Speech API',
        note: 'Free browser Speech Input & Read Aloud',
      },
      {
        id: 'transcribe',
        name: 'Audio Transcribe',
        status: hasStandardFlash ? 'ready' : 'degraded',
        modelId: discoveredIds.has('gemini-3.5-transcribe') ? 'gemini-3.5-transcribe' : 'gemini-3.1-flash-lite',
        note: discoveredIds.has('gemini-3.5-transcribe')
          ? 'Dedicated transcription active'
          : 'Active via Gemini Flash audio fallback',
      },
      {
        id: 'image',
        name: 'Image Lab',
        status: hasImageModel ? 'ready' : 'degraded',
        modelId: 'gemini-3.1-flash-lite-image',
        note: hasImageModel
          ? 'Image generation & editing listed on key'
          : 'Requires billing-enabled Gemini API key',
      },
      {
        id: 'music',
        name: 'Music Lab',
        status: hasMusicModel ? 'ready' : 'degraded',
        modelId: 'lyria-3-clip-preview',
        note: hasMusicModel
          ? 'Lyria audio streaming listed on key'
          : 'Requires paid/preview Gemini API access',
      },
      {
        id: 'video',
        name: 'Video & Animate',
        status: hasVideoModel ? 'ready' : 'degraded',
        modelId: 'gemini-omni-1.2-flash',
        note: hasVideoModel
          ? 'Interactions API video listed on key'
          : 'Requires paid/preview Gemini API access',
      },
      {
        id: 'live',
        name: 'Live Voice',
        status: hasLiveModel ? 'ready' : 'degraded',
        modelId: 'gemini-3.8-live',
        note: hasLiveModel
          ? 'WebSocket Live audio session listed on key'
          : 'Requires Gemini Live API access on key',
      },
    ];

    const coreReady = services
      .filter((s) => s.id === 'creative' || s.id === 'voice' || s.id === 'transcribe')
      .every((s) => s.status === 'ready');

    return {
      overall: coreReady ? 'ready' : 'degraded',
      services,
      timestamp,
    };
  } catch (err) {
    const msg = extractSafeErrorMessage(err);
    const services: StudioServiceHealth[] = [
      { id: 'creative', name: 'Creative Writing', status: 'degraded', modelId: 'gemini-4-hydrogen', note: msg },
      { id: 'voice', name: 'Browser Voice Studio', status: 'ready', modelId: 'Web Speech API', note: 'Free browser Speech Input & Read Aloud' },
      { id: 'image', name: 'Image Lab', status: 'degraded', modelId: 'gemini-3.1-flash-lite-image', note: msg },
      { id: 'music', name: 'Music Lab', status: 'degraded', modelId: 'lyria-3-clip-preview', note: msg },
      { id: 'video', name: 'Video & Animate', status: 'degraded', modelId: 'gemini-omni-1.2-flash', note: msg },
      { id: 'transcribe', name: 'Audio Transcribe', status: 'degraded', modelId: 'gemini-3.5-transcribe', note: msg },
      { id: 'live', name: 'Live Voice', status: 'degraded', modelId: 'gemini-3.8-live', note: msg },
    ];
    return { overall: 'degraded', services, timestamp };
  }
}

