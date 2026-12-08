import type {
  ChatMessage,
  Conversation,
  CustomPersona,
  FlashcardRating,
  PromptSnippet,
  StudyDeck,
  StudyFlashcard,
} from '../shared/chatTypes.ts';

export const STARTER_PERSONAS: Array<Omit<CustomPersona, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'persona-senior-reviewer',
    name: 'Code Architect',
    tagline: 'Direct systems review, security checks, and clean refactoring',
    instructions:
      'Review architecture and code with high engineering rigor. Highlight failure modes, edge cases, race conditions, and concrete improvements cleanly.',
    accentColor: '#22d3ee',
  },
  {
    id: 'persona-socratic-tutor',
    name: 'Socratic Mentor',
    tagline: 'Builds intuition with clear analogies and guided questions',
    instructions:
      'Explain concepts step by step from first principles using real-world analogies, short checkpoints, and active recall questions when helpful.',
    accentColor: '#a855f7',
  },
  {
    id: 'persona-executive-editor',
    name: 'Executive Editor',
    tagline: 'Crisp, persuasive, zero-fluff product and strategy writing',
    instructions:
      'Write with clarity, brevity, and executive polish. Lead with conclusions, organize with scannable structure, and eliminate filler.',
    accentColor: '#10b981',
  },
];

export const STARTER_PROMPT_SNIPPETS: Array<Omit<PromptSnippet, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'snippet-explain',
    slug: 'explain',
    title: 'Explain Like I Know Basics',
    category: 'Learning',
    content:
      'Explain the core mechanism, mental model, and common pitfalls behind this topic in clear steps:\n\nTopic: ',
    usageCount: 0,
  },
  {
    id: 'snippet-review',
    slug: 'review',
    title: 'Code & Security Audit',
    category: 'Engineering',
    content:
      'Audit this snippet for bugs, security risks, edge cases, and performance improvements, then show the cleanest fix:\n\n```\n\n```',
    usageCount: 0,
  },
  {
    id: 'snippet-prd',
    slug: 'prd',
    title: 'Concise Product Spec',
    category: 'Product',
    content:
      'Draft a crisp 1-page feature spec covering Problem, User Flows, Edge Cases, Data Model, and Rollout Risks for:\n\nFeature: ',
    usageCount: 0,
  },
  {
    id: 'snippet-ui',
    slug: 'ui',
    title: 'Interactive HTML/SVG Prototype',
    category: 'Design',
    content:
      'Create a self-contained responsive HTML + CSS (+ minimal JS if helpful) prototype in a single ```html code block for:\n\nConcept: ',
    usageCount: 0,
  },
];

export function isRenderableArtifactLanguage(language: string | undefined): boolean {
  if (!language) return false;
  const clean = language.trim().toLowerCase();
  return clean === 'html' || clean === 'htm' || clean === 'svg';
}

export function buildSandboxedArtifactSrcDoc(
  rawCode: string,
  language: string | undefined,
  isDarkTheme: boolean
): string {
  const cleanLang = (language || '').trim().toLowerCase();
  const trimmed = rawCode.trim();
  const bg = isDarkTheme ? '#090e1c' : '#f8fafc';
  const fg = isDarkTheme ? '#e2e8f0' : '#0f172a';

  const errorBridgeScript = `
<script>
window.addEventListener('error', function (ev) {
  try {
    parent.postMessage({ type: 'nextgen-artifact-error', message: ev.message || 'Runtime script error' }, '*');
  } catch (e) {}
});
window.addEventListener('unhandledrejection', function (ev) {
  try {
    var msg = ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason || 'Unhandled rejection');
    parent.postMessage({ type: 'nextgen-artifact-error', message: msg }, '*');
  } catch (e) {}
});
</script>`;

  const cspMeta =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data: blob: https:; font-src data: https:;">';

  if (cleanLang === 'svg') {
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
${cspMeta}
<style>
  html, body {
    margin: 0;
    padding: 16px;
    min-height: 100%;
    background: ${bg};
    color: ${fg};
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    font-family: system-ui, -apple-system, sans-serif;
  }
  svg {
    max-width: 100%;
    height: auto;
  }
</style>
</head>
<body>
${trimmed}
${errorBridgeScript}
</body>
</html>`;
  }

  const hasFullDoc = /<!doctype/i.test(trimmed) || /<html[\s>]/i.test(trimmed);
  if (hasFullDoc) {
    if (/<head[\s>]/i.test(trimmed)) {
      return trimmed.replace(/<head([\s>])/i, `<head$1\n${cspMeta}\n${errorBridgeScript}`);
    }
    return `${cspMeta}\n${errorBridgeScript}\n${trimmed}`;
  }

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
${cspMeta}
<style>
  html, body {
    margin: 0;
    padding: 16px;
    min-height: 100%;
    background: ${bg};
    color: ${fg};
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    box-sizing: border-box;
  }
  *, *::before, *::after { box-sizing: border-box; }
</style>
${errorBridgeScript}
</head>
<body>
${trimmed}
</body>
</html>`;
}

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function parseSlashTrigger(draft: string): { active: boolean; query: string } {
  if (!draft.startsWith('/')) {
    return { active: false, query: '' };
  }
  const rest = draft.slice(1);
  if (rest.includes('\n') || rest.includes(' ')) {
    return { active: false, query: '' };
  }
  return { active: true, query: rest.toLowerCase() };
}

export function filterPromptSnippets(
  snippets: PromptSnippet[],
  query: string
): PromptSnippet[] {
  const q = query.trim().toLowerCase();
  if (!q) return snippets;
  return snippets.filter(
    (s) =>
      s.slug.toLowerCase().includes(q) ||
      s.title.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q)
  );
}

export function applySnippetTemplate(content: string, selectionText = ''): string {
  if (!selectionText.trim()) {
    return content.replace(/\{\{\s*selection\s*\}\}/gi, '').trimEnd();
  }
  if (/\{\{\s*selection\s*\}\}/i.test(content)) {
    return content.replace(/\{\{\s*selection\s*\}\}/gi, selectionText.trim());
  }
  return `${content.trimEnd()}\n\n${selectionText.trim()}`;
}

export function scheduleFlashcardReview(
  card: StudyFlashcard,
  rating: FlashcardRating,
  nowMs = Date.now()
): StudyFlashcard {
  let ease = Number.isFinite(card.ease) ? card.ease : 2.5;
  let repetitions = Number.isFinite(card.repetitions) ? card.repetitions : 0;
  let intervalDays = Number.isFinite(card.intervalDays) ? card.intervalDays : 0;

  if (rating === 'again') {
    repetitions = 0;
    intervalDays = 0;
    ease = Math.max(1.3, ease - 0.2);
    const nextReviewAt = new Date(nowMs + 10 * 60_000).toISOString();
    return {
      ...card,
      ease: Number(ease.toFixed(2)),
      repetitions,
      intervalDays,
      lastRating: rating,
      nextReviewAt,
    };
  }

  if (rating === 'good') {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 3;
    else intervalDays = Math.max(2, Math.round(intervalDays * ease));
    repetitions += 1;
  } else {
    // easy
    ease = Math.min(3.2, ease + 0.15);
    if (repetitions === 0) intervalDays = 3;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.max(4, Math.round(intervalDays * ease * 1.25));
    repetitions += 1;
  }

  return {
    ...card,
    ease: Number(ease.toFixed(2)),
    repetitions,
    intervalDays,
    lastRating: rating,
    nextReviewAt: new Date(nowMs + intervalDays * 86_400_000).toISOString(),
  };
}

export function calculateDeckStats(
  deck: Pick<StudyDeck, 'cards'>,
  nowMs = Date.now()
): { total: number; due: number; mastered: number; masteryPercent: number } {
  const total = deck.cards.length;
  if (total === 0) {
    return { total: 0, due: 0, mastered: 0, masteryPercent: 0 };
  }
  let due = 0;
  let mastered = 0;
  for (const card of deck.cards) {
    const dueAt = Date.parse(card.nextReviewAt);
    if (Number.isNaN(dueAt) || dueAt <= nowMs) {
      due += 1;
    }
    if (card.repetitions >= 2 && card.lastRating !== 'again') {
      mastered += 1;
    }
  }
  return {
    total,
    due,
    mastered,
    masteryPercent: Math.round((mastered / total) * 100),
  };
}

export function generateQuizOptionsForCard(
  deck: Pick<StudyDeck, 'cards'>,
  targetCard: StudyFlashcard
): string[] {
  if (Array.isArray(targetCard.choices) && targetCard.choices.length >= 2) {
    const unique = Array.from(
      new Set([targetCard.back.trim(), ...targetCard.choices.map((c) => c.trim()).filter(Boolean)])
    );
    return unique.slice(0, 4);
  }

  const distractors = deck.cards
    .filter((c) => c.id !== targetCard.id && c.back.trim() && c.back.trim() !== targetCard.back.trim())
    .map((c) => c.back.trim());

  const uniqueDistractors = Array.from(new Set(distractors)).slice(0, 3);
  const combined = [targetCard.back.trim(), ...uniqueDistractors];

  // Deterministic rotation based on card id hash so options aren't always index 0
  if (combined.length > 1) {
    let hash = 0;
    for (let i = 0; i < targetCard.id.length; i += 1) {
      hash = (hash * 31 + targetCard.id.charCodeAt(i)) >>> 0;
    }
    const shift = hash % combined.length;
    return [...combined.slice(shift), ...combined.slice(0, shift)];
  }

  return combined;
}

export interface PinnedMessageSummary {
  messageId: string;
  role: ChatMessage['role'];
  excerpt: string;
  index: number;
}

export function getPinnedMessagesSummary(messages: ChatMessage[]): PinnedMessageSummary[] {
  const summaries: PinnedMessageSummary[] = [];
  messages.forEach((m, index) => {
    if (!m.pinned) return;
    const cleaned = m.content.replace(/\s+/g, ' ').trim();
    summaries.push({
      messageId: m.id,
      role: m.role,
      excerpt: cleaned.length > 72 ? `${cleaned.slice(0, 72)}...` : cleaned || 'Pinned message',
      index: index + 1,
    });
  });
  return summaries;
}

export function forkConversationHistory(params: {
  sourceConv: Conversation;
  sourceMessages: ChatMessage[];
  upToMessageId: string;
  generateId: () => string;
  nowIso?: string;
}): { conversation: Conversation; messages: ChatMessage[] } | null {
  const { sourceConv, sourceMessages, upToMessageId, generateId } = params;
  const idx = sourceMessages.findIndex((m) => m.id === upToMessageId);
  if (idx < 0) return null;

  const now = params.nowIso || new Date().toISOString();
  const newConvId = generateId();
  const baseTitle = sourceConv.title.replace(/^Fork:\s*/i, '').trim() || 'Conversation';
  const forkedTitle = `Fork: ${baseTitle}`.slice(0, 140);

  const sliced = sourceMessages.slice(0, idx + 1);
  const clonedMessages: ChatMessage[] = sliced.map((msg, mIdx) => {
    const stamp = new Date(Date.parse(now) + mIdx * 2).toISOString();
    return {
      ...msg,
      id: generateId(),
      conversationId: newConvId,
      pinned: false,
      createdAt: stamp,
      updatedAt: stamp,
    };
  });

  const lastMsg = clonedMessages[clonedMessages.length - 1];
  const forkedConv: Conversation = {
    ...sourceConv,
    id: newConvId,
    title: forkedTitle,
    pinned: false,
    temporary: Boolean(sourceConv.temporary),
    forkedFromId: sourceConv.id,
    forkedFromTitle: sourceConv.title,
    messageCount: clonedMessages.length,
    lastMessagePreview: lastMsg ? lastMsg.content.slice(0, 140) : sourceConv.lastMessagePreview,
    createdAt: now,
    updatedAt: lastMsg?.updatedAt || now,
  };

  return {
    conversation: forkedConv,
    messages: clonedMessages,
  };
}
