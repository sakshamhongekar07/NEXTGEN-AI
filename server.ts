import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Modality } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import { buildToolSystemPrompt, extractSafeErrorMessage } from './src/utils/aiLogic.ts';
import { trimContextMessages, validateProviderKeyFormat } from './src/utils/validation.ts';
import {
  createRateLimiter,
  ensureSessionToken,
  getSessionTokenFromRequest,
} from './server/middleware/sessionAndRateLimit.ts';
import { analyzeUploadedFile } from './server/services/attachmentService.ts';
import {
  disconnectSessionKey,
  executeChat,
  generateStudyDeckWithAI,
  generateTopicTitleWithAI,
  getProviderStatuses,
  listAllModels,
  resolveEffectiveApiKey,
  runCanvasAssist,
  streamChat,
  validateAndStoreSessionKey,
  verifyAllModels,
} from './server/services/aiService.ts';
import { createGeminiClient, mapGeminiError } from './server/providers/gemini/geminiAdapter.ts';
import {
  checkStudioServicesHealth,
  generateMusicTrack,
  generateOrAnimateVideo,
  generateOrEditImage,
  transcribeAudioClip,
} from './server/services/mediaService.ts';
import type {
  AttachmentInput,
  ChatRoleId,
  ProviderId,
  StreamEvent,
  ToolId,
} from './src/shared/chatTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AttachmentSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(260),
  kind: z.enum(['image', 'document']),
  mimeType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive(),
  base64Data: z.string().max(16 * 1024 * 1024).default(''),
  extractedText: z.string().max(120000).optional(),
});

const ChatPayloadSchema = z.object({
  conversationId: z.string().max(128).optional(),
  provider: z.enum(['gemini', 'openrouter']),
  modelId: z.string().min(1).max(180),
  toolId: z
    .enum([
      'chat',
      'writing',
      'coding',
      'summarizer',
      'translator',
      'brainstorming',
      'research',
      'document-analysis',
      'image-understanding',
    ])
    .optional(),
  rolePreset: z
    .enum(['general', 'architect', 'researcher', 'creative', 'concise'])
    .optional(),
  grounding: z
    .object({
      googleSearch: z.boolean().optional(),
      googleMaps: z.boolean().optional(),
      userLocation: z
        .object({
          latitude: z.number().min(-90).max(90),
          longitude: z.number().min(-180).max(180),
        })
        .optional(),
    })
    .optional(),
  toolOptions: z.record(z.string(), z.string()).optional(),
  systemPrompt: z.string().max(12000).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string().max(100000),
        attachments: z.array(AttachmentSchema).max(4).optional(),
      })
    )
    .min(1)
    .max(60),
});

const ValidateKeySchema = z.object({
  provider: z.enum(['gemini', 'openrouter']),
  apiKey: z.string().min(1).max(400),
});

const VerifyModelsSchema = z.object({
  provider: z.enum(['gemini', 'openrouter']).optional(),
  modelIds: z.array(z.string().min(1).max(180)).max(20).optional(),
  allowPaidProbe: z.boolean().optional(),
});

const GenerateTitleSchema = z.object({
  prompt: z.string().min(1).max(2000),
  provider: z.enum(['gemini', 'openrouter']).optional(),
});

const CanvasAssistSchema = z.object({
  action: z.enum(['rewrite', 'polish', 'summarize', 'expand', 'clean', 'custom']),
  content: z.string().min(1).max(100000),
  instruction: z.string().max(2000).optional(),
  provider: z.enum(['gemini', 'openrouter']).optional(),
  modelId: z.string().max(180).optional(),
});

const StudyGenerateSchema = z.object({
  topic: z.string().max(300).optional(),
  sourceText: z.string().max(24000).optional(),
  cardCount: z.number().int().min(4).max(16).optional(),
  provider: z.enum(['gemini', 'openrouter']).optional(),
  modelId: z.string().max(180).optional(),
});

const FileAnalyzeSchema = z.object({
  fileName: z.string().min(1).max(260),
  mimeType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive(),
  base64Data: z.string().min(1).max(16 * 1024 * 1024),
});

const InlineImageSchema = z
  .object({
    mimeType: z.string().min(1).max(80),
    base64Data: z.string().min(1).max(16 * 1024 * 1024),
  })
  .optional();

const GenerateImageSchema = z.object({
  prompt: z.string().min(1).max(4000),
  modelId: z
    .enum(['gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1', 'gemini-3-pro-image'])
    .optional(),
  aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  imageSize: z.enum(['1K', '2K', '4K']).optional(),
  useSearchGrounding: z.boolean().optional(),
  referenceImage: InlineImageSchema,
});

const GenerateMusicSchema = z.object({
  prompt: z.string().min(1).max(4000),
  modelId: z.enum(['lyria-3-clip-preview', 'lyria-3-pro-preview']).default('lyria-3-clip-preview'),
  referenceImage: InlineImageSchema,
});

const GenerateVideoSchema = z.object({
  prompt: z.string().min(1).max(4000),
  aspectRatio: z.enum(['16:9', '9:16']).optional(),
  referenceImage: InlineImageSchema,
});

const TranscribeAudioSchema = z.object({
  audioBase64: z.string().min(1).max(20 * 1024 * 1024),
  mimeType: z.string().min(1).max(120),
  prompt: z.string().max(1000).optional(),
});

function resolveMapsBrowserKey(): string {
  const candidate =
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    '';
  if (!candidate || candidate.startsWith('MY_')) return '';
  return candidate;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(express.json({ limit: '30mb' }));

  const readLimiter = createRateLimiter(120, 60_000);
  const computeLimiter = createRateLimiter(45, 60_000);

  app.get('/api/health', readLimiter, (req: Request, res: Response) => {
    const sessionToken = getSessionTokenFromRequest(req);
    res.json({
      ok: true,
      service: 'nextgen-ai',
      timestamp: new Date().toISOString(),
      providers: getProviderStatuses(sessionToken),
      mapsConfigured: Boolean(resolveMapsBrowserKey()),
    });
  });

  app.get('/api/studio/health', readLimiter, async (req: Request, res: Response) => {
    const sessionToken = getSessionTokenFromRequest(req);
    const summary = await checkStudioServicesHealth(sessionToken);
    res.json(summary);
  });

  app.get('/api/maps/config', readLimiter, (_req: Request, res: Response) => {
    const apiKey = resolveMapsBrowserKey();
    res.json({
      apiKey,
      configured: Boolean(apiKey),
    });
  });

  app.get('/api/providers', readLimiter, (req: Request, res: Response) => {
    const existing = getSessionTokenFromRequest(req);
    const sessionToken = ensureSessionToken(existing);
    res.json({
      sessionToken,
      providers: getProviderStatuses(sessionToken),
    });
  });

  app.post('/api/providers/validate', computeLimiter, async (req: Request, res: Response) => {
    const parsed = ValidateKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        valid: false,
        message: 'Invalid provider or API key payload.',
      });
      return;
    }

    const { provider, apiKey } = parsed.data;
    const formatCheck = validateProviderKeyFormat(provider, apiKey);
    if (!formatCheck.valid) {
      res.status(400).json({
        valid: false,
        message: formatCheck.reason || 'API key format is invalid.',
      });
      return;
    }

    const sessionToken = ensureSessionToken(getSessionTokenFromRequest(req));
    const result = await validateAndStoreSessionKey(sessionToken, provider, apiKey);

    res.status(result.valid ? 200 : 400).json({
      ...result,
      sessionToken,
      providers: getProviderStatuses(sessionToken),
    });
  });

  app.delete('/api/providers/:provider', computeLimiter, (req: Request, res: Response) => {
    const providerParam = req.params.provider;
    if (providerParam !== 'gemini' && providerParam !== 'openrouter') {
      res.status(400).json({ error: 'Unknown provider.' });
      return;
    }
    const sessionToken = getSessionTokenFromRequest(req);
    disconnectSessionKey(sessionToken, providerParam as ProviderId);
    res.json({
      ok: true,
      providers: getProviderStatuses(sessionToken),
    });
  });

  app.get('/api/models', readLimiter, async (req: Request, res: Response) => {
    try {
      const sessionToken = getSessionTokenFromRequest(req);
      const providerQuery = req.query.provider;
      const filter =
        providerQuery === 'gemini' || providerQuery === 'openrouter'
          ? (providerQuery as ProviderId)
          : undefined;
      const models = await listAllModels(sessionToken, filter);
      res.json({
        models,
        providers: getProviderStatuses(sessionToken),
      });
    } catch (err) {
      res.status(500).json({
        error: extractSafeErrorMessage(err),
      });
    }
  });

  app.post('/api/models/verify', computeLimiter, async (req: Request, res: Response) => {
    const parsed = VerifyModelsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification request payload.' });
      return;
    }

    try {
      const sessionToken = getSessionTokenFromRequest(req);
      const models = await verifyAllModels(
        sessionToken,
        parsed.data.provider,
        parsed.data.modelIds,
        Boolean(parsed.data.allowPaidProbe)
      );
      res.json({
        models,
        providers: getProviderStatuses(sessionToken),
      });
    } catch (err) {
      res.status(500).json({
        error: extractSafeErrorMessage(err),
      });
    }
  });

  app.post('/api/titles/generate', computeLimiter, async (req: Request, res: Response) => {
    const parsed = GenerateTitleSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid title generation request.' });
      return;
    }
    try {
      const sessionToken = getSessionTokenFromRequest(req);
      const result = await generateTopicTitleWithAI(
        sessionToken,
        parsed.data.prompt,
        parsed.data.provider
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: extractSafeErrorMessage(err) });
    }
  });

  app.post('/api/canvas/assist', computeLimiter, async (req: Request, res: Response) => {
    const parsed = CanvasAssistSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid canvas AI assist request.' });
      return;
    }
    try {
      const sessionToken = getSessionTokenFromRequest(req);
      const result = await runCanvasAssist(sessionToken, {
        action: parsed.data.action,
        content: parsed.data.content,
        instruction: parsed.data.instruction,
        provider: parsed.data.provider,
        modelId: parsed.data.modelId,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: extractSafeErrorMessage(err) });
    }
  });

  app.post('/api/study/generate', computeLimiter, async (req: Request, res: Response) => {
    const parsed = StudyGenerateSchema.safeParse(req.body ?? {});
    if (!parsed.success || (!parsed.data.topic?.trim() && !parsed.data.sourceText?.trim())) {
      res.status(400).json({ error: 'Provide a topic or conversation text to generate flashcards.' });
      return;
    }
    try {
      const sessionToken = getSessionTokenFromRequest(req);
      const deck = await generateStudyDeckWithAI(sessionToken, {
        topic: parsed.data.topic,
        sourceText: parsed.data.sourceText,
        cardCount: parsed.data.cardCount,
        provider: parsed.data.provider,
        modelId: parsed.data.modelId,
      });
      res.json(deck);
    } catch (err) {
      res.status(502).json({ error: extractSafeErrorMessage(err) });
    }
  });

  app.post('/api/files/analyze', computeLimiter, async (req: Request, res: Response) => {
    const parsed = FileAnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid file upload request. Ensure file size and metadata are valid.',
      });
      return;
    }

    try {
      const analyzed = await analyzeUploadedFile(parsed.data);
      res.json({ attachment: analyzed });
    } catch (err) {
      res.status(400).json({
        error: extractSafeErrorMessage(err),
      });
    }
  });

  // Multimodal Studio: Image Creation & Editing (gemini-nano-banana-2.1)
  app.post('/api/media/image', computeLimiter, async (req: Request, res: Response) => {
    const parsed = GenerateImageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid image generation request payload.' });
      return;
    }
    const sessionToken = getSessionTokenFromRequest(req);
    const { apiKey } = resolveEffectiveApiKey('gemini', sessionToken);
    if (!apiKey) {
      res.status(400).json({ error: 'Gemini API key is not configured. Connect one in Settings.' });
      return;
    }
    try {
      const result = await generateOrEditImage({
        apiKey,
        prompt: parsed.data.prompt,
        modelId: parsed.data.modelId,
        aspectRatio: parsed.data.aspectRatio,
        imageSize: parsed.data.imageSize,
        useSearchGrounding: parsed.data.useSearchGrounding,
        referenceImage: parsed.data.referenceImage,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: extractSafeErrorMessage(err) });
    }
  });

  // Multimodal Studio: Music Generation (lyria-3-clip-preview / lyria-3-pro-preview)
  app.post('/api/media/music', computeLimiter, async (req: Request, res: Response) => {
    const parsed = GenerateMusicSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid music generation request payload.' });
      return;
    }
    const sessionToken = getSessionTokenFromRequest(req);
    const { apiKey } = resolveEffectiveApiKey('gemini', sessionToken);
    if (!apiKey) {
      res.status(400).json({ error: 'Gemini API key is not configured. Connect one in Settings.' });
      return;
    }
    try {
      const result = await generateMusicTrack({
        apiKey,
        prompt: parsed.data.prompt,
        modelId: parsed.data.modelId,
        referenceImage: parsed.data.referenceImage,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: extractSafeErrorMessage(err) });
    }
  });

  // Multimodal Studio: Video Generation & Image Animation (gemini-omni-1.2-flash Interactions API)
  app.post('/api/media/video', computeLimiter, async (req: Request, res: Response) => {
    const parsed = GenerateVideoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid video generation request payload.' });
      return;
    }
    const sessionToken = getSessionTokenFromRequest(req);
    const { apiKey } = resolveEffectiveApiKey('gemini', sessionToken);
    if (!apiKey) {
      res.status(400).json({ error: 'Gemini API key is not configured. Connect one in Settings.' });
      return;
    }
    try {
      const result = await generateOrAnimateVideo({
        apiKey,
        prompt: parsed.data.prompt,
        aspectRatio: parsed.data.aspectRatio,
        referenceImage: parsed.data.referenceImage,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: extractSafeErrorMessage(err) });
    }
  });

  // Audio Transcription (gemini-3.5-transcribe)
  app.post('/api/audio/transcribe', computeLimiter, async (req: Request, res: Response) => {
    const parsed = TranscribeAudioSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audio transcription payload.' });
      return;
    }
    const sessionToken = getSessionTokenFromRequest(req);
    const { apiKey } = resolveEffectiveApiKey('gemini', sessionToken);
    if (!apiKey) {
      res.status(400).json({ error: 'Gemini API key is not configured. Connect one in Settings.' });
      return;
    }
    try {
      const result = await transcribeAudioClip({
        apiKey,
        audioBase64: parsed.data.audioBase64,
        mimeType: parsed.data.mimeType,
        prompt: parsed.data.prompt,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: extractSafeErrorMessage(err) });
    }
  });

  app.post('/api/chat', computeLimiter, async (req: Request, res: Response) => {
    const parsed = ChatPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid chat payload. Check model, provider, and message content.',
      });
      return;
    }

    const sessionToken = getSessionTokenFromRequest(req);
    const { provider, modelId, toolId, rolePreset, grounding, toolOptions, systemPrompt, messages } =
      parsed.data;
    const baseSystem = buildToolSystemPrompt(
      toolId as ToolId | undefined,
      toolOptions,
      rolePreset as ChatRoleId | undefined
    );
    const effectiveSystem = systemPrompt?.trim()
      ? `${baseSystem}\n\n${systemPrompt.trim()}`
      : baseSystem;
    const trimmedMessages = trimContextMessages(messages);

    const abortController = new AbortController();
    const handleAbort = () => {
      if (!res.writableFinished) {
        abortController.abort();
      }
    };
    res.on('close', handleAbort);
    req.on('close', handleAbort);

    try {
      const result = await executeChat(provider, sessionToken, {
        modelId,
        systemPrompt: effectiveSystem,
        grounding: provider === 'gemini' ? grounding : undefined,
        messages: trimmedMessages.map((m) => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments as AttachmentInput[] | undefined,
        })),
        signal: abortController.signal,
      });

      res.json({
        text: result.text,
        provider,
        modelId,
        resolvedModelId: result.resolvedModelId,
        groundingSources: result.groundingSources,
        searchQueries: result.searchQueries,
      });
    } catch (err) {
      res.status(502).json({
        code: 'PROVIDER_ERROR',
        error: extractSafeErrorMessage(err),
      });
    }
  });

  app.post('/api/chat/stream', computeLimiter, async (req: Request, res: Response) => {
    const parsed = ChatPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid streaming chat payload.',
      });
      return;
    }

    const sessionToken = getSessionTokenFromRequest(req);
    const { provider, modelId, toolId, rolePreset, grounding, toolOptions, systemPrompt, messages } =
      parsed.data;
    const baseSystem = buildToolSystemPrompt(
      toolId as ToolId | undefined,
      toolOptions,
      rolePreset as ChatRoleId | undefined
    );
    const effectiveSystem = systemPrompt?.trim()
      ? `${baseSystem}\n\n${systemPrompt.trim()}`
      : baseSystem;
    const trimmedMessages = trimContextMessages(messages);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (event: StreamEvent) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    };

    const abortController = new AbortController();
    let clientClosed = false;
    const handleClose = () => {
      if (!res.writableFinished) {
        clientClosed = true;
        abortController.abort();
      }
    };
    res.on('close', handleClose);
    req.on('close', handleClose);

    try {
      writeEvent({ type: 'meta', provider, modelId });
      writeEvent({
        type: 'activity',
        activity: {
          kind: 'understanding',
          title: 'Understanding your question',
          status: 'active',
        },
      });

      const result = await streamChat(
        provider,
        sessionToken,
        {
          modelId,
          systemPrompt: effectiveSystem,
          grounding: provider === 'gemini' ? grounding : undefined,
          messages: trimmedMessages.map((m) => ({
            role: m.role,
            content: m.content,
            attachments: m.attachments as AttachmentInput[] | undefined,
          })),
          signal: abortController.signal,
        },
        {
          onMeta: (meta) => {
            if (
              !clientClosed &&
              (meta.resolvedModelId || meta.groundingSources || meta.searchQueries)
            ) {
              writeEvent({
                type: 'meta',
                provider,
                modelId,
                resolvedModelId: meta.resolvedModelId,
                groundingSources: meta.groundingSources,
                searchQueries: meta.searchQueries,
              });
            }
          },
          onActivity: (activity) => {
            if (!clientClosed) {
              writeEvent({
                type: 'activity',
                activity,
              });
            }
          },
          onDelta: (text) => {
            if (!clientClosed) {
              writeEvent({ type: 'delta', text });
            }
          },
        }
      );

      if (!clientClosed) {
        writeEvent({
          type: 'done',
          fullText: result.text,
          provider,
          modelId,
          resolvedModelId: result.resolvedModelId,
          groundingSources: result.groundingSources,
          searchQueries: result.searchQueries,
        });
        res.end();
      }
    } catch (err) {
      if (!clientClosed) {
        writeEvent({
          type: 'error',
          code: 'PROVIDER_ERROR',
          message: extractSafeErrorMessage(err),
        });
        res.end();
      }
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: {
          server: httpServer,
          path: '/__vite_hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(500).send('Production build not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`NEXTGEN AI server running on http://0.0.0.0:${port} (${isProd ? 'prod' : 'dev'})`);
  });

  // WebSocket bridge for Gemini 3.8 Live bidirectional audio sessions (/ws/live)
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const parsedUrl = new URL(request.url || '/', 'http://localhost');
      if (parsedUrl.pathname !== '/ws/live') {
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, request) => {
    let liveSession: Awaited<ReturnType<ReturnType<typeof createGeminiClient>['live']['connect']>> | null =
      null;
    let closed = false;

    const sendToClient = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const reqUrl = new URL(request.url || '/ws/live', 'http://localhost');
      const sessionToken = reqUrl.searchParams.get('sessionToken');
      const voiceName = reqUrl.searchParams.get('voice') || 'Zephyr';
      const systemInstruction =
        reqUrl.searchParams.get('systemInstruction') ||
        'You are NEXTGEN AI, a crisp, friendly, helpful real-time voice assistant. Keep spoken answers natural and concise.';

      const { apiKey } = resolveEffectiveApiKey('gemini', sessionToken);
      if (!apiKey) {
        sendToClient({
          type: 'error',
          message: 'Gemini API key is not configured on the server.',
        });
        clientWs.close();
        return;
      }

      const ai = createGeminiClient(apiKey);
      liveSession = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            sendToClient({ type: 'ready', model: 'gemini-3.8-live', voice: voiceName });
          },
          onmessage: (msg) => {
            const serverContent = msg.serverContent;
            if (!serverContent) return;

            if (serverContent.interrupted) {
              sendToClient({ type: 'interrupted' });
            }
            if (serverContent.inputTranscription?.text) {
              sendToClient({
                type: 'input_transcript',
                text: serverContent.inputTranscription.text,
              });
            }
            if (serverContent.outputTranscription?.text) {
              sendToClient({
                type: 'output_transcript',
                text: serverContent.outputTranscription.text,
              });
            }
            const parts = serverContent.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                sendToClient({
                  type: 'audio',
                  data: part.inlineData.data,
                  mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                });
              }
            }
            if (serverContent.turnComplete) {
              sendToClient({ type: 'turn_complete' });
            }
          },
          onerror: (err) => {
            const mapped = mapGeminiError(err, 'gemini-3.8-live');
            sendToClient({
              type: 'error',
              message: mapped.message,
            });
          },
          onclose: (closeEv?: { code?: number; reason?: string }) => {
            const reason =
              closeEv && typeof closeEv.reason === 'string' && closeEv.reason.trim()
                ? closeEv.reason.trim()
                : undefined;
            sendToClient({ type: 'closed', ...(reason ? { reason } : {}) });
          },
        },
      });
    } catch (err) {
      sendToClient({
        type: 'error',
        message: mapGeminiError(err, 'gemini-3.8-live').message,
      });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          data?: string;
          text?: string;
        };
        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.type === 'text' && msg.text) {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text }] }],
            turnComplete: true,
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEXTGEN AI server:', err);
  process.exit(1);
});
