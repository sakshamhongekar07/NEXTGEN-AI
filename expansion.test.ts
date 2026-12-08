import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARTER_PERSONAS,
  STARTER_PROMPT_SNIPPETS,
  applySnippetTemplate,
  buildSandboxedArtifactSrcDoc,
  calculateDeckStats,
  filterPromptSnippets,
  forkConversationHistory,
  generateQuizOptionsForCard,
  getPinnedMessagesSummary,
  isRenderableArtifactLanguage,
  parseSlashTrigger,
  sanitizeSlug,
  scheduleFlashcardReview,
} from '../src/utils/workspaceExpansionLogic.ts';
import { buildChatBreadcrumbTrail } from '../src/utils/chatBreadcrumb.ts';
import { getOfflineCapabilityInfo } from '../src/utils/networkLogic.ts';
import type { ChatMessage, Conversation, PromptSnippet, StudyDeck, StudyFlashcard } from '../src/shared/chatTypes.ts';

test('artifact language detection and sandboxed srcDoc wrapping isolate HTML and SVG cleanly', () => {
  assert.equal(isRenderableArtifactLanguage('html'), true);
  assert.equal(isRenderableArtifactLanguage('HTM'), true);
  assert.equal(isRenderableArtifactLanguage('svg'), true);
  assert.equal(isRenderableArtifactLanguage('tsx'), false);
  assert.equal(isRenderableArtifactLanguage(undefined), false);

  const htmlFrag = buildSandboxedArtifactSrcDoc('<div>Hello World</div>', 'html', true);
  assert.match(htmlFrag, /Content-Security-Policy/);
  assert.match(htmlFrag, /nextgen-artifact-error/);
  assert.match(htmlFrag, /<div>Hello World<\/div>/);
  assert.match(htmlFrag, /#090e1c/);

  const fullDoc = buildSandboxedArtifactSrcDoc(
    '<!doctype html><html><head><title>App</title></head><body><h1>Hi</h1></body></html>',
    'html',
    false
  );
  assert.match(fullDoc, /Content-Security-Policy/);
  assert.match(fullDoc, /<h1>Hi<\/h1>/);

  const svgDoc = buildSandboxedArtifactSrcDoc('<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>', 'svg', false);
  assert.match(svgDoc, /Content-Security-Policy/);
  assert.match(svgDoc, /<circle/);
  assert.match(svgDoc, /#f8fafc/);
});

test('slash prompt parser, slug sanitizer, snippet filter, and template substitution behave accurately', () => {
  assert.equal(sanitizeSlug(' /Code Audit!! 2026 '), 'code-audit-2026');
  assert.deepEqual(parseSlashTrigger('/rev'), { active: true, query: 'rev' });
  assert.deepEqual(parseSlashTrigger('/'), { active: true, query: '' });
  assert.deepEqual(parseSlashTrigger('/rev extra'), { active: false, query: '' });
  assert.deepEqual(parseSlashTrigger('hello /rev'), { active: false, query: '' });

  const now = new Date().toISOString();
  const snippets: PromptSnippet[] = STARTER_PROMPT_SNIPPETS.map((s) => ({
    ...s,
    createdAt: now,
    updatedAt: now,
  }));

  const filtered = filterPromptSnippets(snippets, 'audit');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].slug, 'review');

  assert.equal(
    applySnippetTemplate('Review:\n{{selection}}\nEnd.', 'const x = 1;'),
    'Review:\nconst x = 1;\nEnd.'
  );
  assert.equal(
    applySnippetTemplate('Summarize carefully:', 'Line one.'),
    'Summarize carefully:\n\nLine one.'
  );
  assert.equal(
    applySnippetTemplate('Draft for {{selection}}', ''),
    'Draft for'
  );
});

test('SM-2-lite flashcard scheduling, deck mastery stats, and quiz option generation work offline', () => {
  const baseTime = Date.parse('2026-06-01T12:00:00.000Z');
  const card: StudyFlashcard = {
    id: 'card_1',
    front: 'What is HTTP 429?',
    back: 'Too Many Requests',
    hint: 'Rate limiting status code',
    ease: 2.5,
    intervalDays: 0,
    repetitions: 0,
    nextReviewAt: new Date(baseTime - 1000).toISOString(),
  };

  const good1 = scheduleFlashcardReview(card, 'good', baseTime);
  assert.equal(good1.repetitions, 1);
  assert.equal(good1.intervalDays, 1);
  assert.equal(good1.lastRating, 'good');

  const good2 = scheduleFlashcardReview(good1, 'good', baseTime);
  assert.equal(good2.repetitions, 2);
  assert.equal(good2.intervalDays, 3);

  const easyNext = scheduleFlashcardReview(good2, 'easy', baseTime);
  assert.equal(easyNext.repetitions, 3);
  assert.ok(easyNext.intervalDays > 3);
  assert.ok(easyNext.ease > 2.5);

  const lapsed = scheduleFlashcardReview(easyNext, 'again', baseTime);
  assert.equal(lapsed.repetitions, 0);
  assert.equal(lapsed.intervalDays, 0);
  assert.equal(lapsed.lastRating, 'again');

  const deck: StudyDeck = {
    id: 'deck_1',
    title: 'HTTP Status Codes',
    topic: 'Web Networking',
    cards: [
      good2, // mastered (repetitions >= 2 and not again), due in 3 days
      {
        ...card,
        id: 'card_2',
        back: 'Not Found',
      },
      {
        ...card,
        id: 'card_3',
        back: 'Unauthorized',
      },
      {
        ...card,
        id: 'card_4',
        back: 'Service Unavailable',
      },
    ],
    createdAt: new Date(baseTime).toISOString(),
    updatedAt: new Date(baseTime).toISOString(),
  };

  const stats = calculateDeckStats(deck, baseTime);
  assert.equal(stats.total, 4);
  assert.equal(stats.mastered, 1);
  assert.equal(stats.due, 3);
  assert.equal(stats.masteryPercent, 25);

  const options = generateQuizOptionsForCard(deck, deck.cards[1]);
  assert.equal(options.length, 4);
  assert.ok(options.includes('Not Found'));
  assert.equal(new Set(options).size, 4);

  const explicitCard: StudyFlashcard = {
    ...card,
    id: 'card_explicit',
    back: 'Correct Answer',
    choices: ['Wrong A', 'Correct Answer', 'Wrong B', 'Wrong C'],
  };
  const explicitOpts = generateQuizOptionsForCard(deck, explicitCard);
  assert.equal(explicitOpts.length, 4);
  assert.ok(explicitOpts.includes('Correct Answer'));
});

test('message pinning summary and conversation history forking maintain clean lineage', () => {
  const sourceConv: Conversation = {
    id: 'conv_src',
    title: 'System Design Session',
    provider: 'gemini',
    modelId: 'gemini-4-hydrogen',
    personaId: STARTER_PERSONAS[0].id,
    pinned: true,
    messageCount: 3,
    createdAt: '2026-06-01T10:00:00.000Z',
    updatedAt: '2026-06-01T10:05:00.000Z',
  };

  const msgs: ChatMessage[] = [
    {
      id: 'm1',
      conversationId: 'conv_src',
      role: 'user',
      content: 'Design a rate limiter',
      pinned: false,
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
    },
    {
      id: 'm2',
      conversationId: 'conv_src',
      role: 'assistant',
      content: 'Use a Redis token bucket with atomic Lua scripts.',
      pinned: true,
      createdAt: '2026-06-01T10:01:00.000Z',
      updatedAt: '2026-06-01T10:01:00.000Z',
    },
    {
      id: 'm3',
      conversationId: 'conv_src',
      role: 'user',
      content: 'Now add distributed failover',
      pinned: false,
      createdAt: '2026-06-01T10:02:00.000Z',
      updatedAt: '2026-06-01T10:02:00.000Z',
    },
  ];

  const pinnedSummary = getPinnedMessagesSummary(msgs);
  assert.equal(pinnedSummary.length, 1);
  assert.equal(pinnedSummary[0].messageId, 'm2');
  assert.equal(pinnedSummary[0].index, 2);

  let seq = 0;
  const forked = forkConversationHistory({
    sourceConv,
    sourceMessages: msgs,
    upToMessageId: 'm2',
    generateId: () => `fork_${++seq}`,
    nowIso: '2026-06-01T12:00:00.000Z',
  });
  assert.ok(forked);
  assert.equal(forked.conversation.title, 'Fork: System Design Session');
  assert.equal(forked.conversation.forkedFromId, 'conv_src');
  assert.equal(forked.conversation.forkedFromTitle, 'System Design Session');
  assert.equal(forked.conversation.pinned, false);
  assert.equal(forked.messages.length, 2);
  assert.equal(forked.messages[1].pinned, false);
  assert.equal(forked.messages[0].conversationId, forked.conversation.id);

  // Breadcrumb includes active persona when supplied
  const trail = buildChatBreadcrumbTrail({
    activeConversation: forked.conversation,
    activeProject: null,
    activePersona: {
      id: STARTER_PERSONAS[0].id,
      name: STARTER_PERSONAS[0].name,
      accentColor: STARTER_PERSONAS[0].accentColor,
    },
    activeToolId: 'chat',
    temporaryMode: false,
    messageCount: forked.messages.length,
  });
  assert.equal(trail.segments.some((s) => s.kind === 'persona' && s.label === 'Code Architect'), true);

  // Offline capability entries for new routes
  assert.equal(getOfflineCapabilityInfo('study-decks').offlineCapable, true);
  assert.equal(getOfflineCapabilityInfo('model-arena').offlineCapable, false);
});
