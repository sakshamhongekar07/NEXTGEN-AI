import test from 'node:test';
import assert from 'node:assert/strict';
import {
  maskApiKey,
  mergeConversations,
  sanitizeConversationTitle,
  trimContextMessages,
  validateAttachmentMeta,
  validateProviderKeyFormat,
} from '../src/utils/validation.ts';
import {
  buildToolSystemPrompt,
  extractGroundingMetadataFromCandidate,
  extractSafeErrorMessage,
  extractSafeMemorySuggestion,
  extractVideoOutputFromInteraction,
  generateFallbackTopicTitle,
  parseMemoryCommand,
  redactSensitiveTokens,
} from '../src/utils/aiLogic.ts';
import { parseJsonApiResponse } from '../src/utils/apiResponse.ts';
import { normalizeThemeId } from '../src/config/models.ts';
import {
  applyDistanceScore,
  applyHazardCollision,
  applyOrbPickup,
  checkHazardOverlap,
  checkOrbOverlap,
  createInitialVelocityState,
  laneToX,
  queueLaneShift,
  stepPlayerJump,
  triggerJump,
} from '../src/three/neonVelocityLogic.ts';
import { MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES } from '../src/shared/chatTypes.ts';

test('validateAttachmentMeta accepts valid images and rejects oversized or unsupported files', () => {
  const okImg = validateAttachmentMeta('screenshot.png', 'image/png', 1024 * 500);
  assert.equal(okImg.ok, true);
  assert.equal(okImg.kind, 'image');

  const bigImg = validateAttachmentMeta('huge.jpg', 'image/jpeg', MAX_IMAGE_BYTES + 1);
  assert.equal(bigImg.ok, false);
  assert.match(bigImg.error ?? '', /8 MB/);

  const okPdf = validateAttachmentMeta('report.pdf', 'application/pdf', 2048);
  assert.equal(okPdf.ok, true);
  assert.equal(okPdf.kind, 'document');

  const bigDoc = validateAttachmentMeta('manual.md', 'text/markdown', MAX_DOCUMENT_BYTES + 10);
  assert.equal(bigDoc.ok, false);
  assert.match(bigDoc.error ?? '', /10 MB/);

  const badExt = validateAttachmentMeta('payload.exe', 'application/octet-stream', 500);
  assert.equal(badExt.ok, false);
});

test('maskApiKey and validateProviderKeyFormat enforce safe formatting', () => {
  assert.equal(maskApiKey('sk-or-v1-1234567890abcdef'), 'sk-or••••cdef');
  assert.equal(maskApiKey('short'), '••••••••');

  assert.equal(validateProviderKeyFormat('openrouter', 'bad-key').valid, false);
  assert.equal(validateProviderKeyFormat('openrouter', 'sk-or-v1-validtoken1234567890').valid, true);
  assert.equal(validateProviderKeyFormat('gemini', 'has space in key 123456').valid, false);
});

test('mergeConversations deduplicates by id and keeps newest update', () => {
  const older = {
    id: 'c1',
    title: 'Old Title',
    provider: 'gemini' as const,
    modelId: 'gemini-4-hydrogen',
    messageCount: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const newer = {
    ...older,
    title: 'Updated Title',
    messageCount: 4,
    updatedAt: '2026-01-02T00:00:00.000Z',
  };
  const second = {
    ...older,
    id: 'c2',
    title: 'Second Chat',
    updatedAt: '2026-01-03T00:00:00.000Z',
  };

  const merged = mergeConversations([older], [newer, second]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'c2');
  assert.equal(merged[1].title, 'Updated Title');
});

test('trimContextMessages preserves latest turn within character budget', () => {
  const msgs = [
    { role: 'user', content: 'A'.repeat(100) },
    { role: 'assistant', content: 'B'.repeat(100) },
    { role: 'user', content: 'C'.repeat(80) },
  ];
  const trimmed = trimContextMessages(msgs, 10, 190);
  assert.equal(trimmed.length, 2);
  assert.equal(trimmed[0].content.startsWith('B'), true);
  assert.equal(trimmed[1].content.startsWith('C'), true);
});

test('buildToolSystemPrompt, fallback topic titles, memory safety, and theme normalization behave safely', () => {
  const prompt = buildToolSystemPrompt('translator', { targetLanguage: 'Japanese' }, 'architect');
  assert.match(prompt, /AI Translator/);
  assert.match(prompt, /Japanese/);
  assert.match(prompt, /principal software architect/i);

  const conciseChat = buildToolSystemPrompt('chat', undefined, 'concise');
  assert.match(conciseChat, /ultra-concise/i);

  assert.equal(sanitizeConversationTitle('   Hello   world   '), 'Hello world');
  const redacted = redactSensitiveTokens('Failed with key sk-or-v1-abcdefghijklmnop123456');
  assert.equal(redacted.includes('abcdefghijklmnop'), false);
  assert.match(redacted, /REDACTED_OPENROUTER_KEY/);

  assert.equal(
    generateFallbackTopicTitle('Can you please help me design a fast Redis rate limiter in TypeScript?'),
    'Design fast Redis rate limiter TypeScript'
  );

  // Secret rejection in memory suggestions
  assert.equal(
    extractSafeMemorySuggestion('I prefer always using sk-or-v1-secretkeyvalue12345678'),
    null
  );
  const safeMem = extractSafeMemorySuggestion('I prefer concise TypeScript examples with strict types.');
  assert.equal(safeMem?.category, 'preference');

  assert.deepEqual(parseMemoryCommand('Remember this: I use pnpm in all repos'), {
    type: 'remember',
    content: 'I use pnpm in all repos',
  });
  assert.deepEqual(parseMemoryCommand('what do you remember about me?'), { type: 'list' });
  assert.deepEqual(parseMemoryCommand('forget pnpm'), { type: 'forget', target: 'pnpm' });

  // Theme aliases & normalization across 4 curated themes
  assert.equal(normalizeThemeId('midnight'), 'midnight');
  assert.equal(normalizeThemeId('obsidian'), 'midnight');
  assert.equal(normalizeThemeId('aurora'), 'aurora');
  assert.equal(normalizeThemeId('ocean-emerald'), 'aurora');
  assert.equal(normalizeThemeId('sunrise'), 'sunrise');
  assert.equal(normalizeThemeId('pure-light'), 'light');
  assert.equal(normalizeThemeId('lavender-light'), 'light');
});

test('extractGroundingMetadataFromCandidate deduplicates web & maps chunks and review snippets', () => {
  const result = extractGroundingMetadataFromCandidate({
    groundingMetadata: {
      webSearchQueries: ['best espresso sf', '   ', 'sf cafes'],
      groundingChunks: [
        { web: { uri: 'https://example.com/a', title: 'Example A' } },
        { web: { uri: 'https://example.com/a', title: 'Duplicate A' } },
        {
          maps: {
            placeId: 'places/123',
            title: 'Blue Bottle SF',
            uri: 'https://maps.google.com/?cid=123',
            placeAnswerSources: {
              reviewSnippets: [
                { content: 'Great pour over coffee.', googleMapsUri: 'https://maps.google.com/r1' },
              ],
            },
          },
        },
        {
          maps: {
            placeId: 'places/123',
            title: 'Blue Bottle SF',
            uri: 'https://maps.google.com/?cid=123',
          },
        },
      ],
    },
  });

  assert.deepEqual(result.searchQueries, ['best espresso sf', 'sf cafes']);
  assert.equal(result.groundingSources.length, 2);
  assert.equal(result.groundingSources[0].kind, 'web');
  assert.equal(result.groundingSources[0].title, 'Example A');
  assert.equal(result.groundingSources[1].kind, 'maps');
  assert.equal(result.groundingSources[1].reviewSnippets?.[0]?.text, 'Great pour over coffee.');
});

test('Neon Velocity 3D logic handles lanes, jump physics, orbs, shields, and game over', () => {
  let state = createInitialVelocityState(500);
  assert.equal(state.phase, 'TITLE');
  assert.equal(laneToX(0), 0);
  assert.equal(laneToX(-1), -3.2);
  assert.equal(laneToX(1), 3.2);

  state = { ...state, phase: 'PLAYING' };
  state = queueLaneShift(state, 1);
  assert.equal(state.targetLane, 1);
  state = queueLaneShift(state, 1); // clamped at +1
  assert.equal(state.targetLane, 1);

  state = triggerJump(state);
  assert.equal(state.grounded, false);
  assert.ok(state.vy > 10);

  state = stepPlayerJump(state, 0.05);
  assert.ok(state.y > 0.5);
  assert.ok(state.x > 0);

  // Land after gravity pulls back down
  for (let i = 0; i < 25; i++) {
    state = stepPlayerJump(state, 0.05);
  }
  assert.equal(state.grounded, true);
  assert.equal(state.y, 0);

  state = applyDistanceScore(state, 0.08);
  assert.ok(state.distance > 0);
  assert.ok(state.score > 0);

  const prevScore = state.score;
  assert.equal(checkOrbOverlap(0, 0, 0, 0.2, 0.85, 0.1), true);
  assert.equal(checkHazardOverlap(0, 2.5, 0, 0, 0, 'gate'), false); // jumped cleanly over gate
  assert.equal(checkHazardOverlap(0, 0.4, 0, 0, 0, 'gate'), true);

  state = applyOrbPickup(state); // combo -> 2, +200
  assert.equal(state.combo, 2);
  assert.equal(state.orbsCollected, 1);
  assert.equal(state.score, prevScore + 200);

  state = applyHazardCollision(state);
  assert.equal(state.shields, 2);
  assert.equal(state.combo, 1);
  assert.ok(state.invulnTimer > 1.0);

  // Clear invuln and deplete remaining shields
  state = { ...state, invulnTimer: 0 };
  state = applyHazardCollision(state);
  assert.equal(state.shields, 1);
  state = { ...state, invulnTimer: 0 };
  state = applyHazardCollision(state);
  assert.equal(state.shields, 0);
  assert.equal(state.phase, 'GAME_OVER');
});

test('parseJsonApiResponse rejects HTTP 200 HTML fallbacks clearly and preserves server JSON errors', async () => {
  const htmlRes = new Response('<!doctype html><html><body>SPA</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  await assert.rejects(
    () => parseJsonApiResponse(htmlRes, 'Image generation'),
    /HTML page instead of JSON \(HTTP 200\)/
  );

  const errRes = new Response(JSON.stringify({ error: 'Paid tier required.' }), {
    status: 502,
    headers: { 'content-type': 'application/json' },
  });
  await assert.rejects(
    () => parseJsonApiResponse(errRes, 'Image generation'),
    /Paid tier required\./
  );

  const okRes = new Response(JSON.stringify({ transcript: 'Hello world', modelId: 'gemini-4-hydrogen' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const okData = await parseJsonApiResponse<{ transcript: string; modelId: string }>(
    okRes,
    'Audio transcription'
  );
  assert.equal(okData.transcript, 'Hello world');
});

test('extractSafeErrorMessage and extractVideoOutputFromInteraction handle WebSocket ErrorEvent and Interactions SDK responses', () => {
  assert.equal(
    extractSafeErrorMessage({ message: 'Live connection failed before setup: 404' }),
    'Live connection failed before setup: 404'
  );
  assert.equal(
    extractSafeErrorMessage({ error: { message: 'Nested socket failure' } }),
    'Nested socket failure'
  );

  const fromOutputVideo = extractVideoOutputFromInteraction({
    id: 'inter_1',
    output_video: { data: 'AAAA', mime_type: 'video/mp4' },
  });
  assert.deepEqual(fromOutputVideo, {
    videoDataUrl: 'data:video/mp4;base64,AAAA',
    mimeType: 'video/mp4',
    interactionId: 'inter_1',
  });

  const fromSteps = extractVideoOutputFromInteraction({
    id: 'inter_2',
    steps: [
      {
        type: 'model_output',
        content: [{ type: 'video', uri: 'https://example.com/v.mp4', mime_type: 'video/mp4' }],
      },
    ],
  });
  assert.deepEqual(fromSteps, {
    videoDataUrl: 'https://example.com/v.mp4',
    mimeType: 'video/mp4',
    interactionId: 'inter_2',
  });

  assert.equal(extractVideoOutputFromInteraction({ id: 'empty', steps: [] }), null);
});

test('telemetryService accurately estimates tokens and calculates real analytics', async () => {
  const { estimateTokenCount, calculateRealAnalytics } = await import(
    '../src/services/telemetryService.ts'
  );

  assert.equal(estimateTokenCount(''), 0);
  const prompt = 'How do neural networks learn from gradient descent?';
  const tokens = estimateTokenCount(prompt);
  assert.ok(tokens >= 8 && tokens <= 15);

  const mockConversations = [
    {
      id: 'conv_1',
      title: 'Machine Learning Basics',
      provider: 'gemini' as const,
      modelId: 'gemini-2.5-flash',
      messageCount: 2,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const mockMessages = {
    conv_1: [
      {
        id: 'msg_1',
        conversationId: 'conv_1',
        role: 'user' as const,
        content: 'Explain gradient descent',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'msg_2',
        conversationId: 'conv_1',
        role: 'assistant' as const,
        content: 'Gradient descent is an iterative optimization algorithm...',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
  };

  const analytics = calculateRealAnalytics(mockConversations, mockMessages, 'all');
  assert.equal(analytics.totalRequests, 1);
  assert.ok(analytics.totalPromptTokens > 0);
  assert.ok(analytics.totalCompletionTokens > 0);
  assert.equal(
    analytics.totalTokens,
    analytics.totalPromptTokens + analytics.totalCompletionTokens
  );
  assert.equal(analytics.modelBreakdown.length, 1);
  assert.equal(analytics.modelBreakdown[0].modelId, 'gemini-2.5-flash');
});

test('networkLogic classifies offline, timeout, network, HTML fallback, and provider errors accurately', async () => {
  const {
    buildCreativeStudioPrompt,
    classifyConnectivityError,
    getOfflineCapabilityInfo,
    probeBackendHealth,
  } = await import('../src/utils/networkLogic.ts');

  const offlineErr = classifyConnectivityError(new Error('Failed to fetch'), false);
  assert.equal(offlineErr.kind, 'offline');
  assert.equal(offlineErr.isConnectivityIssue, true);

  const abortErr = new Error('The user aborted a request.');
  abortErr.name = 'AbortError';
  const timeoutErr = classifyConnectivityError(abortErr, true);
  assert.equal(timeoutErr.kind, 'timeout');
  assert.equal(timeoutErr.isConnectivityIssue, true);

  const htmlErr = classifyConnectivityError(
    new Error('Image generation returned an HTML page instead of JSON (HTTP 200).'),
    true
  );
  assert.equal(htmlErr.kind, 'backend-html');
  assert.equal(htmlErr.isConnectivityIssue, true);

  const fetchErr = classifyConnectivityError(new TypeError('Failed to fetch'), true);
  assert.equal(fetchErr.kind, 'network');
  assert.equal(fetchErr.isConnectivityIssue, true);

  const billingErr = classifyConnectivityError(
    new Error('Model requires an eligible paid billing-enabled Gemini API key.'),
    true
  );
  assert.equal(billingErr.kind, 'provider');
  assert.equal(billingErr.isConnectivityIssue, false);

  // Health probe tests
  const offlineProbe = await probeBackendHealth(fetch, 1000, false);
  assert.equal(offlineProbe.reachable, false);
  assert.equal(offlineProbe.statusKind, 'offline');

  const okProbe = await probeBackendHealth(
    async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    1000,
    true
  );
  assert.equal(okProbe.reachable, true);
  assert.equal(okProbe.statusKind, 'online');

  const htmlProbe = await probeBackendHealth(
    async () =>
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    1000,
    true
  );
  assert.equal(htmlProbe.reachable, false);
  assert.equal(htmlProbe.statusKind, 'backend-html');

  const failProbe = await probeBackendHealth(
    async () => new Response('Server error', { status: 500 }),
    1000,
    true
  );
  assert.equal(failProbe.reachable, false);
  assert.equal(failProbe.statusKind, 'backend-error');

  // Offline capability checks
  assert.equal(getOfflineCapabilityInfo('tic-tac-toe').offlineCapable, true);
  assert.equal(getOfflineCapabilityInfo('history').offlineCapable, true);
  assert.equal(getOfflineCapabilityInfo('chat').offlineCapable, false);

  // Creative studio prompt builder
  const creativePrompt = buildCreativeStudioPrompt({
    mode: 'poem',
    tone: 'Poetic',
    length: 'Short',
    input: 'Rain over quiet rooftops',
  });
  assert.match(creativePrompt.systemPrompt, /NEXTGEN Creative Studio/);
  assert.match(creativePrompt.systemPrompt, /Poetic/);
  assert.equal(creativePrompt.userPrompt, 'Rain over quiet rooftops');
});

test('introLogic plays watermark-cropped intro on every fresh launch and defines orb/crop metadata', async () => {
  const {
    BRAND_INTRO_VIDEO_SRC,
    ENERGY_ORB_VIDEO_SRC,
    INTRO_VIDEO_CROP,
    ORB_VIDEO_SEGMENT,
    shouldPlayBrandIntro,
  } = await import('../src/utils/introLogic.ts');

  assert.equal(BRAND_INTRO_VIDEO_SRC, '/assets/aistudio/nextgen-brand-intro.mp4');
  assert.equal(ENERGY_ORB_VIDEO_SRC, '/assets/aistudio/nextgen-energy-orb.mp4');
  assert.equal(INTRO_VIDEO_CROP.aspectRatio, '16:9');
  assert.ok(INTRO_VIDEO_CROP.y + INTRO_VIDEO_CROP.height < 667); // excludes bottom-right watermark
  assert.equal(ORB_VIDEO_SEGMENT.loopMode, 'ping-pong');
  assert.ok(ORB_VIDEO_SEGMENT.startSec >= 1.0 && ORB_VIDEO_SEGMENT.endSec < 1.9);

  // Every fresh app launch plays the full cropped intro
  assert.equal(
    shouldPlayBrandIntro({
      autostartParam: null,
      reducedMotion: false,
    }),
    true
  );

  // Reduced-motion accessibility preference skips auto-playing the full intro
  assert.equal(
    shouldPlayBrandIntro({
      autostartParam: null,
      reducedMotion: true,
    }),
    false
  );

  // Automated ?autostart=1 bypass skips straight to workspace
  assert.equal(
    shouldPlayBrandIntro({
      autostartParam: '1',
      reducedMotion: false,
    }),
    false
  );

  // Explicit user replay still works
  assert.equal(
    shouldPlayBrandIntro({
      autostartParam: '1',
      reducedMotion: true,
      forceReplay: true,
    }),
    true
  );
});

test('selectDiverseStarterPrompts always returns 4 distinct non-coding-dominated categories', async () => {
  const { selectDiverseStarterPrompts } = await import('../src/utils/chatPrompts.ts');
  const { CURATED_GEMINI_MODELS } = await import('../src/config/models.ts');

  const hydrogen = CURATED_GEMINI_MODELS.find((m) => m.id === 'gemini-4-hydrogen');
  const lite = CURATED_GEMINI_MODELS.find((m) => m.id === 'gemini-3.1-flash-lite');

  for (let seed = 0; seed < 8; seed++) {
    const picks = selectDiverseStarterPrompts({
      model: hydrogen,
      rotationSeed: seed,
    });
    assert.equal(picks.length, 4);
    const categories = new Set(picks.map((p) => p.category));
    assert.equal(categories.size, 4, `Seed ${seed} must have 4 unique categories`);
    const codingCount = picks.filter((p) => p.category === 'coding').length;
    assert.ok(codingCount <= 1, 'Coding suggestions must never dominate');
  }

  // Non-coding-tagged model omits coding cards cleanly while staying diverse
  const litePicks = selectDiverseStarterPrompts({
    model: lite,
    searchEnabled: true,
    rotationSeed: 1,
  });
  assert.equal(litePicks.length, 4);
  assert.equal(new Set(litePicks.map((p) => p.category)).size, 4);
  assert.equal(
    litePicks.some((p) => p.category === 'research'),
    true
  );
  assert.equal(
    litePicks.some((p) => p.category === 'coding'),
    false
  );
});

test('chatBreadcrumb resolves folder isolation and builds hierarchical paths', async () => {
  const { buildChatBreadcrumbTrail, resolveChatFolderProject } = await import(
    '../src/utils/chatBreadcrumb.ts'
  );

  const projects = [
    {
      id: 'proj_1',
      name: 'Apollo Launch',
      description: '',
      instructions: '',
      color: '#7c3aed',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  // New conversation inherits activeProjectId when selected
  assert.equal(resolveChatFolderProject(null, 'proj_1', projects)?.name, 'Apollo Launch');

  // Saved conversation without a projectId must NOT inherit an unrelated activeProjectId
  const unassignedConv = {
    id: 'c_plain',
    title: 'Quick Recipe Question',
    temporary: false,
    projectId: undefined,
    toolId: 'chat' as const,
  };
  assert.equal(resolveChatFolderProject(unassignedConv, 'proj_1', projects), null);

  // Saved conversation with projectId resolves its folder and builds full breadcrumb
  const scopedConv = {
    id: 'c_scoped',
    title: 'API Schema Review',
    temporary: false,
    projectId: 'proj_1',
    toolId: 'research' as const,
  };
  const resolvedFolder = resolveChatFolderProject(scopedConv, null, projects);
  const trail = buildChatBreadcrumbTrail({
    activeConversation: scopedConv,
    activeProject: resolvedFolder,
    activeToolId: 'chat',
    activeToolLabel: 'Deep Research',
    temporaryMode: false,
    messageCount: 8,
  });

  assert.deepEqual(
    trail.segments.map((s) => s.label),
    ['Workspace', 'AI Chat', 'Apollo Launch', 'Deep Research', 'API Schema Review']
  );
  assert.equal(trail.segments[trail.segments.length - 1].isCurrent, true);
  assert.equal(trail.turnCount, 4);
  assert.equal(trail.isLongSession, true);

  // Temporary chat omits project folder and marks Ephemeral Session
  const tempTrail = buildChatBreadcrumbTrail({
    activeConversation: null,
    activeProject: projects[0],
    activeToolId: 'chat',
    temporaryMode: true,
    messageCount: 0,
  });
  assert.deepEqual(
    tempTrail.segments.map((s) => s.label),
    ['Workspace', 'AI Chat', 'Temporary Chat', 'Ephemeral Session']
  );
  assert.equal(tempTrail.isLongSession, false);
});

test('streamScheduler batches streaming deltas, preserves historical message identity, and respects user scroll position', async () => {
  const {
    createFrameBatcher,
    patchStreamingMessageInList,
    shouldAutoScrollToBottom,
  } = await import('../src/utils/streamScheduler.ts');

  // 1. Frame batching coalesces rapid chunks
  let flushCount = 0;
  let scheduledQueue: Array<() => void> = [];
  let canceledCount = 0;
  const batcher = createFrameBatcher(
    () => {
      flushCount += 1;
    },
    (cb) => {
      scheduledQueue.push(cb);
      return scheduledQueue.length;
    },
    () => {
      canceledCount += 1;
      scheduledQueue = [];
    }
  );

  batcher.schedule();
  batcher.schedule();
  batcher.schedule();
  assert.equal(scheduledQueue.length, 1);
  assert.equal(batcher.isPending(), true);
  assert.equal(flushCount, 0);

  scheduledQueue[0]();
  assert.equal(flushCount, 1);
  assert.equal(batcher.isPending(), false);

  // Cancel prevents pending flush
  batcher.schedule();
  assert.equal(batcher.isPending(), true);
  batcher.cancel();
  assert.equal(batcher.isPending(), false);
  assert.equal(canceledCount, 1);
  assert.equal(flushCount, 1);

  // 2. patchStreamingMessageInList preserves object identity of untouched messages
  const msg1 = {
    id: 'm1',
    conversationId: 'c1',
    role: 'user' as const,
    content: 'Hello',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const msg2 = {
    id: 'm2',
    conversationId: 'c1',
    role: 'assistant' as const,
    content: '',
    createdAt: '2026-01-01T00:00:01.000Z',
    updatedAt: '2026-01-01T00:00:01.000Z',
  };
  const list = [msg1, msg2];
  const patched = patchStreamingMessageInList(list, 'm2', { content: 'Hi!' });
  assert.notEqual(patched, list);
  assert.equal(patched[0], msg1, 'Historical message object identity must be preserved');
  assert.notEqual(patched[1], msg2);
  assert.equal(patched[1].content, 'Hi!');

  const unchanged = patchStreamingMessageInList(list, 'missing', { content: 'ignored' });
  assert.equal(unchanged, list);

  // 3. Sticky auto-scroll threshold
  assert.equal(
    shouldAutoScrollToBottom({ scrollHeight: 1000, scrollTop: 500, clientHeight: 450 }),
    true
  );
  assert.equal(
    shouldAutoScrollToBottom({ scrollHeight: 1000, scrollTop: 200, clientHeight: 450 }),
    false
  );
});

test('themePreviewLogic handles live theme previewing, cancellation, commit, and dark/light detection', async () => {
  const {
    beginThemePreview,
    cancelThemePreview,
    commitThemePreview,
    createThemePreviewState,
    getEffectiveThemeId,
    isThemeDark,
  } = await import('../src/utils/themePreviewLogic.ts');

  const initial = createThemePreviewState('midnight');
  assert.equal(initial.appliedTheme, 'midnight');
  assert.equal(initial.previewTheme, null);
  assert.equal(getEffectiveThemeId(initial), 'midnight');
  assert.equal(isThemeDark('midnight'), true);

  // Previewing switches effective theme without mutating appliedTheme
  const previewing = beginThemePreview(initial, 'light');
  assert.equal(previewing.appliedTheme, 'midnight');
  assert.equal(previewing.previewTheme, 'light');
  assert.equal(getEffectiveThemeId(previewing), 'light');
  assert.equal(isThemeDark('light'), false);

  // Canceling restores the originally applied theme
  const canceled = cancelThemePreview(previewing);
  assert.equal(canceled.appliedTheme, 'midnight');
  assert.equal(canceled.previewTheme, null);
  assert.equal(getEffectiveThemeId(canceled), 'midnight');

  // Committing locks in the previewed theme and clears preview state
  const previewWarm = beginThemePreview(canceled, 'sunrise');
  assert.equal(getEffectiveThemeId(previewWarm), 'sunrise');
  assert.equal(isThemeDark('sunrise'), false);

  const committed = commitThemePreview(previewWarm);
  assert.equal(committed.appliedTheme, 'sunrise');
  assert.equal(committed.previewTheme, null);
  assert.equal(getEffectiveThemeId(committed), 'sunrise');

  const auroraState = createThemePreviewState('aurora');
  assert.equal(auroraState.appliedTheme, 'aurora');
  assert.equal(isThemeDark('aurora'), true);
});

test('all 4 workspace themes satisfy WCAG AA (>= 4.5:1) contrast across surfaces and accents', async () => {
  const { auditAllThemesWcagAA } = await import('../src/utils/themeContrast.ts');
  const results = auditAllThemesWcagAA(4.5);
  assert.ok(results.length >= 28);
  const failing = results.filter((r) => !r.passesAA);
  assert.deepEqual(failing, [], `WCAG AA contrast failures: ${JSON.stringify(failing)}`);
});

test('extractSafeErrorMessage turns raw JSON, rate limits, and network errors into friendly messages', () => {
  const rateLimitJson = JSON.stringify({
    error: {
      code: 429,
      message: 'Quota exceeded for quota metric: generate_content_free_tier_requests',
      status: 'RESOURCE_EXHAUSTED',
    },
  });
  const friendlyRate = extractSafeErrorMessage(rateLimitJson);
  assert.equal(friendlyRate.includes('{'), false);
  assert.match(friendlyRate, /rate limit|temporarily busy/i);

  const authMsg = extractSafeErrorMessage('401 Unauthorized: Invalid API key AIzaSySecretKeyValue123456789');
  assert.equal(authMsg.includes('AIzaSy'), false);
  assert.match(authMsg, /key|permission/i);

  const offlineMsg = extractSafeErrorMessage(new TypeError('Failed to fetch'));
  assert.match(offlineMsg, /reach the server|connection/i);
});

test('validateSignInForm enforces valid email and minimum password length cleanly', async () => {
  const { validateSignInForm } = await import('../src/utils/authGateLogic.ts');

  assert.equal(validateSignInForm('', 'secret123').valid, false);
  assert.equal(validateSignInForm('not-an-email', 'secret123').valid, false);
  assert.equal(validateSignInForm('alex@example.com', '123').valid, false);

  const ok = validateSignInForm('  alex.morgan@example.com ', 'password123');
  assert.equal(ok.valid, true);
  assert.equal(ok.email, 'alex.morgan@example.com');
  assert.equal(ok.displayName, 'Alex Morgan');
});

test('guestMode enforces 5-message daily quota, local-date reset, and locked feature rules', async () => {
  const {
    GUEST_DAILY_MESSAGE_LIMIT,
    formatGuestRemainingLabel,
    getLocalDateKey,
    getRemainingFromUsage,
    isGuestModelAllowed,
    isGuestSectionLocked,
    isGuestToolLocked,
    normalizeGuestDailyUsage,
  } = await import('../src/utils/guestMode.ts');

  assert.equal(GUEST_DAILY_MESSAGE_LIMIT, 5);

  const sampleDate = new Date(2026, 11, 8, 9, 30, 0);
  assert.equal(getLocalDateKey(sampleDate), '2026-12-08');

  // Same date preserves count; yesterday's date resets to 0
  const todayUsage = normalizeGuestDailyUsage({ date: '2026-12-08', count: 3 }, '2026-12-08');
  assert.deepEqual(todayUsage, { date: '2026-12-08', count: 3 });
  assert.equal(getRemainingFromUsage(todayUsage), 2);
  assert.equal(formatGuestRemainingLabel(2), '2 of 5 free messages left today.');

  const rolledOver = normalizeGuestDailyUsage({ date: '2026-12-07', count: 5 }, '2026-12-08');
  assert.deepEqual(rolledOver, { date: '2026-12-08', count: 0 });
  assert.equal(getRemainingFromUsage(rolledOver), 5);

  // Invalid counts reset safely
  assert.deepEqual(normalizeGuestDailyUsage({ date: '2026-12-08', count: -4 }, '2026-12-08'), {
    date: '2026-12-08',
    count: 0,
  });

  // Tool access rules
  assert.equal(isGuestToolLocked('writing'), false);
  assert.equal(isGuestToolLocked('summarizer'), false);
  assert.equal(isGuestToolLocked('translator'), false);
  assert.equal(isGuestToolLocked('brainstorming'), false);
  assert.equal(isGuestToolLocked('coding'), true);
  assert.equal(isGuestToolLocked('research'), true);
  assert.equal(isGuestToolLocked('document-analysis'), true);
  assert.equal(isGuestToolLocked('image-understanding'), true);

  // Section access rules
  assert.equal(isGuestSectionLocked('chat'), false);
  assert.equal(isGuestSectionLocked('tools'), false);
  assert.equal(isGuestSectionLocked('settings'), false);
  assert.equal(isGuestSectionLocked('how-to-use'), false);
  assert.equal(isGuestSectionLocked('model-arena'), true);
  assert.equal(isGuestSectionLocked('history'), true);
  assert.equal(isGuestSectionLocked('documents'), true);
  assert.equal(isGuestSectionLocked('study-decks'), true);
  assert.equal(isGuestSectionLocked('maps'), true);

  // Default model check
  assert.equal(isGuestModelAllowed('gemini', 'gemini-4-hydrogen'), true);
  assert.equal(isGuestModelAllowed('gemini', 'gemini-2.5-pro'), false);
  assert.equal(isGuestModelAllowed('openrouter', 'openai/gpt-4o'), false);
});
