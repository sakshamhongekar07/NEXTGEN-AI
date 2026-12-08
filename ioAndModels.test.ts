import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeExportFileName,
  exportConversationToJson,
  exportConversationToMarkdown,
  parseImportedConversationFile,
} from '../src/utils/conversationIO.ts';
import {
  categorizeModels,
  filterModels,
  formatOpenRouterPricing,
  isAdvancedModel,
  isVerifiedFreeModel,
} from '../src/utils/modelCatalog.ts';
import type { AIModel, ChatMessage, Conversation } from '../src/shared/chatTypes.ts';

test('formatOpenRouterPricing handles zero, negative sentinels, missing, and paid pricing safely', () => {
  const freeRouter = formatOpenRouterPricing(undefined, 'openrouter/free');
  assert.equal(freeRouter.isFreeVerified, true);
  assert.match(freeRouter.label, /\$0\.00/);

  const zeroTier = formatOpenRouterPricing({ prompt: '0', completion: '0' }, 'meta-llama/llama-3.3-70b-instruct:free');
  assert.equal(zeroTier.isFreeVerified, true);

  // Negative sentinel pricing from OpenRouter dynamic routers (e.g. -1) must NEVER look like -$1000000.00 or free
  const dynamicRouter = formatOpenRouterPricing({ prompt: '-1', completion: '-1' }, '~unbiased/pareto-latest');
  assert.equal(dynamicRouter.isFreeVerified, false);
  assert.equal(dynamicRouter.label.includes('-1000000'), false);
  assert.match(dynamicRouter.label, /Dynamic router pricing/);

  const paid = formatOpenRouterPricing({ prompt: '0.000003', completion: '0.000015' }, 'anthropic/claude-3.5-sonnet');
  assert.equal(paid.isFreeVerified, false);
  assert.equal(paid.pricingTier, 'paid');
  assert.equal(paid.label, '$3.00 in / $15.00 out per 1M tokens');

  const unknownPricing = formatOpenRouterPricing(undefined, 'vendor/unpriced-model');
  assert.equal(unknownPricing.isFreeVerified, false);
  assert.equal(unknownPricing.pricingTier, 'unknown');
  assert.match(unknownPricing.label, /Pricing Unknown/);

  const perImage = formatOpenRouterPricing({ prompt: '0', completion: '0', image: '0.04' }, 'vendor/image-gen');
  assert.equal(perImage.isFreeVerified, false);
  assert.equal(perImage.pricingTier, 'paid');
  assert.match(perImage.label, /Paid per-image/);
});

test('categorizeModels and filterModels organize into Google Gemini, OpenRouter, Free Models, and Advanced Models', () => {
  const sampleModels: AIModel[] = [
    {
      id: 'gemini-4-hydrogen',
      name: 'Gemini 4 Hydrogen',
      provider: 'gemini',
      description: 'Balanced multimodal model',
      capabilities: ['chat', 'vision', 'coding', 'streaming'],
      supportsStreaming: true,
      supportsVision: true,
      supportsDocuments: true,
      pricingLabel: 'Verified standard Gemini API tier',
      isFreeVerified: true,
      requiresPaidTier: false,
      availability: 'ready',
    },
    {
      id: 'gemini-4-neon',
      name: 'Gemini 4 Neon',
      provider: 'gemini',
      description: 'Advanced reasoning model',
      capabilities: ['chat', 'coding', 'reasoning', 'streaming'],
      supportsStreaming: true,
      supportsVision: true,
      supportsDocuments: true,
      pricingLabel: 'Paid Gemini API billing tier',
      isFreeVerified: false,
      requiresPaidTier: true,
      availability: 'paid-tier',
    },
    {
      id: 'openrouter/free',
      name: 'OpenRouter Free Models Router',
      provider: 'openrouter',
      description: 'Routes to free models',
      capabilities: ['chat', 'streaming'],
      supportsStreaming: true,
      supportsVision: false,
      supportsDocuments: true,
      pricingLabel: '$0.00 — Verified Free Models Router',
      isFreeVerified: true,
      isRouter: true,
      availability: 'ready',
    },
  ];

  const grouped = categorizeModels(sampleModels);
  assert.equal(grouped.gemini.length, 2);
  assert.equal(grouped.openrouter.length, 1);
  assert.equal(grouped.free.length, 2);
  assert.equal(grouped.advanced.length, 1);
  assert.equal(grouped.advanced[0].id, 'gemini-4-neon');
  assert.equal(isVerifiedFreeModel(sampleModels[1]), false);
  assert.equal(isAdvancedModel(sampleModels[1]), true);

  const onlyFree = filterModels(sampleModels, { category: 'free', query: 'router' });
  assert.equal(onlyFree.length, 1);
  assert.equal(onlyFree[0].id, 'openrouter/free');
});

test('JSON export and import round-trip preserves conversation context and resolvedModelId', () => {
  const conv: Conversation = {
    id: 'orig-conv-1',
    title: 'Architecture Review',
    provider: 'openrouter',
    modelId: 'openrouter/free',
    messageCount: 2,
    createdAt: '2026-06-01T10:00:00.000Z',
    updatedAt: '2026-06-01T10:01:00.000Z',
  };
  const msgs: ChatMessage[] = [
    {
      id: 'm1',
      conversationId: 'orig-conv-1',
      role: 'user',
      content: 'Explain event-driven adapters.',
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
    },
    {
      id: 'm2',
      conversationId: 'orig-conv-1',
      role: 'assistant',
      content: 'Adapters isolate provider-specific payloads behind a unified interface.',
      provider: 'openrouter',
      modelId: 'openrouter/free',
      resolvedModelId: 'google/gemma-3-27b-it:free',
      createdAt: '2026-06-01T10:00:10.000Z',
      updatedAt: '2026-06-01T10:00:10.000Z',
    },
  ];

  const json = exportConversationToJson(conv, msgs);
  let seq = 0;
  const imported = parseImportedConversationFile('review.json', json, () => `imp_${++seq}`);
  assert.equal(imported.conversations.length, 1);
  assert.equal(imported.conversations[0].conversation.title, 'Architecture Review');
  assert.equal(imported.conversations[0].conversation.id, 'imp_1');
  assert.equal(imported.conversations[0].messages.length, 2);
  assert.equal(imported.conversations[0].messages[1].resolvedModelId, 'google/gemma-3-27b-it:free');
});

test('Markdown export and import round-trip preserves turns, roles, and routed model', () => {
  const conv: Conversation = {
    id: 'c-md',
    title: 'Markdown Round Trip',
    provider: 'openrouter',
    modelId: 'openrouter/free',
    messageCount: 2,
    createdAt: '2026-06-02T12:00:00.000Z',
    updatedAt: '2026-06-02T12:02:00.000Z',
  };
  const msgs: ChatMessage[] = [
    {
      id: 'u1',
      conversationId: 'c-md',
      role: 'user',
      content: 'Write a hello world in TypeScript.',
      createdAt: '2026-06-02T12:00:00.000Z',
      updatedAt: '2026-06-02T12:00:00.000Z',
    },
    {
      id: 'a1',
      conversationId: 'c-md',
      role: 'assistant',
      content: '```ts\nconsole.log("Hello");\n```',
      provider: 'openrouter',
      modelId: 'openrouter/free',
      resolvedModelId: 'meta-llama/llama-3.3-70b-instruct:free',
      createdAt: '2026-06-02T12:01:00.000Z',
      updatedAt: '2026-06-02T12:01:00.000Z',
    },
  ];

  const md = exportConversationToMarkdown(conv, msgs);
  assert.match(md, /openrouter\/free -> meta-llama\/llama-3\.3-70b-instruct:free/);

  let seq = 0;
  const imported = parseImportedConversationFile(
    buildSafeExportFileName(conv.title, 'md'),
    md,
    () => `md_${++seq}`
  );
  assert.equal(imported.conversations.length, 1);
  assert.equal(imported.conversations[0].conversation.title, 'Markdown Round Trip');
  assert.equal(imported.conversations[0].messages.length, 2);
  assert.equal(imported.conversations[0].messages[1].modelId, 'openrouter/free');
  assert.equal(
    imported.conversations[0].messages[1].resolvedModelId,
    'meta-llama/llama-3.3-70b-instruct:free'
  );

  assert.throws(() => parseImportedConversationFile('broken.json', '{bad json'), /Unable to parse/);
  assert.throws(() => parseImportedConversationFile('empty.md', '   '), /empty/);
});
